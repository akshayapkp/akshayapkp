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
  channelNameForToken, createViewerId, formatCountdown, isValidShareToken,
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
  | "ended"
  | "in-use"
  | "expired"
  | "invalid";

export default function ShareViewClient() {
  const [phase, setPhase] = useState<Phase>("connecting");
  const [response, setResponse] = useState<ShareResponse | null>(null);
  const [zoom, setZoom] = useState(1);
  const [remaining, setRemaining] = useState<number | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const transportRef = useRef<SignalTransport | null>(null);
  const viewerIdRef = useRef("");
  const acceptedRef = useRef(false);
  const endedRef = useRef(false);
  const expiresAtRef = useRef(0);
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
    const noHostTimer = window.setTimeout(() => {
      if (!acceptedRef.current && !endedRef.current) finish("expired");
    }, 15_000);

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
          // Brief drop: ask the host again with the same viewer id.
          setPhase((p) => (p === "live" ? "reconnecting" : p));
          window.setTimeout(() => {
            if (!endedRef.current && pcRef.current === pc &&
                pc.connectionState !== "connected") {
              acceptedRef.current = false;
              startHelloLoop();
            }
          }, 4000);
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
          expiresAtRef.current = msg.expiresAt;
          window.clearTimeout(noHostTimer);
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
          finish("ended");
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
      startHelloLoop();
    })();

    const onPageHide = () => {
      // Closing this page ends the session and kills the link.
      transportRef.current?.send({ v: 1, type: "bye", viewerId });
    };
    window.addEventListener("pagehide", onPageHide);

    const countdown = window.setInterval(() => {
      if (expiresAtRef.current) {
        setRemaining(Math.max(0, expiresAtRef.current - Date.now()));
      }
    }, 500);

    return () => {
      cancelled = true;
      window.clearTimeout(noHostTimer);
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
  const dead = phase === "ended" || phase === "in-use" || phase === "expired" || phase === "invalid";

  return (
    <main className={styles.root}>
      <header className={styles.header}>
        <div>
          <h1>AKSHAYA POOKIPARAMB</h1>
          <p>അക്ഷയ പൂക്കിപ്പറമ്പ്</p>
        </div>
        {remaining !== null && !dead && (
          <span className={styles.timer}>{formatCountdown(remaining)}</span>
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
            <p>Centre-മായി connect ചെയ്യുന്നു…</p>
          </div>
        )}
        {phase === "reconnecting" && (
          <div className={styles.overlay}>
            <span className={styles.spinner} aria-hidden />
            <p>Connection പോയി — വീണ്ടും connect ചെയ്യുന്നു…</p>
          </div>
        )}
        {dead && (
          <div className={styles.overlay}>
            <p className={styles.deadTitle}>
              {phase === "ended" && "Share കഴിഞ്ഞു"}
              {phase === "in-use" && "ഈ link ഇപ്പോൾ ഉപയോഗത്തിലാണ്"}
              {phase === "expired" && "ഈ link expired ആയി"}
              {phase === "invalid" && "Link ശരിയല്ല"}
            </p>
            <p>
              {phase === "ended" &&
                "Centre share stop ചെയ്തു. ഈ link ഇനി തുറക്കില്ല."}
              {phase === "in-use" &&
                "ഒരു സമയം ഒരാൾക്ക് മാത്രമേ കാണാൻ പറ്റൂ. Centre-നോട് പുതിയ link ചോദിക്കൂ."}
              {phase === "expired" &&
                "Link-ന്റെ സമയം കഴിഞ്ഞു അല്ലെങ്കിൽ share നിർത്തി. Centre-നോട് പുതിയ link ചോദിക്കൂ."}
              {phase === "invalid" &&
                "Link മുഴുവനായി copy ചെയ്ത് തുറക്കൂ, അല്ലെങ്കിൽ centre-നോട് പുതിയ link ചോദിക്കൂ."}
            </p>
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
