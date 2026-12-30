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
 * TURN: only public STUN is configured. Direct P2P works on most
 * networks, but some mobile carriers (strict NAT) may need a TURN
 * relay for production reliability — see the demo report. Optional
 * NEXT_PUBLIC_TURN_URL / _USERNAME / _CREDENTIAL are honoured if set.
 */

import { supabase } from "@/lib/supabase";
import type { ShareResponse } from "@/lib/screen-share-core";

export type SignalMessage =
  | { v: 1; type: "hello"; viewerId: string }
  | { v: 1; type: "accept"; viewerId: string; expiresAt: number }
  | { v: 1; type: "reject"; viewerId: string; reason: "in-use" | "ended" }
  | { v: 1; type: "offer"; viewerId: string; sdp: string }
  | { v: 1; type: "answer"; viewerId: string; sdp: string }
  | { v: 1; type: "ice"; from: "host" | "viewer"; viewerId: string; candidate: RTCIceCandidateInit }
  | { v: 1; type: "response"; viewerId: string; value: ShareResponse }
  | { v: 1; type: "heartbeat"; viewerId: string }
  | { v: 1; type: "bye"; viewerId: string }
  | { v: 1; type: "ended"; reason: string };

export interface SignalTransport {
  kind: "supabase" | "local-demo";
  send: (msg: SignalMessage) => void;
  onMessage: (cb: (msg: SignalMessage) => void) => void;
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
    const channel = supabase.channel(channelName, {
      config: { broadcast: { self: false, ack: false } },
    });
    let listener: ((msg: SignalMessage) => void) | null = null;
    let subscribed = false;
    const queue: SignalMessage[] = [];
    channel.on("broadcast", { event: "signal" }, ({ payload }) => {
      if (payload && payload.v === 1) listener?.(payload as SignalMessage);
    });
    channel.subscribe((status) => {
      if (status === "SUBSCRIBED") {
        subscribed = true;
        for (const msg of queue.splice(0)) {
          void channel.send({ type: "broadcast", event: "signal", payload: msg });
        }
      }
    });
    return {
      kind: "supabase",
      send(msg) {
        if (subscribed) {
          void channel.send({ type: "broadcast", event: "signal", payload: msg });
        } else {
          queue.push(msg);
        }
      },
      onMessage(cb) {
        listener = cb;
      },
      close() {
        void supabase.removeChannel(channel);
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
    close() {
      bc.close();
    },
  };
}

export function iceServers(): RTCIceServer[] {
  const servers: RTCIceServer[] = [
    { urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] },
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
