"use client";

/* Customer Screen Share — staff tool (2026-12-30 demo).
 * Staff move the service tab into its own Firefox window, share only
 * that window, and send the customer a one-time view-only link.
 * Media is WebRTC peer-to-peer; nothing is recorded or stored. */

import { useCallback, useEffect, useRef, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import {
  Clock3, Copy, Download, Eye, Link2, MessageCircle, MonitorUp,
  MousePointerBan, ScreenShare, ShieldCheck, Square, TriangleAlert,
} from "lucide-react";
import {
  HostSession, SHARE_DURATION_OPTIONS, channelNameForToken, classifySurface,
  createShareToken, durationLabelMl, durationMs, formatCountdown,
  isEntireScreen, normalizeIndianMobile, shareLinkFor, shouldReoffer,
  whatsappShareUrl,
  type EndReason, type ShareDurationMinutes, type ShareResponse,
} from "@/lib/screen-share-core";
import {
  createSignalTransport, iceServers, signalingConfigured,
  type SignalMessage, type SignalTransport,
} from "@/lib/screen-share-signaling";
import {
  TAB_SHARE_PAGE_SOURCE, TAB_SHARE_PROTOCOL,
  createTabShareRequestId, parseTabShareEvent, sanitizeShareableTabs,
  type ShareableTab,
} from "@/lib/tab-share-bridge";
import styles from "./screen-share.module.css";

/* Extension package served from this site (staff tool page only).
 * Built from extensions/akshaya-tab-share/ by
 * scripts/build-tab-share-extension.mjs into public/downloads/. */
const EXT_DOWNLOAD_URL = "/downloads/akshaya-tab-share-firefox.zip";

type Phase = "idle" | "starting" | "sharing" | "ended";
type ViewerStatus = "waiting" | "connecting" | "connected" | "away" | "failed";

const END_TEXT: Record<EndReason, string> = {
  "staff-stopped": "Share stop ചെയ്തു. Link ഇനി പ്രവർത്തിക്കില്ല.",
  "customer-closed": "Customer page അടച്ചു — link closed ആയി.",
  expired: "തിരഞ്ഞെടുത്ത സമയം കഴിഞ്ഞു — link expired ആയി.",
  "capture-ended": "Window sharing നിലച്ചു — link closed ആയി.",
};

export default function ScreenShareTool() {
  const [phase, setPhase] = useState<Phase>("idle");
  const [warning, setWarning] = useState("");
  const [link, setLink] = useState("");
  const [viewerStatus, setViewerStatus] = useState<ViewerStatus>("waiting");
  const [response, setResponse] = useState<{ value: ShareResponse; at: number } | null>(null);
  const [remaining, setRemaining] = useState<number | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [duration, setDuration] = useState<ShareDurationMinutes>(10);
  const [signalError, setSignalError] = useState(false);
  const [isFirefox] = useState(
    () => typeof navigator !== "undefined" && /firefox/i.test(navigator.userAgent)
  );
  const [extDetected, setExtDetected] = useState(false);
  const [extTabs, setExtTabs] = useState<ShareableTab[]>([]);
  const [extTabId, setExtTabId] = useState<number | null>(null);
  const [extLoading, setExtLoading] = useState(false);
  const [mobile, setMobile] = useState("");
  const [mobileError, setMobileError] = useState("");
  const [copied, setCopied] = useState(false);
  const [endReason, setEndReason] = useState<EndReason>("staff-stopped");
  const [demoMode] = useState(() => !signalingConfigured());

  const streamRef = useRef<MediaStream | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const transportRef = useRef<SignalTransport | null>(null);
  const sessionRef = useRef<HostSession | null>(null);
  const previewRef = useRef<HTMLVideoElement | null>(null);
  const lastHeartbeatRef = useRef(0);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const lastOfferAtRef = useRef(0);
  const phaseRef = useRef<Phase>("idle");
  const extCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const extRequestRef = useRef<string>("");
  const extFrameImgRef = useRef<HTMLImageElement | null>(null);
  useEffect(() => { phaseRef.current = phase; }, [phase]);

  const stopExtensionCapture = useCallback(() => {
    if (extRequestRef.current) {
      window.postMessage(
        {
          source: TAB_SHARE_PAGE_SOURCE, protocol: TAB_SHARE_PROTOCOL,
          type: "stop-capture", requestId: extRequestRef.current,
        },
        window.location.origin
      );
      extRequestRef.current = "";
    }
  }, []);

  const cleanupMedia = useCallback(() => {
    stopExtensionCapture();
    pcRef.current?.close();
    pcRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (previewRef.current) previewRef.current.srcObject = null;
  }, [stopExtensionCapture]);

  const endSession = useCallback(
    (reason: EndReason, notifyViewer = true) => {
      const session = sessionRef.current;
      if (!session || phaseRef.current === "ended") return;
      // Session may already be ended by tick()/bye() — the UI must
      // still move to the ended screen and clean up.
      session.stop(reason);
      if (notifyViewer) {
        transportRef.current?.send({ v: 1, type: "ended", reason });
      }
      const transport = transportRef.current;
      window.setTimeout(() => transport?.close(), 400);
      transportRef.current = null;
      cleanupMedia();
      setEndReason(reason);
      setPhase("ended");
    },
    [cleanupMedia]
  );

  const makeOffer = useCallback(async (viewerId: string, iceRestart = false) => {
    const stream = streamRef.current;
    const transport = transportRef.current;
    if (!stream || !transport) return;
    lastOfferAtRef.current = Date.now();
    setViewerStatus((v) => (v === "connected" ? v : "connecting"));
    pcRef.current?.close();
    const pc = new RTCPeerConnection({ iceServers: iceServers() });
    pcRef.current = pc;
    for (const track of stream.getVideoTracks()) pc.addTrack(track, stream);
    pc.onicecandidate = (event) => {
      if (event.candidate) {
        transport.send({
          v: 1, type: "ice", from: "host", viewerId,
          candidate: event.candidate.toJSON(),
        });
      }
    };
    pc.onconnectionstatechange = () => {
      const session = sessionRef.current;
      if (!session || session.phase === "ended") return;
      if (pc.connectionState === "connected") {
        session.hello(viewerId, Date.now());
        setViewerStatus("connected");
      } else if (pc.connectionState === "failed") {
        // ICE failed (often strict NAT without TURN): retry once with
        // ICE restart and tell staff plainly instead of spinning.
        setViewerStatus("failed");
        if (!iceRestart) {
          window.setTimeout(() => {
            if (session.phase !== "ended") void makeOffer(viewerId, true);
          }, 1500);
        }
      } else if (
        pc.connectionState === "disconnected" ||
        pc.connectionState === "closed"
      ) {
        if (session.phase === "connected") {
          session.viewerDropped(viewerId, Date.now());
          setViewerStatus("away");
        }
      }
    };
    const offer = await pc.createOffer({ iceRestart });
    await pc.setLocalDescription(offer);
    transport.send({ v: 1, type: "offer", viewerId, sdp: offer.sdp || "" });
  }, []);

  const handleSignal = useCallback(
    (msg: SignalMessage) => {
      const session = sessionRef.current;
      const transport = transportRef.current;
      if (!session || !transport) return;
      const now = Date.now();
      switch (msg.type) {
        case "hello": {
          const wasAway = session.phase === "away";
          const hadViewer = Boolean(session.viewerId);
          const verdict = session.hello(msg.viewerId, now);
          if (verdict === "accept") {
            lastHeartbeatRef.current = now;
            // "Customer connected" only when media connects; until
            // then staff see "connecting", not a false ✅.
            if (pcRef.current?.connectionState !== "connected") {
              setViewerStatus("connecting");
            }
            transport.send({
              v: 1, type: "accept", viewerId: msg.viewerId,
              expiresAt: session.expiresAt,
              // Viewer counts down from this locally: phone clock skew
              // can never make it declare expiry early. Host tick()
              // remains the only expiry authority.
              remainingMs: session.remainingMs(now),
            });
            // Re-offer on hello retries too (throttled): one lost
            // offer/answer must not strand the customer on a spinner.
            if (
              !hadViewer || wasAway ||
              shouldReoffer(pcRef.current?.connectionState ?? null, lastOfferAtRef.current, now)
            ) {
              void makeOffer(msg.viewerId);
            }
          } else {
            transport.send({
              v: 1, type: "reject", viewerId: msg.viewerId,
              reason: verdict === "reject-in-use" ? "in-use" : "ended",
            });
          }
          break;
        }
        case "reoffer-request":
          if (msg.viewerId === session.viewerId) {
            lastHeartbeatRef.current = now;
            void makeOffer(msg.viewerId, true);
          }
          break;
        case "answer":
          if (msg.viewerId === session.viewerId && pcRef.current) {
            const pc = pcRef.current;
            void pc
              .setRemoteDescription({ type: "answer", sdp: msg.sdp })
              .then(async () => {
                for (const c of pendingIceRef.current.splice(0)) {
                  await pc.addIceCandidate(c).catch(() => {});
                }
              })
              .catch(() => {});
          }
          break;
        case "ice":
          if (msg.from === "viewer" && msg.viewerId === session.viewerId) {
            // Candidates can arrive before the answer is applied —
            // queue them instead of losing them.
            if (pcRef.current?.remoteDescription) {
              void pcRef.current.addIceCandidate(msg.candidate).catch(() => {});
            } else {
              pendingIceRef.current.push(msg.candidate);
            }
          }
          break;
        case "heartbeat":
          if (msg.viewerId === session.viewerId) {
            lastHeartbeatRef.current = now;
            if (session.phase === "away") {
              session.hello(msg.viewerId, now);
              setViewerStatus("connecting");
              void makeOffer(msg.viewerId, true);
            }
          }
          break;
        case "response":
          if (session.respond(msg.viewerId, msg.value, now)) {
            setResponse({ value: msg.value, at: now });
          }
          break;
        case "bye":
          if (session.bye(msg.viewerId)) {
            endSession("customer-closed", false);
          }
          break;
        default:
          break;
      }
    },
    [endSession, makeOffer]
  );

  /* Shared session start for both capture sources: browser window/tab
   * picker (getDisplayMedia) and the Firefox extension one-tab canvas
   * stream. Signaling, time options and statuses are identical. */
  const beginSession = useCallback(async (stream: MediaStream) => {
    const token = createShareToken();
    const session = new HostSession(Date.now(), durationMs(duration));
    sessionRef.current = session;
    streamRef.current = stream;
    lastHeartbeatRef.current = Date.now();
    setLink(shareLinkFor(window.location.origin, token));
    setViewerStatus("waiting");
    setRemaining(session.remainingMs(Date.now()));
    setElapsed(0);
    setSignalError(false);
    const channelName = await channelNameForToken(token);
    const transport = createSignalTransport(channelName);
    transportRef.current = transport;
    transport.onMessage(handleSignal);
    transport.onStatus((status) => setSignalError(status === "error"));
    stream.getVideoTracks()[0]?.addEventListener("ended", () => {
      if (phaseRef.current === "sharing") endSession("capture-ended");
    });
    setPhase("sharing");
    requestAnimationFrame(() => {
      if (previewRef.current) {
        previewRef.current.srcObject = stream;
        void previewRef.current.play().catch(() => {});
      }
    });
  }, [duration, endSession, handleSignal]);

  const startShare = useCallback(async () => {
    setWarning("");
    setResponse(null);
    setCopied(false);
    if (!navigator.mediaDevices?.getDisplayMedia) {
      setWarning("ഈ browser-ൽ screen share പറ്റില്ല. Centre computer-ലെ Firefox ഉപയോഗിക്കൂ.");
      return;
    }
    setPhase("starting");
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getDisplayMedia({
        video: {
          frameRate: { ideal: 15, max: 30 },
          displaySurface: "browser",
        } as MediaTrackConstraints,
        audio: false,
      });
    } catch {
      setPhase("idle");
      setWarning("Share cancel ചെയ്തു അല്ലെങ്കിൽ permission കിട്ടിയില്ല. വീണ്ടും ശ്രമിക്കൂ.");
      return;
    }
    const track = stream.getVideoTracks()[0];
    const surface = track?.getSettings().displaySurface;
    if (isEntireScreen(surface)) {
      stream.getTracks().forEach((t) => t.stop());
      setPhase("idle");
      setWarning(
        "Entire Screen select ചെയ്തു — അത് പാടില്ല! മറ്റ് apps-ഉം notifications-ഉം customer കാണും. Service window മാത്രം select ചെയ്യൂ."
      );
      return;
    }
    if (classifySurface(surface) === "unknown") {
      setWarning(
        "Browser ഏത് window ആണ് share ചെയ്യുന്നതെന്ന് പറഞ്ഞില്ല — താഴെ preview-യിൽ service window മാത്രമാണെന്ന് ഉറപ്പാക്കൂ. മറ്റെന്തെങ്കിലും കാണുന്നെങ്കിൽ Stop ചെയ്ത് വീണ്ടും തുടങ്ങൂ."
      );
    }
    await beginSession(stream);
  }, [beginSession]);

  /* ---- Firefox extension one-tab share ---- */
  const extRequest = useCallback((type: string, extra: Record<string, unknown> = {}) => {
    const requestId = createTabShareRequestId();
    window.postMessage(
      {
        source: TAB_SHARE_PAGE_SOURCE, protocol: TAB_SHARE_PROTOCOL,
        type, requestId, ...extra,
      },
      window.location.origin
    );
    return requestId;
  }, []);

  const refreshExtTabs = useCallback(() => {
    setExtLoading(true);
    extRequest("list-tabs");
    window.setTimeout(() => setExtLoading(false), 2500);
  }, [extRequest]);

  const startTabShare = useCallback(async () => {
    if (extTabId === null) {
      setWarning("ആദ്യം share ചെയ്യേണ്ട tab select ചെയ്യൂ.");
      return;
    }
    setWarning("");
    setResponse(null);
    setCopied(false);
    setPhase("starting");
    // Canvas the extension frames draw into; its stream feeds the
    // same WebRTC flow as a window share.
    const canvas = document.createElement("canvas");
    canvas.width = 1280;
    canvas.height = 720;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.fillStyle = "#0f172a";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = "#fff";
      ctx.font = "bold 36px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("AKSHAYA POOKIPARAMB", canvas.width / 2, canvas.height / 2);
    }
    extCanvasRef.current = canvas;
    const stream = canvas.captureStream(10);
    extRequestRef.current = extRequest("start-capture", { tabId: extTabId });
    await beginSession(stream);
  }, [beginSession, extRequest, extTabId]);

  /* Extension bridge events: presence, tab list, frames, stop/error. */
  useEffect(() => {
    if (!isFirefox) return;
    const onMessage = (event: MessageEvent) => {
      if (event.source !== window || event.origin !== window.location.origin) return;
      const msg = parseTabShareEvent(event.data);
      if (!msg) return;
      if (msg.type === "pong") {
        setExtDetected((was) => {
          if (!was) window.setTimeout(() => refreshExtTabs(), 50);
          return true;
        });
      } else if (msg.type === "tabs") {
        setExtLoading(false);
        const tabs = sanitizeShareableTabs(msg.tabs);
        setExtTabs(tabs);
        setExtTabId((current) =>
          current !== null && tabs.some((t) => t.id === current)
            ? current
            : tabs[0]?.id ?? null
        );
      } else if (msg.type === "frame") {
        if (msg.requestId !== extRequestRef.current) return;
        const canvas = extCanvasRef.current;
        if (!canvas) return;
        const img = extFrameImgRef.current ?? new Image();
        extFrameImgRef.current = img;
        img.onload = () => {
          if (canvas.width !== img.naturalWidth || canvas.height !== img.naturalHeight) {
            canvas.width = img.naturalWidth;
            canvas.height = img.naturalHeight;
          }
          canvas.getContext("2d")?.drawImage(img, 0, 0);
        };
        img.src = msg.dataUrl as string;
      } else if (msg.type === "capture-stopped") {
        if (msg.requestId !== extRequestRef.current) return;
        extRequestRef.current = "";
        if (phaseRef.current === "sharing") endSession("capture-ended");
      } else if (msg.type === "capture-error") {
        if (phaseRef.current === "sharing" || phaseRef.current === "starting") {
          setWarning(
            "ആ tab capture ചെയ്യാൻ പറ്റിയില്ല — tab അടച്ചോ എന്ന് നോക്കി, tab list refresh ചെയ്ത് വീണ്ടും ശ്രമിക്കൂ."
          );
          if (phaseRef.current === "sharing") endSession("capture-ended");
          else setPhase("idle");
        }
      }
    };
    window.addEventListener("message", onMessage);
    extRequest("ping");
    const retry = window.setTimeout(() => extRequest("ping"), 1200);
    return () => {
      window.removeEventListener("message", onMessage);
      window.clearTimeout(retry);
    };
  }, [isFirefox, extRequest, refreshExtTabs, endSession]);

  /* Countdown + expiry + heartbeat watchdog. */
  useEffect(() => {
    if (phase !== "sharing") return;
    const timer = window.setInterval(() => {
      const session = sessionRef.current;
      if (!session) return;
      const now = Date.now();
      setRemaining(session.remainingMs(now));
      setElapsed(session.elapsedMs(now));
      if (
        session.phase === "connected" &&
        now - lastHeartbeatRef.current > 10_000
      ) {
        session.viewerDropped(session.viewerId || "", now);
        setViewerStatus("away");
      }
      if (session.tick(now)) {
        endSession(session.endReason || "expired");
      }
    }, 500);
    return () => window.clearInterval(timer);
  }, [phase, endSession]);

  /* Leaving the tool page kills the session. */
  useEffect(() => {
    return () => {
      const session = sessionRef.current;
      if (session && session.phase !== "ended") {
        transportRef.current?.send({ v: 1, type: "ended", reason: "staff-stopped" });
        transportRef.current?.close();
      }
      stopExtensionCapture();
      pcRef.current?.close();
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, [stopExtensionCapture]);

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      setWarning("Copy പറ്റിയില്ല — link select ചെയ്ത് manually copy ചെയ്യൂ.");
    }
  };

  const sendWhatsApp = () => {
    const check = normalizeIndianMobile(mobile);
    if (!check.ok) {
      setMobileError(check.error || "ശരിയായ mobile number നൽകൂ");
      return;
    }
    setMobileError("");
    const url = whatsappShareUrl(mobile, link, duration);
    if (url) window.open(url, "_blank", "noopener,noreferrer");
  };

  const reset = () => {
    sessionRef.current = null;
    setLink("");
    setResponse(null);
    setWarning("");
    setPhase("idle");
  };

  return (
    <div className={styles.root}>
      <div className={styles.shell}>
        <section className={styles.hero}>
          <div className={styles.heroIcon}><ScreenShare size={30} /></div>
          <div>
            <h2>Customer Screen Share</h2>
            <p>
              Service window customer-ന്റെ mobile-ൽ <b>കാണാൻ മാത്രം</b> share ചെയ്യാം.
              Customer-ന് click / type / control ഒന്നും പറ്റില്ല.
            </p>
          </div>
          <div className={styles.heroBadges}>
            <span><Eye size={14} /> View only</span>
            <span><Clock3 size={14} /> {durationLabelMl(duration)}</span>
            <span><ShieldCheck size={14} /> No recording</span>
          </div>
        </section>

        {demoMode && (
          <p className={styles.demoBanner}>
            Demo mode: signaling server set ചെയ്തിട്ടില്ല — ഈ computer-ലെ മറ്റൊരു tab-ൽ മാത്രമേ
            customer page തുറക്കൂ. Live site-ൽ customer mobile-ലേക്ക് പോകും.
          </p>
        )}
        {warning && (
          <p className={styles.warning} role="alert">
            <TriangleAlert size={18} /> {warning}
          </p>
        )}

        {phase === "idle" || phase === "starting" ? (
          <div className={styles.grid}>
            <section className={styles.card}>
              <h3>എങ്ങനെ share ചെയ്യാം</h3>
              <ol className={styles.steps}>
                {isFirefox ? (
                  <>
                    <li>
                      <b>Step 1 (Firefox):</b> Firefox-ൽ ഒരു tab മാത്രം select ചെയ്യാൻ പറ്റില്ല —
                      window അല്ലെങ്കിൽ full screen മാത്രമേ ഉള്ളൂ. അതുകൊണ്ട് service tab-ൽ{" "}
                      <b>right-click → Move Tab → New Window</b> ചെയ്യൂ (അല്ലെങ്കിൽ tab വലിച്ച്
                      പുറത്തെടുക്കൂ). ആ പുതിയ window-ൽ <b>ആ ഒരു tab മാത്രം</b> വെക്കൂ.
                    </li>
                    <li>
                      <b>Step 2:</b> താഴെ <b>Start Share</b> അമർത്തി, list-ൽ നിന്ന് ആ{" "}
                      <b>ഒരു-tab window മാത്രം</b> select ചെയ്യൂ.{" "}
                      <b>Entire Screen select ചെയ്യരുത്</b> — അത് tool തടയും.
                    </li>
                  </>
                ) : (
                  <>
                    <li>
                      <b>Step 1 (Chrome/Edge):</b> Start Share അമർത്തുമ്പോൾ{" "}
                      <b>Chrome Tab</b> എന്ന list-ൽ നിന്ന് service tab മാത്രം select ചെയ്യൂ —
                      മറ്റ് tab-കൾ customer കാണില്ല.
                    </li>
                    <li>
                      <b>Step 2:</b> <b>Entire Screen / Window</b> select ചെയ്യരുത്;
                      ഒരു tab മാത്രം മതി.
                    </li>
                  </>
                )}
                <li>
                  <b>Step 3:</b> കിട്ടുന്ന link / QR customer-ന് അയക്കൂ. അവർ mobile-ൽ തുറന്ന്
                  data check ചെയ്ത് <b>OK / Correction</b> അമർത്തും.
                </li>
              </ol>
              <div className={styles.mock} aria-hidden>
                <div className={styles.mockWindow}>
                  <span className={styles.mockBar}><i /><i /><i /></span>
                  <b>Service window മാത്രം</b>
                  <span className={styles.mockLine} />
                  <span className={styles.mockLineShort} />
                  <span className={styles.mockLine} />
                </div>
                <span className={styles.mockArrow}>➜</span>
                <div className={styles.mockPhone}>
                  <Eye size={22} />
                  <b>Customer mobile</b>
                  <small>കാണാൻ മാത്രം</small>
                </div>
              </div>
              {isFirefox && (
                <div className={styles.extPanel}>
                  <h4>ഒരു Tab മാത്രം Share ചെയ്യൂ (Extension)</h4>
                  {extDetected ? (
                    <>
                      <p>
                        Extension കണ്ടെത്തി ✅ കുറേ tab open ആയാലും താഴെ
                        select ചെയ്യുന്ന <b>ഒരു tab മാത്രം</b> customer കാണും.
                        Tab മാറ്റിയാലും മറ്റ് tab leak ആവില്ല.
                      </p>
                      <div className={styles.extTabList} role="radiogroup" aria-label="Share ചെയ്യേണ്ട tab">
                        {extTabs.length === 0 && (
                          <p className={styles.note}>
                            {extLoading ? "Tab list എടുക്കുന്നു…" : "Share ചെയ്യാവുന്ന tab ഇല്ല — service page ഒരു tab-ൽ തുറന്ന് Refresh അമർത്തൂ."}
                          </p>
                        )}
                        {extTabs.map((tab) => (
                          <button
                            key={tab.id}
                            type="button"
                            role="radio"
                            aria-checked={extTabId === tab.id}
                            className={`${styles.extTab} ${extTabId === tab.id ? styles.extTabOn : ""}`}
                            onClick={() => setExtTabId(tab.id)}
                          >
                            {tab.favIconUrl ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img src={tab.favIconUrl} alt="" width={18} height={18} />
                            ) : (
                              <Eye size={18} />
                            )}
                            <span>
                              <b>{tab.title}</b>
                              <small>{tab.domain}{tab.active ? " • ഇപ്പോൾ തുറന്നിരിക്കുന്നു" : ""}</small>
                            </span>
                          </button>
                        ))}
                      </div>
                      <div className={styles.extBtnRow}>
                        <button type="button" className={styles.copyBtn} onClick={refreshExtTabs} disabled={extLoading}>
                          {extLoading ? "എടുക്കുന്നു…" : "↻ Tab list Refresh"}
                        </button>
                        <button
                          type="button"
                          className={styles.startBtn}
                          onClick={startTabShare}
                          disabled={phase === "starting" || extTabId === null}
                        >
                          <MonitorUp size={20} /> ഈ ഒരു Tab Share ചെയ്യൂ
                        </button>
                      </div>
                      <p className={styles.extDownloadSmall}>
                        വേറെ centre computer-ലും വേണമെങ്കിൽ:{" "}
                        <a href={EXT_DOWNLOAD_URL} download>
                          <Download size={14} /> Extension Download ചെയ്യൂ
                        </a>
                      </p>
                    </>
                  ) : (
                    <>
                      <p>
                        Extension install ചെയ്തിട്ടില്ല. <b>AKSHAYA Tab Share</b> extension
                        install ചെയ്താൽ കുറേ tab open ആയാലും ഒരു tab മാത്രം share
                        ചെയ്യാം. Extension ഈ site-ൽ നിന്ന് തന്നെ download ചെയ്യാം:
                      </p>
                      <a
                        className={styles.extDownloadBtn}
                        href={EXT_DOWNLOAD_URL}
                        download
                      >
                        <Download size={20} /> Extension Download ചെയ്യൂ
                      </a>
                      <ol className={styles.extSteps}>
                        <li>Download ചെയ്ത <b>zip file unzip</b> ചെയ്യൂ.</li>
                        <li>
                          Firefox address bar-ൽ{" "}
                          <b>about:debugging#/runtime/this-firefox</b> എന്ന്
                          type ചെയ്ത് Enter അടിക്കൂ.
                        </li>
                        <li>
                          <b>Load Temporary Add-on…</b> അമർത്തി, unzip ചെയ്ത
                          folder-ലെ <b>manifest.json</b> select ചെയ്യൂ.
                        </li>
                        <li>
                          ഈ page <b>refresh</b> ചെയ്യൂ — tab list ഇവിടെ വരും,
                          വേണ്ട ഒരു tab select ചെയ്ത് share ചെയ്യൂ.
                        </li>
                      </ol>
                      <p className={styles.note}>
                        ഇത് temporary install ആണ് — Firefox close ചെയ്താൽ
                        extension പോകും, വീണ്ടും load ചെയ്യേണ്ടി വരും.
                        സ്ഥിരമായി നിൽക്കാൻ Mozilla signing വേണം (steps
                        download file-ലെ README-യിൽ ഉണ്ട്). അതുവരെ താഴത്തെ
                        രീതിയും ഉപയോഗിക്കാം: service tab പ്രത്യേക window
                        ആക്കി ആ window share ചെയ്യൂ.
                      </p>
                    </>
                  )}
                </div>
              )}
              <label className={styles.label}>
                <Clock3 size={15} /> സമയം തിരഞ്ഞെടുക്കൂ — link ഉണ്ടാക്കുന്ന സമയം മുതൽ
                ആകെ സമയം (കാത്തിരിപ്പും കാണുന്നതും ചേർത്ത്)
              </label>
              <div className={styles.durationRow} role="radiogroup" aria-label="Share time">
                {SHARE_DURATION_OPTIONS.map((option) => (
                  <button
                    key={String(option)}
                    type="button"
                    role="radio"
                    aria-checked={duration === option}
                    className={`${styles.durationChip} ${duration === option ? styles.durationOn : ""}`}
                    onClick={() => setDuration(option)}
                  >
                    {option === null ? "No limit" : `${option} min`}
                  </button>
                ))}
              </div>
              <p className={styles.note}>
                {duration === null
                  ? "No limit: നിങ്ങൾ Stop അമർത്തുന്നതുവരെ അല്ലെങ്കിൽ customer page അടയ്ക്കുന്നതുവരെ share തുടരും."
                  : `${duration} മിനിറ്റ് കഴിഞ്ഞാൽ link താനേ expired ആവും. കൂടുതൽ സമയം വേണമെങ്കിൽ 30 / 60 / No limit തിരഞ്ഞെടുക്കൂ.`}
              </p>
              <button
                type="button"
                className={styles.startBtn}
                onClick={startShare}
                disabled={phase === "starting"}
              >
                <MonitorUp size={20} />
                {phase === "starting" ? "Window select ചെയ്യൂ…" : "Start Share"}
              </button>
            </section>

            <section className={`${styles.card} ${styles.safety}`}>
              <h3><ShieldCheck size={18} /> സുരക്ഷ — ശ്രദ്ധിക്കൂ</h3>
              <ul>
                <li>OTP / password / payment page ഒരിക്കലും share ചെയ്യരുത്.</li>
                <li>Submit / payment-ന് മുമ്പ് <b>Stop Share</b> അമർത്തൂ.</li>
                <li>Customer-ന് screenshot എടുക്കാൻ പറ്റും — data check-ന് മാത്രം share ചെയ്യൂ.</li>
                <li>ഒരു customer മാത്രമേ link-ൽ കയറൂ; stop ചെയ്താൽ link ഉടനെ ചാകും.</li>
                <li>Recording ഇല്ല, server-ൽ ഒന്നും save ആകില്ല.</li>
              </ul>
              <p className={styles.noControl}>
                <MousePointerBan size={16} /> Customer-ന് നിങ്ങളുടെ computer തൊടാൻ പറ്റില്ല.
              </p>
            </section>
          </div>
        ) : phase === "sharing" ? (
          <div className={styles.grid}>
            <section className={styles.card}>
              <div className={styles.statusRow}>
                <span className={`${styles.statusDot} ${styles[viewerStatus]}`} />
                <b>
                  {viewerStatus === "waiting" && "Customer link തുറക്കാൻ കാത്തിരിക്കുന്നു…"}
                  {viewerStatus === "connecting" && "Customer link തുറന്നു — connect ചെയ്യുന്നു…"}
                  {viewerStatus === "connected" && "Customer കാണുന്നു ✅"}
                  {viewerStatus === "away" && "Customer connection പോയി — തിരിച്ചു വരാൻ 30 sec…"}
                  {viewerStatus === "failed" &&
                    "Connection fail ആയി — വീണ്ടും ശ്രമിക്കുന്നു. Customer-നോട് അതേ link തന്നെ തുറന്ന് വെക്കാൻ പറയൂ."}
                </b>
                <span className={styles.countdown}>
                  <Clock3 size={15} />{" "}
                  {remaining === null
                    ? `No limit • ${formatCountdown(elapsed)}`
                    : `${formatCountdown(remaining)} ബാക്കി`}
                </span>
              </div>

              {signalError && (
                <p className={styles.warning} role="alert">
                  <TriangleAlert size={18} /> Connection server-മായി ബന്ധം പോയി —
                  താനേ വീണ്ടും connect ചെയ്യാൻ ശ്രമിക്കുന്നു. Internet check ചെയ്യൂ.
                </p>
              )}
              {duration === null && elapsed > 30 * 60 * 1000 && (
                <p className={styles.warning} role="status">
                  <Clock3 size={18} /> 30 മിനിറ്റിലധികമായി share ചെയ്യുന്നു (No limit).
                  കഴിഞ്ഞെങ്കിൽ Stop Share അമർത്തൂ.
                </p>
              )}
              {response && (
                <p
                  className={`${styles.response} ${
                    response.value === "ok" ? styles.responseOk : styles.responseFix
                  }`}
                  role="status"
                >
                  {response.value === "ok"
                    ? "Customer: എല്ലാം OK ആണ് ✅"
                    : "Customer: Correction ഉണ്ട് ⚠️"}
                  <small>
                    {new Date(response.at).toLocaleTimeString("en-IN", {
                      hour: "numeric", minute: "2-digit",
                    })}
                  </small>
                </p>
              )}

              <label className={styles.label}>
                <Link2 size={15} /> One-time customer link
              </label>
              <div className={styles.linkRow}>
                <input readOnly value={link} onFocus={(e) => e.target.select()} />
                <button type="button" onClick={copyLink} className={styles.copyBtn}>
                  <Copy size={16} /> {copied ? "Copied ✓" : "Copy"}
                </button>
              </div>

              <label className={styles.label}>Customer mobile number</label>
              <div className={styles.linkRow}>
                <input
                  inputMode="numeric"
                  placeholder="10 അക്ക mobile number"
                  value={mobile}
                  maxLength={13}
                  onChange={(e) => setMobile(e.target.value.replace(/[^\d+ ]/g, ""))}
                />
                <button type="button" onClick={sendWhatsApp} className={styles.waBtn}>
                  <MessageCircle size={16} /> WhatsApp Web
                </button>
              </div>
              {mobileError && <p className={styles.fieldError}>{mobileError}</p>}

              <button
                type="button"
                className={styles.stopBtn}
                onClick={() => endSession("staff-stopped")}
              >
                <Square size={18} /> Stop Share — link close ചെയ്യൂ
              </button>
              <p className={styles.note}>
                Stop അമർത്തിയാലോ{duration === null ? "" : " തിരഞ്ഞെടുത്ത സമയം കഴിഞ്ഞാലോ"} customer
                page അടച്ചാലോ link പിന്നെ തുറക്കില്ല. Recording / save ഒന്നും ഇല്ല.
              </p>
            </section>

            <section className={styles.card}>
              <h3>Customer കാണുന്നത്</h3>
              <div className={styles.previewWrap}>
                <video ref={previewRef} muted playsInline className={styles.preview} />
                <span className={styles.liveBadge}>LIVE</span>
              </div>
              <div className={styles.qrRow}>
                <div className={styles.qrBox}>
                  {link && <QRCodeSVG value={link} size={132} level="M" includeMargin />}
                </div>
                <p>
                  Customer അടുത്തുണ്ടെങ്കിൽ mobile camera കൊണ്ട് QR scan ചെയ്യാം.
                  അല്ലെങ്കിൽ WhatsApp Web വഴി link അയക്കൂ.
                </p>
              </div>
            </section>
          </div>
        ) : (
          <section className={`${styles.card} ${styles.endedCard}`}>
            <h3>Share കഴിഞ്ഞു</h3>
            <p>{END_TEXT[endReason]}</p>
            {response && (
              <p className={response.value === "ok" ? styles.responseOkText : styles.responseFixText}>
                {response.value === "ok"
                  ? "Customer പറഞ്ഞത്: എല്ലാം OK ആണ് ✅"
                  : "Customer പറഞ്ഞത്: Correction ഉണ്ട് ⚠️"}
              </p>
            )}
            <button type="button" className={styles.startBtn} onClick={reset}>
              <MonitorUp size={20} /> പുതിയ share തുടങ്ങൂ
            </button>
          </section>
        )}
      </div>
    </div>
  );
}
