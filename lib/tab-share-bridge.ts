/* AKSHAYA Tab Share — website side of the Firefox extension bridge.
 *
 * Firefox cannot pick a single tab in getDisplayMedia (window/screen
 * only), so staff install our small Firefox extension
 * (extensions/akshaya-tab-share) which captures ONE chosen tab with
 * tabs.captureTab(tabId) and streams frames to this page. The page
 * draws frames to a canvas and canvas.captureStream() feeds the
 * existing WebRTC Customer Screen Share flow.
 *
 * Protocol (window.postMessage, same origin only):
 *   page -> content script: { source: PAGE_SOURCE, type, requestId, ... }
 *   content -> page:        { source: EXT_SOURCE,  type, requestId, ... }
 * The content script only runs on /customer-screen-share on our
 * origins, and the extension background re-validates the sender, so
 * the customer /share-view page can never trigger capture.
 */

export const TAB_SHARE_PAGE_SOURCE = "akshaya-tab-share-page";
export const TAB_SHARE_EXT_SOURCE = "akshaya-tab-share-extension";
export const TAB_SHARE_PROTOCOL = 1;

export interface ShareableTab {
  id: number;
  title: string;
  /** Hostname only — full URLs are never sent to the page. */
  domain: string;
  favIconUrl: string | null;
  active: boolean;
}

export type TabShareRequestType =
  | "ping"
  | "list-tabs"
  | "start-capture"
  | "stop-capture";

export type TabShareEventType =
  | "pong"
  | "tabs"
  | "frame"
  | "capture-started"
  | "capture-stopped"
  | "capture-error";

const REQUEST_TYPES: ReadonlySet<string> = new Set([
  "ping", "list-tabs", "start-capture", "stop-capture",
]);
const EVENT_TYPES: ReadonlySet<string> = new Set([
  "pong", "tabs", "frame", "capture-started", "capture-stopped",
  "capture-error",
]);

export function isValidRequestId(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9_-]{8,64}$/.test(value);
}

export function createTabShareRequestId(): string {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

interface BridgeMessage {
  source: string;
  protocol: number;
  type: string;
  requestId: string;
  [key: string]: unknown;
}

function asBridgeMessage(data: unknown): BridgeMessage | null {
  if (!data || typeof data !== "object") return null;
  const msg = data as Record<string, unknown>;
  if (msg.protocol !== TAB_SHARE_PROTOCOL) return null;
  if (typeof msg.source !== "string" || typeof msg.type !== "string") return null;
  if (!isValidRequestId(msg.requestId)) return null;
  return msg as BridgeMessage;
}

/** Validate a page -> extension request (used by tests; the content
 *  script carries the same checks in plain JS). */
export function parseTabShareRequest(data: unknown): BridgeMessage | null {
  const msg = asBridgeMessage(data);
  if (!msg || msg.source !== TAB_SHARE_PAGE_SOURCE) return null;
  if (!REQUEST_TYPES.has(msg.type)) return null;
  if (msg.type === "start-capture") {
    if (!Number.isInteger(msg.tabId) || (msg.tabId as number) < 0) return null;
  }
  return msg;
}

/** Validate an extension -> page event before the tool acts on it. */
export function parseTabShareEvent(data: unknown): BridgeMessage | null {
  const msg = asBridgeMessage(data);
  if (!msg || msg.source !== TAB_SHARE_EXT_SOURCE) return null;
  if (!EVENT_TYPES.has(msg.type)) return null;
  if (msg.type === "frame" && !isValidFrameDataUrl(msg.dataUrl)) return null;
  if (msg.type === "tabs" && !Array.isArray(msg.tabs)) return null;
  return msg;
}

const MAX_FRAME_CHARS = 4_000_000; // ~3 MB JPEG ceiling, far above 8fps frames

export function isValidFrameDataUrl(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length <= MAX_FRAME_CHARS &&
    /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(value)
  );
}

/** Sanitise one tab entry coming from the extension. */
export function sanitizeShareableTab(raw: unknown): ShareableTab | null {
  if (!raw || typeof raw !== "object") return null;
  const t = raw as Record<string, unknown>;
  if (!Number.isInteger(t.id) || (t.id as number) < 0) return null;
  const title = typeof t.title === "string" ? t.title.slice(0, 120) : "";
  const domain =
    typeof t.domain === "string" && /^[a-z0-9.-]+$/i.test(t.domain)
      ? t.domain.slice(0, 80)
      : "";
  const favIconUrl =
    typeof t.favIconUrl === "string" &&
    (/^https?:\/\//.test(t.favIconUrl) || t.favIconUrl.startsWith("data:image/")) &&
    t.favIconUrl.length <= 200_000
      ? t.favIconUrl
      : null;
  return {
    id: t.id as number,
    title: title || domain || "Tab",
    domain,
    favIconUrl,
    active: t.active === true,
  };
}

export function sanitizeShareableTabs(raw: unknown): ShareableTab[] {
  if (!Array.isArray(raw)) return [];
  const out: ShareableTab[] = [];
  const seen = new Set<number>();
  for (const entry of raw.slice(0, 100)) {
    const tab = sanitizeShareableTab(entry);
    if (tab && !seen.has(tab.id)) {
      seen.add(tab.id);
      out.push(tab);
    }
  }
  return out;
}

/** Frame loop pacing: ~8 fps is plenty for form checking and keeps
 *  captureTab + postMessage + WebRTC load low on centre computers. */
export const TAB_SHARE_FPS = 8;
export const TAB_SHARE_FRAME_INTERVAL_MS = Math.round(1000 / TAB_SHARE_FPS);
export const TAB_SHARE_JPEG_QUALITY = 70;
