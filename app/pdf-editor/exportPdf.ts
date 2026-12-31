/* Builds the edited PDF entirely in the browser with pdf-lib.
   Nothing is uploaded anywhere. Coordinates in EditItem are top-left
   origin PDF points; pdf-lib uses bottom-left, so we flip Y here. */
import {
  PDFDocument,
  StandardFonts,
  rgb,
  degrees,
  PDFName,
  PDFString,
  PDFArray,
  PDFCheckBox,
  PDFDropdown,
  PDFTextField,
  type PDFFont,
  type PDFPage,
} from "pdf-lib";
import "regenerator-runtime/runtime";
import fontkit from "@pdf-lib/fontkit";
import { EditItem, EditorPage, ExistingField, hasMalayalam, hexToRgb } from "./types";

export interface ExportInput {
  originalBytes: ArrayBuffer;
  pages: EditorPage[];
  edits: EditItem[];
  formValues: Record<string, string>;
  existingFields: ExistingField[];
  malayalamFontBytes?: ArrayBuffer | null;
  malayalamBoldBytes?: ArrayBuffer | null;
  compress?: boolean;
}

const col = (hex?: string) => {
  const { r, g, b } = hexToRgb(hex || "#000000");
  return rgb(r, g, b);
};

export async function buildEditedPdf(input: ExportInput): Promise<Uint8Array> {
  const doc = await PDFDocument.load(input.originalBytes, { ignoreEncryption: true });
  doc.registerFontkit(fontkit);

  const std: Record<string, PDFFont> = {};
  const getStd = async (name: string) => {
    if (!std[name]) std[name] = await doc.embedFont(StandardFonts[name as keyof typeof StandardFonts]);
    return std[name];
  };
  let mlFont: PDFFont | null = null;
  let mlBold: PDFFont | null = null;
  if (input.malayalamFontBytes) {
    try { mlFont = await doc.embedFont(input.malayalamFontBytes, { subset: true }); } catch { mlFont = null; }
  }
  if (input.malayalamBoldBytes) {
    try { mlBold = await doc.embedFont(input.malayalamBoldBytes, { subset: true }); } catch { mlBold = null; }
  }

  const latinFontFor = async (e: EditItem): Promise<PDFFont> => {
    const fam = e.fontFamily || "Helvetica";
    if (fam === "Times") return getStd(e.bold ? "TimesRomanBold" : e.italic ? "TimesRomanItalic" : "TimesRoman");
    if (fam === "Courier") return getStd(e.bold ? "CourierBold" : e.italic ? "CourierOblique" : "Courier");
    return getStd(e.bold ? "HelveticaBold" : e.italic ? "HelveticaOblique" : "Helvetica");
  };
  const malayalamFontFor = (e: EditItem): PDFFont | null =>
    e.bold && mlBold ? mlBold : mlFont;

  /* Split a line into Malayalam / non-Malayalam runs. The bundled
     Noto Sans Malayalam Bold has NO Latin glyphs, so mixed text drawn
     in one font came out as boxes for the English part (verified
     2026-12-30). Latin runs use the chosen standard font instead;
     digits/punctuation/spaces stay with the surrounding run. */
  const splitRuns = (line: string): { text: string; malayalam: boolean }[] => {
    const runs: { text: string; malayalam: boolean }[] = [];
    for (const ch of line) {
      const ml = /[\u0D00-\u0D7F]/.test(ch);
      const neutral = /[\s\d.,:;!?()\[\]{}\/\-–—'"@#%&*+=<>|]/.test(ch);
      const last = runs[runs.length - 1];
      if (last && (neutral || last.malayalam === ml)) last.text += ch;
      else runs.push({ text: ch, malayalam: ml });
    }
    return runs;
  };

  // Map editor pages to pdf-lib page objects (creating blank pages).
  const originalPages = doc.getPages();
  const pageObj = new Map<string, PDFPage>();
  for (const p of input.pages) {
    if (p.srcIndex !== null && originalPages[p.srcIndex]) {
      pageObj.set(p.id, originalPages[p.srcIndex]);
    } else {
      pageObj.set(p.id, doc.addPage([p.width, p.height]));
    }
  }

  // Fill existing form fields.
  try {
    const form = doc.getForm();
    for (const f of input.existingFields) {
      const v = input.formValues[f.name];
      if (v === undefined || v === f.value) continue;
      try {
        const field = form.getField(f.name);
        if (field instanceof PDFTextField) field.setText(v);
        else if (field instanceof PDFCheckBox) { if (v === "true") field.check(); else field.uncheck(); }
        else if (field instanceof PDFDropdown) field.select(v);
      } catch { /* field may not be fillable; skip honestly */ }
    }
    if (mlFont) { try { form.updateFieldAppearances(mlFont); } catch { /* keep defaults */ } }
  } catch { /* no form in this PDF */ }

  // Draw edits.
  for (const e of input.edits) {
    const page = pageObj.get(e.pageId);
    const meta = input.pages.find((p) => p.id === e.pageId);
    if (!page || !meta) continue;
    const H = meta.height;
    const yb = H - e.y - e.h; // bottom-left y of the box
    const c = col(e.color);

    switch (e.type) {
      case "whiteout":
        page.drawRectangle({ x: e.x, y: yb, width: e.w, height: e.h, color: col(e.coverColor || "#ffffff") });
        break;
      case "highlight":
        page.drawRectangle({ x: e.x, y: yb, width: e.w, height: e.h, color: col(e.color || "#fde047"), opacity: 0.4 });
        break;
      case "underline":
        page.drawLine({ start: { x: e.x, y: yb + 1 }, end: { x: e.x + e.w, y: yb + 1 }, thickness: 1.2, color: c });
        break;
      case "strikeout":
        page.drawLine({ start: { x: e.x, y: H - e.y - e.h / 2 }, end: { x: e.x + e.w, y: H - e.y - e.h / 2 }, thickness: 1.2, color: c });
        break;
      case "text":
      case "note": {
        const size = e.fontSize || 14;
        if (e.cover || e.type === "note") {
          /* Pad the cover: the original glyphs' ascenders/descenders
             poked out above/below a box sized to the text item. */
          const padY = Math.max(2, size * 0.38);
          page.drawRectangle({
            x: e.x - 2, y: yb - padY, width: Math.max(e.w, 4) + 4, height: e.h + padY * 2,
            color: col(e.type === "note" ? "#fef9c3" : e.coverColor || "#ffffff"),
          });
        }
        const latin = await latinFontFor(e);
        const ml = malayalamFontFor(e);
        const fontOf = (run: { malayalam: boolean }) =>
          run.malayalam && ml ? ml : latin;
        const lineWidth = (line: string) =>
          splitRuns(line).reduce((sum, run) => {
            try { return sum + fontOf(run).widthOfTextAtSize(run.text, size); }
            catch { return sum + run.text.length * size * 0.55; }
          }, 0);
        /* Wrap to the edit box width like the preview does, instead of
           running off the page edge. Cover edits keep the original
           line (box widened in the editor when text grows). */
        const maxW = Math.max(e.w, 40);
        const wrapped: string[] = [];
        for (const raw of String(e.text || "").split("\n")) {
          if (!raw || lineWidth(raw) <= maxW || e.cover) { wrapped.push(raw); continue; }
          let cur = "";
          for (const word of raw.split(/(\s+)/)) {
            if (cur && lineWidth(cur + word) > maxW) { wrapped.push(cur.trimEnd()); cur = word.trimStart(); }
            else cur += word;
          }
          if (cur) wrapped.push(cur);
        }
        wrapped.forEach((line, i) => {
          if (!line) return;
          let cx = e.x;
          const baseline = H - e.y - size - i * size * 1.25 + size * 0.18;
          for (const run of splitRuns(line)) {
            if (!run.text) continue;
            const font = fontOf(run);
            try {
              page.drawText(run.text, { x: cx, y: baseline, size, font, color: c });
              cx += font.widthOfTextAtSize(run.text, size);
            } catch {
              /* Standard fonts cannot encode Malayalam; if the Noto
                 font failed to load the caller reports it instead of
                 silently dropping text — rethrow for Malayalam runs. */
              if (run.malayalam) throw new Error("Malayalam font could not be loaded — check the connection and try again.");
              cx += run.text.length * size * 0.55;
            }
          }
        });
        break;
      }
      case "image": {
        if (!e.imageData) break;
        const bytes = Uint8Array.from(atob(e.imageData.split(",")[1] || ""), (ch) => ch.charCodeAt(0));
        const img = e.imageData.startsWith("data:image/png")
          ? await doc.embedPng(bytes) : await doc.embedJpg(bytes);
        page.drawImage(img, { x: e.x, y: yb, width: e.w, height: e.h });
        break;
      }
      case "shape": {
        const sw = e.strokeWidth || 2;
        if (e.shape === "rect") {
          page.drawRectangle({ x: e.x, y: yb, width: e.w, height: e.h, borderColor: c, borderWidth: sw, color: e.fill ? c : undefined, opacity: e.fill ? 0.85 : 1 });
        } else if (e.shape === "ellipse") {
          page.drawEllipse({ x: e.x + e.w / 2, y: yb + e.h / 2, xScale: e.w / 2, yScale: e.h / 2, borderColor: c, borderWidth: sw, color: e.fill ? c : undefined, opacity: e.fill ? 0.85 : 1 });
        } else if (e.shape === "line" || e.shape === "arrow") {
          const start = { x: e.x, y: H - e.y };
          const end = { x: e.x + e.w, y: H - e.y - e.h };
          page.drawLine({ start, end, thickness: sw, color: c });
          if (e.shape === "arrow") {
            const ang = Math.atan2(end.y - start.y, end.x - start.x);
            for (const da of [2.7, -2.7]) {
              page.drawLine({ start: end, end: { x: end.x + 11 * Math.cos(ang + da), y: end.y + 11 * Math.sin(ang + da) }, thickness: sw, color: c });
            }
          }
        } else if (e.shape === "check") {
          page.drawLine({ start: { x: e.x, y: yb + e.h * 0.45 }, end: { x: e.x + e.w * 0.38, y: yb }, thickness: sw + 0.6, color: c });
          page.drawLine({ start: { x: e.x + e.w * 0.38, y: yb }, end: { x: e.x + e.w, y: yb + e.h }, thickness: sw + 0.6, color: c });
        } else if (e.shape === "cross") {
          page.drawLine({ start: { x: e.x, y: yb }, end: { x: e.x + e.w, y: yb + e.h }, thickness: sw + 0.6, color: c });
          page.drawLine({ start: { x: e.x, y: yb + e.h }, end: { x: e.x + e.w, y: yb }, thickness: sw + 0.6, color: c });
        }
        break;
      }
      case "draw": {
        const pts = e.points || [];
        for (let i = 1; i < pts.length; i++) {
          page.drawLine({
            start: { x: pts[i - 1].x, y: H - pts[i - 1].y },
            end: { x: pts[i].x, y: H - pts[i].y },
            thickness: e.strokeWidth || 2, color: c,
          });
        }
        break;
      }
      case "link": {
        if (!e.url) break;
        try {
          const annot = doc.context.obj({
            Type: "Annot", Subtype: "Link",
            Rect: [e.x, yb, e.x + e.w, yb + e.h],
            Border: [0, 0, 0],
            A: { Type: "Action", S: "URI", URI: PDFString.of(e.url) },
          });
          const ref = doc.context.register(annot);
          const existing = page.node.lookup(PDFName.of("Annots"));
          if (existing instanceof PDFArray) existing.push(ref);
          else page.node.set(PDFName.of("Annots"), doc.context.obj([ref]));
        } catch { /* link annotation unsupported for this page */ }
        break;
      }
      case "field": {
        try {
          const form = doc.getForm();
          const name = (e.fieldName || "field").replace(/[^\w.-]+/g, "_") + "_" + e.id.slice(0, 4);
          const opts = { x: e.x, y: yb, width: Math.max(e.w, 30), height: Math.max(e.h, 14) };
          if (e.fieldKind === "checkbox") {
            form.createCheckBox(name).addToPage(page, opts);
          } else if (e.fieldKind === "dropdown") {
            const dd = form.createDropdown(name);
            dd.addOptions((e.fieldOptions || "Option 1,Option 2").split(",").map((s) => s.trim()).filter(Boolean));
            dd.addToPage(page, opts);
          } else {
            const tf = form.createTextField(name);
            if (e.text) tf.setText(e.text);
            tf.addToPage(page, opts);
          }
        } catch { /* duplicate/invalid field name */ }
        break;
      }
    }
  }

  // Extra rotation (our extra beyond the reference tool).
  for (const p of input.pages) {
    if (!p.rotate) continue;
    const page = pageObj.get(p.id);
    if (page) page.setRotation(degrees(((page.getRotation().angle + p.rotate) % 360 + 360) % 360));
  }

  // Reorder / delete: rebuild page order in place so form fields survive.
  const wanted = input.pages.map((p) => pageObj.get(p.id)!).filter(Boolean);
  while (doc.getPageCount() > 0) doc.removePage(0);
  wanted.forEach((page, i) => doc.insertPage(i, page));

  return doc.save({ useObjectStreams: !!input.compress });
}
