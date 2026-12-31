"use client";

/* Customer Screen Share — public customer page (2026-12-30 demo).
 * No login, mobile-first Malayalam, view-only: the customer watches
 * the staff member's selected window live and taps OK / Correction.
 * Token arrives in the URL fragment (#...), so it is never sent to
 * the web server. One viewer only; when staff stops or this page
 * closes, the link dies. Nothing is recorded or stored. */

import { useCallback, useEffect, useRef, useState } from "react";
import { Eye, Maximize, RotateCcw, ZoomIn, ZoomOut } from "lucide-react";
import {
  CONNECT_TIMEOUT_MS, NO_HOST_PHASE, NO_HOST_TIMEOUT_MS, channelNameForToken,
  createViewerId, formatCountdown, isValidShareToken, viewerPhaseForEnd,
  type ShareResponse,
} from "@/lib/screen-share-core";
import {
  createSignalTransport, iceServers,
  type SignalMessage, type SignalTransport,
} from "@/lib/screen-share-signaling";
import styles from "./share-view.module.css";

type Phase =
  | "connecting"
  | "live"
  | "reconnecting"
  | "failed"
  | "ended"
  | "in-use"
  | "expired"
  | "invalid";

export default function ShareViewClient() {
  const [phase, setPhase] = useState<Phase>("connecting");
  const [response, setResponse] = useState<ShareResponse | null>(null);
  const [zoom, setZoom] = useState(1);
  const [remaining, setRemaining] = useState<number | null>(null);
  const [noLimit, setNoLimit] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [statusText, setStatusText] = useState("Centre-മായി connect ചെയ്യുന്നു…");

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const transportRef = useRef<SignalTransport | null>(null);
  const viewerIdRef = useRef("");
  const acceptedRef = useRef(false);
  const endedRef = useRef(false);
  const expiresAtRef = useRef<number | null>(null);
  const acceptedAtRef = useRef(0);
  const retryRef = useRef<(() => void) | null>(null);
  const connectTimerRef = useRef<number | null>(null);
  const helloTimerRef = useRef<number | null>(null);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const heartbeatTimerRef = useRef<number | null>(null);

  const stopTimers = useCallback(() => {
    if (helloTimerRef.current) window.clearInterval(helloTimerRef.current);
    if (heartbeatTimerRef.current) window.clearInterval(heartbeatTimerRef.current);
    helloTimerRef.current = null;
    heartbeatTimerRef.current = null;
  }, []);

  const finish = useCallback(
    (next: Phase) => {
      endedRef.current = true;
      stopTimers();
      pcRef.current?.close();
      pcRef.current = null;
      if (videoRef.current) videoRef.current.srcObject = null;
      setPhase(next);
    },
    [stopTimers]
  );

  useEffect(() => {
    const token = window.location.hash.replace(/^#/, "").trim();
    if (!isValidShareToken(token)) {
      queueMicrotask(() => setPhase("invalid"));
      return;
    }
    // Same viewer across a brief reload/reconnect; a different phone
    // or browser gets a different id and is refused by the host.
    const storageKey = `css-viewer-${token.slice(0, 10)}`;
    let viewerId = "";
    try {
      viewerId = sessionStorage.getItem(storageKey) || "";
      if (!viewerId) {
        viewerId = createViewerId();
        sessionStorage.setItem(storageKey, viewerId);
      }
    } catch {
      viewerId = createViewerId();
    }
    viewerIdRef.current = viewerId;

    let cancelled = false;
    // No host contact is a CONNECTION failure, not expiry: the old
    // 15s timer wrongly told customers "link expired".
    let noHostTimer = window.setTimeout(() => {
      if (!acceptedRef.current && !endedRef.current) finish(NO_HOST_PHASE);
    }, NO_HOST_TIMEOUT_MS);

    const sendHello = () => {
      transportRef.current?.send({ v: 1, type: "hello", viewerId });
    };
    const startHelloLoop = () => {
      if (helloTimerRef.current) window.clearInterval(helloTimerRef.current);
      sendHello();
      helloTimerRef.current = window.setInterval(sendHello, 2000);
    };

    const handleOffer = async (sdp: string) => {
      pcRef.current?.close();
      const pc = new RTCPeerConnection({ iceServers: iceServers() });
      pcRef.current = pc;
      pc.ontrack = (event) => {
        if (connectTimerRef.current) window.clearTimeout(connectTimerRef.current);
        if (videoRef.current && event.streams[0]) {
          videoRef.current.srcObject = event.streams[0];
          videoRef.current.onloadeddata = () => setPhase("live");
          void videoRef.current.play().catch(() => {});
        }
        setPhase("live");
      };
      pc.onicecandidate = (event) => {
        if (event.candidate) {
          transportRef.current?.send({
            v: 1, type: "ice", from: "viewer", viewerId,
            candidate: event.candidate.toJSON(),
          });
        }
      };
      pc.onconnectionstatechange = () => {
        if (endedRef.current) return;
        if (pc.connectionState === "connected") {
          setPhase("live");
        } else if (
          pc.connectionState === "failed" ||
          pc.connectionState === "disconnected"
        ) {
          setPhase((p) => (p === "live" ? "reconnecting" : p));
          setStatusText("Connection പോയി — വീണ്ടും connect ചെയ്യാൻ ശ്രമിക്കുന്നു…");
          window.setTimeout(() => {
            if (!endedRef.current && pcRef.current === pc &&
                pc.connectionState !== "connected") {
              // Ask host for a fresh offer (ICE restart) and re-hello.
              transportRef.current?.send({ v: 1, type: "reoffer-request", viewerId });
              acceptedRef.current = false;
              startHelloLoop();
            }
          }, 2500);
        }
      };
      await pc.setRemoteDescription({ type: "offer", sdp });
      for (const c of pendingIceRef.current.splice(0)) {
        await pc.addIceCandidate(c).catch(() => {});
      }
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      transportRef.current?.send({
        v: 1, type: "answer", viewerId, sdp: answer.sdp || "",
      });
    };

    const onSignal = (msg: SignalMessage) => {
      if (endedRef.current) return;
      switch (msg.type) {
        case "accept":
          if (msg.viewerId !== viewerId) return;
          acceptedRef.current = true;
          // Local deadline from host-sent remaining time (clock-skew safe).
          expiresAtRef.current =
            msg.remainingMs === null ? null : Date.now() + msg.remainingMs;
          acceptedAtRef.current = Date.now();
          setNoLimit(msg.expiresAt === null);
          setStatusText("Centre connect ആയി — screen വരുന്നു…");
          window.clearTimeout(noHostTimer);
          // Accepted but no video: ask host to re-offer, don't spin.
          if (connectTimerRef.current) window.clearTimeout(connectTimerRef.current);
          connectTimerRef.current = window.setTimeout(() => {
            if (!endedRef.current && pcRef.current?.connectionState !== "connected") {
              setStatusText("Screen വരാൻ വൈകുന്നു — വീണ്ടും ശ്രമിക്കുന്നു…");
              transportRef.current?.send({ v: 1, type: "reoffer-request", viewerId });
            }
          }, CONNECT_TIMEOUT_MS);
          if (helloTimerRef.current) window.clearInterval(helloTimerRef.current);
          helloTimerRef.current = null;
          if (!heartbeatTimerRef.current) {
            heartbeatTimerRef.current = window.setInterval(() => {
              transportRef.current?.send({ v: 1, type: "heartbeat", viewerId });
            }, 3000);
          }
          break;
        case "reject":
          if (msg.viewerId !== viewerId) return;
          finish(msg.reason === "in-use" ? "in-use" : "expired");
          break;
        case "offer":
          if (msg.viewerId === viewerId) void handleOffer(msg.sdp).catch(() => {});
          break;
        case "ice":
          if (msg.from === "host" && msg.viewerId === viewerId) {
            if (pcRef.current?.remoteDescription) {
              void pcRef.current.addIceCandidate(msg.candidate).catch(() => {});
            } else {
              pendingIceRef.current.push(msg.candidate);
            }
          }
          break;
        case "ended":
          finish(viewerPhaseForEnd(msg.reason));
          break;
        default:
          break;
      }
    };

    void (async () => {
      const channelName = await channelNameForToken(token);
      if (cancelled) return;
      const transport = createSignalTransport(channelName);
      transportRef.current = transport;
      transport.onMessage(onSignal);
      transport.onStatus((status) => {
        if (status === "error" && !endedRef.current) {
          setStatusText("Connection server-മായി ബന്ധം പോയി — വീണ്ടും ശ്രമിക്കുന്നു…");
        }
      });
      retryRef.current = () => {
        endedRef.current = false;
        acceptedRef.current = false;
        setPhase("connecting");
        setStatusText("Centre-മായി വീണ്ടും connect ചെയ്യുന്നു…");
        window.clearTimeout(noHostTimer);
        noHostTimer = window.setTimeout(() => {
          if (!acceptedRef.current && !endedRef.current) finish(NO_HOST_PHASE);
        }, NO_HOST_TIMEOUT_MS);
        startHelloLoop();
      };
      startHelloLoop();
    })();

    const onPageHide = () => {
      // Closing this page ends the session and kills the link.
      transportRef.current?.send({ v: 1, type: "bye", viewerId });
    };
    window.addEventListener("pagehide", onPageHide);

    const countdown = window.setInterval(() => {
      if (acceptedAtRef.current) {
        setElapsed(Date.now() - acceptedAtRef.current);
      }
      if (expiresAtRef.current !== null && acceptedRef.current) {
        const left = expiresAtRef.current - Date.now();
        setRemaining(Math.max(0, left));
        // No self-expiry: host sends ended/expired when time truly
        // ends. At 0:00 we just wait for that message.
      }
    }, 500);

    return () => {
      cancelled = true;
      window.clearTimeout(noHostTimer);
      if (connectTimerRef.current) window.clearTimeout(connectTimerRef.current);
      window.clearInterval(countdown);
      window.removeEventListener("pagehide", onPageHide);
      stopTimers();
      pcRef.current?.close();
      transportRef.current?.close();
    };
  }, [finish, stopTimers]);

  const sendResponse = (value: ShareResponse) => {
    setResponse(value);
    transportRef.current?.send({
      v: 1, type: "response", viewerId: viewerIdRef.current, value,
    });
  };

  const goFullscreen = () => {
    const el = stageRef.current;
    if (el?.requestFullscreen) void el.requestFullscreen().catch(() => {});
  };

  const live = phase === "live" || phase === "reconnecting";
  const dead = phase === "ended" || phase === "in-use" || phase === "expired" || phase === "invalid" || phase === "failed";

  return (
    <main className={styles.root}>
      <header className={styles.header}>
        <div>
          <h1>AKSHAYA POOKIPARAMB</h1>
          <p>അക്ഷയ പൂക്കിപ്പറമ്പ്</p>
        </div>
        {!dead && acceptedAtRef.current > 0 && (
          <span className={styles.timer}>
            {noLimit
              ? `No limit • ${formatCountdown(elapsed)}`
              : remaining !== null
                ? `${formatCountdown(remaining)} ബാക്കി`
                : ""}
          </span>
        )}
      </header>

      <p className={styles.viewOnly}>
        <Eye size={17} /> കാണാൻ മാത്രം — നിങ്ങൾക്ക് ഒന്നും മാറ്റാൻ പറ്റില്ല
      </p>

      <div ref={stageRef} className={styles.stage}>
        <div className={styles.videoScroll}>
          <video
            ref={videoRef}
            autoPlay
            muted
            playsInline
            className={styles.video}
            style={{ width: `${zoom * 100}%` }}
          />
        </div>
        {phase === "connecting" && (
          <div className={styles.overlay}>
            <span className={styles.spinner} aria-hidden />
            <p>{statusText}</p>
            <p>ഈ page അടയ്ക്കരുത്, കുറച്ച് സമയം കാത്തിരിക്കൂ.</p>
          </div>
        )}
        {phase === "reconnecting" && (
          <div className={styles.overlay}>
            <span className={styles.spinner} aria-hidden />
            <p>{statusText}</p>
          </div>
        )}
        {dead && (
          <div className={styles.overlay}>
            <p className={styles.deadTitle}>
              {phase === "ended" && "Share കഴിഞ്ഞു"}
              {phase === "in-use" && "ഈ link ഇപ്പോൾ ഉപയോഗത്തിലാണ്"}
              {phase === "expired" && "ഈ link expired ആയി"}
              {phase === "failed" && "Connection ഉണ്ടാക്കാൻ പറ്റിയില്ല"}
              {phase === "invalid" && "Link ശരിയല്ല"}
            </p>
            <p>
              {phase === "ended" &&
                "Centre share stop ചെയ്തു. ഈ link ഇനി തുറക്കില്ല."}
              {phase === "in-use" &&
                "ഒരു സമയം ഒരാൾക്ക് മാത്രമേ കാണാൻ പറ്റൂ. Centre-നോട് പുതിയ link ചോദിക്കൂ."}
              {phase === "expired" &&
                "തിരഞ്ഞെടുത്ത സമയം കഴിഞ്ഞു. Centre-നോട് പുതിയ link ചോദിക്കൂ."}
              {phase === "failed" &&
                "Link expired ആയതല്ല — network connection ഉണ്ടാക്കാൻ പറ്റിയില്ല. താഴെ വീണ്ടും ശ്രമിക്കൂ അമർത്തൂ, അല്ലെങ്കിൽ centre-നോട് പറയൂ."}
              {phase === "invalid" &&
                "Link മുഴുവനായി copy ചെയ്ത് തുറക്കൂ, അല്ലെങ്കിൽ centre-നോട് പുതിയ link ചോദിക്കൂ."}
            </p>
            {phase === "failed" && (
              <button
                type="button"
                className={styles.retryBtn}
                onClick={() => retryRef.current?.()}
              >
                വീണ്ടും ശ്രമിക്കൂ
              </button>
            )}
          </div>
        )}
        {live && (
          <div className={styles.controls}>
            <button type="button" aria-label="Zoom out" onClick={() => setZoom((z) => Math.max(1, +(z - 0.5).toFixed(2)))}>
              <ZoomOut size={19} />
            </button>
            <button type="button" aria-label="Fit screen" onClick={() => setZoom(1)}>
              <RotateCcw size={17} /> Fit
            </button>
            <button type="button" aria-label="Zoom in" onClick={() => setZoom((z) => Math.min(3, +(z + 0.5).toFixed(2)))}>
              <ZoomIn size={19} />
            </button>
            <button type="button" aria-label="Fullscreen" onClick={goFullscreen}>
              <Maximize size={18} />
            </button>
          </div>
        )}
      </div>

      {!dead && (
        <>
          <p className={styles.hint}>
            Phone തിരിച്ച് (landscape) പിടിച്ചാൽ വലുതായി കാണാം. വിവരങ്ങൾ ശരിയാണോ എന്ന് നോക്കൂ.
          </p>
          <div className={styles.actions}>
            <button
              type="button"
              className={`${styles.okBtn} ${response === "ok" ? styles.chosen : ""}`}
              disabled={phase !== "live"}
              onClick={() => sendResponse("ok")}
            >
              ✅ എല്ലാം OK ആണ്
            </button>
            <button
              type="button"
              className={`${styles.fixBtn} ${response === "correction" ? styles.chosen : ""}`}
              disabled={phase !== "live"}
              onClick={() => sendResponse("correction")}
            >
              ⚠️ Correction ഉണ്ട്
            </button>
          </div>
          {response && (
            <p className={styles.confirm} role="status">
              {response === "ok"
                ? "നന്ദി! OK ആണെന്ന് centre-നെ അറിയിച്ചു ✅"
                : "Correction ഉണ്ടെന്ന് centre-നെ അറിയിച്ചു ⚠️ അവർ തിരുത്തും."}
            </p>
          )}
        </>
      )}

      <footer className={styles.footer}>
        AKSHAYA POOKIPARAMB • ഈ page recording ചെയ്യുന്നില്ല, ഒന്നും save ആകില്ല.
      </footer>
    </main>
  );
}
