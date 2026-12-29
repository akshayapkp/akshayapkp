"use client";

/* Document-list output for Portal Websites — the exact print (A4) and
   WhatsApp clipboard-image facility of the retired Service Document
   Generator, extracted unchanged (Irfan's requirement: same design,
   same settings). Change the design here only. */

import type { RefObject } from "react";
import { Check, FileText } from "lucide-react";
import { toPng } from "html-to-image";
import type { ServiceDocument } from "./serviceDocumentCatalog";

export type DocumentDraft = {
  id: string;
  service: { name: string; ml: string } | null;
  documents: ServiceDocument[];
};

export const DOCUMENT_CENTER = {
  name: "Akshaya e Centre",
  place: "POOKIPARAMB",
  address: "POOKIPARAMB, MALAPPURAM",
  whatsapp: "9037296582",
  phone: "9447906582",
};

export function escHtml(value: string) {
  return value.replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" } as Record<
        string,
        string
      >)[c] || c
  );
}

/* Copy the hidden share card as a PNG image to the clipboard so staff
   can paste it straight into WhatsApp. No preview is shown (Irfan,
   2026-12-29): click -> copied -> small green tick. The capture node
   stays invisible (opacity 0) while html-to-image renders it; the
   clone gets opacity 1 via the style option, so the PNG is unchanged.
   Returns true when the image reached the clipboard. */
export async function copyDocumentImage(
  node: HTMLDivElement | null,
  drafts: DocumentDraft[],
  toastMsg: (s: string) => void
): Promise<boolean> {
  if (!node || !drafts.some((d) => d.service)) return false;
  const original = {
    position: node.style.position,
    left: node.style.left,
    top: node.style.top,
    zIndex: node.style.zIndex,
    opacity: node.style.opacity,
  };
  try {
    // Keep the capture node inside the viewport while html-to-image measures it.
    // Off-screen fixed elements can produce a blank PNG. Opacity 0 keeps
    // it from flashing on screen as a preview.
    node.style.position = "absolute";
    node.style.left = "0px";
    node.style.top = "0px";
    node.style.zIndex = "-1";
    node.style.opacity = "0";
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    const images = Array.from(node.querySelectorAll("img"));
    await Promise.all(
      images.map((img) =>
        img.complete
          ? img.decode().catch(() => {})
          : new Promise<void>((resolve) => {
              img.addEventListener("load", () => resolve(), { once: true });
              img.addEventListener("error", () => resolve(), { once: true });
            })
      )
    );
    await document.fonts?.ready;
    const dataUrl = await toPng(node, {
      pixelRatio: 2,
      backgroundColor: "#eef5fc",
      cacheBust: true,
      width: node.scrollWidth,
      height: node.scrollHeight,
      style: { opacity: "1" },
    });
    const blob = await fetch(dataUrl).then((res) => res.blob());
    if (!navigator.clipboard?.write || !window.ClipboardItem)
      throw new Error("Image clipboard is not supported in this browser");
    await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
    toastMsg("Image copied to clipboard");
    return true;
  } catch (error) {
    console.error("Document image copy failed", error);
    toastMsg("Image copy failed — allow clipboard permission and try again");
    return false;
  } finally {
    node.style.position = original.position;
    node.style.left = original.left;
    node.style.top = original.top;
    node.style.zIndex = original.zIndex;
    node.style.opacity = original.opacity;
  }
}

