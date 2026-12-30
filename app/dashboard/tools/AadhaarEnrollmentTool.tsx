"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  BadgeCheck,
  Download,
  FileText,
  ImagePlus,
  Loader2,
  MapPin,
  Printer,
  RotateCcw,
  Trash2,
} from "lucide-react";
import RectCropDialog from "../components/RectCropDialog";

const TEMPLATE_URL = "/aadhaar-template.pdf";

/**
 * Filled-letter size measured from AkshayaHub's generated PDF
 * (2026-12-28 dummy): Helvetica-Bold 12pt — glyph widths D=8.66pt,
 * E=8.0pt, digit=6.67pt, cap height 11.1pt. The template fields ship
 * with an auto-size DA ("/Helv 0 Tf", escaped as \\057Helv) which
 * pdf-lib cannot parse, so it auto-fitted 16-19pt — too big/bold.
 * Normalising the DA to 12pt before updateFieldAppearances makes our
 * letters match AkshayaHub's exactly, one character centred per box.
 */
const FILLED_FONT_SIZE = 12;

/**
 * Aadhaar Enrollment Certificate form-filling tool.
 *
 * Rebuild of the old "Aadhaar Gazette" iframe wrapper: staff type the
 * details in a guided form (like AkshayaHub Form Filling) and the values
 * are filled into the SAME official UIDAI certificate PDF
 * (public/aadhaar-template.pdf, editable AcroForm) programmatically with
 * pdf-lib, so the exact official layout/boxes are preserved. The filled
 * form is flattened and the template's Print/Reset/link button
 * annotations are removed from the output.
 *
 * Date, Resident/New-vs-Update ticks, certifier details/checklist/
 * signature-stamp and the individual signature box stay blank for hand
 * completion, exactly as on AkshayaHub.
 *
 * Rendered as a standalone FULL PAGE at /aadhaar-enrollment (no
 * dashboard sidebar, no popup/modal), like /pdf-editor.
 */

// Photo box measured on the template (PDF points, A4 595.276 x 841.89).
const PHOTO_BOX = { x: 456.6, y: 327.1, width: 101.8, height: 129.9 };

type FieldKey =
  | "aadhaar"
  | "fullName1"
  | "fullName2"
  | "house"
  | "street"
  | "landmark"
  | "area"
  | "pin"
  | "postOffice"
  | "district"
  | "state1"
  | "state2"
  | "village";

interface FieldDef {
  key: FieldKey;
  /** AcroForm field name in aadhaar-template.pdf */
  pdfField: string;
  label: string;
  malayalam: string;
  /** Printed box count on the certificate — hard limit, shown in the UI. */
  max: number;
  required?: boolean;
  digitsOnly?: boolean;
  placeholder?: string;
  half?: boolean;
}

const FIELDS: FieldDef[] = [
  { key: "aadhaar", pdfField: "Aadhaar Number", label: "Aadhaar Number", malayalam: "ആധാർ നമ്പർ (update-ന് മാത്രം)", max: 12, digitsOnly: true, placeholder: "12 digits — update only" },
  { key: "fullName1", pdfField: "Full Name", label: "Full Name — Line 1", malayalam: "പൂർണ്ണ പേര്", max: 23, required: true },
  { key: "fullName2", pdfField: "Full Name 2", label: "Full Name — Line 2", malayalam: "പേര് തുടർച്ച (ആവശ്യമെങ്കിൽ)", max: 23 },
  { key: "house", pdfField: "House No Bldg Apt", label: "House No. / Bldg / Apt", malayalam: "വീട്ടു നമ്പർ / കെട്ടിടം", max: 23 },
  { key: "street", pdfField: "Street Road Lane", label: "Street / Road / Lane", malayalam: "തെരുവ് / റോഡ്", max: 23 },
  { key: "landmark", pdfField: "Landmark", label: "Landmark", malayalam: "അടയാള സ്ഥലം", max: 23 },
  { key: "area", pdfField: "Area Locality Sector", label: "Area / Locality / Sector", malayalam: "പ്രദേശം", max: 23 },
  { key: "pin", pdfField: "Pincode", label: "PIN Code", malayalam: "പിൻ കോഡ്", max: 6, required: true, digitsOnly: true, placeholder: "e.g. 676503", half: true },
  { key: "postOffice", pdfField: "Post Office", label: "Post Office", malayalam: "പോസ്റ്റ് ഓഫീസ്", max: 17, required: true, half: true },
  { key: "district", pdfField: "District", label: "District", malayalam: "ജില്ല", max: 17, required: true, half: true },
  { key: "state1", pdfField: "State", label: "State — Line 1", malayalam: "സംസ്ഥാനം", max: 17, required: true, half: true },
  { key: "state2", pdfField: "State2", label: "State — Line 2", malayalam: "സംസ്ഥാനം തുടർച്ച", max: 7, half: true },
  { key: "village", pdfField: "Village Town City", label: "Village / Town / City", malayalam: "ഗ്രാമം / പട്ടണം / നഗരം", max: 23, required: true },
];

