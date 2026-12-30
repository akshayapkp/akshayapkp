/* Customer Screen Share — pure session logic (2026-12-30 demo).
 *
 * Staff share ONE Firefox window (the service tab moved into its own
 * window) to one customer, view-only, over WebRTC. This module holds
 * everything that can be decided without a browser: token shape,
 * expiry, the one-viewer rule, reconnect grace, customer response and
 * the WhatsApp Web link. Media/signaling live in the tool components
 * and lib/screen-share-signaling.ts. Nothing here touches a database:
 * a session exists only in the two browsers while it is live.
 */

export const SESSION_TTL_MS = 10 * 60 * 1000; // link lives 10 minutes
export const RECONNECT_GRACE_MS = 30 * 1000; // same viewer may return
export const TOKEN_BYTES = 16; // 128-bit token

export type ShareResponse = "ok" | "correction";
export type HostPhase = "waiting" | "connected" | "away" | "ended";
export type EndReason =
  | "staff-stopped"
  | "customer-closed"
  | "expired"
  | "capture-ended";

/* ---------------- token ---------------- */

const B64URL = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

export function encodeToken(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i];
    const b = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const c = i + 2 < bytes.length ? bytes[i + 2] : 0;
    out += B64URL[a >> 2] + B64URL[((a & 3) << 4) | (b >> 4)];
    if (i + 1 < bytes.length) out += B64URL[((b & 15) << 2) | (c >> 6)];
    if (i + 2 < bytes.length) out += B64URL[c & 63];
  }
  return out;
}

/** 128-bit cryptographically random one-time token (base64url). */
export function createShareToken(): string {
  const bytes = new Uint8Array(TOKEN_BYTES);
  crypto.getRandomValues(bytes);
  return encodeToken(bytes);
}

export function isValidShareToken(token: unknown): token is string {
  // 16 bytes -> 22 base64url chars (last char carries 2 bits).
  return typeof token === "string" && /^[A-Za-z0-9_-]{22}$/.test(token);
}

/** Signaling channel name derived from a SHA-256 hash of the token,
 *  so the token itself is never sent to / stored by the signaling
 *  service. Knowing the channel name requires knowing the token. */
export async function channelNameForToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(`akshaya-screen-share:${token}`)
  );
  const hex = Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return `css-${hex.slice(0, 48)}`;
}

/** Customer link: token in the URL fragment, so it is not sent to the
 *  web server or written to server logs. */
export function shareLinkFor(origin: string, token: string): string {
  return `${origin.replace(/\/$/, "")}/share-view#${token}`;
}

/* ---------------- capture safety ---------------- */

/** Firefox offers Entire Screen or a Window (no single tab). Sharing
 *  the whole monitor would expose every other app/notification, so
 *  the tool refuses it and asks for the service window only. */
export function isEntireScreen(displaySurface: string | undefined): boolean {
  return displaySurface === "monitor";
}

/* ---------------- WhatsApp Web ---------------- */

export interface MobileResult {
  ok: boolean;
  /** 91 + 10 digits when ok. */
  phone?: string;
  error?: string;
}

/** Normalise an Indian mobile the way the other tools do (strip 0/91,
 *  require a real 10-digit mobile). Invalid input opens nothing. */
export function normalizeIndianMobile(input: string): MobileResult {
  let digits = String(input || "").replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
  if (!/^[6-9]\d{9}$/.test(digits)) {
    return { ok: false, error: "ശരിയായ 10 അക്ക mobile number നൽകൂ" };
  }
  return { ok: true, phone: `91${digits}` };
}

/** WhatsApp WEB chat (centre computer) with the link as text — never
 *  wa.me / app protocol (Irfan uses WhatsApp Web, 2026-12-29). */
export function whatsappShareUrl(mobile: string, link: string): string | null {
  const normalized = normalizeIndianMobile(mobile);
  if (!normalized.ok || !normalized.phone) return null;
  const text =
    `AKSHAYA POOKIPARAMB — നിങ്ങളുടെ അപേക്ഷയുടെ വിവരങ്ങൾ പരിശോധിക്കാൻ ഈ link തുറക്കൂ ` +
    `(കാണാൻ മാത്രം, 10 മിനിറ്റ് മാത്രം): ${link}`;
  return `https://web.whatsapp.com/send?phone=${normalized.phone}&text=${encodeURIComponent(text)}`;
}

/* ---------------- host session state machine ---------------- */

export type HelloVerdict = "accept" | "reject-in-use" | "reject-ended";

/**
 * One-viewer session rules, kept pure so they are unit-testable:
 * - first viewer claims the session; any different viewer is refused
 * - the same viewer may reconnect within RECONNECT_GRACE_MS of a drop
 * - customer closing (bye, or grace running out) kills the link
 * - staff stop / expiry / capture end kill the link
 * - after "ended", nobody is ever accepted again
 */
export class HostSession {
  phase: HostPhase = "waiting";
  viewerId: string | null = null;
  endReason: EndReason | null = null;
  response: { value: ShareResponse; at: number } | null = null;
  readonly startedAt: number;
  readonly expiresAt: number;
  private awaySince: number | null = null;

  constructor(now: number, ttlMs: number = SESSION_TTL_MS) {
    this.startedAt = now;
    this.expiresAt = now + ttlMs;
  }

  hello(viewerId: string, now: number): HelloVerdict {
    this.tick(now);
    if (this.phase === "ended") return "reject-ended";
    if (!this.viewerId) {
      this.viewerId = viewerId;
      this.phase = "connected";
      this.awaySince = null;
      return "accept";
    }
    if (viewerId === this.viewerId) {
      // Same viewer: first connect, heartbeat-hello retry, or a
      // reconnect inside the grace window.
      this.phase = "connected";
      this.awaySince = null;
      return "accept";
    }
    return "reject-in-use";
  }

  /** Viewer page closed (best-effort bye) — link dies at once. */
  bye(viewerId: string): boolean {
    if (this.phase === "ended" || viewerId !== this.viewerId) return false;
    this.end("customer-closed");
    return true;
  }

  /** Transport/ICE dropped without a bye: start the grace clock. */
  viewerDropped(viewerId: string, now: number): void {
    if (this.phase !== "connected" || viewerId !== this.viewerId) return;
    this.phase = "away";
    this.awaySince = now;
  }

  respond(viewerId: string, value: ShareResponse, now: number): boolean {
    this.tick(now);
    if (this.phase === "ended" || viewerId !== this.viewerId) return false;
    this.response = { value, at: now };
    return true;
  }

  stop(reason: EndReason = "staff-stopped"): void {
    if (this.phase !== "ended") this.end(reason);
  }

  /** Advance time-based endings. Returns true if it just ended. */
  tick(now: number): boolean {
    if (this.phase === "ended") return false;
    if (now >= this.expiresAt) {
      this.end("expired");
      return true;
    }
    if (
      this.phase === "away" &&
      this.awaySince !== null &&
      now - this.awaySince >= RECONNECT_GRACE_MS
    ) {
      this.end("customer-closed");
      return true;
    }
    return false;
  }

  remainingMs(now: number): number {
    return Math.max(0, this.expiresAt - now);
  }

  private end(reason: EndReason): void {
    this.phase = "ended";
    this.endReason = reason;
    this.awaySince = null;
  }
}

/* ---------------- small helpers ---------------- */

export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

/** Random id for one viewer page instance (kept in sessionStorage so
 *  a brief reload/reconnect is recognised as the same viewer). */
export function createViewerId(): string {
  const bytes = new Uint8Array(9);
  crypto.getRandomValues(bytes);
  return encodeToken(bytes);
}