/* A4 print window — exact design from the retired Service Document Generator. */
export function printDocumentList(
  drafts: DocumentDraft[],
  language: "en" | "ml",
  note: string,
  toastMsg: (s: string) => void
) {
  const ds = (s: { name: string; ml: string }) => (language === "ml" ? s.ml : s.name);
  const dd = (d: ServiceDocument) => (language === "ml" ? d.ml : d.en);
  const list = drafts.filter((d) => d.service && d.documents.length);
  if (!list.length) return;
  const now = new Date(),
    date = now.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }),
    time = now.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", hour12: true });
  let rows = "";
  list.forEach((d) =>
    d.documents.forEach((doc, i) => {
      rows +=
        "<tr>" +
        (i === 0
          ? '<td class="service" rowspan="' + d.documents.length + '">' + escHtml(ds(d.service!)) + "</td>"
          : "") +
        '<td class="num">' + (i + 1) + "</td><td>" + escHtml(dd(doc)) + '</td><td class="check">✓</td></tr>';
    })
  );
  const noteHtml = note.trim() ? '<div class="note"><b>Note:</b> ' + escHtml(note.trim()) + "</div>" : "";
  const css = `@page{size:A4 portrait;margin:0}*{box-sizing:border-box}body{margin:0;background:#fff;color:#142d5d;font-family:Arial,'Noto Sans Malayalam','Nirmala UI',sans-serif}.page{width:210mm;min-height:297mm;padding:15mm 16mm 12mm;background:#fff}.head{display:grid;grid-template-columns:72px 1fr;gap:12px;align-items:center;border-bottom:2px solid #1693e6;padding-bottom:7px}.logo{width:68px;height:68px;object-fit:contain}.brand{text-align:center}.brand h1{margin:0;color:#087ab8;font-size:18px;font-weight:800}.brand h2{margin:2px 0 0;color:#102e61;font-size:13px}.brand p{margin:3px 0;color:#555;font-size:9px}.contact{font-size:9px;font-weight:800}.title{text-align:center;margin:6px 0;font-size:12px;letter-spacing:3px;font-weight:900}table{width:100%;border-collapse:collapse;table-layout:fixed;font-size:9.5px}th,td{border:1px solid #555;padding:5px 7px;vertical-align:middle}th{background:#e7f2fa;text-align:left}th.service{width:31%}th.num{width:6%;text-align:center}th.doc{width:56%}th.check{width:7%;text-align:center}td.service{background:#f4f9fd;font-weight:800;line-height:1.25}td.num{text-align:center}td.check{text-align:center;color:#138b72;font-size:14px;font-weight:900}.note{margin-top:7px;border:1px solid #cbd5e1;padding:5px;font-size:8.5px;color:#334155}.foot{text-align:right;margin-top:7px;color:#666;font-size:8px}`;
  const html =
    '<!doctype html><html><head><meta charset="utf-8"><title>Document List</title><style>' +
    css +
    '</style></head><body><div class="page"><div class="head"><img class="logo" src="/akshaya-logo.png"><div class="brand"><h1>' +
    DOCUMENT_CENTER.name +
    "</h1><h2>" +
    DOCUMENT_CENTER.place +
    "</h2><p>" +
    DOCUMENT_CENTER.address +
    '</p><div class="contact">◉ ' +
    DOCUMENT_CENTER.whatsapp +
    " &nbsp; | &nbsp; ☎ " +
    DOCUMENT_CENTER.phone +
    '</div></div></div><div class="title">DOCUMENTS REQUIRED</div><table><thead><tr><th class="service">Service</th><th class="num">#</th><th class="doc">Document</th><th class="check">✓</th></tr></thead><tbody>' +
    rows +
    "</tbody></table>" +
    noteHtml +
    '<div class="foot">' +
    date +
    " · " +
    time +
    "</div></div></body></html>";
  const w = window.open("", "_blank");
  if (!w) {
    toastMsg("Allow pop-ups to print");
    return;
  }
  w.document.open();
  w.document.write(html);
  w.document.close();
  w.focus();
  window.setTimeout(() => w.print(), 450);
}

/* Hidden WhatsApp share card (never shown as a preview) — exact design
   from the retired Service Document Generator. Pass its ref to
   copyDocumentImage(). */
