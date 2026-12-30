/*
 * AppPopup (vanilla) — in-site replacement for native alert()/confirm()/prompt()
 * in the static tools under public/ (affidavit-writer, application-writer),
 * matching lib/components/AppPopup.tsx used by the Next.js app.
 *
 *   showPopup("Saved.", "success")                 -> Promise<void>
 *   confirmPopup("Delete?", { danger: true })      -> Promise<boolean>
 *   promptPopup("Template name:", "default")        -> Promise<string|null>
 *
 * Types: "success" | "error" | "warning" | "info". Every message gets an OK
 * button. Confirm resolves true only on the confirm button; Cancel, Esc and
 * backdrop click resolve false/null. Popups queue one at a time. Dark mode
 * follows the site's saved theme (localStorage "theme") / system preference.
 */
(function () {
  "use strict";
  if (window.showPopup && window.confirmPopup && window.promptPopup) return;

  var TYPES = {
    success: { title: "Success", color: "#059669", soft: "#d1fae5", grad: "linear-gradient(90deg,#10b981,#0d9488)",
      icon: '<path d="M22 11.1V12a10 10 0 1 1-5.9-9.1"/><path d="m9 11 3 3L22 4"/>' },
    error: { title: "Something went wrong", color: "#e11d48", soft: "#ffe4e6", grad: "linear-gradient(90deg,#f43f5e,#dc2626)",
      icon: '<circle cx="12" cy="12" r="10"/><path d="m15 9-6 6M9 9l6 6"/>' },
    warning: { title: "Please check", color: "#d97706", soft: "#fef3c7", grad: "linear-gradient(90deg,#f59e0b,#ea580c)",
      icon: '<path d="m21.7 18.4-8-14A2 2 0 0 0 12 3.4a2 2 0 0 0-1.7 1l-8 14A2 2 0 0 0 4 21.5h16a2 2 0 0 0 1.7-3.1Z"/><path d="M12 9v4M12 17h.01"/>' },
    info: { title: "Information", color: "#0284c7", soft: "#e0f2fe", grad: "linear-gradient(90deg,#0ea5e9,#4f46e5)",
      icon: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>' },
  };
  var HELP_ICON = '<circle cx="12" cy="12" r="10"/><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3M12 17h.01"/>';
  var TRASH_ICON = '<path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>';

  var CSS =
    "@keyframes appPopupFade{from{opacity:0}to{opacity:1}}" +
    "@keyframes appPopupIn{0%{opacity:0;transform:translateY(26px) scale(.92)}60%{opacity:1;transform:translateY(-4px) scale(1.015)}100%{opacity:1;transform:none}}" +
    "@keyframes appPopupOut{from{opacity:1}to{opacity:0;transform:translateY(14px) scale(.95)}}" +
    "@keyframes appPopupIcon{0%{transform:scale(.4) rotate(-14deg);opacity:0}60%{transform:scale(1.18) rotate(4deg);opacity:1}100%{transform:none;opacity:1}}" +
    "@keyframes appPopupRing{0%{transform:scale(.75);opacity:.55}100%{transform:scale(1.65);opacity:0}}" +
    ".app-popup-layer{position:fixed;inset:0;z-index:99999;display:flex;align-items:center;justify-content:center;padding:16px;font-family:inherit}" +
    ".app-popup-backdrop{position:absolute;inset:0;background:rgba(2,6,23,.55);backdrop-filter:blur(3px);animation:appPopupFade .22s ease-out both;border:0;cursor:default}" +
    ".app-popup-card{position:relative;width:100%;max-width:400px;overflow:hidden;border-radius:26px;background:#fff;color:#0f172a;box-shadow:0 28px 70px -18px rgba(2,6,23,.55);animation:appPopupIn .38s cubic-bezier(.2,.9,.25,1.2) both}" +
    ".app-popup-card.leaving{animation:appPopupOut .16s ease-in both}" +
    ".app-popup-bar{height:6px}" +
    ".app-popup-body{padding:24px 26px;text-align:center}" +
    ".app-popup-iconwrap{position:relative;width:64px;height:64px;margin:0 auto 16px}" +
    ".app-popup-ring{position:absolute;inset:0;border-radius:9999px;animation:appPopupRing .8s ease-out .1s both}" +
    ".app-popup-icon{position:relative;width:64px;height:64px;border-radius:9999px;display:flex;align-items:center;justify-content:center;animation:appPopupIcon .45s cubic-bezier(.2,.9,.3,1.4) .06s both}" +
    ".app-popup-title{font-size:18px;font-weight:800;margin:0}" +
    ".app-popup-msg{margin:8px 0 0;font-size:15px;line-height:1.6;color:#475569;white-space:pre-line;word-break:break-word;max-height:45vh;overflow-y:auto}" +
    ".app-popup-input{width:100%;box-sizing:border-box;margin-top:16px;padding:12px 14px;font-size:15px;border:1.5px solid #cbd5e1;border-radius:14px;outline:none}" +
    ".app-popup-input:focus{border-color:#3b82f6;box-shadow:0 0 0 4px rgba(59,130,246,.18)}" +
    ".app-popup-actions{display:flex;gap:12px;margin-top:24px}" +
    ".app-popup-btn{flex:1;padding:12px 20px;font-size:15px;border-radius:16px;cursor:pointer;transition:transform .08s}" +
    ".app-popup-btn:active{transform:scale(.98)}"+
    ".app-popup-btn:focus{outline:none}.app-popup-btn:focus-visible{box-shadow:0 0 0 4px rgba(59,130,246,.35)}" +
    ".app-popup-ok{border:0;color:#fff;font-weight:800;box-shadow:0 10px 22px -8px rgba(2,6,23,.45)}" +
    ".app-popup-cancel{border:1px solid #e2e8f0;background:#f8fafc;color:#334155;font-weight:700}" +
    ".app-popup-dark .app-popup-card{background:#0f172a;color:#f8fafc}" +
    ".app-popup-dark .app-popup-msg{color:#cbd5e1}" +
    ".app-popup-dark .app-popup-cancel{background:rgba(255,255,255,.06);border-color:rgba(255,255,255,.12);color:#e2e8f0}" +
    ".app-popup-dark .app-popup-input{background:#1e293b;border-color:#334155;color:#f8fafc}" +
    "@media (prefers-reduced-motion:reduce){.app-popup-backdrop,.app-popup-card,.app-popup-card.leaving,.app-popup-icon,.app-popup-ring{animation:none!important}}" +
    "@media print{.app-popup-layer{display:none!important}}";

  var queue = [];
  var showing = false;

  function isDark() {
    try {
      var saved = localStorage.getItem("theme");
      if (saved === "dark") return true;
      if (saved === "light") return false;
    } catch (e) { /* ignore */ }
    return window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
  }

  function enqueue(req) {
    return new Promise(function (resolve) {
      req.resolve = resolve;
      queue.push(req);
      next();
    });
  }

  function next() {
    if (showing || !queue.length) return;
    showing = true;
    render(queue.shift());
  }

  function render(req) {
    if (!document.getElementById("app-popup-css")) {
      var style = document.createElement("style");
      style.id = "app-popup-css";
      style.textContent = CSS;
      document.head.appendChild(style);
    }
    var previouslyFocused = document.activeElement;
    var type = TYPES[req.type] || TYPES.info;
    var danger = req.kind === "confirm" && req.danger;
    var icon = req.kind === "confirm" ? (danger ? TRASH_ICON : HELP_ICON)
      : req.kind === "prompt" ? HELP_ICON : type.icon;
    var color = danger ? TYPES.error.color : type.color;
    var soft = danger ? TYPES.error.soft : type.soft;
    var grad = danger ? TYPES.error.grad
      : req.kind === "confirm" ? "linear-gradient(90deg,#3b82f6,#4f46e5)" : type.grad;
    var title = req.kind === "confirm" ? "Are you sure?"
      : req.kind === "prompt" ? "Please enter" : type.title;

    var layer = document.createElement("div");
    layer.className = "app-popup-layer" + (isDark() ? " app-popup-dark" : "");
    layer.innerHTML =
      '<button type="button" class="app-popup-backdrop" aria-label="Close popup" tabindex="-1"></button>' +
      '<div class="app-popup-card" role="' + (req.kind === "alert" ? "dialog" : "alertdialog") + '" aria-modal="true" aria-label="' + title + '">' +
        '<div class="app-popup-bar" style="background:' + grad + '"></div>' +
        '<div class="app-popup-body">' +
          '<div class="app-popup-iconwrap"><span class="app-popup-ring" style="background:' + soft + '"></span>' +
          '<span class="app-popup-icon" style="background:' + soft + ';color:' + color + '">' +
            '<svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + icon + "</svg>" +
          "</span></div>" +
          '<h2 class="app-popup-title"></h2>' +
          '<p class="app-popup-msg"></p>' +
          (req.kind === "prompt" ? '<input class="app-popup-input" type="text" />' : "") +
          '<div class="app-popup-actions">' +
            (req.kind !== "alert" ? '<button type="button" class="app-popup-btn app-popup-cancel"></button>' : "") +
            '<button type="button" class="app-popup-btn app-popup-ok" style="background:' + grad + '"></button>' +
          "</div>" +
        "</div>" +
      "</div>";
    layer.querySelector(".app-popup-title").textContent = title;
    layer.querySelector(".app-popup-msg").textContent = req.message;
    var okBtn = layer.querySelector(".app-popup-ok");
    var cancelBtn = layer.querySelector(".app-popup-cancel");
    var input = layer.querySelector(".app-popup-input");
    okBtn.textContent = req.confirmLabel || "OK";
    if (cancelBtn) cancelBtn.textContent = req.cancelLabel || "Cancel";
    if (input) input.value = req.defaultValue || "";
    document.body.appendChild(layer);

    var done = false;
    function close(value) {
      if (done) return;
      done = true;
      document.removeEventListener("keydown", onKey, true);
      layer.querySelector(".app-popup-card").classList.add("leaving");
      setTimeout(function () {
        layer.remove();
        showing = false;
        req.resolve(value);
        if (previouslyFocused && document.contains(previouslyFocused) && previouslyFocused.focus) {
          previouslyFocused.focus({ preventScroll: true });
        }
        next();
      }, 150);
    }
    function onKey(event) {
      if (event.key === "Escape") { event.preventDefault(); close(req.kind === "prompt" ? null : false); }
      else if (event.key === "Enter" && input && document.activeElement === input) {
        event.preventDefault(); close(input.value);
      } else if (event.key === "Tab") {
        var buttons = [cancelBtn, okBtn].filter(Boolean);
        if (input) buttons = [input].concat(buttons);
        var index = buttons.indexOf(document.activeElement);
        event.preventDefault();
        buttons[(index + (event.shiftKey ? -1 : 1) + buttons.length) % buttons.length].focus();
      }
    }
    document.addEventListener("keydown", onKey, true);
    layer.querySelector(".app-popup-backdrop").addEventListener("click", function () {
      close(req.kind === "prompt" ? null : false);
    });
    okBtn.addEventListener("click", function () {
      close(req.kind === "prompt" ? input.value : true);
    });
    if (cancelBtn) cancelBtn.addEventListener("click", function () {
      close(req.kind === "prompt" ? null : false);
    });
    (input || (danger && cancelBtn) || okBtn).focus({ preventScroll: true });
    if (input) input.select();
  }

  window.showPopup = function (message, type) {
    return enqueue({ kind: "alert", type: type || "info", message: String(message == null ? "" : message) })
      .then(function () { return undefined; });
  };
  window.confirmPopup = function (message, options) {
    options = options || {};
    return enqueue({
      kind: "confirm", type: "warning", danger: !!options.danger,
      message: String(message == null ? "" : message),
      confirmLabel: options.confirmLabel, cancelLabel: options.cancelLabel,
    });
  };
  window.promptPopup = function (message, defaultValue) {
    return enqueue({
      kind: "prompt", type: "info",
      message: String(message == null ? "" : message),
      defaultValue: defaultValue == null ? "" : String(defaultValue),
    });
  };
})();