const emptyValues = (): Record<FieldKey, string> =>
  Object.fromEntries(FIELDS.map((f) => [f.key, ""])) as Record<FieldKey, string>;

interface PinOffice {
  name: string;
  district: string;
  state: string;
}
interface PinResult {
  postOffices: PinOffice[];
  district: string;
  state: string;
  source: string;
}
const toOffices = (raw: any[], district = "", state = ""): PinOffice[] =>
  raw
    .map((o: any) =>
      typeof o === "string"
        ? { name: o, district, state }
        : { name: String(o.name || ""), district: String(o.district || district), state: String(o.state || state) }
    )
    .filter((o) => o.name);

/**
 * PIN -> post office lookup. Primary: India Post pincode API
 * (api.postalpincode.in). Fallback: zippopotam.us. Both are public,
 * key-less and called from the browser; if both fail (offline), the
 * caller falls back to manual Post Office typing. Only the PIN code
 * itself is sent — no customer details.
 */
async function lookupPin(pin: string): Promise<PinResult | null> {
  // Same-site proxy first (reliable from the centre PC), then direct APIs.
  try {
    const res = await fetch(`/api/pincode?pin=${pin}`, {
      signal: AbortSignal.timeout(12000),
    });
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data?.postOffices) && data.postOffices.length > 0) {
        return {
          postOffices: toOffices(data.postOffices, String(data.district || ""), String(data.state || "")),
          district: String(data.district || ""),
          state: String(data.state || ""),
          source: String(data.source || "PIN directory"),
        };
      }
    }
  } catch {
    /* fall through to direct APIs */
  }
  try {
    const res = await fetch(`https://api.postalpincode.in/pincode/${pin}`, {
      signal: AbortSignal.timeout(8000),
    });
    if (res.ok) {
      const data = await res.json();
      const offices = data?.[0]?.PostOffice;
      if (Array.isArray(offices) && offices.length > 0) {
        return {
          postOffices: toOffices(offices.map((o: any) => ({ name: o.Name, district: o.District, state: o.State }))),
          district: String(offices[0].District || ""),
          state: String(offices[0].State || ""),
          source: "India Post",
        };
      }
    }
  } catch {
    /* fall through to fallback */
  }
  try {
    const res = await fetch(`https://api.zippopotam.us/in/${pin}`, {
      signal: AbortSignal.timeout(8000),
    });
    if (res.ok) {
      const data = await res.json();
      const places = Array.isArray(data?.places) ? data.places : [];
      if (places.length > 0) {
        return {
          postOffices: toOffices(
            places.map((p: any) => ({
              name: String(p["place name"] || "").replace(/\s+(B\.O|S\.O|H\.O)$/i, "").trim(),
              district: "",
              state: p.state,
            }))
          ),
          district: "",
          state: String(places[0].state || ""),
          source: "PIN directory",
        };
      }
    }
  } catch {
    /* offline — manual entry */
  }
  return null;
}

/** Normalise the staff-cropped photo to the certificate box size. */
async function photoFromDataUrl(dataUrl: string): Promise<{ dataUrl: string; bytes: Uint8Array }> {
  const img = new Image();
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error("image"));
    img.src = dataUrl;
  });
  const targetW = 610;
  const targetH = Math.round((targetW * PHOTO_BOX.height) / PHOTO_BOX.width);
  const canvas = document.createElement("canvas");
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, targetW, targetH);
  // Contain-fit (uniform scale, centred): a Free Size crop keeps its
  // shape inside the exact certificate box — never stretched/squashed.
  const fit = Math.min(targetW / img.naturalWidth, targetH / img.naturalHeight);
  const dw = img.naturalWidth * fit, dh = img.naturalHeight * fit;
  ctx.drawImage(img, (targetW - dw) / 2, (targetH - dh) / 2, dw, dh);
  const out = canvas.toDataURL("image/jpeg", 0.92);
  const bytes = Uint8Array.from(atob(out.split(",")[1]), (c) => c.charCodeAt(0));
  return { dataUrl: out, bytes };
}