export function DocumentShareCard({
  drafts,
  language,
  cardRef,
}: {
  drafts: DocumentDraft[];
  language: "en" | "ml";
  cardRef: RefObject<HTMLDivElement | null>;
}) {
  const ds = (s: { name: string; ml: string }) => (language === "ml" ? s.ml : s.name);
  const dd = (d: ServiceDocument) => (language === "ml" ? d.ml : d.en);
  const shareList = drafts.filter((d) => d.service && d.documents.length);
  const shareNow = new Date();
  const shareDate = shareNow.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
  const shareTime = shareNow.toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
  return (
    <div
      ref={cardRef}
      aria-hidden="true"
      className="pointer-events-none absolute left-[-10000px] top-0 w-[900px] overflow-hidden bg-[#eef5fc] text-[#142d5d]"
    >
      <div
        style={{
          background: "linear-gradient(135deg,#0f4da8,#1689e8)",
          borderRadius: "0 0 42px 42px",
          padding: "30px 34px 32px",
          color: "#fff",
        }}
      >
        <div className="flex items-center gap-6">
          <div className="h-[112px] w-[112px] shrink-0 overflow-hidden rounded-[28px] bg-white p-2">
            <img src="/akshaya-logo.png" alt="" className="h-full w-full object-contain" />
          </div>
          <div className="min-w-0 flex-1 text-center">
            <div className="text-[42px] font-extrabold leading-tight">Akshaya e Centre</div>
            <div className="mt-2 text-[28px] font-extrabold">POOKIPARAMB</div>
            <div className="mt-4 text-[19px] font-bold">
              ◉ 9037296582&nbsp;&nbsp;&nbsp; | &nbsp;&nbsp;&nbsp;☎ 9447906582
            </div>
            <div className="mt-3 text-[18px]">POOKIPARAMB, MALAPPURAM</div>
          </div>
          <div className="w-[112px] shrink-0"></div>
        </div>
      </div>
      <div className="px-9 py-9">
        {shareList.map((d) => (
          <div key={d.id} className="mb-8 overflow-hidden rounded-[28px] bg-white p-7 shadow-sm">
            <div className="flex items-center gap-7 rounded-[24px] bg-[#dceefe] p-7">
              <div className="flex h-[124px] w-[124px] shrink-0 items-center justify-center rounded-[28px] bg-[#c3e0fb] text-[#168fe2]">
                <FileText size={70} strokeWidth={2.2} />
              </div>
              <div className="min-w-0">
                <div className="text-[22px] font-extrabold tracking-[0.28em] text-[#4c73ae]">SERVICE</div>
                <div className="mt-3 text-[31px] font-extrabold leading-tight text-[#102652]">
                  {ds(d.service!)}
                </div>
              </div>
            </div>
            <div className="mt-7 flex items-center gap-4 text-[25px] font-extrabold tracking-[0.25em] text-[#173a78]">
              <FileText size={34} fill="#173a78" strokeWidth={1.5} />
              DOCUMENTS REQUIRED
            </div>
            <div className="mt-4">
              {d.documents.map((doc, j) => (
                <div
                  key={j}
                  className="flex items-center gap-5 border-l-[6px] border-[#168fe2] py-5 pl-6"
                >
                  <div className="flex h-[62px] w-[62px] shrink-0 items-center justify-center rounded-full bg-[#168fe2] text-[26px] font-extrabold text-white">
                    {j + 1}
                  </div>
                  <div className="flex h-[62px] w-[74px] shrink-0 items-center justify-center rounded-[16px] bg-[#dceefe] text-[#168fe2]">
                    <FileText size={36} />
                  </div>
                  <div className="min-w-0 flex-1 text-[24px] font-extrabold text-[#182b56]">
                    {dd(doc)}
                  </div>
                  <div className="flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-[9px] border-[4px] border-[#168fe2] text-[#168fe2]">
                    <Check size={30} strokeWidth={3.5} />
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
        <div className="flex items-center justify-between rounded-[28px] bg-[#dceefe] px-8 py-6">
          <div className="flex items-center gap-5">
            <div className="text-[#173f83]">
              <span className="text-[42px]">▦</span>
            </div>
            <div>
              <div className="text-[18px] text-[#31588d]">Generated on</div>
              <div className="text-[24px] font-extrabold text-[#173f83]">
                {shareDate} • {shareTime}
              </div>
            </div>
          </div>
          <div className="h-16 w-px bg-[#a9c9eb]"></div>
          <div className="text-right text-[17px] font-extrabold leading-relaxed tracking-[0.08em] text-[#184b96]">
            KEEP YOUR DOCUMENTS
            <br />
            READY FOR FASTER SERVICE
          </div>
        </div>
      </div>
    </div>
  );
}
