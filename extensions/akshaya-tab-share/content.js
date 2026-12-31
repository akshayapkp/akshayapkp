/* AKSHAYA Tab Share — content script bridge.
 * Runs ONLY on /customer-screen-share on AKSHAYA origins (see
 * manifest matches). Relays validated window.postMessage requests
 * from the tool page to the extension background over a port, and
 * extension events back to the page. The customer /share-view page
 * never gets this script, so it cannot trigger capture. */
"use strict";

(() => {
  const PROTOCOL = 1;
  const PAGE_SOURCE = "akshaya-tab-share-page";
  const EXT_SOURCE = "akshaya-tab-share-extension";
  const REQUEST_TYPES = new Set([
    "ping", "list-tabs", "start-capture", "stop-capture",
  ]);

  if (!location.pathname.startsWith("/customer-screen-share")) return;

  let port = null;
  function ensurePort() {
    if (port) return port;
    port = browser.runtime.connect({ name: "akshaya-tab-share" });
    port.onMessage.addListener((msg) => {
      if (!msg || msg.protocol !== PROTOCOL) return;
      window.postMessage(
        { ...msg, source: EXT_SOURCE },
        window.location.origin
      );
    });
    port.onDisconnect.addListener(() => {
      port = null;
    });
    return port;
  }

  window.addEventListener("message", (event) => {
    // Same window, same origin, our protocol, known request types only.
    if (event.source !== window) return;
    if (event.origin !== window.location.origin) return;
    const msg = event.data;
    if (!msg || typeof msg !== "object") return;
    if (msg.source !== PAGE_SOURCE || msg.protocol !== PROTOCOL) return;
    if (!REQUEST_TYPES.has(msg.type)) return;
    if (typeof msg.requestId !== "string") return;
    if (
      msg.type === "start-capture" &&
      (!Number.isInteger(msg.tabId) || msg.tabId < 0)
    ) {
      return;
    }
    try {
      ensurePort().postMessage({
        protocol: PROTOCOL,
        type: msg.type,
        requestId: msg.requestId,
        tabId: msg.tabId,
      });
    } catch {
      port = null;
    }
  });

  // Announce presence so the tool can show the one-tab option.
  window.postMessage(
    {
      source: EXT_SOURCE,
      protocol: PROTOCOL,
      type: "pong",
      requestId: "announce",
    },
    window.location.origin
  );
})();
