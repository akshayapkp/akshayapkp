"use client";

/* Customer Screen Share — signaling transport (2026-12-30 demo).
 *
 * Media is WebRTC peer-to-peer (DTLS-SRTP encrypted) between the staff
 * computer and the customer's phone; it never passes through our
 * server or database and is never recorded. Only the small WebRTC
 * handshake messages (offer/answer/ICE, hello, OK/Correction) travel
 * over signaling:
 *
 * - Production path: Supabase Realtime *broadcast* on a channel named
 *   by a SHA-256 hash of the one-time token (lib/screen-share-core).
 *   The token itself is never stored or sent to Supabase, no table or
 *   migration is needed, and the public customer page can join with
 *   the existing anon key. Broadcast channels are ephemeral — nothing
 *   is persisted.
 * - Local/demo fallback: when Supabase env is not configured (local
 *   demo build), BroadcastChannel carries the same messages between
 *   tabs of the same browser so the full flow can be proven locally.
 *   The staff UI labels this mode clearly; a customer's phone cannot
 *   join it, so it can never silently pass as production.
 *
 * TURN: public STUN servers are always configured. Direct P2P works
 * on most networks, but strict-NAT mobile carriers / some office
 * networks cannot connect without a TURN relay — that shows up as
 * "connecting…" then connection-failed, never as a working video.
 * To enable TURN set in Vercel (Production + Preview):
 *   NEXT_PUBLIC_TURN_URL       e.g. turn:turn.example.com:3478,turns:turn.example.com:5349
 *   NEXT_PUBLIC_TURN_USERNAME  TURN username
 *   NEXT_PUBLIC_TURN_CREDENTIAL TURN password/credential
 * Use a TURN provider with ephemeral/short-lived credentials where
 * possible: NEXT_PUBLIC_ values are visible in the browser bundle,
 * so never put a long-lived master credential there.
 */

import { supabase } from "@/lib/supabase";
import type { ShareResponse } from "@/lib/screen-share-core";

export type SignalMessage =
  | { v: 1; type: "hello"; viewerId: string }
  | { v: 1; type: "accept"; viewerId: string; expiresAt: number | null; remainingMs: number | null }
  | { v: 1; type: "reoffer-request"; viewerId: string }
  | { v: 1; type: "reject"; viewerId: string; reason: "in-use" | "ended" }
  | { v: 1; type: "offer"; viewerId: string; sdp: string }
  | { v: 1; type: "answer"; viewerId: string; sdp: string }
  | { v: 1; type: "ice"; from: "host" | "viewer"; viewerId: string; candidate: RTCIceCandidateInit }
  | { v: 1; type: "response"; viewerId: string; value: ShareResponse }
  | { v: 1; type: "heartbeat"; viewerId: string }
  | { v: 1; type: "bye"; viewerId: string }
  | { v: 1; type: "ended"; reason: string };

export type SignalStatus = "connecting" | "connected" | "error";

export interface SignalTransport {
  kind: "supabase" | "local-demo";
  send: (msg: SignalMessage) => void;
  onMessage: (cb: (msg: SignalMessage) => void) => void;
  /** Signaling connection state, so UI can say "connection failed"
   *  instead of spinning silently when the channel cannot join. */
  onStatus: (cb: (status: SignalStatus) => void) => void;
  close: () => void;
}

export function signalingConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );
}

export function createSignalTransport(channelName: string): SignalTransport {
  if (signalingConfigured()) {
    let listener: ((msg: SignalMessage) => void) | null = null;
    let statusCb: ((status: SignalStatus) => void) | null = null;
    let subscribed = false;
    let closed = false;
    let retryMs = 1000;
    let retryTimer: number | null = null;
    const queue: SignalMessage[] = [];
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let channel: any = null;

    const setStatus = (status: SignalStatus) => statusCb?.(status);

    const join = () => {
      if (closed) return;
      setStatus("connecting");
      channel = supabase.channel(channelName, {
        config: { broadcast: { self: false, ack: false } },
      });
      channel.on("broadcast", { event: "signal" }, ({ payload }: { payload: unknown }) => {
        const msg = payload as SignalMessage | null;
        if (msg && msg.v === 1) listener?.(msg);
      });
      channel.subscribe((status: string) => {
        if (closed) return;
        if (status === "SUBSCRIBED") {
          subscribed = true;
          retryMs = 1000;
          setStatus("connected");
          for (const msg of queue.splice(0)) {
            void channel.send({ type: "broadcast", event: "signal", payload: msg });
          }
        } else if (
          status === "CHANNEL_ERROR" ||
          status === "TIMED_OUT" ||
          status === "CLOSED"
        ) {
          // Previously this was silent: queued hellos/offers never
          // left the browser and the customer spun until "expired".
          subscribed = false;
          setStatus("error");
          const dead = channel;
          channel = null;
          void supabase.removeChannel(dead).catch(() => {});
          if (retryTimer) window.clearTimeout(retryTimer);
          retryTimer = window.setTimeout(join, retryMs);
          retryMs = Math.min(retryMs * 2, 15000);
        }
      });
    };
    join();

    return {
      kind: "supabase",
      send(msg) {
        if (subscribed && channel) {
          void channel.send({ type: "broadcast", event: "signal", payload: msg });
        } else {
          queue.push(msg);
        }
      },
      onMessage(cb) {
        listener = cb;
      },
      onStatus(cb) {
        statusCb = cb;
        cb(subscribed ? "connected" : "connecting");
      },
      close() {
        closed = true;
        if (retryTimer) window.clearTimeout(retryTimer);
        if (channel) void supabase.removeChannel(channel).catch(() => {});
        channel = null;
      },
    };
  }

  // Local demo fallback — same-browser tabs only.
  const bc = new BroadcastChannel(channelName);
  return {
    kind: "local-demo",
    send(msg) {
      try {
        bc.postMessage(msg);
      } catch {
        /* channel closed */
      }
    },
    onMessage(cb) {
      bc.onmessage = (event) => {
        if (event.data && event.data.v === 1) cb(event.data as SignalMessage);
      };
    },
    onStatus(cb) {
      cb("connected");
    },
    close() {
      bc.close();
    },
  };
}

export function iceServers(): RTCIceServer[] {
  const servers: RTCIceServer[] = [
    {
      urls: [
        "stun:stun.l.google.com:19302",
        "stun:stun1.l.google.com:19302",
        "stun:stun.cloudflare.com:3478",
        "stun:stun.services.mozilla.com:3478",
      ],
    },
  ];
  const turnUrl = process.env.NEXT_PUBLIC_TURN_URL;
  if (turnUrl) {
    servers.push({
      urls: turnUrl.split(",").map((u) => u.trim()).filter(Boolean),
      username: process.env.NEXT_PUBLIC_TURN_USERNAME || undefined,
      credential: process.env.NEXT_PUBLIC_TURN_CREDENTIAL || undefined,
    });
  }
  return servers;
}
