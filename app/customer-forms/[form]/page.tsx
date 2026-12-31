"use client";

import { useEffect, useRef, useState } from "react";
import { useParams, useSearchParams } from "next/navigation";
import { CheckCircle2, ChevronLeft, Eye, LoaderCircle, Send, Trash2, Plus } from "lucide-react";
import {
  FORMS, RELATIONS, EARNING_CATEGORIES, INCOME_FIELDS, emptyData, displayValue,
  validateStep, visibleSteps, capDigits, digitCapFor,
  isFormType, type FormData, type StepDef,
} from "../forms";
import { buildCustomerFormPdf } from "../pdf";
import { filterSuggestions, type SuggestionListName } from "../suggestions";

/** Malayalam transliteration input: English typing -> suggestion chips while
 *  typing, space converts to the top suggestion. Consistent for all forms. */
function TranslitInput({ value, onChange, placeholder, enabled, inputMode, type, maxDigits }: {
  value: string; onChange: (v: string) => void; placeholder?: string;
  enabled: boolean; inputMode?: string; type?: string; maxDigits?: number;
}) {
  const [chips, setChips] = useState<string[]>([]);
  const timer = useRef<number | undefined>(undefined);
  const seq = useRef(0);

  const fetchChips = (word: string) => {
    window.clearTimeout(timer.current);
    if (!enabled || !/^[A-Za-z]{2,}$/.test(word)) { setChips([]); return; }
    const mySeq = ++seq.current;
    timer.current = window.setTimeout(async () => {
      try {
        const r = await fetch(
          `https://inputtools.google.com/request?text=${encodeURIComponent(word)}&itc=ml-t-i0-und&num=5&cp=0&cs=1&ie=utf-8&oe=utf-8`);
        const d = await r.json();
        const list: string[] = d?.[1]?.[0]?.[1] ?? [];
        if (seq.current === mySeq) setChips(list.slice(0, 5));
      } catch { if (seq.current === mySeq) setChips([]); }
    }, 180);
  };

  const lastWord = (v: string) => v.split(/\s+/).pop() ?? "";
  const replaceLast = (replacement: string, trailingSpace = false) => {
    const parts = value.split(/(\s+)/);
    parts[parts.length - 1] = replacement;
    onChange(parts.join("") + (trailingSpace ? " " : ""));
    setChips([]);
  };

  return (
    <div>
      {chips.length > 0 && (
        <div className="mb-2 flex flex-wrap gap-2" data-testid="translit-chips">
          {chips.map(c => (
            <button key={c} type="button" onMouseDown={e => e.preventDefault()}
              onClick={() => replaceLast(c, true)}
              className="rounded-full border border-violet-300 bg-violet-50 px-4 py-1.5 text-base font-semibold text-violet-800 active:bg-violet-200">
              {c}
            </button>
          ))}
        </div>
      )}
      <input
        value={value} placeholder={placeholder} type={type || "text"}
        inputMode={maxDigits ? "numeric" : ((inputMode as any) || "text")} autoComplete="off"
        maxLength={maxDigits}
        onChange={e => {
          // Hard digit cap: extra digits simply do not enter (typing or paste).
          const v = maxDigits ? e.target.value.replace(/[^0-9]/g, "").slice(0, maxDigits) : e.target.value;
          onChange(v); fetchChips(lastWord(v));
        }}
        onKeyDown={e => {
          if (e.key === " " && enabled && chips.length && /^[A-Za-z]+$/.test(lastWord(value))) {
            e.preventDefault();
            replaceLast(chips[0], true);
          }
        }}
        onBlur={() => window.setTimeout(() => setChips([]), 150)}
        className="w-full rounded-2xl border-2 border-violet-200 bg-white px-4 py-4 text-lg outline-none focus:border-violet-500"
      />
    </div>
  );
}

/** Tap-to-fill place/office suggestions (suggestions.ts): nearest first,
 *  filter by Malayalam or English typing, tap fills the Malayalam value.
 *  Free text always works — chips are only a shortcut, never a limit.
 *  Shown below the input so they never clash with the transliteration
 *  chips above it. */
function SuggestionChips({ list, value, onPick }: {
  list: SuggestionListName; value: string; onPick: (v: string) => void;
}) {
  const items = filterSuggestions(list, value);
  if (!items.length) return null;
  return (
    <div className="mt-3" data-testid="suggestion-chips">
      <p className="mb-2 text-xs font-bold text-emerald-700">
        താഴെ നിന്ന് തിരഞ്ഞെടുക്കാം — അല്ലെങ്കിൽ സ്വന്തമായി ടൈപ്പ് ചെയ്യാം
      </p>
      <div className="flex flex-wrap gap-2">
        {items.map(i => (
          <button key={i.ml} type="button" onMouseDown={e => e.preventDefault()}
            onClick={() => onPick(i.ml)}
            className="rounded-full border border-emerald-300 bg-emerald-50 px-4 py-2 text-base font-semibold text-emerald-900 active:bg-emerald-200">
            {i.ml}
          </button>
        ))}
      </div>
    </div>
  );
}

