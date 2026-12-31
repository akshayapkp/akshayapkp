(function () {
  "use strict";
  /* Custom forms for Affidavit & Form Writer.
     Two kinds, both admin-created and shared via
     /api/affidavit-form-templates (localStorage fallback):
       1. Text forms (original): title + declaration + field list,
          generated layout.
       2. Visual forms (2026-12-30): upload a form PDF/image, drag fill
          fields onto the page at exact positions (% of page), save ->
          appears in the form list; fill + print/PDF overlay exact.
          Each visual form can also generate a one-time Customer Form
          link (separate link per customer, 24h, single use — same
          model as the built-in Customer Forms).
     Builder opens from "Add new form" (admin) or directly:
       /affidavit-writer?role=admin&builder=1
     (Settings card links there; write APIs enforce admin server-side.) */
  var KEY = "akshaya_affidavit_custom_forms_v1";
  var params = new URLSearchParams(window.location.search);
  var isAdmin = (params.get("role") || "").toLowerCase() === "admin";
  var escapeHtml = function (value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  };
  var memoryForms = null; // server copy when localStorage quota is too small
  var readForms = function () {
    if (memoryForms) return memoryForms;
    try {
      var value = JSON.parse(localStorage.getItem(KEY) || "[]");
      return Array.isArray(value) ? value : [];
    } catch (_) { return []; }
  };
  var storeForms = function (forms) {
    memoryForms = forms;
    try { localStorage.setItem(KEY, JSON.stringify(forms)); return true; }
    catch (_) { return false; } // quota: in-memory copy still works this session
  };
  var customForms = readForms();
  window.AFF_DEFS = window.AFF_DEFS || [];
  var CUSTOM_CSS =
    ".custom-aff{font-family:'Noto Sans Malayalam','Noto Sans',Arial,sans-serif;font-size:0.92em;line-height:1.65;color:#111;text-align:left}" +
    ".custom-aff h2{text-align:center;font-size:17px;margin:0 0 8px;text-transform:uppercase}" +
    ".custom-aff .sub{text-align:center;font-size:12px;margin:0 0 18px}" +
    ".custom-aff .decl{white-space:pre-wrap;margin:12px 0 18px;text-align:justify}" +
    ".custom-aff .field{display:flex;gap:8px;align-items:baseline;margin:0 0 12px;min-height:25px}" +
    ".custom-aff .field .label{font-weight:600;flex:0 0 auto;max-width:45%}" +
    ".custom-aff .field .value{border-bottom:1px dotted #111;flex:1;min-height:22px;color:#0a1d52;font-weight:600;overflow-wrap:anywhere}" +
    ".custom-aff .field.block{display:block}.custom-aff .field.block .value{display:block;min-height:42px;margin-top:4px}" +
    ".custom-aff .section{font-weight:700;border-bottom:1px solid #777;margin:15px 0 8px;padding-bottom:3px}" +
    ".custom-aff .sign{display:flex;justify-content:space-between;gap:30px;margin-top:48px}.custom-aff .sign div{width:46%;border-top:1px solid #222;padding-top:6px;text-align:center;font-size:12px}";
  window.AFF_HTML_CSS = (window.AFF_HTML_CSS || "") + CUSTOM_CSS;
  var cfStyle = document.createElement("style");
  cfStyle.id = "affCustomCss";
  cfStyle.textContent = CUSTOM_CSS;
  document.head.appendChild(cfStyle);

  function sanitizeRichHtml(html) {
    var parsed = new DOMParser().parseFromString("<div>" + String(html || "") + "</div>", "text/html");
    var source = parsed.body.firstElementChild;
    var allowed = new Set(["P", "BR", "STRONG", "B", "EM", "I", "U", "S", "OL", "UL", "LI", "H1", "H2", "H3", "BLOCKQUOTE", "A", "SPAN"]);
    function clean(node) {
      var out = document.createDocumentFragment();
      Array.prototype.forEach.call(node.childNodes, function (child) {
        if (child.nodeType === 3) { out.appendChild(document.createTextNode(child.nodeValue || "")); return; }
        if (child.nodeType !== 1) return;
        var tag = child.tagName;
        if (tag === "OL") {
          var currentType = null, currentList = null;
          Array.prototype.forEach.call(child.children, function (item) {
            if (item.tagName !== "LI") return;
            var listType = item.getAttribute("data-list") === "bullet" ? "UL" : "OL";
            if (listType !== currentType) {
              currentType = listType;
              currentList = document.createElement(listType.toLowerCase());
              out.appendChild(currentList);
            }
            currentList.appendChild(clean(item));
          });
          return;
        }
        if (!allowed.has(tag)) { out.appendChild(clean(child)); return; }
        var el = document.createElement(tag.toLowerCase());
        var cls = child.getAttribute("class") || "";
        var safeClasses = cls.split(/\s+/).filter(function (name) {
          return /^ql-align-(center|right|justify)$/.test(name) || /^ql-indent-[1-8]$/.test(name);
        });
        if (safeClasses.length) el.setAttribute("class", safeClasses.join(" "));
        var style = child.getAttribute("style") || "";
        var align = /text-align\s*:\s*(center|right|justify)/i.exec(style);
        var color = /(?:^|;)\s*color\s*:\s*(#[0-9a-f]{3,8}|rgb\([0-9\s,%.]+\)|[a-z]{3,20})\s*(?:;|$)/i.exec(style);
        var bg = /(?:^|;)\s*background-color\s*:\s*(#[0-9a-f]{3,8}|rgb\([0-9\s,%.]+\)|[a-z]{3,20})\s*(?:;|$)/i.exec(style);
        var safeStyle = [];
        if (align) safeStyle.push("text-align:" + align[1].toLowerCase());
        if (color) safeStyle.push("color:" + color[1]);
        if (bg) safeStyle.push("background-color:" + bg[1]);
        if (safeStyle.length) el.setAttribute("style", safeStyle.join(";"));
        if (tag === "A") {
          var href = child.getAttribute("href") || "";
          try {
            var url = new URL(href, window.location.origin);
            if (["http:", "https:", "mailto:"].indexOf(url.protocol) !== -1) {
              el.setAttribute("href", url.href);
              el.setAttribute("target", "_blank");
              el.setAttribute("rel", "noopener noreferrer");
            }
          } catch (_) {}
        }
        el.appendChild(clean(child));
        out.appendChild(el);
      });
      return out;
    }
    var holder = document.createElement("div");
    holder.appendChild(clean(source));
    return holder.innerHTML;
  }

  function declarationHtml(value) {
    var raw = String(value || "");
    if (!raw) return "";
    if (!/<[a-z][\s\S]*>/i.test(raw)) return escapeHtml(raw).replace(/\n/g, "<br>");
    return sanitizeRichHtml(raw);
  }

  /* ---------- visual form overlay (mirror of lib/custom-form-builder.ts) ---------- */
  function displayValue(field, value) {
    if (!value) return "";
    if (field.type === "date" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
      var p = value.split("-"); return p[2] + "-" + p[1] + "-" + p[0];
    }
    if (field.type === "tick") return value === "yes" ? "✓" : "";
    return value;
  }
  function overlayPageHtml(visual, pageIndex, values, pageWidthPx) {
    var page = visual.pages[pageIndex];
    if (!page) return "";
    var fontScale = (pageWidthPx / 595.3) * (96 / 72);
    var boxes = visual.fields.filter(function (f) { return f.page === pageIndex; }).map(function (f) {
      var value = values[f.id] || "";
      var pos = "position:absolute;left:" + f.x + "%;top:" + f.y + "%;width:" + f.w + "%;height:" + f.h + "%;overflow:hidden;box-sizing:border-box;";
      if (f.type === "signature") {
        if (!value) return "";
        return '<div style="' + pos + '"><img src="' + value + '" alt="" style="width:100%;height:100%;object-fit:contain;object-position:' + f.align + ' bottom;display:block"></div>';
      }
      var text = displayValue(f, value);
      if (!String(text).trim()) return "";
      var multi = f.type === "textarea";
      return '<div style="' + pos +
        "font-family:'Noto Sans Malayalam','Noto Sans',Arial,sans-serif;font-size:" +
        (f.fontSize * fontScale).toFixed(2) + "px;line-height:1.3;font-weight:500;color:#0a1d52;text-align:" + f.align + ";" +
        (multi ? "white-space:pre-wrap;overflow-wrap:anywhere" : "white-space:nowrap") +
        '">' + escapeHtml(text) + "</div>";
    }).join("");
    return '<div style="position:relative;width:100%;height:100%;overflow:hidden;background:#fff">' +
      '<img src="' + page.img + '" alt="" draggable="false" style="position:absolute;inset:0;width:100%;height:100%;display:block">' +
      boxes + "</div>";
  }

  function visualOf(form) {
    if (form && form.visual && Array.isArray(form.visual.pages)) return form.visual;
    return null;
  }

  function makeVisualDefinition(form) {
    var visual = visualOf(form);
    var fillFields = visual.fields.filter(function (f) { return f.type !== "signature"; })
      .map(function (f) {
        var base = {
          id: f.id,
          label: f.labelMl + (f.labelEn ? " (" + f.labelEn + ")" : ""),
          ml: f.type === "text" || f.type === "textarea",
        };
        if (f.type === "textarea") { base.type = "textarea"; base.rows = 2; }
        else if (f.type === "date") { base.type = "date"; }
        else if (f.type === "number") { base.type = "text"; base.inputmode = "tel"; }
        else if (f.type === "tick") {
          base.type = "radio"; base.ml = false;
          base.options = [{ v: "yes", t: "അതെ ✓" }, { v: "", t: "അല്ല" }];
        } else base.type = "text";
        return base;
      });
    return {
      id: form.id,
      title: form.title,
      sub: form.sub || "Custom form — AKSHAYA POOKIPARAMB",
      pages: visual.pages.map(function (p) { return { html: true, w: p.w, h: p.h }; }),
      sections: [{ title: "വിവരങ്ങൾ നൽകുക / Enter details", fields: fillFields }],
      render: function (pageIndex, values) {
        var pg = visual.pages[pageIndex];
        return overlayPageHtml(visual, pageIndex, values, pg.w * 96 / 72);
      }
    };
  }

  function makeDefinition(form) {
    if (visualOf(form)) return makeVisualDefinition(form);
    var fields = (form.fields || []).map(function (field, index) {
      return {
        id: field.id || ("custom_field_" + index),
        label: field.label || ("Field " + (index + 1)),
        type: field.type || "text",
        ml: false,
        rows: field.type === "textarea" ? 2 : undefined,
        today: field.type === "date" && field.today === true
      };
    });
    return {
      id: form.id,
      title: form.title,
      sub: form.sub || "Custom form created by Akshaya PKP administrator",
      en: true,
      pages: [{ html: true, w: 595.3, h: 841.9 }],
      sections: [{ title: "Enter details", fields: fields }],
      render: function (_page, values) {
        var rows = fields.map(function (field) {
          var value = values[field.id] || "";
          if (field.type === "date" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
            var parts = value.split("-");
            value = parts[2] + "-" + parts[1] + "-" + parts[0];
          }
          var block = field.type === "textarea" ? " block" : "";
          return '<div class="field' + block + '"><span class="label">' +
            escapeHtml(field.label) + ':</span><span class="value">' +
            (value ? escapeHtml(value).replace(/\n/g, "<br>") : "&#8203;") +
            '</span></div>';
        }).join("");
        var declaration = declarationHtml(form.declaration || "");
        return '<div class="custom-aff"><h2>' + escapeHtml(form.title) + '</h2>' +
          (form.sub ? '<p class="sub">' + escapeHtml(form.sub) + '</p>' : "") +
          (declaration ? '<div class="decl">' + declaration + '</div>' : "") +
          rows +
          '<div class="sign"><div>Applicant / Declarant Signature</div><div>Place &amp; Date</div></div>' +
          '<p style="margin-top:18px;text-align:center;font-size:11px">Akshaya Center PKP</p></div>';
      }
    };
  }

  function registerForms(forms) {
    var defs = window.AFF_DEFS;
    for (var i = defs.length - 1; i >= 0; i--) {
      if (String(defs[i].id).indexOf("custom_") === 0) defs.splice(i, 1);
    }
    forms.forEach(function (form) {
      if (form && form.id && form.title && (visualOf(form) || Array.isArray(form.fields))) {
        defs.push(makeDefinition(form));
      }
    });
    var sel = document.getElementById("affSelect");
    if (sel && sel.options.length) {
      var current = sel.value;
      sel.innerHTML = defs.map(function (d) {
        return '<option value="' + escapeHtml(d.id) + '">' + escapeHtml(d.title) + "</option>";
      }).join("");
      if (defs.some(function (d) { return d.id === current; })) sel.value = current;
    }
  }

  // Shared templates sync; local fallback if the migration is not yet applied.
  if (window.fetch) {
    fetch("/api/affidavit-form-templates", { cache: "no-store", credentials: "same-origin" })
      .then(function (response) { return response.ok ? response.json() : null; })
      .then(function (payload) {
        if (!payload || !Array.isArray(payload.forms)) return;
        var remote = payload.forms;
        var local = readForms();
        if (!remote.length && local.length && isAdmin) {
          return Promise.all(local.map(function (form) {
            return fetch("/api/affidavit-form-templates", {
              method: "POST", credentials: "same-origin",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ form: form })
            }).then(function (response) { return response.ok; }).catch(function () { return false; });
          }));
        }
        if (JSON.stringify(remote) !== JSON.stringify(local)) {
          storeForms(remote);
          registerForms(remote);
        }
      }).catch(function () {});
  }
  registerForms(customForms);

  /* ================= Form Builder (Settings / direct URL only) =================
     No visible button in the editor (owner, 2026-12-30): the builder is
     reached from Settings via /affidavit-writer?role=admin&builder=1
     (?builder=1 also opens it; save/delete/link APIs enforce admin). */
  var PRESETS = [
    { key: "applicant_name", labelMl: "അപേക്ഷകന്റെ പേര്", labelEn: "Applicant Name", type: "text", w: 42, h: 4 },
    { key: "address", labelMl: "മേൽവിലാസം", labelEn: "Address", type: "textarea", w: 52, h: 9 },
    { key: "place", labelMl: "സ്ഥലം", labelEn: "Place", type: "text", w: 30, h: 4 },
    { key: "taluk", labelMl: "താലൂക്ക്", labelEn: "Taluk", type: "text", w: 30, h: 4 },
    { key: "village", labelMl: "വില്ലേജ്", labelEn: "Village", type: "text", w: 30, h: 4 },
    { key: "district", labelMl: "ജില്ല", labelEn: "District", type: "text", w: 30, h: 4 },
    { key: "date", labelMl: "തീയതി", labelEn: "Date", type: "date", w: 24, h: 4 },
    { key: "mobile", labelMl: "മൊബൈൽ നമ്പർ", labelEn: "Mobile", type: "number", w: 30, h: 4 },
    { key: "tick", labelMl: "അതെ / അല്ല (✓)", labelEn: "Tick (Yes/No)", type: "tick", w: 7, h: 3.4 },
    { key: "signature", labelMl: "ഒപ്പ്", labelEn: "Signature", type: "signature", w: 30, h: 8 },
    { key: "custom", labelMl: "പുതിയ Field", labelEn: "Custom Field", type: "text", w: 36, h: 4 }
  ];
  var TYPE_LABELS = {
    text: "Text", textarea: "Long text", date: "Date",
    number: "Number / Mobile", tick: "Tick ✓", signature: "Signature"
  };

  function loadPdfJs() {
    if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
    return new Promise(function (resolve, reject) {
      var s = document.createElement("script");
      s.src = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js";
      s.onload = function () {
        window.pdfjsLib.GlobalWorkerOptions.workerSrc =
          "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
        resolve(window.pdfjsLib);
      };
      s.onerror = function () { reject(new Error("PDF reader could not load. Check internet and try again.")); };
      document.head.appendChild(s);
    });
  }

  /* Canvas -> compressed JPEG data URL with a hard size target so the
     shared template record stays small enough for every centre PC. */
  function canvasToJpeg(canvas, maxChars) {
    var widths = [1654, 1400, 1150, 950];
    var qualities = [0.84, 0.76, 0.68, 0.6, 0.52];
    var best = null;
    for (var wi = 0; wi < widths.length; wi++) {
      var scale = Math.min(1, widths[wi] / canvas.width);
      var c = canvas;
      if (scale < 1) {
        c = document.createElement("canvas");
        c.width = Math.round(canvas.width * scale);
        c.height = Math.round(canvas.height * scale);
        var ctx = c.getContext("2d");
        ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height);
        ctx.drawImage(canvas, 0, 0, c.width, c.height);
      }
      for (var qi = 0; qi < qualities.length; qi++) {
        var url = c.toDataURL("image/jpeg", qualities[qi]);
        if (!best || url.length < best.length) best = url;
        if (url.length <= maxChars) return url;
      }
    }
    return best;
  }

  function imageFileToPage(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        var canvas = document.createElement("canvas");
        canvas.width = img.naturalWidth; canvas.height = img.naturalHeight;
        var ctx = canvas.getContext("2d");
        ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0);
        URL.revokeObjectURL(url);
        var w = 595.3;
        var h = Math.min(1200, Math.max(300, w * canvas.height / canvas.width));
        resolve({ img: canvasToJpeg(canvas, 620000), w: w, h: Math.round(h * 10) / 10 });
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error("Could not read that image.")); };
      img.src = url;
    });
  }

  function pdfFileToPages(file) {
    return file.arrayBuffer().then(function (buf) {
      return loadPdfJs().then(function (pdfjs) {
        return pdfjs.getDocument({ data: buf }).promise;
      });
    }).then(function (pdf) {
      if (pdf.numPages > 6) {
        throw new Error("This PDF has " + pdf.numPages + " pages. Maximum 6 pages. / പരമാവധി 6 പേജ് മാത്രം.");
      }
      var pages = [];
      var chain = Promise.resolve();
      var _loop = function (n) {
        chain = chain.then(function () {
          return pdf.getPage(n).then(function (page) {
            var base = page.getViewport({ scale: 1 });
            var scale = 1654 / base.width; // ~200 dpi at A4
            var viewport = page.getViewport({ scale: scale });
            var canvas = document.createElement("canvas");
            canvas.width = Math.round(viewport.width);
            canvas.height = Math.round(viewport.height);
            var ctx = canvas.getContext("2d");
            ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, canvas.width, canvas.height);
            return page.render({ canvasContext: ctx, viewport: viewport }).promise.then(function () {
              pages.push({
                img: canvasToJpeg(canvas, 620000),
                w: Math.round(base.width * 10) / 10,
                h: Math.round(base.height * 10) / 10
              });
            });
          });
        });
      };
      for (var n = 1; n <= pdf.numPages; n++) _loop(n);
      return chain.then(function () { return pages; });
    });
  }

  function openBuilder(editForm) {
    if (document.getElementById("customFormBuilder")) return;
    var state = {
      id: editForm ? editForm.id : null,
      mode: editForm && !visualOf(editForm) ? "text" : "visual",
      title: editForm ? editForm.title : "",
      sub: editForm ? (editForm.sub || "") : "",
      declaration: editForm ? (editForm.declaration || "") : "",
      textFields: editForm && !visualOf(editForm)
        ? (editForm.fields || []).map(function (f) { return { label: f.label, type: f.type }; })
        : [{ label: "Applicant name", type: "text" }, { label: "Address", type: "textarea" },
           { label: "Place", type: "text" }, { label: "Date", type: "date" }],
      pages: editForm && visualOf(editForm) ? JSON.parse(JSON.stringify(visualOf(editForm).pages)) : [],
      fields: editForm && visualOf(editForm) ? JSON.parse(JSON.stringify(visualOf(editForm).fields)) : [],
      page: 0, selected: null, zoom: 100, busy: false
    };

    var overlay = document.createElement("div");
    overlay.id = "customFormBuilder";
    overlay.style.cssText = "position:fixed;inset:0;z-index:99999;background:#0f172a;display:flex;flex-direction:column;font-family:Inter,'Noto Sans Malayalam',Arial,sans-serif;color:#172033";
    overlay.innerHTML =
      '<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;background:#fff;padding:12px 16px;box-shadow:0 4px 20px rgba(0,0,0,.2)">' +
        '<div style="margin-right:auto"><h2 style="margin:0;font-size:19px">Form Builder</h2>' +
        '<p style="margin:2px 0 0;color:#64748b;font-size:12.5px">Upload a form, drag fields to the exact place, save — it appears in the Affidavit form list. Customer link-ഉം ഉണ്ടാക്കാം.</p></div>' +
        '<button type="button" data-mode="visual" class="cf-mode" style="border:0;border-radius:10px;padding:9px 14px;font-weight:800;cursor:pointer">🖼 Visual form (upload)</button>' +
        '<button type="button" data-mode="text" class="cf-mode" style="border:0;border-radius:10px;padding:9px 14px;font-weight:800;cursor:pointer">✍ Text form</button>' +
        '<button id="cfSaveTop" type="button" style="border:0;background:#2563eb;color:#fff;border-radius:10px;padding:10px 18px;font-weight:800;cursor:pointer">Save form</button>' +
        '<button id="cfClose" type="button" style="border:0;background:#eef2f7;border-radius:10px;padding:9px 12px;cursor:pointer">✕ Close</button>' +
      '</div>' +
      '<div id="cfBody" style="flex:1;min-height:0;display:flex;overflow:hidden"></div>' +
      '<div id="cfMsg" style="display:none;background:#fff7ed;color:#9a3412;font-weight:700;font-size:13px;padding:9px 16px"></div>';
    document.body.appendChild(overlay);

    var body = overlay.querySelector("#cfBody");
    var msg = overlay.querySelector("#cfMsg");
    function showMsg(text, ok) {
      msg.style.display = text ? "block" : "none";
      msg.style.background = ok ? "#ecfdf5" : "#fff7ed";
      msg.style.color = ok ? "#065f46" : "#9a3412";
      msg.textContent = text || "";
    }
    function close() { overlay.remove(); document.removeEventListener("keydown", onKey); }
    overlay.querySelector("#cfClose").addEventListener("click", close);
    overlay.querySelectorAll(".cf-mode").forEach(function (btn) {
      btn.addEventListener("click", function () { state.mode = btn.getAttribute("data-mode"); render(); });
    });
    overlay.querySelector("#cfSaveTop").addEventListener("click", save);

    function onKey(e) {
      if (state.mode !== "visual" || !state.selected) return;
      var tag = (e.target && e.target.tagName) || "";
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      var f = state.fields.find(function (x) { return x.id === state.selected; });
      if (!f) return;
      var step = e.shiftKey ? 1 : 0.2;
      if (e.key === "ArrowLeft") f.x = Math.max(0, f.x - step);
      else if (e.key === "ArrowRight") f.x = Math.min(100 - f.w, f.x + step);
      else if (e.key === "ArrowUp") f.y = Math.max(0, f.y - step);
      else if (e.key === "ArrowDown") f.y = Math.min(100 - f.h, f.y + step);
      else if (e.key === "Delete" || e.key === "Backspace") { removeField(f.id); return; }
      else return;
      e.preventDefault();
      renderPreview();
    }
    document.addEventListener("keydown", onKey);

    function inputStyle() { return "width:100%;padding:10px;border:1px solid #cbd5e1;border-radius:9px;box-sizing:border-box;font:inherit"; }
    function labelHtml(text) { return '<label style="display:block;font-size:12px;font-weight:800;margin:12px 0 5px">' + text + "</label>"; }

    function savedListHtml() {
      var list = readForms();
      if (!list.length) return '<p style="font-size:12.5px;color:#64748b">No custom forms yet. / ഇതുവരെ custom form ഇല്ല.</p>';
      return list.map(function (f) {
        var visual = !!visualOf(f);
        return '<div style="border:1px solid #e2e8f0;border-radius:12px;padding:10px;margin:8px 0;background:#fff">' +
          '<div style="font-weight:800;font-size:13.5px">' + escapeHtml(f.title) + '</div>' +
          '<div style="font-size:11.5px;color:#64748b;margin:2px 0 8px">' +
            (visual ? "🖼 Visual form • " + visualOf(f).pages.length + " page(s) • " + visualOf(f).fields.length + " fields" : "✍ Text form") + "</div>" +
          '<div style="display:flex;gap:6px;flex-wrap:wrap">' +
          '<button type="button" data-edit="' + escapeHtml(f.id) + '" style="border:0;background:#eaf2ff;color:#1d4ed8;border-radius:8px;padding:7px 10px;font-weight:800;cursor:pointer">Edit</button>' +
          (visual ? '<button type="button" data-link="' + escapeHtml(f.id) + '" style="border:0;background:#059669;color:#fff;border-radius:8px;padding:7px 10px;font-weight:800;cursor:pointer">🔗 Customer Form Link</button>' : "") +
          '<button type="button" data-remove="' + escapeHtml(f.id) + '" style="border:0;background:#fff1f2;color:#be123c;border-radius:8px;padding:7px 10px;font-weight:800;cursor:pointer">Delete</button>' +
          "</div><div data-linkout=\"" + escapeHtml(f.id) + '"></div></div>';
      }).join("");
    }

    function wireSavedList(root) {
      root.querySelectorAll("[data-edit]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          var form = readForms().find(function (f) { return f.id === btn.getAttribute("data-edit"); });
          if (form) { close(); openBuilder(form); }
        });
      });
      root.querySelectorAll("[data-remove]").forEach(function (btn) {
        btn.addEventListener("click", async function () {
          if (!await confirmPopup("Delete this custom form?", { danger: true })) return;
          var deleteId = btn.getAttribute("data-remove");
          fetch("/api/affidavit-form-templates?id=" + encodeURIComponent(deleteId),
            { method: "DELETE", credentials: "same-origin" })
            .then(function (response) {
              if (!response.ok && response.status !== 503) throw new Error("Delete failed");
              var forms = readForms().filter(function (f) { return f.id !== deleteId; });
              storeForms(forms); registerForms(forms);
              showMsg("Form deleted.", true); render();
            }).catch(function () { showMsg("Could not delete this form from the shared database. Please check the connection."); });
        });
      });
      root.querySelectorAll("[data-link]").forEach(function (btn) {
        btn.addEventListener("click", function () { generateCustomerLink(btn.getAttribute("data-link"), btn); });
      });
    }

    /* One-time Customer Form link: separate link per customer, 24h,
       single use — after use/timeout generate a fresh one (owner rule). */
    function generateCustomerLink(formId, btn) {
      var form = readForms().find(function (f) { return f.id === formId; });
      if (!form || !visualOf(form)) return;
      var visual = visualOf(form);
      btn.disabled = true; btn.textContent = "Link ഉണ്ടാക്കുന്നു…";
      fetch("/api/customer-forms", {
        method: "POST", credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "generate", formType: "custom-form",
          customForm: { id: form.id, title: form.title, sub: form.sub || "", pages: visual.pages, fields: visual.fields }
        })
      }).then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
        .then(function (res) {
          btn.disabled = false; btn.textContent = "🔗 Customer Form Link";
          if (!res.ok) throw new Error(res.j.error || "Link generate ചെയ്യാനായില്ല.");
          var url = window.location.origin + res.j.path;
          var out = overlay.querySelector('[data-linkout="' + formId + '"]');
          var waText = "നമസ്കാരം, അക്ഷയ പൂക്കിപ്പറമ്പിൽ നിന്നാണ്. " + form.title +
            " ഫോം പൂരിപ്പിക്കാൻ ഈ ലിങ്ക് തുറക്കുക (ഒരിക്കൽ മാത്രം ഉപയോഗിക്കാം, 24 മണിക്കൂറിനുള്ളിൽ): " + url;
          if (out) {
            out.innerHTML =
              '<div style="margin-top:9px;background:#ecfdf5;border:1px solid #a7f3d0;border-radius:10px;padding:10px">' +
              '<div style="font-size:11px;font-weight:800;color:#065f46">ഒരിക്കൽ മാത്രം ഉപയോഗിക്കാവുന്ന link (24 മണിക്കൂർ) — അടുത്ത customer-ന് പുതിയ link generate ചെയ്യുക</div>' +
              '<div style="word-break:break-all;font-family:monospace;font-size:11.5px;margin:6px 0">' + escapeHtml(url) + "</div>" +
              '<div style="display:flex;gap:6px;flex-wrap:wrap">' +
              '<button type="button" data-copy style="border:0;background:#059669;color:#fff;border-radius:8px;padding:7px 11px;font-weight:800;cursor:pointer">Copy Link</button>' +
              '<a href="https://web.whatsapp.com/send?text=' + encodeURIComponent(waText) + '" target="_blank" rel="noopener noreferrer" style="background:#25D366;color:#fff;border-radius:8px;padding:7px 11px;font-weight:800;text-decoration:none">WhatsApp-ൽ അയക്കുക</a>' +
              "</div></div>";
            var copyBtn = out.querySelector("[data-copy]");
            copyBtn.addEventListener("click", function () {
              if (navigator.clipboard) navigator.clipboard.writeText(url).catch(function () {});
              copyBtn.textContent = "Copied ✓";
            });
          }
          showMsg("Customer link ready — one-time, 24 hours. / Link ready ആയി.", true);
        })
        .catch(function (err) {
          btn.disabled = false; btn.textContent = "🔗 Customer Form Link";
          showMsg(err.message || "Link generate ചെയ്യാനായില്ല.");
        });
    }

    /* ---------- visual builder ---------- */
    function addField(preset) {
      if (!state.pages.length) { showMsg("ആദ്യം form upload ചെയ്യുക. / Upload the form first."); return; }
      var n = state.fields.filter(function (f) { return f.page === state.page; }).length;
      var id = preset.key + "_" + Date.now().toString(36) + Math.floor(Math.random() * 999);
      var field = {
        id: id, labelMl: preset.labelMl, labelEn: preset.labelEn, type: preset.type,
        page: state.page,
        x: Math.min(92 - preset.w, 8 + (n % 5) * 4),
        y: Math.min(94 - preset.h, 10 + (n % 8) * 6),
        w: preset.w, h: preset.h, fontSize: 12, align: "left"
      };
      state.fields.push(field);
      state.selected = id;
      render();
    }
    function removeField(id) {
      state.fields = state.fields.filter(function (f) { return f.id !== id; });
      if (state.selected === id) state.selected = null;
      render();
    }
    function selectedField() {
      return state.fields.find(function (f) { return f.id === state.selected; }) || null;
    }

    function renderVisual() {
      var page = state.pages[state.page];
      var sel = selectedField();
      body.innerHTML =
        '<div style="width:340px;flex:0 0 340px;overflow-y:auto;background:#f8fafc;padding:16px;box-sizing:border-box">' +
          labelHtml("Form title / ഫോമിന്റെ പേര്") +
          '<input id="cfTitle" value="' + escapeHtml(state.title) + '" placeholder="e.g. Residence Certificate Form" style="' + inputStyle() + '">' +
          labelHtml("Subtitle (optional)") +
          '<input id="cfSub" value="' + escapeHtml(state.sub) + '" placeholder="Optional short description" style="' + inputStyle() + '">' +
          labelHtml("1) Upload form (PDF / JPG / PNG)") +
          '<input id="cfUpload" type="file" accept="application/pdf,image/jpeg,image/png" style="' + inputStyle() + '">' +
          '<p style="font-size:11.5px;color:#64748b;margin:6px 0 0">PDF-ന്റെ ഓരോ page-ഉം image ആയി save ചെയ്യും (max 6 pages). Form എല്ലാ centre computer-ലും കാണും.</p>' +
          (state.pages.length
            ? '<div style="display:flex;gap:6px;align-items:center;margin-top:10px;flex-wrap:wrap">' +
              state.pages.map(function (_p, i) {
                return '<button type="button" data-page="' + i + '" style="border:0;border-radius:8px;padding:7px 11px;font-weight:800;cursor:pointer;background:' +
                  (i === state.page ? "#2563eb;color:#fff" : "#e2e8f0;color:#334155") + '">Page ' + (i + 1) + "</button>";
              }).join("") +
              '<button type="button" id="cfRemovePage" style="border:0;background:#fff1f2;color:#be123c;border-radius:8px;padding:7px 10px;font-weight:800;cursor:pointer">Remove page</button></div>'
            : "") +
          labelHtml("2) Add fields — click, then drag on the form") +
          '<div style="display:flex;flex-wrap:wrap;gap:6px">' +
            PRESETS.map(function (p) {
              return '<button type="button" data-preset="' + p.key + '" style="border:1.5px solid #bfdbfe;background:#eff6ff;color:#1d4ed8;border-radius:999px;padding:7px 11px;font-weight:800;font-size:12.5px;cursor:pointer">＋ ' +
                escapeHtml(p.labelMl) + "</button>";
            }).join("") +
          "</div>" +
          '<div id="cfProps">' + (sel ? propsHtml(sel) : '<p style="font-size:12.5px;color:#64748b;margin-top:14px">Field click ചെയ്താൽ അതിന്റെ label, size, alignment ഇവിടെ മാറ്റാം. Drag = move, corner = resize, arrow keys = ചെറിയ നീക്കം.</p>') + "</div>" +
          '<div style="margin-top:20px;border-top:1px solid #e2e8f0;padding-top:12px"><b style="font-size:13.5px">Saved custom forms</b><div id="cfSaved">' +
            savedListHtml() + "</div></div>" +
        "</div>" +
        '<div style="flex:1;min-width:0;display:flex;flex-direction:column;background:#1e293b">' +
          '<div style="display:flex;gap:8px;align-items:center;padding:10px 14px;color:#e2e8f0;font-size:13px;font-weight:700;flex-wrap:wrap">' +
            "<span>" + (page ? "Page " + (state.page + 1) + " / " + state.pages.length + " — field drag ചെയ്ത് correct സ്ഥാനത്ത് വെക്കുക" : "Form upload ചെയ്യുക") + "</span>" +
            '<span style="margin-left:auto"></span>' +
            '<button type="button" id="cfZoomOut" style="border:0;background:#334155;color:#fff;border-radius:8px;padding:6px 11px;cursor:pointer;font-weight:800">−</button>' +
            "<span>" + state.zoom + "%</span>" +
            '<button type="button" id="cfZoomIn" style="border:0;background:#334155;color:#fff;border-radius:8px;padding:6px 11px;cursor:pointer;font-weight:800">＋</button>' +
          "</div>" +
          '<div id="cfStageWrap" style="flex:1;overflow:auto;padding:18px;box-sizing:border-box">' +
            '<div id="cfStage" style="margin:0 auto"></div>' +
          "</div>" +
        "</div>";

      body.querySelector("#cfTitle").addEventListener("input", function (e) { state.title = e.target.value; });
      body.querySelector("#cfSub").addEventListener("input", function (e) { state.sub = e.target.value; });
      body.querySelector("#cfUpload").addEventListener("change", function (e) {
        var file = e.target.files && e.target.files[0];
        if (file) handleUpload(file);
      });
      body.querySelectorAll("[data-page]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          state.page = Number(btn.getAttribute("data-page")); state.selected = null; render();
        });
      });
      var removePageBtn = body.querySelector("#cfRemovePage");
      if (removePageBtn) removePageBtn.addEventListener("click", function () {
        state.pages.splice(state.page, 1);
        state.fields = state.fields.filter(function (f) { return f.page !== state.page; })
          .map(function (f) { if (f.page > state.page) f.page -= 1; return f; });
        state.page = Math.max(0, state.page - 1); state.selected = null; render();
      });
      body.querySelectorAll("[data-preset]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          addField(PRESETS.find(function (p) { return p.key === btn.getAttribute("data-preset"); }));
        });
      });
      body.querySelector("#cfZoomIn").addEventListener("click", function () {
        state.zoom = Math.min(220, state.zoom + 20); render();
      });
      body.querySelector("#cfZoomOut").addEventListener("click", function () {
        state.zoom = Math.max(50, state.zoom - 20); render();
      });
      wireSavedList(body);
      wireProps();
      renderPreview();
    }

    function propsHtml(f) {
      return '<div style="margin-top:16px;border:1.5px solid #bfdbfe;background:#eff6ff;border-radius:14px;padding:12px">' +
        '<b style="font-size:13px">Selected field</b>' +
        labelHtml("Label (Malayalam)") +
        '<input id="cfLabelMl" value="' + escapeHtml(f.labelMl) + '" style="' + inputStyle() + '">' +
        labelHtml("Label (English)") +
        '<input id="cfLabelEn" value="' + escapeHtml(f.labelEn) + '" style="' + inputStyle() + '">' +
        labelHtml("Type") +
        '<select id="cfType" style="' + inputStyle() + '">' +
          Object.keys(TYPE_LABELS).map(function (t) {
            return '<option value="' + t + '"' + (f.type === t ? " selected" : "") + ">" + TYPE_LABELS[t] + "</option>";
          }).join("") +
        "</select>" +
        '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">' +
          "<div>" + labelHtml("Font size") +
          '<input id="cfFont" type="number" min="7" max="28" step="0.5" value="' + f.fontSize + '" style="' + inputStyle() + '"></div>' +
          "<div>" + labelHtml("Alignment") +
          '<div style="display:flex;gap:4px">' +
            ["left", "center", "right"].map(function (a) {
              return '<button type="button" data-align="' + a + '" style="flex:1;border:0;border-radius:8px;padding:9px 0;font-weight:800;cursor:pointer;background:' +
                (f.align === a ? "#2563eb;color:#fff" : "#e2e8f0;color:#334155") + '">' +
                (a === "left" ? "⇤" : a === "center" ? "⇔" : "⇥") + "</button>";
            }).join("") +
          "</div></div>" +
        "</div>" +
        '<div style="display:flex;gap:6px;margin-top:12px;flex-wrap:wrap">' +
          '<button type="button" id="cfDuplicate" style="border:0;background:#eaf2ff;color:#1d4ed8;border-radius:8px;padding:8px 11px;font-weight:800;cursor:pointer">Duplicate</button>' +
          '<button type="button" id="cfDeleteField" style="border:0;background:#fff1f2;color:#be123c;border-radius:8px;padding:8px 11px;font-weight:800;cursor:pointer">Delete field</button>' +
        "</div>" +
        '<p style="font-size:11px;color:#64748b;margin:9px 0 0">Position: ' +
          f.x.toFixed(1) + "%, " + f.y.toFixed(1) + "% • Size: " + f.w.toFixed(1) + "% × " + f.h.toFixed(1) +
          "% • Page " + (f.page + 1) + "</p>" +
      "</div>";
    }

    function wireProps() {
      var f = selectedField();
      if (!f) return;
      var bind = function (id, fn) {
        var el = body.querySelector(id);
        if (el) el.addEventListener("input", function (e) { fn(e.target.value); renderPreview(); });
      };
      bind("#cfLabelMl", function (v) { f.labelMl = v; });
      bind("#cfLabelEn", function (v) { f.labelEn = v; });
      bind("#cfFont", function (v) { f.fontSize = Math.min(28, Math.max(7, Number(v) || 12)); });
      var typeSel = body.querySelector("#cfType");
      if (typeSel) typeSel.addEventListener("change", function (e) { f.type = e.target.value; render(); });
      body.querySelectorAll("[data-align]").forEach(function (btn) {
        btn.addEventListener("click", function () { f.align = btn.getAttribute("data-align"); render(); });
      });
      var dup = body.querySelector("#cfDuplicate");
      if (dup) dup.addEventListener("click", function () {
        var copy = JSON.parse(JSON.stringify(f));
        copy.id = f.id.split("_")[0] + "_" + Date.now().toString(36) + Math.floor(Math.random() * 999);
        copy.x = Math.min(100 - copy.w, copy.x + 3);
        copy.y = Math.min(100 - copy.h, copy.y + 3);
        state.fields.push(copy); state.selected = copy.id; render();
      });
      var del = body.querySelector("#cfDeleteField");
      if (del) del.addEventListener("click", function () { removeField(f.id); });
    }

    function renderPreview() {
      var stage = body.querySelector("#cfStage");
      if (!stage) return;
      var page = state.pages[state.page];
      if (!page) {
        stage.innerHTML = '<div style="border:2.5px dashed #64748b;border-radius:18px;color:#cbd5e1;text-align:center;padding:70px 30px;font-weight:700">' +
          "📄 Form PDF / image upload ചെയ്യുക<br><span style=\"font-weight:500;font-size:13px\">Upload a form PDF or image to start placing fields</span></div>";
        stage.style.width = "min(720px,100%)";
        return;
      }
      var wrapWidth = Math.max(320, (body.querySelector("#cfStageWrap") || {}).clientWidth - 36 || 720);
      var widthPx = Math.round(Math.min(wrapWidth, 860) * state.zoom / 100);
      stage.style.width = widthPx + "px";
      var heightPx = Math.round(widthPx * page.h / page.w);
      var boxes = state.fields.filter(function (f) { return f.page === state.page; }).map(function (f) {
        var isSel = f.id === state.selected;
        return '<div data-field="' + escapeHtml(f.id) + '" title="' + escapeHtml(f.labelMl) + '" style="' +
          "position:absolute;left:" + f.x + "%;top:" + f.y + "%;width:" + f.w + "%;height:" + f.h + "%;" +
          "box-sizing:border-box;border:2px " + (isSel ? "solid #2563eb" : "dashed rgba(37,99,235,.75)") + ";" +
          "background:" + (isSel ? "rgba(37,99,235,.20)" : "rgba(37,99,235,.10)") + ";" +
          "border-radius:4px;cursor:move;touch-action:none;overflow:visible;z-index:" + (isSel ? 5 : 2) + '">' +
          '<span style="position:absolute;left:0;top:-19px;background:#2563eb;color:#fff;font-size:10.5px;font-weight:800;' +
          'padding:1.5px 7px;border-radius:999px;white-space:nowrap;pointer-events:none;max-width:220px;overflow:hidden;text-overflow:ellipsis">' +
          escapeHtml(f.labelMl) + "</span>" +
          '<span style="display:block;padding:1px 4px;font-size:' + Math.max(9, f.fontSize * widthPx / 595.3) +
          'px;color:#0a1d52;font-weight:600;white-space:nowrap;overflow:hidden;text-align:' + f.align + '">' +
          (f.type === "tick" ? "✓" : f.type === "signature" ? "✍" : escapeHtml(f.labelEn || f.labelMl)) + "</span>" +
          '<span data-resize="' + escapeHtml(f.id) + '" style="position:absolute;right:-8px;bottom:-8px;width:16px;height:16px;' +
          'background:#2563eb;border:2.5px solid #fff;border-radius:50%;cursor:nwse-resize;touch-action:none"></span>' +
          "</div>";
      }).join("");
      stage.innerHTML =
        '<div id="cfPage" style="position:relative;width:100%;height:' + heightPx + 'px;background:#fff;' +
        'box-shadow:0 14px 44px rgba(0,0,0,.45);overflow:hidden">' +
        '<img src="' + page.img + '" alt="" draggable="false" style="position:absolute;inset:0;width:100%;height:100%;display:block;user-select:none">' +
        boxes + "</div>";
      wireDrag(stage.querySelector("#cfPage"));
    }

    function wireDrag(pageEl) {
      if (!pageEl) return;
      pageEl.addEventListener("pointerdown", function (e) {
        var resizeEl = e.target.closest("[data-resize]");
        var fieldEl = e.target.closest("[data-field]");
        if (!fieldEl) { state.selected = null; render(); return; }
        var f = state.fields.find(function (x) { return x.id === fieldEl.getAttribute("data-field"); });
        if (!f) return;
        var wasSelected = state.selected === f.id;
        state.selected = f.id;
        if (!wasSelected) render();
        var rect = pageEl.getBoundingClientRect();
        var startX = e.clientX, startY = e.clientY;
        var orig = { x: f.x, y: f.y, w: f.w, h: f.h };
        var mode = resizeEl ? "resize" : "move";
        e.preventDefault();
        function move(ev) {
          var dx = (ev.clientX - startX) / rect.width * 100;
          var dy = (ev.clientY - startY) / rect.height * 100;
          if (mode === "move") {
            f.x = Math.min(100 - f.w, Math.max(0, orig.x + dx));
            f.y = Math.min(100 - f.h, Math.max(0, orig.y + dy));
          } else {
            f.w = Math.min(100 - f.x, Math.max(2, orig.w + dx));
            f.h = Math.min(100 - f.y, Math.max(1.2, orig.h + dy));
          }
          renderPreview();
        }
        function up() {
          document.removeEventListener("pointermove", move);
          document.removeEventListener("pointerup", up);
          render(); // refresh properties panel position readout
        }
        document.addEventListener("pointermove", move);
        document.addEventListener("pointerup", up);
      });
    }

    function handleUpload(file) {
      if (state.busy) return;
      state.busy = true;
      showMsg("Form വായിക്കുന്നു… / Reading form…", true);
      var isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
      var work = isPdf ? pdfFileToPages(file) : imageFileToPage(file).then(function (p) { return [p]; });
      work.then(function (pages) {
        var total = pages.reduce(function (sum, p) { return sum + p.img.length; }, 0);
        if (total > 3600000) {
          throw new Error("Form pages together are too large to save. Use fewer pages or a smaller scan. / ഫോം പേജുകൾ ആകെ വളരെ വലുതാണ്.");
        }
        state.pages = pages;
        state.page = 0;
        state.fields = state.fields.filter(function (f) { return f.page < pages.length; });
        state.busy = false;
        showMsg(pages.length + " page(s) ready — ഇനി fields ചേർത്ത് drag ചെയ്ത് വെക്കുക.", true);
        render();
      }).catch(function (err) {
        state.busy = false;
        showMsg(err.message || "Could not read that file.");
      });
    }

    /* ---------- text form builder (original mode, kept) ---------- */
    function renderText() {
      body.innerHTML =
        '<div style="flex:1;overflow-y:auto;background:#f8fafc;padding:18px;box-sizing:border-box">' +
        '<div style="width:min(760px,100%);margin:0 auto;background:#fff;border-radius:18px;padding:22px;box-shadow:0 10px 34px rgba(15,23,42,.12)">' +
          '<h3 style="margin:0;font-size:17px">Text form</h3>' +
          '<p style="margin:5px 0 6px;color:#64748b;font-size:13px">Title + declaration + fields — layout is generated automatically. Uploaded-form design വേണമെങ്കിൽ Visual form ഉപയോഗിക്കുക.</p>' +
          labelHtml("Form title") +
          '<input id="cfTitle" value="' + escapeHtml(state.title) + '" placeholder="e.g. Residence Certificate Affidavit" style="' + inputStyle() + '">' +
          labelHtml("Subtitle / description") +
          '<input id="cfSub" value="' + escapeHtml(state.sub) + '" placeholder="Optional short description" style="' + inputStyle() + '">' +
          labelHtml("Declaration / instructions (optional)") +
          '<div id="cfDeclarationEditor" style="width:100%;border:1px solid #cbd5e1;border-radius:9px;overflow:hidden;background:#fff"></div>' +
          '<div style="display:flex;justify-content:space-between;align-items:center;margin:18px 0 8px"><b style="font-size:14px">Form fields</b>' +
          '<button id="cfAddField" type="button" style="border:0;border-radius:9px;padding:8px 12px;background:#eaf2ff;color:#1d4ed8;font-weight:700;cursor:pointer">＋ Add field</button></div>' +
          '<div id="cfFields"></div>' +
          '<div style="margin-top:18px;border-top:1px solid #e2e8f0;padding-top:14px"><b style="font-size:13.5px">Saved custom forms</b><div id="cfSaved">' +
            savedListHtml() + "</div></div>" +
          '<p style="font-size:11px;color:#64748b;margin:14px 0 0">Do not enter Aadhaar numbers or sensitive customer details into the template builder.</p>' +
        "</div></div>";

      body.querySelector("#cfTitle").addEventListener("input", function (e) { state.title = e.target.value; });
      body.querySelector("#cfSub").addEventListener("input", function (e) { state.sub = e.target.value; });

      var editorHost = body.querySelector("#cfDeclarationEditor");
      if (window.Quill) {
        var quill = new window.Quill(editorHost, {
          theme: "snow",
          placeholder: "Type the declaration text that should appear on the printed form…",
          modules: { toolbar: [
            [{ header: [1, 2, 3, false] }],
            ["bold", "italic", "underline", "strike"],
            [{ list: "ordered" }, { list: "bullet" }],
            [{ align: [] }], ["link"], ["clean"]
          ] }
        });
        if (state.declaration) quill.root.innerHTML = declarationHtml(state.declaration);
        quill.on("text-change", function () {
          state.declaration = quill.getText().trim() ? sanitizeRichHtml(quill.root.innerHTML) : "";
        });
      } else {
        var ta = document.createElement("textarea");
        ta.rows = 5; ta.value = state.declaration.replace(/<[^>]+>/g, "");
        ta.placeholder = "Type the declaration text that should appear on the printed form";
        ta.style.cssText = "width:100%;padding:11px;border:0;resize:vertical;font:inherit;box-sizing:border-box";
        ta.addEventListener("input", function () {
          state.declaration = escapeHtml(ta.value.trim()).replace(/\n/g, "<br>");
        });
        editorHost.appendChild(ta);
      }

      var fieldRoot = body.querySelector("#cfFields");
      function drawFields() {
        fieldRoot.innerHTML = "";
        state.textFields.forEach(function (field, index) {
          var row = document.createElement("div");
          row.style.cssText = "display:grid;grid-template-columns:minmax(0,1fr) 150px 38px;gap:8px;margin:8px 0";
          row.innerHTML = '<input placeholder="Field label" value="' + escapeHtml(field.label) + '" style="min-width:0;padding:10px;border:1px solid #cbd5e1;border-radius:8px">' +
            '<select style="padding:9px;border:1px solid #cbd5e1;border-radius:8px">' +
            '<option value="text">Text</option><option value="textarea">Long text</option><option value="date">Date</option></select>' +
            '<button type="button" title="Remove field" style="border:0;background:#fee2e2;color:#b91c1c;border-radius:8px;cursor:pointer">✕</button>';
          row.querySelector("select").value = field.type || "text";
          row.querySelector("input").addEventListener("input", function (e) { state.textFields[index].label = e.target.value; });
          row.querySelector("select").addEventListener("change", function (e) { state.textFields[index].type = e.target.value; });
          row.querySelector("button").addEventListener("click", function () {
            state.textFields.splice(index, 1); drawFields();
          });
          fieldRoot.appendChild(row);
        });
      }
      drawFields();
      body.querySelector("#cfAddField").addEventListener("click", function () {
        state.textFields.push({ label: "", type: "text" }); drawFields();
      });
      wireSavedList(body);
    }

    function render() {
      overlay.querySelectorAll(".cf-mode").forEach(function (btn) {
        var active = btn.getAttribute("data-mode") === state.mode;
        btn.style.background = active ? "#2563eb" : "#eef2f7";
        btn.style.color = active ? "#fff" : "#334155";
      });
      if (state.mode === "visual") renderVisual(); else renderText();
    }

    function save() {
      var title = String(state.title || "").trim();
      if (!title) { showMsg("Please enter a form title. / ഫോമിന്റെ പേര് നൽകുക."); return; }
      var form;
      if (state.mode === "visual") {
        if (!state.pages.length) { showMsg("ആദ്യം form upload ചെയ്യുക. / Upload the form first."); return; }
        if (!state.fields.length) { showMsg("കുറഞ്ഞത് ഒരു field എങ്കിലും ചേർക്കുക. / Add at least one field."); return; }
        form = {
          id: state.id || "custom_" + Date.now(),
          title: title, sub: String(state.sub || "").trim(),
          visual: { pages: state.pages, fields: state.fields },
          pages: state.pages, fields: state.fields
        };
      } else {
        var fields = state.textFields
          .map(function (f, i) { return { id: "f_" + i, label: String(f.label || "").trim(), type: f.type }; })
          .filter(function (f) { return f.label; });
        if (!fields.length) { showMsg("Add at least one field."); return; }
        form = {
          id: state.id || "custom_" + Date.now(),
          title: title, sub: String(state.sub || "").trim(),
          declaration: state.declaration || "", fields: fields
        };
      }
      var saveBtn = overlay.querySelector("#cfSaveTop");
      saveBtn.disabled = true; saveBtn.textContent = "Saving…";
      fetch("/api/affidavit-form-templates", {
        method: "POST", credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ form: form })
      }).then(function (response) {
        return response.json().catch(function () { return {}; }).then(function (payload) {
          if (!response.ok) {
            if (response.status === 503) {
              var forms = readForms().filter(function (f) { return f.id !== form.id; });
              forms.push(form);
              storeForms(forms); registerForms(forms);
              showMsg("The shared form database is not ready. This form was saved in this browser only. Apply the Supabase migration to share it with staff.", true);
              state.id = form.id; render();
              return;
            }
            throw new Error(payload.error || "Could not save the form.");
          }
          var next = readForms().filter(function (f) { return f.id !== form.id; });
          next.push(form);
          storeForms(next); registerForms(next);
          state.id = form.id;
          showMsg("Form saved — Affidavit form list-ൽ വന്നു. Customer link വേണമെങ്കിൽ Saved list-ൽ നിന്ന് generate ചെയ്യാം.", true);
          render();
        });
      }).catch(function (err) {
        showMsg(err.message || "Could not save the form.");
      }).finally(function () {
        saveBtn.disabled = false; saveBtn.textContent = "Save form";
      });
    }

    render();
  }

  document.addEventListener("DOMContentLoaded", function () {
    /* No "Add new form" button in the editor (owner: it spoils the live
       design). Builder lives in Settings, opening this page with
       ?role=admin&builder=1 — auto-open here. Saved custom forms still
       appear in the form list for filling/printing. */
    var btn = document.getElementById("customFormBtn");
    if (btn) btn.remove();
    if (params.get("builder") === "1") openBuilder();
  });
})();
