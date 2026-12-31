/* AKSHAYA Tab Share — background (Firefox MV3 event page).
 *
 * Captures ONE staff-chosen tab with tabs.captureTab(tabId) and sends
 * JPEG frames only to the AKSHAYA Customer Screen Share tool page,
 * which feeds them into the existing view-only WebRTC link.
 * No recording, no server save, no other tab/window is ever captured.
 *
 * Why <all_urls>: Firefox requires it for tabs.captureTab() — the
 * service tab can be any government portal. Capture only ever starts
 * when staff pick a tab in our tool on our own origins (validated
 * below from the sender), and stops immediately on Stop / tab close /
 * session end.
 */
"use strict";

const PROTOCOL = 1;
const FRAME_INTERVAL_MS = 125; // ~8 fps
const JPEG_QUALITY = 70;
const MAX_CONSECUTIVE_ERRORS = 8;

/* Origins allowed to request tab list / capture. The tool path must
 * match too, so the customer /share-view page can never trigger this. */
function isAllowedToolUrl(rawUrl) {
  let url;
  try {
    url = new URL(rawUrl);
  } catch {
    return false;
  }
  if (!url.pathname.startsWith("/customer-screen-share")) return false;
  const host = url.hostname;
  if (url.protocol === "https:") {
    return (
      host === "akshayapkp.vercel.app" ||
      host.endsWith(".vercel.app") ||
      host === "akshayahelp.in" ||
      host === "www.akshayahelp.in"
    );
  }
  if (url.protocol === "http:") {
    return host === "localhost" || host === "127.0.0.1";
  }
  return false;
}

/* Tabs that must never be offered/captured: browser-internal pages,
 * extension pages, and our own share tool / customer view. */