export default function AadhaarEnrollmentTool({ onBack }: { onBack?: () => void }) {
  const [values, setValues] = useState<Record<FieldKey, string>>(emptyValues);
  const [errors, setErrors] = useState<Partial<Record<FieldKey, string>>>({});
  const [limitWarn, setLimitWarn] = useState<Partial<Record<FieldKey, boolean>>>({});
  const [postOfficeOptions, setPostOfficeOptions] = useState<PinOffice[]>([]);
  const [manualPostOffice, setManualPostOffice] = useState(false);
  const [pinStatus, setPinStatus] = useState<"idle" | "loading" | "found" | "manual">("idle");
  const [pinNote, setPinNote] = useState("");
  const [photo, setPhoto] = useState<{ dataUrl: string; bytes: Uint8Array } | null>(null);
  const [pendingPhoto, setPendingPhoto] = useState<string | null>(null);
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [pdfStale, setPdfStale] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [formError, setFormError] = useState("");
  const inputRefs = useRef<Partial<Record<FieldKey, HTMLInputElement | HTMLSelectElement | null>>>({});
  const lastPinLookup = useRef("");

  useEffect(() => () => { if (pdfUrl) URL.revokeObjectURL(pdfUrl); }, [pdfUrl]);

  const setValue = useCallback((def: FieldDef, raw: string) => {
    let v = raw.toUpperCase();
    if (def.digitsOnly) v = v.replace(/\D/g, "");
    if (v.length > def.max) {
      // Never truncate silently: keep what fits and warn clearly.
      setLimitWarn((w) => ({ ...w, [def.key]: true }));
      v = v.slice(0, def.max);
    } else {
      setLimitWarn((w) => ({ ...w, [def.key]: false }));
    }
    setValues((prev) => ({ ...prev, [def.key]: v }));
    setErrors((e) => ({ ...e, [def.key]: undefined }));
    setPdfStale(true);
  }, []);

  // Selecting a Post Office fills District + State (uppercase), like
  // AkshayaHub — but never wipes values staff typed themselves unless
  // they are empty or were auto-filled by an earlier selection.
  const autoFilled = useRef<{ district: string; state1: string }>({ district: "", state1: "" });
  const onSelectPostOffice = useCallback(
    (selected: string) => {
      const office = postOfficeOptions.find(
        (o) => o.name.toUpperCase().slice(0, 17) === selected
      );
      setValues((prev) => {
        const next = { ...prev, postOffice: selected };
        if (office?.district && (!prev.district.trim() || prev.district === autoFilled.current.district)) {
          next.district = office.district.toUpperCase().slice(0, 17);
          autoFilled.current.district = next.district;
        }
        if (office?.state && (!prev.state1.trim() || prev.state1 === autoFilled.current.state1)) {
          next.state1 = office.state.toUpperCase().slice(0, 17);
          autoFilled.current.state1 = next.state1;
        }
        return next;
      });
      setErrors((e) => ({ ...e, postOffice: undefined, district: undefined, state1: undefined }));
      setPdfStale(true);
    },
    [postOfficeOptions]
  );

  // PIN lookup — fills the Post Office dropdown when the 6-digit PIN is
  // complete; District/State fill on Post Office selection. Staff-typed
  // District/State are never cleared (unlike AkshayaHub).
  useEffect(() => {
    const pin = values.pin;
    if (!/^\d{6}$/.test(pin)) {
      setPinStatus("idle");
      setPinNote("");
      return;
    }
    if (lastPinLookup.current === pin) return;
    lastPinLookup.current = pin;
    let cancelled = false;
    setPinStatus("loading");
    setPinNote("Post office തിരയുന്നു…");
    lookupPin(pin).then((result) => {
      if (cancelled) return;
      if (!result || result.postOffices.length === 0) {
        setPinStatus("manual");
        setManualPostOffice(true);
        setPostOfficeOptions([]);
        setPinNote("ഈ PIN-ന് post office കിട്ടിയില്ല — Post Office കൈകൊണ്ട് type ചെയ്യൂ. (No post office found for this PIN — type it manually.)");
        return;
      }
      const options = result.postOffices.filter(
        (o, i, a) => a.findIndex((x) => x.name.toUpperCase() === o.name.toUpperCase()) === i
      );
      setPostOfficeOptions(options);
      setManualPostOffice(false);
      setPinStatus("found");
      setPinNote(`${result.source}: ${options.length} post office(s) കിട്ടി — ഒന്ന് തിരഞ്ഞെടുക്കൂ.`);
      // Like AkshayaHub, District/State fill when a Post Office is
      // selected (see onSelectPostOffice), not from the PIN alone.
      // Keep a still-valid earlier selection; otherwise ask to choose.
      setValues((prev) => ({
        ...prev,
        postOffice: options.some((o) => o.name.toUpperCase().slice(0, 17) === prev.postOffice)
          ? prev.postOffice
          : "",
      }));
      setPdfStale(true);
    });
    return () => { cancelled = true; };
  }, [values.pin]);

  const validate = useCallback((): boolean => {
    const next: Partial<Record<FieldKey, string>> = {};
    for (const def of FIELDS) {
      const v = values[def.key].trim();
      if (def.required && !v) next[def.key] = "ഇത് നിർബന്ധമാണ് / Required";
    }
    if (values.aadhaar && values.aadhaar.length !== 12)
      next.aadhaar = "Aadhaar number 12 അക്കം വേണം / Must be 12 digits";
    if (values.pin && values.pin.length !== 6)
      next.pin = "PIN code 6 അക്കം വേണം / Must be 6 digits";
    setErrors(next);
    const firstBad = FIELDS.find((f) => next[f.key]);
    if (firstBad) {
      setFormError("ചുവന്ന കളങ്ങളിൽ വിവരങ്ങൾ പൂരിപ്പിക്കൂ. (Please fill the highlighted fields.)");
      inputRefs.current[firstBad.key]?.focus();
      inputRefs.current[firstBad.key]?.scrollIntoView({ behavior: "smooth", block: "center" });
      return false;
    }
    setFormError("");
    return true;
  }, [values]);

  const generatePdf = useCallback(async (): Promise<string | null> => {
    if (!validate()) return null;
    setGenerating(true);
    try {
      const { PDFDocument, StandardFonts, PDFName, PDFCheckBox, rgb } = await import("pdf-lib");
      const templateBytes = await (await fetch(TEMPLATE_URL)).arrayBuffer();
      const doc = await PDFDocument.load(templateBytes, { ignoreEncryption: true });
      const form = doc.getForm();
      for (const def of FIELDS) {
        const v = values[def.key].trim().toUpperCase();
        if (!v) continue;
        try {
          const field = form.getTextField(def.pdfField);
          // Match AkshayaHub's 12pt Helvetica-Bold filled letters (see
          // FILLED_FONT_SIZE). The template DA is escaped/auto-size, so
          // set a parseable DA first or pdf-lib auto-fits oversized text.
          field.acroField.setDefaultAppearance(`/Helv ${FILLED_FONT_SIZE} Tf 0 g`);
          field.setText(v.slice(0, def.max));
        } catch {
          /* field absent in a future template revision — skip */
        }
      }
      // Remove the template's own Print/Reset/website buttons so their
      // appearances are not baked into the output by flatten().
      for (const name of ["Print", "Reset", "akshayaonline.in"]) {
        try {
          form.removeField(form.getButton(name));
        } catch {
          /* button absent in a future template revision */
        }
      }
      // Resident/NRI/OCI and New/Update ticks stay blank for hand
      // completion (template ships with some pre-ticked).
      for (const field of form.getFields()) {
        if (field instanceof PDFCheckBox) {
          try { form.getCheckBox(field.getName()).uncheck(); } catch {}
        }
      }
      const font = await doc.embedFont(StandardFonts.HelveticaBold);
      form.updateFieldAppearances(font);
      form.flatten();
      const page = doc.getPage(0);
      // Remove leftover button annotations (Print / Reset / website link).
      page.node.delete(PDFName.of("Annots"));
      if (photo) {
        const img = await doc.embedJpg(photo.bytes);
        page.drawRectangle({ ...PHOTO_BOX, color: rgb(1, 1, 1) });
        page.drawImage(img, {
          x: PHOTO_BOX.x + 1.5,
          y: PHOTO_BOX.y + 1.5,
          width: PHOTO_BOX.width - 3,
          height: PHOTO_BOX.height - 3,
        });
        page.drawRectangle({ ...PHOTO_BOX, borderColor: rgb(0, 0, 0), borderWidth: 0.7 });
      }
      const bytes = await doc.save();
      const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/pdf" }));
      setPdfUrl(url);
      setPdfStale(false);
      return url;
    } catch (err) {
      setFormError("PDF ഉണ്ടാക്കാൻ പറ്റിയില്ല — വീണ്ടും ശ്രമിക്കൂ. (Could not generate the PDF.)");
      return null;
    } finally {
      setGenerating(false);
    }
  }, [validate, values, photo]);

  const downloadPdf = useCallback(async () => {
    const url = !pdfUrl || pdfStale ? await generatePdf() : pdfUrl;
    if (!url) return;
    const a = document.createElement("a");
    a.href = url;
    a.download = `aadhaar-enrollment-${(values.fullName1 || "certificate").trim().toLowerCase().replace(/\s+/g, "-")}.pdf`;
    a.click();
  }, [pdfUrl, pdfStale, generatePdf, values.fullName1]);

  const printPdf = useCallback(async () => {
    const url = !pdfUrl || pdfStale ? await generatePdf() : pdfUrl;
    if (!url) return;
    const w = window.open(url, "_blank");
    if (w) setTimeout(() => { try { w.focus(); w.print(); } catch {} }, 900);
  }, [pdfUrl, pdfStale, generatePdf]);

  const reset = () => {
    setValues(emptyValues());
    setErrors({});
    setLimitWarn({});
    setPostOfficeOptions([]);
    setManualPostOffice(false);
    setPinStatus("idle");
    setPinNote("");
    setPhoto(null);
    setPdfUrl(null);
    setPdfStale(false);
    setFormError("");
    lastPinLookup.current = "";
  };

  const onPhoto = async (file: File | undefined) => {
    if (!file) return;
    try {
      // Staff frame the face themselves in the crop dialog (whole
      // photo visible; certificate-box shape by default, Free Size
      // available) — no silent auto-crop.
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error("read"));
        reader.readAsDataURL(file);
      });
      setPendingPhoto(dataUrl);
    } catch {
      setFormError("Photo വായിക്കാൻ പറ്റിയില്ല — JPG/PNG photo തിരഞ്ഞെടുക്കൂ.");
    }
  };

  const onPhotoCropped = async (image: string) => {
    try {
      setPhoto(await photoFromDataUrl(image));
      setPdfStale(true);
    } catch {
      setFormError("Photo വായിക്കാൻ പറ്റിയില്ല — JPG/PNG photo തിരഞ്ഞെടുക്കൂ.");
    } finally {
      setPendingPhoto(null);
    }
  };

  const inputClass = (key: FieldKey) =>
    `w-full rounded-xl border px-3 py-2.5 text-sm font-bold uppercase tracking-wide outline-none transition focus:ring-2 ${
      errors[key]
        ? "border-red-400 bg-red-50 focus:ring-red-200"
        : "border-slate-200 bg-white focus:border-orange-400 focus:ring-orange-100"
    }`;

  const renderField = (def: FieldDef) => (
    <div key={def.key} className={def.half ? "sm:col-span-1" : "sm:col-span-2"}>
      <label className="mb-1 flex items-baseline justify-between gap-2">
        <span className="text-xs font-black text-slate-700">
          {def.label}
          {def.required && <span className="text-red-500"> *</span>}
          <span className="ml-1.5 font-semibold text-slate-400">{def.malayalam}</span>
        </span>
        <span className={`text-[10px] font-bold ${values[def.key].length >= def.max ? "text-orange-600" : "text-slate-400"}`}>
          {values[def.key].length}/{def.max}
        </span>
      </label>
      {def.key === "postOffice" && postOfficeOptions.length > 0 && !manualPostOffice ? (
        <select
          ref={(el) => { inputRefs.current[def.key] = el; }}
          className={inputClass(def.key)}
          value={values.postOffice}
          onChange={(e) => onSelectPostOffice(e.target.value)}
        >
          <option value="">— Post Office തിരഞ്ഞെടുക്കൂ —</option>
          {postOfficeOptions.map((o) => (
            <option key={o.name} value={o.name.toUpperCase().slice(0, 17)}>
              {o.name.toUpperCase()}
            </option>
          ))}
        </select>
      ) : (
        <input
          ref={(el) => { inputRefs.current[def.key] = el; }}
          className={inputClass(def.key)}
          value={values[def.key]}
          placeholder={def.placeholder || def.label.toUpperCase()}
          inputMode={def.digitsOnly ? "numeric" : undefined}
          maxLength={def.max}
          autoComplete="off"
          onChange={(e) => setValue(def, e.target.value)}
        />
      )}
      {def.key === "postOffice" && postOfficeOptions.length > 0 && (
        <button
          type="button"
          className="mt-1 text-[11px] font-bold text-orange-600 hover:underline"
          onClick={() => setManualPostOffice((m) => !m)}
        >
          {manualPostOffice ? "List-ൽ നിന്ന് തിരഞ്ഞെടുക്കൂ" : "കൈകൊണ്ട് type ചെയ്യൂ (type manually)"}
        </button>
      )}
      {def.key === "pin" && pinNote && (
        <p className={`mt-1 flex items-center gap-1 text-[11px] font-semibold ${pinStatus === "found" ? "text-emerald-600" : "text-slate-500"}`}>
          {pinStatus === "loading" ? <Loader2 size={12} className="animate-spin" /> : <MapPin size={12} />}
          {pinNote}
        </p>
      )}
      {limitWarn[def.key] && (
        <p className="mt-1 text-[11px] font-bold text-orange-600">
          Form-ൽ {def.max} അക്ഷരത്തിനേ സ്ഥലമുള്ളൂ — അതിൽ കൂടുതൽ ചേർത്തിട്ടില്ല.
        </p>
      )}
      {errors[def.key] && <p className="mt-1 text-[11px] font-bold text-red-600">{errors[def.key]}</p>}
    </div>
  );

  const filledCount = useMemo(
    () => FIELDS.filter((f) => f.required && values[f.key].trim()).length,
    [values]
  );
  const requiredCount = FIELDS.filter((f) => f.required).length;

  return (
    <div className="flex h-[100dvh] w-full flex-col bg-slate-100">
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 py-2.5">
          <div className="flex items-center gap-2">
            {onBack && (
              <button type="button" onClick={onBack} className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-200">
                <ArrowLeft size={14} /> Back to Tools
              </button>
            )}
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-orange-500 to-red-600 text-white">
              <BadgeCheck size={18} />
            </div>
            <div>
              <h2 className="text-sm font-black text-slate-800">Aadhaar Enrollment</h2>
              <p className="text-[10px] font-semibold text-slate-500">
                Certificate for Aadhaar Enrolment/Update • വിവരങ്ങൾ type ചെയ്ത് PDF print എടുക്കൂ
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button type="button" onClick={reset} className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-200">
              <RotateCcw size={14} /> Reset
            </button>
            <button type="button" onClick={() => generatePdf()} disabled={generating} className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-orange-500 to-red-600 px-3 py-2 text-xs font-black text-white shadow hover:opacity-90 disabled:opacity-50">
              {generating ? <Loader2 size={14} className="animate-spin" /> : <FileText size={14} />} Generate PDF
            </button>
            <button type="button" onClick={downloadPdf} disabled={generating} className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 px-3 py-2 text-xs font-bold text-white hover:bg-slate-900 disabled:opacity-50">
              <Download size={14} /> Download
            </button>
            <button type="button" onClick={printPdf} disabled={generating} className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-2 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-50">
              <Printer size={14} /> Print
            </button>
          </div>
        </div>

        <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[minmax(380px,520px)_1fr]">
          <div className="min-h-0 overflow-y-auto p-4">
            <div className="rounded-2xl bg-white p-4 shadow-sm">
              <div className="mb-3 flex items-center justify-between">
                <p className="text-xs font-black text-slate-700">
                  വിവരങ്ങൾ പൂരിപ്പിക്കൂ <span className="font-semibold text-slate-400">(Block letters-ൽ print ആകും)</span>
                </p>
                <span className="rounded-full bg-orange-50 px-2 py-0.5 text-[10px] font-black text-orange-700">
                  {filledCount}/{requiredCount} നിർബന്ധം
                </span>
              </div>
              {formError && (
                <p className="mb-3 flex items-start gap-1.5 rounded-xl bg-red-50 px-3 py-2 text-xs font-bold text-red-700">
                  <AlertCircle size={14} className="mt-0.5 shrink-0" /> {formError}
                </p>
              )}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">{FIELDS.map(renderField)}</div>

              <div className="mt-4 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-3">
                <p className="text-xs font-black text-slate-700">
                  Photo <span className="font-semibold text-slate-400">ഫോട്ടോ (ആവശ്യമെങ്കിൽ മാത്രം)</span>
                </p>
                {photo ? (
                  <div className="mt-2 flex items-center gap-3">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={photo.dataUrl} alt="Uploaded" className="h-24 w-[76px] rounded-md border object-cover" />
                    <div className="text-[11px] font-semibold text-slate-500">
                      <p>Photo form-ലെ box-ൽ crop ചെയ്ത് വെക്കും.</p>
                      <button type="button" onClick={() => setPendingPhoto(photo.dataUrl)} className="mt-1 mr-3 inline-flex items-center gap-1 font-bold text-orange-600 hover:underline">
                        <ImagePlus size={12} /> Crop ശരിയാക്കൂ
                      </button>
                      <button type="button" onClick={() => { setPhoto(null); setPdfStale(true); }} className="mt-1 inline-flex items-center gap-1 font-bold text-red-600 hover:underline">
                        <Trash2 size={12} /> Photo മാറ്റൂ
                      </button>
                    </div>
                  </div>
                ) : (
                  <label className="mt-2 inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-white px-3 py-2 text-xs font-bold text-slate-700 shadow-sm ring-1 ring-slate-200 hover:bg-slate-100">
                    <ImagePlus size={14} /> Photo upload ചെയ്യൂ
                    <input type="file" accept="image/*" className="hidden" onChange={(e) => onPhoto(e.target.files?.[0])} />
                  </label>
                )}
                <p className="mt-2 text-[11px] font-medium text-slate-400">
                  Photo ഇല്ലെങ്കിൽ print എടുത്ത ശേഷം ഒട്ടിച്ചാൽ മതി.
                </p>
              </div>

              <p className="mt-3 text-[11px] font-medium leading-relaxed text-slate-400">
                Date, Resident / New–Update tick, certifier വിവരങ്ങൾ, ഒപ്പ് എന്നിവ print എടുത്ത ശേഷം
                കൈകൊണ്ട് പൂരിപ്പിക്കാനാണ് — AkshayaHub-ലും അങ്ങനെ തന്നെ.
              </p>
              <a href={TEMPLATE_URL} target="_blank" rel="noreferrer" className="mt-1 inline-block text-[11px] font-bold text-orange-600 hover:underline">
                Blank original PDF തുറക്കൂ
              </a>
            </div>
          </div>

          <div className="relative min-h-[320px] bg-slate-200/70 p-2">
            {pdfUrl ? (
              <>
                {pdfStale && (
                  <p className="absolute left-1/2 top-4 z-10 -translate-x-1/2 rounded-full bg-amber-500 px-3 py-1 text-[11px] font-black text-white shadow">
                    വിവരങ്ങൾ മാറി — Generate PDF വീണ്ടും അമർത്തൂ
                  </p>
                )}
                <iframe title="Aadhaar Enrollment Certificate preview" src={`${pdfUrl}#toolbar=1&navpanes=0&view=FitH`} className="h-full w-full rounded-lg border-0 bg-white shadow-inner" />
              </>
            ) : (
              <div className="flex h-full flex-col items-center justify-center gap-2 rounded-lg bg-white/60 text-center">
                <FileText size={36} className="text-slate-300" />
                <p className="max-w-[280px] text-xs font-bold text-slate-500">
                  വിവരങ്ങൾ പൂരിപ്പിച്ച് <span className="text-orange-600">Generate PDF</span> അമർത്തിയാൽ
                  certificate ഇവിടെ preview കാണാം.
                </p>
              </div>
            )}
          </div>
        </div>
      <RectCropDialog
        open={Boolean(pendingPhoto)}
        image={pendingPhoto}
        targetLabel="Certificate box"
        targetAspect={PHOTO_BOX.width / PHOTO_BOX.height}
        onCancel={() => setPendingPhoto(null)}
        onDone={(image) => void onPhotoCropped(image)}
      />
    </div>
  );
}