function SignaturePad({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawing = useRef(false);
  const last = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height);
    if (value) {
      const img = new Image();
      img.onload = () => ctx.drawImage(img, 0, 0, c.width, c.height);
      img.src = value;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pos = (e: React.PointerEvent) => {
    const c = canvasRef.current!;
    const r = c.getBoundingClientRect();
    return { x: (e.clientX - r.left) * (c.width / r.width), y: (e.clientY - r.top) * (c.height / r.height) };
  };
  const save = () => onChange(canvasRef.current!.toDataURL("image/png"));

  return (
    <div>
      <canvas ref={canvasRef} width={640} height={260} data-testid="signature-canvas"
        className="w-full touch-none rounded-2xl border-2 border-dashed border-violet-300 bg-white"
        onPointerDown={e => { drawing.current = true; last.current = pos(e); (e.target as Element).setPointerCapture(e.pointerId); }}
        onPointerMove={e => {
          if (!drawing.current || !last.current) return;
          const ctx = canvasRef.current!.getContext("2d")!;
          const p = pos(e);
          ctx.strokeStyle = "#1e1b4b"; ctx.lineWidth = 3; ctx.lineCap = "round";
          ctx.beginPath(); ctx.moveTo(last.current.x, last.current.y); ctx.lineTo(p.x, p.y); ctx.stroke();
          last.current = p;
        }}
        onPointerUp={() => { drawing.current = false; save(); }}
        onPointerCancel={() => { drawing.current = false; }}
      />
      <button type="button" onClick={() => {
        const c = canvasRef.current!;
        const ctx = c.getContext("2d")!;
        ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height);
        onChange("");
      }} className="mt-2 rounded-full border border-slate-300 px-4 py-1.5 text-sm font-semibold text-slate-600">
        മായ്ക്കുക (Clear)
      </button>
    </div>
  );
}

export default function CustomerFormPage() {
  const params = useParams<{ form: string }>();
  if (params.form === "custom-form") return <CustomFormWizard />;
  return <CustomerFormWizard />;
}