function isShareableTabUrl(rawUrl) {
  let url;
  try {
    url = new URL(rawUrl);
  } catch {
    return false;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return false;
  if (
    url.pathname.startsWith("/customer-screen-share") ||
    url.pathname.startsWith("/share-view")
  ) {
    return false;
  }
  return true;
}

function domainOf(rawUrl) {
  try {
    return new URL(rawUrl).hostname;
  } catch {
    return "";
  }
}

async function listShareableTabs(excludeTabId) {
  const tabs = await browser.tabs.query({});
  return tabs
    .filter(
      (t) =>
        t.id !== undefined &&
        t.id !== excludeTabId &&
        !t.hidden &&
        isShareableTabUrl(t.url || "")
    )
    .map((t) => ({
      id: t.id,
      title: (t.title || "").slice(0, 120),
      domain: domainOf(t.url || ""), // hostname only, never full URL
      favIconUrl: t.favIconUrl || null,
      active: Boolean(t.active),
    }));
}

/* One capture session per connected tool page port. */
const sessions = new Map(); // port -> session

function stopSession(port, reason) {
  const session = sessions.get(port);
  if (!session) return;
  sessions.delete(port);
  session.stopped = true;
  if (session.timer) clearTimeout(session.timer);
  try {
    port.postMessage({
      protocol: PROTOCOL,
      type: "capture-stopped",
      requestId: session.requestId,
      reason: reason || "stopped",
    });
  } catch {
    /* port already gone */
  }
  updateBadge();
}

async function captureLoop(port, session) {
  if (session.stopped) return;
  const started = Date.now();
  try {
    const tab = await browser.tabs.get(session.tabId);
    if (!tab || tab.hidden || tab.discarded) {
      stopSession(port, "tab-closed");
      return;
    }
    if (!isShareableTabUrl(tab.url || "")) {
      stopSession(port, "tab-not-shareable");
      return;
    }
    // tabs.captureTab captures the given tab even when another tab is
    // active — switching tabs never leaks the other tab's content.
    const dataUrl = await browser.tabs.captureTab(session.tabId, {
      format: "jpeg",
      quality: JPEG_QUALITY,
    });
    session.errors = 0;
    port.postMessage({
      protocol: PROTOCOL,
      type: "frame",
      requestId: session.requestId,
      dataUrl,
      width: tab.width || null,
      height: tab.height || null,
    });
  } catch (error) {
    session.errors += 1;
    if (session.errors >= MAX_CONSECUTIVE_ERRORS) {
      try {
        port.postMessage({
          protocol: PROTOCOL,
          type: "capture-error",
          requestId: session.requestId,
          error: "capture-failed",
        });
      } catch {
        /* ignore */
      }
      stopSession(port, "capture-failed");
      return;
    }
  }
  if (session.stopped) return;
  const wait = Math.max(0, FRAME_INTERVAL_MS - (Date.now() - started));
  session.timer = setTimeout(() => void captureLoop(port, session), wait);
}

function updateBadge() {
  const sharing = sessions.size > 0;
  try {
    browser.action.setBadgeText({ text: sharing ? "●" : "" });
    browser.action.setBadgeBackgroundColor({ color: "#e11d48" });
  } catch {
    /* badge is cosmetic */
  }
}

browser.runtime.onConnect.addListener((port) => {
  if (port.name !== "akshaya-tab-share") return;
  const senderUrl = port.sender && port.sender.url;
  const senderTabId = port.sender && port.sender.tab && port.sender.tab.id;
  if (!isAllowedToolUrl(senderUrl || "")) {
    port.disconnect();
    return;
  }

  port.onMessage.addListener(async (msg) => {
    if (!msg || msg.protocol !== PROTOCOL) return;
    const requestId = typeof msg.requestId === "string" ? msg.requestId : "";
    try {
      if (msg.type === "ping") {
        port.postMessage({
          protocol: PROTOCOL, type: "pong", requestId,
          version: browser.runtime.getManifest().version,
        });
      } else if (msg.type === "list-tabs") {
        const tabs = await listShareableTabs(senderTabId);
        port.postMessage({ protocol: PROTOCOL, type: "tabs", requestId, tabs });
      } else if (msg.type === "start-capture") {
        if (!Number.isInteger(msg.tabId) || msg.tabId < 0) {
          port.postMessage({
            protocol: PROTOCOL, type: "capture-error", requestId,
            error: "bad-tab",
          });
          return;
        }
        const tab = await browser.tabs.get(msg.tabId).catch(() => null);
        if (!tab || !isShareableTabUrl(tab.url || "")) {
          port.postMessage({
            protocol: PROTOCOL, type: "capture-error", requestId,
            error: "tab-not-shareable",
          });
          return;
        }
        stopSession(port, "restarted");
        const session = {
          tabId: msg.tabId, requestId, stopped: false, errors: 0, timer: null,
        };
        sessions.set(port, session);
        updateBadge();
        port.postMessage({
          protocol: PROTOCOL, type: "capture-started", requestId,
          tabId: msg.tabId,
        });
        void captureLoop(port, session);
      } else if (msg.type === "stop-capture") {
        stopSession(port, "staff-stopped");
      }
    } catch {
      try {
        port.postMessage({
          protocol: PROTOCOL, type: "capture-error", requestId,
          error: "extension-error",
        });
      } catch {
        /* ignore */
      }
    }
  });

  port.onDisconnect.addListener(() => stopSession(port, "tool-closed"));
});

/* Chosen tab closed -> stop at once, tell the tool. */
browser.tabs.onRemoved.addListener((tabId) => {
  for (const [port, session] of [...sessions.entries()]) {
    if (session.tabId === tabId) stopSession(port, "tab-closed");
  }
});

/* Popup: status + emergency stop. */
browser.runtime.onMessage.addListener(async (msg) => {
  if (!msg || msg.protocol !== PROTOCOL) return undefined;
  if (msg.type === "popup-status") {
    const active = [...sessions.values()][0];
    let title = "";
    if (active) {
      const tab = await browser.tabs.get(active.tabId).catch(() => null);
      title = tab ? (tab.title || "").slice(0, 80) : "";
    }
    return { sharing: Boolean(active), title };
  }
  if (msg.type === "popup-stop") {
    for (const port of [...sessions.keys()]) stopSession(port, "staff-stopped");
    return { sharing: false };
  }
  return undefined;
});