function CustomerFormWizard() {
  const params = useParams<{ form: string }>();
  const search = useSearchParams();
  const token = search.get("t") || "";
  const formType = isFormType(params.form) ? params.form : null;
  const form = formType ? FORMS[formType] : null;

  const [state, setState] = useState<"loading" | "valid" | "used" | "expired" | "invalid" | "done">("loading");
  const [step, setStep] = useState(0);
  const [data, setData] = useState<FormData>(() => (form ? emptyData(form) : {}));
  const [error, setError] = useState("");
  const [translit, setTranslit] = useState(true);
  const [busy, setBusy] = useState(false);
  const [reference, setReference] = useState("");

  useEffect(() => {
    if (!form || !token) { setState("invalid"); return; }
    fetch(`/api/customer-forms?t=${encodeURIComponent(token)}`, { cache: "no-store" })
      .then(r => r.json())
      .then(j => setState(j.formType === form.type ? j.state : "invalid"))
      .catch(() => setState("invalid"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!form) return <Shell><Message title="ഫോം കണ്ടെത്താനായില്ല" sub="Form not found. Please contact AKSHAYA POOKIPARAMB." /></Shell>;
  if (state === "loading") return <Shell><div className="flex items-center justify-center gap-2 py-16 text-violet-700"><LoaderCircle className="animate-spin" /> ലോഡ് ചെയ്യുന്നു…</div></Shell>;
  if (state === "used" || state === "expired" || state === "invalid") {
    return <Shell><Message
      title="ഈ ലിങ്ക് ഉപയോഗിച്ചു കഴിഞ്ഞു അല്ലെങ്കിൽ കാലാവധി കഴിഞ്ഞു"
      sub="This form link is expired or already used. പുതിയ ലിങ്കിനായി അക്ഷയ പൂക്കിപ്പറമ്പുമായി ബന്ധപ്പെടുക / Please contact AKSHAYA POOKIPARAMB for a new link." /></Shell>;
  }
  if (state === "done") {
    return <Shell>
      <div className="py-8 text-center">
        <CheckCircle2 size={64} className="mx-auto text-emerald-500" />
        <h2 className="mt-4 text-2xl font-extrabold text-slate-900">വിജയകരമായി സമർപ്പിച്ചു!</h2>
        <p className="mt-2 text-slate-600">നിങ്ങളുടെ {form.nameMl} അക്ഷയ പൂക്കിപ്പറമ്പിൽ ലഭിച്ചു.</p>
        <div className="mx-auto mt-5 max-w-xs rounded-2xl bg-violet-50 px-4 py-3">
          <div className="text-xs font-bold uppercase tracking-wide text-violet-500">റഫറൻസ് നമ്പർ / Reference</div>
          <div className="text-xl font-black text-violet-900" data-testid="reference">{reference}</div>
        </div>
        <p className="mt-4 text-sm text-slate-500">ഈ നമ്പർ സൂക്ഷിക്കുക. സെന്ററിൽ വരുമ്പോൾ പറയുക.</p>
      </div>
    </Shell>;
  }

  const steps = visibleSteps(form, data);
  const current: StepDef = steps[Math.min(step, steps.length - 1)];
  const total = steps.length;
  const set = (key: string, value: any) => { setData(d => ({ ...d, [key]: value })); setError(""); };

  const next = () => {
    const err = validateStep(current, data[current.key], data);
    if (err) { setError(err); return; }
    setError("");
    if (form.type === "income-affidavit" && (current.key === "name" || current.key === "fatherName")) {
      setData(d => {
        let fam = [...(d.familyMembers || [])];
        if (fam[0] && !fam[0].name) fam[0] = { ...fam[0], name: d.name, relation: RELATIONS[0] };
        if (d.fatherName && !fam.some((m: any) => m.relation === "പിതാവ്")) {
          fam = [...fam, { name: d.fatherName, age: "", relation: "പിതാവ്", occupation: "" }];
        }
        return { ...d, familyMembers: fam };
      });
    }
    if (form.type === "non-creamy-layer") {
      setData(d => ({
        ...d,
        applicantName: d.applicantName || d.name,
        fatherReligionCaste: d.fatherReligionCaste || d.applicantReligionCaste,
        motherReligionCaste: d.motherReligionCaste || d.applicantReligionCaste,
      }));
    }
    setStep(s => Math.min(s + 1, total - 1));
    window.scrollTo({ top: 0 });
  };

  const previewPdf = async () => {
    setBusy(true);
    try {
      const blob = await buildCustomerFormPdf(form.type, data);
      window.open(URL.createObjectURL(blob), "_blank");
    } finally { setBusy(false); }
  };

  const submit = async () => {
    setBusy(true); setError("");
    try {
      const r = await fetch("/api/customer-forms", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "submit", token, data }),
      });
      const j = await r.json();
      if (!r.ok) {
        if (j.state === "used" || j.state === "expired") { setState(j.state); return; }
        throw new Error(j.error || "സമർപ്പിക്കാനായില്ല");
      }
      setReference(j.reference);
      setState("done");
    } catch (e: any) {
      setError(e.message || "സമർപ്പിക്കാനായില്ല. വീണ്ടും ശ്രമിക്കുക.");
    } finally { setBusy(false); }
  };

  return (
    <Shell>
      <div className="mb-1 flex items-center justify-between gap-2">
        <h1 className="text-lg font-extrabold text-slate-900">{form.nameMl}</h1>
        <button type="button" onClick={() => setTranslit(v => !v)}
          className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-bold ${translit ? "bg-violet-600 text-white" : "bg-slate-200 text-slate-600"}`}>
          മലയാളം ടൈപ്പിംഗ്: {translit ? "ON" : "OFF"}
        </button>
      </div>
      <div className="mb-1 flex items-center justify-between text-sm font-semibold text-violet-700">
        <span>ഘട്ടം {step + 1} / {total}</span><span className="text-slate-400">{form.name}</span>
      </div>
      <div className="mb-6 h-2.5 overflow-hidden rounded-full bg-violet-100">
        <div className="h-full rounded-full bg-gradient-to-r from-violet-600 to-fuchsia-500 transition-all duration-300"
          style={{ width: `${((step + 1) / total) * 100}%` }} />
      </div>

      {step === 0 && (
        <p className="mb-5 rounded-xl bg-violet-50 px-4 py-3 text-sm font-semibold text-violet-700">
          എല്ലാ ചോദ്യങ്ങളും optional ആണ് — അറിയാത്തവ ഒഴിച്ചിട്ട് “തുടരുക” അമർത്താം.
          (Every question is optional — leave anything blank and press Continue.)
        </p>
      )}
      <h2 className="mb-1 text-2xl font-extrabold leading-snug text-slate-900">{current.label}</h2>
      <p className="mb-5 text-sm text-slate-400">{current.labelEn}</p>

      {(current.type === "text" || current.type === "tel" || current.type === "number") && (
        <>
          <TranslitInput value={data[current.key] || ""} onChange={v => set(current.key, capDigits(current, v))}
            placeholder={current.placeholder || "ഇവിടെ നൽകുക"}
            enabled={translit && !!current.translit} inputMode={current.inputMode}
            maxDigits={digitCapFor(current) ?? undefined}
            type={current.type === "tel" ? "tel" : "text"} />
          {current.suggestions && (
            <SuggestionChips list={current.suggestions} value={data[current.key] || ""}
              onPick={v => set(current.key, v)} />
          )}
        </>
      )}

      {current.type === "radio" && (
        <div className="grid grid-cols-2 gap-3">
          {current.options!.map(o => (
            <button key={o} type="button" onClick={() => set(current.key, o)}
              className={`rounded-2xl border-2 px-4 py-5 text-xl font-extrabold transition ${data[current.key] === o
                ? "border-violet-600 bg-violet-600 text-white" : "border-violet-200 bg-white text-slate-700"}`}>
              {o}
            </button>
          ))}
        </div>
      )}

      {current.type === "select" && (
        <div className="space-y-3">
          {current.options!.map(o => (
            <button key={o} type="button" onClick={() => set(current.key, o)}
              className={`w-full rounded-2xl border-2 px-4 py-4 text-left text-lg font-bold transition ${data[current.key] === o
                ? "border-violet-600 bg-violet-50 text-violet-900" : "border-violet-200 bg-white text-slate-700"}`}>
              {o}
            </button>
          ))}
        </div>
      )}

      {current.type === "counts" && (
        <div className="space-y-3">
          {EARNING_CATEGORIES.map(([k, label]) => (
            <label key={k} className="flex items-center justify-between gap-3 rounded-2xl border-2 border-violet-100 bg-white px-4 py-3">
              <span className="font-bold text-slate-700">{label}</span>
              <input value={data.earningMembers?.[k] || ""} inputMode="numeric" placeholder="0"
                onChange={e => set("earningMembers", { ...data.earningMembers, [k]: e.target.value.replace(/[^0-9]/g, "") })}
                className="w-20 rounded-xl border-2 border-violet-200 px-3 py-2 text-center text-lg font-bold outline-none focus:border-violet-500" />
            </label>
          ))}
          <p className="text-sm text-slate-400">ആരുമില്ലെങ്കിൽ എല്ലാം ഒഴിച്ചിടാം.</p>
        </div>
      )}

      {current.type === "income" && (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-3 rounded-2xl border-2 border-violet-100 bg-violet-50 px-4 py-3">
            <span className="font-bold text-slate-700">കുടുംബാംഗങ്ങളിൽ പ്രായപൂർത്തിയായവർ</span>
            <b className="text-lg text-violet-800">
              {(data.familyMembers || []).filter((m: any) => m?.name?.trim() && Number(m.age) >= 18).length}
            </b>
          </div>
          {INCOME_FIELDS.map(([k, label, kind]) => (
            <label key={k} className="block rounded-2xl border-2 border-violet-100 bg-white px-4 py-3">
              <span className="mb-2 block font-bold leading-snug text-slate-700">{label}</span>
              <input value={data.incomeDetails?.[k] || ""} inputMode="numeric" placeholder="0"
                onChange={e => set("incomeDetails", { ...data.incomeDetails, [k]: e.target.value.replace(/[^0-9]/g, "") })}
                className="w-full rounded-xl border-2 border-violet-200 px-3 py-2.5 text-lg font-bold outline-none focus:border-violet-500" />
            </label>
          ))}
          <div className="flex items-center justify-between gap-3 rounded-2xl bg-emerald-50 px-4 py-3">
            <span className="font-bold text-emerald-800">ആകെ വാർഷിക കുടുംബ വരുമാനം</span>
            <b className="text-lg text-emerald-800">
              ₹ {((Number(data.incomeDetails?.fixedIncome) || 0) + (Number(data.incomeDetails?.businessIncome) || 0)).toLocaleString("en-IN")}/-
            </b>
          </div>
          <p className="text-sm text-slate-400">ഇല്ലാത്തവ ഒഴിച്ചിടാം.</p>
        </div>
      )}

      {(current.type === "family" || current.type === "members") && (
        <MemberEditor
          rows={data[current.key] || []}
          family={current.type === "family"}
          translit={translit}
          onChange={rows => set(current.key, rows)}
        />
      )}

      {current.type === "signature" && (
        <>
          <SignaturePad value={data.signature || ""} onChange={v => set("signature", v)} />
          <p className="mt-3 rounded-xl bg-violet-50 px-4 py-3 text-sm font-semibold text-violet-700">
            ഒപ്പിടാൻ പറ്റില്ലെങ്കിൽ ഒഴിച്ചിട്ട് തുടരുക അമർത്താം — print എടുത്ത് കൈകൊണ്ട് ഒപ്പിട്ടാൽ മതി.
            (Signature is optional — you can sign by hand on the printout.)
          </p>
        </>
      )}

      {current.type === "review" && (
        <div className="overflow-hidden rounded-2xl border border-violet-100">
          {steps.filter(s => s.type !== "review").map((s, i) => (
            <button key={s.key} type="button" onClick={() => setStep(i)}
              className="flex w-full items-start justify-between gap-3 border-b border-violet-50 bg-white px-4 py-3 text-left last:border-0">
              <span className="shrink-0 text-sm font-bold text-slate-500">{s.labelEn}</span>
              <span className="text-right font-semibold text-slate-800">{displayValue(s, data[s.key])}</span>
            </button>
          ))}
          <p className="bg-violet-50 px-4 py-2 text-xs text-violet-700">തിരുത്താൻ ആ വരിയിൽ തൊടുക. PDF കണ്ട് ഉറപ്പാക്കിയ ശേഷം സമർപ്പിക്കുക.</p>
        </div>
      )}

      {error && <p className="mt-4 rounded-xl bg-rose-50 px-4 py-3 font-semibold text-rose-600" role="alert">{error}</p>}

      <div className="mt-7 flex gap-3">
        {step > 0 && (
          <button type="button" onClick={() => { setError(""); setStep(s => s - 1); }}
            className="flex items-center gap-1 rounded-2xl border-2 border-slate-200 bg-white px-5 py-4 text-lg font-extrabold text-slate-600">
            <ChevronLeft size={20} /> പിന്നോട്ട്
          </button>
        )}
        {current.type !== "review" ? (
          <button type="button" onClick={next}
            className="flex-1 rounded-2xl bg-emerald-600 px-5 py-4 text-lg font-extrabold text-white shadow-lg shadow-emerald-200 active:bg-emerald-700">
            തുടരുക →
          </button>
        ) : (
          <>
            <button type="button" onClick={previewPdf} disabled={busy}
              className="flex items-center gap-2 rounded-2xl border-2 border-violet-300 bg-white px-4 py-4 font-extrabold text-violet-700 disabled:opacity-50">
              <Eye size={19} /> PDF Preview
            </button>
            <button type="button" onClick={submit} disabled={busy}
              className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-5 py-4 text-lg font-extrabold text-white shadow-lg shadow-emerald-200 disabled:opacity-50">
              {busy ? <LoaderCircle className="animate-spin" size={20} /> : <Send size={19} />} സമർപ്പിക്കുക
            </button>
          </>
        )}
      </div>
    </Shell>
  );
}

function MemberEditor({ rows, family, translit, onChange }: {
  rows: any[]; family: boolean; translit: boolean; onChange: (rows: any[]) => void;
}) {
  const update = (i: number, patch: any) => onChange(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  return (
    <div className="space-y-4">
      {rows.map((row, i) => (
        <div key={i} className="rounded-2xl border-2 border-violet-100 bg-violet-50/50 p-4">
          <div className="mb-3 flex items-center justify-between">
            <b className="text-violet-800">{i + 1}. {family ? "കുടുംബാംഗം" : "അംഗം"}</b>
            {rows.length > 1 && (
              <button type="button" onClick={() => onChange(rows.filter((_, j) => j !== i))}
                className="flex items-center gap-1 text-sm font-bold text-rose-500"><Trash2 size={15} /> നീക്കം ചെയ്യുക</button>
            )}
          </div>
          <label className="mb-3 block text-sm font-bold text-slate-500">പേര്
            <TranslitInput value={row.name || ""} onChange={v => update(i, { name: v })}
              placeholder="പേര് നൽകുക" enabled={translit} />
          </label>
          <div className="grid grid-cols-2 gap-3">
            {!family && (
              <label className="block text-sm font-bold text-slate-500">ക്രമ നമ്പർ (കാർഡിലെ)
                <input value={row.serialNo || ""} inputMode="numeric" placeholder="ക്രമ നമ്പർ"
                  onChange={e => update(i, { serialNo: e.target.value.replace(/[^0-9]/g, "") })}
                  className="mt-1 w-full rounded-2xl border-2 border-violet-200 bg-white px-4 py-3 text-lg outline-none focus:border-violet-500" />
              </label>
            )}
            <label className="block text-sm font-bold text-slate-500">വയസ്സ്
              <input value={row.age || ""} inputMode="numeric" placeholder="വയസ്സ്"
                onChange={e => update(i, { age: e.target.value.replace(/[^0-9]/g, "") })}
                className="mt-1 w-full rounded-2xl border-2 border-violet-200 bg-white px-4 py-3 text-lg outline-none focus:border-violet-500" />
            </label>
            <label className="block text-sm font-bold text-slate-500">ബന്ധം
              <select value={row.relation || ""} onChange={e => update(i, { relation: e.target.value })}
                className="mt-1 w-full rounded-2xl border-2 border-violet-200 bg-white px-3 py-3.5 text-base outline-none focus:border-violet-500">
                <option value="">തിരഞ്ഞെടുക്കുക</option>
                {RELATIONS.map(r => <option key={r} value={r}>{r}</option>)}
              </select>
            </label>
          </div>
          {family && (
            <label className="mt-3 block text-sm font-bold text-slate-500">തൊഴിൽ
              <TranslitInput value={row.occupation || ""} onChange={v => update(i, { occupation: v })}
                placeholder="തൊഴിൽ നൽകുക" enabled={translit} />
            </label>
          )}
        </div>
      ))}
      {(family || rows.length < 5) && (
      <button type="button"
        onClick={() => onChange([...rows, family
          ? { name: "", age: "", relation: "", occupation: "" }
          : { serialNo: "", name: "", age: "", relation: "" }])}
        className="flex w-full items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-violet-300 bg-white px-4 py-4 font-extrabold text-violet-700">
        <Plus size={19} /> {family ? "അംഗത്തെ ചേർക്കുക" : "മറ്റൊരു അംഗത്തെ ചേർക്കുക"}
      </button>
      )}
    </div>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="min-h-dvh bg-gradient-to-b from-violet-700 via-violet-600 to-fuchsia-600 px-3 py-6 sm:py-10">
      <div className="mx-auto w-full max-w-md">
        <header className="mb-5 text-center text-white">
          <div className="text-sm font-bold tracking-wide opacity-80">അക്ഷയ പൂക്കിപ്പറമ്പ്</div>
          <div className="text-2xl font-black tracking-wide">AKSHAYA POOKIPARAMB</div>
        </header>
        <section className="rounded-[28px] bg-white p-5 shadow-2xl sm:p-7">{children}</section>
        <p className="mt-4 text-center text-xs text-white/70">
          ഈ ലിങ്ക് ഒരിക്കൽ മാത്രം ഉപയോഗിക്കാം • One-time link
        </p>
      </div>
    </main>
  );
}

function Message({ title, sub }: { title: string; sub: string }) {
  return (
    <div className="py-8 text-center">
      <h2 className="text-xl font-extrabold leading-snug text-slate-900">{title}</h2>
      <p className="mt-3 text-slate-500">{sub}</p>
    </div>
  );
}

/* ---------- Visual Form Builder customer wizard (/customer-forms/custom-form) ----------
   Same one-time-link model as the built-in forms: each generated link is
   separate, single-use, 24h expiry; staff generate a fresh link for the
   next customer. Malayalam step-by-step, NO mandatory fields, signature
   optional. Field definitions come from the link snapshot server-side;
   background page images are never sent to the customer. */
interface CustomFieldDef {
  id: string; labelMl: string; labelEn: string;
  type: "text" | "textarea" | "date" | "number" | "tick" | "signature";
}
interface CustomFormDef { id: string; title: string; sub: string; fields: CustomFieldDef[] }

function CustomFormWizard() {
  const search = useSearchParams();
  const token = search.get("t") || "";
  const [state, setState] = useState<"loading" | "valid" | "used" | "expired" | "invalid" | "done">("loading");
  const [form, setForm] = useState<CustomFormDef | null>(null);
  const [step, setStep] = useState(0);
  const [values, setValues] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [translit, setTranslit] = useState(true);
  const [busy, setBusy] = useState(false);
  const [reference, setReference] = useState("");

  useEffect(() => {
    if (!token) { setState("invalid"); return; }
    fetch(`/api/customer-forms?t=${encodeURIComponent(token)}`, { cache: "no-store" })
      .then(r => r.json())
      .then(j => {
        if (j.formType !== "custom-form" || !j.customForm) { setState("invalid"); return; }
        setForm(j.customForm);
        setState(j.state);
      })
      .catch(() => setState("invalid"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (state === "loading") return <Shell><div className="flex items-center justify-center gap-2 py-16 text-violet-700"><LoaderCircle className="animate-spin" /> ലോഡ് ചെയ്യുന്നു…</div></Shell>;
  if (state === "used" || state === "expired" || state === "invalid" || !form) {
    return <Shell><Message
      title="ഈ ലിങ്ക് ഉപയോഗിച്ചു കഴിഞ്ഞു അല്ലെങ്കിൽ കാലാവധി കഴിഞ്ഞു"
      sub="This form link is expired or already used. പുതിയ ലിങ്കിനായി അക്ഷയ പൂക്കിപ്പറമ്പുമായി ബന്ധപ്പെടുക / Please contact AKSHAYA POOKIPARAMB for a new link." /></Shell>;
  }
  if (state === "done") {
    return <Shell>
      <div className="py-8 text-center">
        <CheckCircle2 size={64} className="mx-auto text-emerald-500" />
        <h2 className="mt-4 text-2xl font-extrabold text-slate-900">വിജയകരമായി സമർപ്പിച്ചു!</h2>
        <p className="mt-2 text-slate-600">നിങ്ങളുടെ {form.title} ഫോം അക്ഷയ പൂക്കിപ്പറമ്പിൽ ലഭിച്ചു.</p>
        <div className="mx-auto mt-5 max-w-xs rounded-2xl bg-violet-50 px-4 py-3">
          <div className="text-xs font-bold uppercase tracking-wide text-violet-500">റഫറൻസ് നമ്പർ / Reference</div>
          <div className="text-xl font-black text-violet-900" data-testid="reference">{reference}</div>
        </div>
        <p className="mt-4 text-sm text-slate-500">ഈ നമ്പർ സൂക്ഷിക്കുക. സെന്ററിൽ വരുമ്പോൾ പറയുക.</p>
      </div>
    </Shell>;
  }

  const total = form.fields.length + 1; // + review
  const current = form.fields[Math.min(step, form.fields.length - 1)];
  const isReview = step >= form.fields.length;
  const set = (id: string, v: string) => { setValues(d => ({ ...d, [id]: v })); setError(""); };

  const submit = async () => {
    setBusy(true); setError("");
    try {
      const r = await fetch("/api/customer-forms", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "submit", token, data: { values } }),
      });
      const j = await r.json();
      if (!r.ok) {
        if (j.state === "used" || j.state === "expired") { setState(j.state); return; }
        throw new Error(j.error || "സമർപ്പിക്കാനായില്ല");
      }
      setReference(j.reference);
      setState("done");
    } catch (e: any) {
      setError(e.message || "സമർപ്പിക്കാനായില്ല. വീണ്ടും ശ്രമിക്കുക.");
    } finally { setBusy(false); }
  };

  const reviewValue = (f: CustomFieldDef) => {
    const v = values[f.id] || "";
    if (f.type === "signature") return v ? "ഒപ്പ് നൽകിയിട്ടുണ്ട് ✓" : "ഒപ്പില്ല — print എടുത്ത് കൈകൊണ്ട് ഒപ്പിടാം";
    if (f.type === "tick") return v === "yes" ? "അതെ ✓" : "—";
    if (f.type === "date" && /^\d{4}-\d{2}-\d{2}$/.test(v)) {
      const [y, m, d] = v.split("-"); return `${d}-${m}-${y}`;
    }
    return v || "—";
  };

  return (
    <Shell>
      <div className="mb-1 flex items-center justify-between gap-2">
        <h1 className="text-lg font-extrabold text-slate-900">{form.title}</h1>
        <button type="button" onClick={() => setTranslit(v => !v)}
          className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-bold ${translit ? "bg-violet-600 text-white" : "bg-slate-200 text-slate-600"}`}>
          മലയാളം ടൈപ്പിംഗ്: {translit ? "ON" : "OFF"}
        </button>
      </div>
      {form.sub && <p className="mb-2 text-sm text-slate-500">{form.sub}</p>}
      <div className="mb-1 flex items-center justify-between text-sm font-semibold text-violet-700">
        <span>ഘട്ടം {step + 1} / {total}</span>
      </div>
      <div className="mb-6 h-2.5 overflow-hidden rounded-full bg-violet-100">
        <div className="h-full rounded-full bg-gradient-to-r from-violet-600 to-fuchsia-500 transition-all duration-300"
          style={{ width: `${((step + 1) / total) * 100}%` }} />
      </div>

      {step === 0 && (
        <p className="mb-5 rounded-xl bg-violet-50 px-4 py-3 text-sm font-semibold text-violet-700">
          എല്ലാ ചോദ്യങ്ങളും optional ആണ് — അറിയാത്തവ ഒഴിച്ചിട്ട് “തുടരുക” അമർത്താം.
          (Every question is optional — leave anything blank and press Continue.)
        </p>
      )}

      {!isReview && current && (
        <>
          <h2 className="mb-1 text-2xl font-extrabold leading-snug text-slate-900">{current.labelMl}</h2>
          {current.labelEn && <p className="mb-5 text-sm text-slate-400">{current.labelEn}</p>}

          {current.type === "text" && (
            <TranslitInput value={values[current.id] || ""} onChange={v => set(current.id, v)}
              placeholder="ഇവിടെ നൽകുക" enabled={translit} />
          )}
          {current.type === "textarea" && (
            <textarea value={values[current.id] || ""} rows={4} placeholder="ഇവിടെ നൽകുക"
              onChange={e => set(current.id, e.target.value)}
              className="w-full rounded-2xl border-2 border-violet-200 bg-white px-4 py-4 text-lg outline-none focus:border-violet-500" />
          )}
          {current.type === "number" && (
            <input value={values[current.id] || ""} inputMode="tel" placeholder="ഇവിടെ നൽകുക"
              onChange={e => set(current.id, e.target.value.replace(/[^0-9+.\- ]/g, "").slice(0, 30))}
              className="w-full rounded-2xl border-2 border-violet-200 bg-white px-4 py-4 text-lg outline-none focus:border-violet-500" />
          )}
          {current.type === "date" && (
            <input type="date" value={values[current.id] || ""}
              onChange={e => set(current.id, e.target.value)}
              className="w-full rounded-2xl border-2 border-violet-200 bg-white px-4 py-4 text-lg outline-none focus:border-violet-500" />
          )}
          {current.type === "tick" && (
            <div className="grid grid-cols-2 gap-3">
              {[["yes", "അതെ ✓"], ["", "അല്ല"]].map(([v, label]) => (
                <button key={label} type="button" onClick={() => set(current.id, v)}
                  className={`rounded-2xl border-2 px-4 py-5 text-xl font-extrabold transition ${(values[current.id] || "") === v
                    ? "border-violet-600 bg-violet-600 text-white" : "border-violet-200 bg-white text-slate-700"}`}>
                  {label}
                </button>
              ))}
            </div>
          )}
          {current.type === "signature" && (
            <>
              <SignaturePad value={values[current.id] || ""} onChange={v => set(current.id, v)} />
              <p className="mt-3 rounded-xl bg-violet-50 px-4 py-3 text-sm font-semibold text-violet-700">
                ഒപ്പിടാൻ പറ്റില്ലെങ്കിൽ ഒഴിച്ചിട്ട് തുടരുക അമർത്താം — print എടുത്ത് കൈകൊണ്ട് ഒപ്പിട്ടാൽ മതി.
                (Signature is optional — you can sign by hand on the printout.)
              </p>
            </>
          )}
        </>
      )}

      {isReview && (
        <>
          <h2 className="mb-1 text-2xl font-extrabold leading-snug text-slate-900">വിവരങ്ങൾ പരിശോധിക്കുക</h2>
          <p className="mb-5 text-sm text-slate-400">Review</p>
          <div className="overflow-hidden rounded-2xl border border-violet-100">
            {form.fields.map((f, i) => (
              <button key={f.id} type="button" onClick={() => setStep(i)}
                className="flex w-full items-start justify-between gap-3 border-b border-violet-50 bg-white px-4 py-3 text-left last:border-0">
                <span className="shrink-0 text-sm font-bold text-slate-500">{f.labelMl}</span>
                <span className="text-right font-semibold text-slate-800">{reviewValue(f)}</span>
              </button>
            ))}
            <p className="bg-violet-50 px-4 py-2 text-xs text-violet-700">തിരുത്താൻ ആ വരിയിൽ തൊടുക. ഉറപ്പാക്കിയ ശേഷം സമർപ്പിക്കുക.</p>
          </div>
        </>
      )}

      {error && <p className="mt-4 rounded-xl bg-rose-50 px-4 py-3 font-semibold text-rose-600" role="alert">{error}</p>}

      <div className="mt-7 flex gap-3">
        {step > 0 && (
          <button type="button" onClick={() => { setError(""); setStep(s => s - 1); }}
            className="flex items-center gap-1 rounded-2xl border-2 border-slate-200 bg-white px-5 py-4 text-lg font-extrabold text-slate-600">
            <ChevronLeft size={20} /> പിന്നോട്ട്
          </button>
        )}
        {!isReview ? (
          <button type="button" onClick={() => { setStep(s => Math.min(s + 1, total - 1)); window.scrollTo({ top: 0 }); }}
            className="flex-1 rounded-2xl bg-emerald-600 px-5 py-4 text-lg font-extrabold text-white shadow-lg shadow-emerald-200 active:bg-emerald-700">
            തുടരുക →
          </button>
        ) : (
          <button type="button" onClick={submit} disabled={busy}
            className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-5 py-4 text-lg font-extrabold text-white shadow-lg shadow-emerald-200 disabled:opacity-50">
            {busy ? <LoaderCircle className="animate-spin" size={20} /> : <Send size={19} />} സമർപ്പിക്കുക
          </button>
        )}
      </div>
    </Shell>
  );
}
