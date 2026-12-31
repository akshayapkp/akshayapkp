"use client";

/* Translator / Smart Text Assistant (staff, full-page via /translator).
   English <-> Malayalam translation uses the free MyMemory service
   (no key needed). AI writing tools (grammar / improve / formal /
   letter / polite / simple / explain / summarize) go through
   /api/text-assistant, which resolves the per-tool Translator AI key
   from Settings -> Connections with main-key fallback. No fake or
   offline result is ever passed off as AI: the only local fallback
   is the labelled basic grammar fix, and it says so on screen. */

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowLeftRight, BookOpenText, Check, Clipboard, ClipboardPaste, Eraser,
  FileText, Languages, Loader2, Mail, MessageCircleHeart, Mic, MicOff,
  RotateCcw, ScanText, Sparkles, Square, Trash2, TriangleAlert, Type,
  Volume2, WandSparkles, X,
} from "lucide-react";

type Language = "English" | "Malayalam";
type Action =
  | "translate" | "grammar" | "improve" | "formal" | "letter"
  | "polite" | "simple" | "explain" | "summarize";

type HistoryItem = {
  id: number;
  input: string;
  output: string;
  action: Action;
  sourceLanguage: Language;
  targetLanguage: Language;
  date: string;
};

const HISTORY_KEY = "smart_text_assistant_history";
const TRANSLATE_LIMIT = 4500;
const AI_LIMIT = 8000;
const MALAYALAM_RE = /[\u0D00-\u0D7F]/;

const ACTION_LABELS: Record<Action, string> = {
  translate: "Translate",
  grammar: "Fix Grammar",
  improve: "Improve",
  formal: "Formal Tone",
  letter: "Make Letter",
  polite: "Polite Message",
  simple: "Simple Words",
  explain: "Explain",
  summarize: "Summarize",
};

/* One-tap centre phrases: tap, it fills + translates. Little typing. */
const QUICK_PHRASES: Array<{ en: string; ml: string }> = [
  { en: "Please bring your Aadhaar card and ration card.", ml: "ദയവായി നിങ്ങളുടെ ആധാർ കാർഡും റേഷൻ കാർഡും കൊണ്ടുവരിക." },
  { en: "Your certificate is ready. Please collect it from the centre.", ml: "നിങ്ങളുടെ സർട്ടിഫിക്കറ്റ് തയ്യാറാണ്. ദയവായി സെന്ററിൽ നിന്ന് വാങ്ങുക." },
  { en: "Please come tomorrow morning with the original documents.", ml: "ദയവായി നാളെ രാവിലെ ഒറിജിനൽ രേഖകളുമായി വരിക." },
  { en: "The application has been submitted successfully.", ml: "അപേക്ഷ വിജയകരമായി സമർപ്പിച്ചു." },
  { en: "Please wait for some time. We will call you.", ml: "ദയവായി കുറച്ച് സമയം കാത്തിരിക്കുക. ഞങ്ങൾ വിളിക്കാം." },
  { en: "Thank you. Please visit again.", ml: "നന്ദി. ദയവായി വീണ്ടും സന്ദർശിക്കുക." },
];

function detectLanguage(text: string): Language | null {
  if (MALAYALAM_RE.test(text)) return "Malayalam";
  if (/[A-Za-z]{2,}/.test(text)) return "English";
  return null;
}

function wordCount(text: string) {
  return text.trim() ? text.trim().split(/\s+/).length : 0;
}

export default function TranslatorTool({ onClose, standalone = false }: { onClose: () => void; standalone?: boolean }) {
  const [source, setSource] = useState<Language>("English");
  const [target, setTarget] = useState<Language>("Malayalam");
  const [input, setInput] = useState("");
  const [output, setOutput] = useState("");
  const [outputAction, setOutputAction] = useState<Action | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingAction, setLoadingAction] = useState<Action | null>(null);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [auto, setAuto] = useState(true);
  const [autoDetect, setAutoDetect] = useState(true);
  const [detected, setDetected] = useState<Language | null>(null);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [copied, setCopied] = useState(false);
  const [speaking, setSpeaking] = useState<"input" | "output" | null>(null);
  const [listening, setListening] = useState(false);
  const [swapSpin, setSwapSpin] = useState(0);

  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seq = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const recognitionRef = useRef<{ stop: () => void } | null>(null);
  const historyRef = useRef<HistoryItem[]>([]);
  historyRef.current = history;

  useEffect(() => {
    try {
      const raw = localStorage.getItem(HISTORY_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          setHistory(parsed.filter((x) => x && typeof x.input === "string" && typeof x.output === "string").slice(0, 20));
        }
      }
    } catch { /* corrupted history is ignored, never blocks the tool */ }
    return () => {
      if (timer.current) clearTimeout(timer.current);
      abortRef.current?.abort();
      recognitionRef.current?.stop();
      if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
    };
  }, []);

  const persistHistory = useCallback((next: HistoryItem[]) => {
    setHistory(next);
    try { localStorage.setItem(HISTORY_KEY, JSON.stringify(next)); } catch { /* storage full/blocked: tool still works */ }
  }, []);

  const saveHistory = useCallback((item: Omit<HistoryItem, "id" | "date">) => {
    const prev = historyRef.current;
    const head = prev[0];
    /* Typing continues: replace the in-progress auto-translate entry
       instead of spamming history with every pause. Exact repeats
       move to the top instead of duplicating. */
    const isContinuation =
      head && head.action === item.action &&
      head.sourceLanguage === item.sourceLanguage &&
      head.targetLanguage === item.targetLanguage &&
      (item.input.startsWith(head.input) || head.input.startsWith(item.input));
    const rest = prev.filter(
      (x) => !(x.input === item.input && x.action === item.action &&
        x.sourceLanguage === item.sourceLanguage && x.targetLanguage === item.targetLanguage)
    );
    const entry: HistoryItem = { ...item, id: Date.now(), date: new Date().toLocaleString() };
    persistHistory([entry, ...(isContinuation ? rest.slice(1) : rest)].slice(0, 20));
  }, [persistHistory]);

  const run = useCallback(async (
    action: Action,
    text: string,
    langs?: { source: Language; target: Language }
  ) => {
    const src = langs?.source ?? source;
    const tgt = langs?.target ?? target;
    if (!text.trim()) {
      setError("Please type or paste some text first. (ആദ്യം ടെക്സ്റ്റ് ടൈപ്പ് ചെയ്യുകയോ പേസ്റ്റ് ചെയ്യുകയോ ചെയ്യുക.)");
      return;
    }
    if (action === "translate" && text.length > TRANSLATE_LIMIT) {
      setError(`Translation is limited to ${TRANSLATE_LIMIT.toLocaleString()} characters at a time — please split the text. AI writing tools accept up to ${AI_LIMIT.toLocaleString()}.`);
      return;
    }
    if (action !== "translate" && text.length > AI_LIMIT) {
      setError(`AI writing tools accept up to ${AI_LIMIT.toLocaleString()} characters at a time — please split the text.`);
      return;
    }
    if (timer.current) clearTimeout(timer.current);
    const mySeq = ++seq.current;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);
    setLoadingAction(action);
    setError("");
    setNote("");
    try {
      const r = await fetch("/api/text-assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, action, sourceLanguage: src, targetLanguage: tgt }),
        signal: controller.signal,
      });
      const d = await r.json().catch(() => ({}));
      if (mySeq !== seq.current) return; // a newer request owns the screen
      if (!r.ok) throw new Error(d.error || "Text processing failed. Please try again.");
      setOutput(typeof d.result === "string" ? d.result : "");
      setOutputAction(action);
      if (d.note) setNote(d.note);
      saveHistory({ input: text, output: d.result, action, sourceLanguage: src, targetLanguage: tgt });
    } catch (e) {
      if (mySeq !== seq.current) return;
      if (e instanceof DOMException && e.name === "AbortError") return;
      setError(e instanceof Error ? e.message : "Text processing failed. Please try again.");
    } finally {
      if (mySeq === seq.current) {
        setLoading(false);
        setLoadingAction(null);
      }
    }
  }, [source, target, saveHistory]);

  const scheduleAuto = useCallback((text: string, langs: { source: Language; target: Language }) => {
    if (timer.current) clearTimeout(timer.current);
    if (auto && text.trim().length >= 2) {
      timer.current = setTimeout(() => run("translate", text, langs), 1100);
    }
  }, [auto, run]);

  const changeInput = (v: string) => {
    setInput(v);
    setCopied(false);
    let langs = { source, target };
    if (autoDetect) {
      const found = detectLanguage(v);
      setDetected(found);
      if (found && found !== source) {
        langs = { source: found, target: found === "English" ? "Malayalam" : "English" };
        setSource(langs.source);
        setTarget(langs.target);
      }
    }
    if (!v.trim()) {
      if (timer.current) clearTimeout(timer.current);
      seq.current++;
      abortRef.current?.abort();
      setLoading(false);
      setOutput("");
      setOutputAction(null);
      setError("");
      return;
    }
    scheduleAuto(v, langs);
  };

  /* Manual language pick: never allow source == target, and a manual
     pick turns auto-detect off so typing does not fight the staff. */
  const pickSource = (lang: Language) => {
    setAutoDetect(false);
    setDetected(null);
    setSource(lang);
    const tgt = lang === target ? (lang === "English" ? "Malayalam" : "English") : target;
    setTarget(tgt);
    if (input.trim()) scheduleAuto(input, { source: lang, target: tgt });
  };
  const pickTarget = (lang: Language) => {
    setTarget(lang);
    const src = lang === source ? (lang === "English" ? "Malayalam" : "English") : source;
    setSource(src);
    if (input.trim()) scheduleAuto(input, { source: src, target: lang });
  };

  const swap = () => {
    setSwapSpin((n) => n + 180);
    const langs = { source: target, target: source };
    setSource(langs.source);
    setTarget(langs.target);
    if (output.trim()) {
      /* Result becomes the new input; old input becomes the result.
         Nothing is lost even when there is no result yet. */
      setInput(output);
      setOutput(input);
      setOutputAction(null);
      setDetected(detectLanguage(output));
    } else if (input.trim()) {
      scheduleAuto(input, langs);
    }
  };

  const clearAll = () => {
    if (timer.current) clearTimeout(timer.current);
    seq.current++;
    abortRef.current?.abort();
    setInput("");
    setOutput("");
    setOutputAction(null);
    setError("");
    setNote("");
    setDetected(null);
    setCopied(false);
    setLoading(false);
  };

  const paste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (!text) {
        setError("Clipboard is empty — copy some text first, then tap Paste.");
        return;
      }
      changeInput(text);
    } catch {
      setError("Paste was blocked by the browser. Click in the box and press Ctrl+V instead.");
    }
  };

  const copyOutput = async () => {
    if (!output) return;
    try {
      await navigator.clipboard.writeText(output);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = output;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand("copy"); } catch { /* copied flag below still confirms the attempt */ }
      document.body.removeChild(ta);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const speak = (which: "input" | "output", text: string, lang: Language) => {
    if (!("speechSynthesis" in window)) {
      setError("Listen (text-to-speech) is not supported in this browser.");
      return;
    }
    if (speaking === which) {
      window.speechSynthesis.cancel();
      setSpeaking(null);
      return;
    }
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = lang === "Malayalam" ? "ml-IN" : "en-IN";
    utter.rate = 0.92;
    utter.onend = () => setSpeaking(null);
    utter.onerror = () => setSpeaking(null);
    setSpeaking(which);
    window.speechSynthesis.speak(utter);
  };

  const toggleMic = () => {
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }
    const w = window as unknown as {
      SpeechRecognition?: new () => unknown;
      webkitSpeechRecognition?: new () => unknown;
    };
    const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Ctor) {
      setError("Voice typing is not supported in this browser. Please type or paste the text.");
      return;
    }
    const rec = new Ctor() as {
      lang: string; interimResults: boolean; continuous: boolean;
      onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
      onend: (() => void) | null; onerror: (() => void) | null;
      start: () => void; stop: () => void;
    };
    rec.lang = source === "Malayalam" ? "ml-IN" : "en-IN";
    rec.interimResults = true;
    rec.continuous = false;
    rec.onresult = (e) => {
      let text = "";
      for (let i = 0; i < e.results.length; i++) text += e.results[i][0].transcript;
      if (text) changeInput(text);
    };
    rec.onend = () => setListening(false);
    rec.onerror = () => {
      setListening(false);
      setError("Voice typing stopped — please check the microphone permission and try again.");
    };
    recognitionRef.current = rec;
    setListening(true);
    try { rec.start(); } catch { setListening(false); }
  };

  const usePhrase = (phrase: { en: string; ml: string }) => {
    const text = source === "English" ? phrase.en : phrase.ml;
    setInput(text);
    setDetected(source);
    run("translate", text);
  };

  const restoreHistory = (item: HistoryItem) => {
    if (timer.current) clearTimeout(timer.current);
    setInput(item.input);
    setOutput(item.output);
    setOutputAction(item.action);
    setSource(item.sourceLanguage);
    setTarget(item.targetLanguage);
    setError("");
    setNote("");
  };

  const sentenceCase = (v: string) => v.toLowerCase().replace(/(^\s*\p{L}|[.!?]\s+\p{L})/gu, (m) => m.toUpperCase());
  const titleCase = (v: string) => v.toLowerCase().replace(/(^|\s)\p{L}/gu, (m) => m.toUpperCase());
  const alternating = (v: string) => { let i = 0; return v.split("").map((ch) => /[A-Za-z]/.test(ch) ? (i++ % 2 ? ch.toUpperCase() : ch.toLowerCase()) : ch).join(""); };

  const aiActions: Array<{ action: Action; icon: React.ReactNode; hint: string }> = [
    { action: "grammar", icon: <Check size={15} />, hint: "Spelling + grammar" },
    { action: "improve", icon: <Sparkles size={15} />, hint: "Clearer writing" },
    { action: "formal", icon: <FileText size={15} />, hint: "Official tone" },
    { action: "letter", icon: <Mail size={15} />, hint: "Application format" },
    { action: "polite", icon: <MessageCircleHeart size={15} />, hint: "Customer message" },
    { action: "simple", icon: <Type size={15} />, hint: "Easy words" },
    { action: "explain", icon: <BookOpenText size={15} />, hint: "Meaning, simply" },
    { action: "summarize", icon: <ScanText size={15} />, hint: "Short version" },
  ];

  const overTranslate = input.length > TRANSLATE_LIMIT;
  const limitPct = Math.min(100, (input.length / TRANSLATE_LIMIT) * 100);
  const hasInput = Boolean(input.trim());

  const langSelect = (value: Language, onPick: (l: Language) => void, label: string) => (
    <label className="flex min-w-0 flex-1 items-center gap-2 sm:flex-none">
      <span className="sr-only">{label}</span>
      <select
        aria-label={label}
        value={value}
        onChange={(e) => onPick(e.target.value as Language)}
        className="w-full cursor-pointer rounded-2xl border border-indigo-200 bg-white px-4 py-3 text-sm font-extrabold text-slate-800 shadow-sm outline-none transition hover:border-indigo-400 focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/15 dark:border-slate-700 dark:bg-slate-900 dark:text-white sm:w-56"
      >
        <option value="English">English</option>
        <option value="Malayalam">മലയാളം</option>
      </select>
    </label>
  );

  const iconBtn =
    "inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-bold transition active:scale-95 disabled:cursor-not-allowed disabled:opacity-40";

  return (
    <div className={standalone
      ? "relative flex h-full min-h-0 w-full justify-center overflow-hidden bg-gradient-to-br from-indigo-50 via-slate-50 to-teal-50 dark:from-slate-950 dark:via-slate-950 dark:to-indigo-950"
      : "fixed inset-0 z-[99999] flex items-center justify-center bg-slate-950/60 p-3 backdrop-blur-sm"}>
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        <div className="premium-float absolute -left-24 -top-24 h-80 w-80 rounded-full bg-indigo-500/20 blur-3xl dark:bg-indigo-500/25" />
        <div className="absolute right-0 top-1/3 h-80 w-80 rounded-full bg-teal-400/15 blur-3xl dark:bg-teal-400/10" />
        <div className="absolute bottom-0 left-1/3 h-64 w-64 rounded-full bg-amber-400/15 blur-3xl dark:bg-amber-400/10" />
      </div>

      <div className={standalone
        ? "relative flex h-full min-h-0 w-full max-w-[1500px] flex-col overflow-hidden"
        : "premium-enter relative flex max-h-[94vh] w-full max-w-6xl flex-col overflow-hidden rounded-3xl border border-white/80 bg-white/95 shadow-[0_30px_100px_rgba(15,23,42,0.28)] backdrop-blur-2xl dark:border-slate-700 dark:bg-slate-900/95"}>
        <div className="relative shrink-0 overflow-hidden bg-gradient-to-br from-indigo-700 via-teal-700 to-amber-600 px-4 py-3 text-white shadow-lg sm:px-6 sm:py-3.5">
          <div className="premium-shimmer pointer-events-none absolute inset-0" aria-hidden="true" />
          <div className="pointer-events-none absolute -right-10 -top-16 h-48 w-48 rounded-full bg-white/15 blur-2xl" aria-hidden="true" />
          <div className="relative flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <span className="premium-tilt flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white/15 shadow-inner ring-1 ring-white/30">
                <Languages size={24} />
              </span>
              <div className="min-w-0">
                <h2 className="flex items-center gap-2 truncate text-lg font-black tracking-tight sm:text-2xl">
                  Translator <span className="hidden text-amber-200 sm:inline">•</span>
                  <span className="hidden sm:inline">വിവർത്തനം</span>
                  <Sparkles size={16} className="shrink-0 text-amber-200" />
                </h2>
                <p className="text-xs font-semibold leading-5 text-indigo-50/95 sm:text-sm">
                  English ↔ മലയാളം • Smart Text Assistant for letters &amp; messages
                </p>
              </div>
            </div>
            {!standalone && (
              <button onClick={onClose} className="shrink-0 rounded-xl bg-white/15 px-3 py-2 text-sm font-bold ring-1 ring-white/25 transition hover:-translate-y-0.5 hover:bg-white/25">
                Close
              </button>
            )}
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-3 sm:p-4">
          <div className="premium-enter mb-3 rounded-3xl border border-white/70 bg-white/85 p-3 shadow-[0_14px_40px_rgba(30,41,82,0.10)] backdrop-blur dark:border-slate-700/70 dark:bg-slate-900/85 sm:p-4">
            <div className="flex flex-wrap items-center gap-2 sm:gap-3">
              {langSelect(source, pickSource, "From language")}
              <button
                type="button"
                onClick={swap}
                aria-label="Swap languages"
                title="Swap languages"
                className="shrink-0 rounded-2xl bg-gradient-to-br from-indigo-600 to-teal-600 p-3 text-white shadow-md shadow-indigo-600/25 transition hover:shadow-lg active:scale-90"
              >
                <span className="block transition-transform duration-500" style={{ transform: `rotate(${swapSpin}deg)` }}>
                  <ArrowLeftRight size={18} />
                </span>
              </button>
              {langSelect(target, pickTarget, "To language")}
              <div className="ml-auto flex flex-wrap items-center gap-x-4 gap-y-2">
                <label className="flex cursor-pointer items-center gap-2 text-xs font-bold text-slate-600 dark:text-slate-300">
                  <input type="checkbox" checked={autoDetect} onChange={(e) => setAutoDetect(e.target.checked)} className="h-4 w-4 accent-indigo-600" />
                  Auto-detect language
                </label>
                <label className="flex cursor-pointer items-center gap-2 text-xs font-bold text-slate-600 dark:text-slate-300">
                  <input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} className="h-4 w-4 accent-indigo-600" />
                  Auto translate
                </label>
              </div>
            </div>
            {detected && autoDetect && hasInput && (
              <p className="mt-2 text-[11px] font-semibold text-teal-700 dark:text-teal-300" role="status">
                Detected: {detected === "Malayalam" ? "മലയാളം" : "English"} → translating to {target === "Malayalam" ? "മലയാളം" : "English"}
              </p>
            )}
            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-black uppercase tracking-wider text-slate-400 dark:text-slate-500">Quick phrases:</span>
              {QUICK_PHRASES.map((p) => (
                <button
                  key={p.en}
                  type="button"
                  onClick={() => usePhrase(p)}
                  className="max-w-full truncate rounded-full border border-teal-200 bg-teal-50 px-3 py-1.5 text-[11px] font-semibold text-teal-800 transition hover:-translate-y-0.5 hover:bg-teal-100 dark:border-teal-500/30 dark:bg-teal-500/10 dark:text-teal-200 dark:hover:bg-teal-500/20"
                  title={source === "English" ? p.en : p.ml}
                >
                  {source === "English" ? p.en : p.ml}
                </button>
              ))}
            </div>
          </div>

          <div className="grid gap-3 lg:grid-cols-2">
            <section className="premium-enter flex flex-col overflow-hidden rounded-3xl border border-white/70 bg-white/90 shadow-[0_14px_40px_rgba(30,41,82,0.10)] dark:border-slate-700/70 dark:bg-slate-900/90" aria-label="Text to translate">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-2.5 dark:border-slate-800">
                <b className="text-sm text-slate-800 dark:text-white">{source === "Malayalam" ? "മലയാളം" : "English"}</b>
                <div className="flex items-center gap-1">
                  <button type="button" onClick={paste} className={`${iconBtn} bg-indigo-50 text-indigo-700 hover:bg-indigo-100 dark:bg-slate-800 dark:text-indigo-200 dark:hover:bg-slate-700`}>
                    <ClipboardPaste size={13} /> Paste
                  </button>
                  <button type="button" onClick={toggleMic} aria-pressed={listening} className={`${iconBtn} ${listening ? "animate-pulse bg-red-100 text-red-700 dark:bg-red-500/20 dark:text-red-200" : "bg-indigo-50 text-indigo-700 hover:bg-indigo-100 dark:bg-slate-800 dark:text-indigo-200 dark:hover:bg-slate-700"}`}>
                    {listening ? <MicOff size={13} /> : <Mic size={13} />} {listening ? "Listening…" : "Voice"}
                  </button>
                  <button type="button" onClick={() => speak("input", input, source)} disabled={!hasInput} className={`${iconBtn} bg-indigo-50 text-indigo-700 hover:bg-indigo-100 dark:bg-slate-800 dark:text-indigo-200 dark:hover:bg-slate-700`}>
                    {speaking === "input" ? <Square size={13} /> : <Volume2 size={13} />} Listen
                  </button>
                  <button type="button" onClick={clearAll} disabled={!hasInput && !output} className={`${iconBtn} text-slate-500 hover:bg-slate-100 hover:text-red-600 dark:text-slate-400 dark:hover:bg-slate-800`}>
                    <Eraser size={13} /> Clear
                  </button>
                </div>
              </div>
              <label className="sr-only" htmlFor="translator-input">Text to translate</label>
              <textarea
                id="translator-input"
                value={input}
                onChange={(e) => changeInput(e.target.value)}
                onKeyDown={(e) => { if ((e.ctrlKey || e.metaKey) && e.key === "Enter") run("translate", input); }}
                placeholder={source === "English" ? "Type or paste English text here… (Ctrl+Enter to translate)" : "മലയാളം ഇവിടെ ടൈപ്പ് ചെയ്യുകയോ പേസ്റ്റ് ചെയ്യുകയോ ചെയ്യുക…"}
                className="min-h-[170px] w-full flex-1 resize-y border-0 bg-transparent p-4 text-[15px] leading-7 text-slate-800 outline-none placeholder:text-slate-400 dark:text-slate-100 dark:placeholder:text-slate-500 lg:min-h-[185px]"
              />
              <div className="border-t border-slate-100 px-4 py-2 dark:border-slate-800">
                <div className="flex justify-between text-[11px] font-semibold text-slate-400 dark:text-slate-500">
                  <span className={overTranslate ? "font-black text-red-500" : ""}>
                    {input.length.toLocaleString()} / {TRANSLATE_LIMIT.toLocaleString()} chars{overTranslate ? " — too long to translate, split it" : ""}
                  </span>
                  <span>{wordCount(input)} words</span>
                </div>
                <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800" aria-hidden="true">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${overTranslate ? "bg-red-500" : limitPct > 85 ? "bg-amber-500" : "bg-gradient-to-r from-indigo-500 to-teal-500"}`}
                    style={{ width: `${limitPct}%` }}
                  />
                </div>
              </div>
            </section>

            <section className="premium-enter flex flex-col overflow-hidden rounded-3xl border border-teal-100 bg-gradient-to-b from-white to-teal-50/60 shadow-[0_14px_40px_rgba(13,84,73,0.12)] dark:border-slate-700/70 dark:from-slate-900 dark:to-teal-950/40" style={{ animationDelay: "80ms" }} aria-label="Result">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-2.5 dark:border-slate-800">
                <b className="flex items-center gap-2 text-sm text-slate-800 dark:text-white">
                  {outputAction && outputAction !== "translate" ? ACTION_LABELS[outputAction] : target === "Malayalam" ? "മലയാളം" : "English"}
                  {loading && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-black text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-200">
                      <Loader2 size={11} className="animate-spin" /> {loadingAction ? ACTION_LABELS[loadingAction] : "Working"}…
                    </span>
                  )}
                </b>
                <div className="flex items-center gap-1">
                  <button type="button" onClick={() => speak("output", output, target)} disabled={!output} className={`${iconBtn} bg-teal-50 text-teal-700 hover:bg-teal-100 dark:bg-slate-800 dark:text-teal-200 dark:hover:bg-slate-700`}>
                    {speaking === "output" ? <Square size={13} /> : <Volume2 size={13} />} Listen
                  </button>
                  <button type="button" onClick={swap} disabled={!output} className={`${iconBtn} bg-teal-50 text-teal-700 hover:bg-teal-100 dark:bg-slate-800 dark:text-teal-200 dark:hover:bg-slate-700`} title="Use this result as the new input">
                    <RotateCcw size={13} /> Use as input
                  </button>
                  <button type="button" onClick={copyOutput} disabled={!output} className={`${iconBtn} ${copied ? "bg-emerald-500 text-white" : "bg-gradient-to-r from-indigo-600 to-teal-600 text-white shadow-sm hover:shadow"}`}>
                    {copied ? <Check size={13} /> : <Clipboard size={13} />} {copied ? "Copied!" : "Copy"}
                  </button>
                </div>
              </div>
              <div
                aria-live="polite"
                className={`min-h-[170px] flex-1 whitespace-pre-wrap p-4 text-[15px] leading-7 text-slate-800 transition-opacity dark:text-slate-100 lg:min-h-[185px] ${loading && output ? "opacity-50" : ""}`}
              >
                {output || (loading
                  ? <span className="flex h-full min-h-[140px] items-center justify-center gap-2 text-sm font-semibold text-slate-400 dark:text-slate-500"><Loader2 size={18} className="animate-spin" /> Processing…</span>
                  : <span className="text-slate-400 dark:text-slate-500">Your result will appear here…{auto ? " Start typing and it translates automatically." : ""}</span>)}
              </div>
              <div className="flex justify-between border-t border-slate-100 px-4 py-2 text-[11px] font-semibold text-slate-400 dark:border-slate-800 dark:text-slate-500">
                <span>{output.length.toLocaleString()} chars</span>
                <span>{wordCount(output)} words</span>
              </div>
            </section>
          </div>

          <div className="premium-enter mt-4 rounded-3xl border border-white/70 bg-white/85 p-4 shadow-[0_14px_40px_rgba(30,41,82,0.10)] dark:border-slate-700/70 dark:bg-slate-900/85" style={{ animationDelay: "140ms" }}>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => run("translate", input)}
                disabled={loading || !hasInput}
                className="inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-indigo-600 via-teal-600 to-amber-500 px-6 py-3 text-sm font-black text-white shadow-lg shadow-indigo-600/25 transition hover:-translate-y-0.5 hover:shadow-xl active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:translate-y-0"
              >
                {loadingAction === "translate" ? <Loader2 size={16} className="animate-spin" /> : <Languages size={16} />}
                Translate {source === "English" ? "→ മലയാളം" : "→ English"}
              </button>
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                {hasInput ? "Or polish the writing with AI below — same language, better words." : "Type or paste text above, then translate or use an AI writing tool."}
              </p>
            </div>

            <div className="mb-2 mt-4 flex items-center gap-2 text-xs font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
              <WandSparkles size={14} className="text-indigo-500" /> AI Writing Help — Tone &amp; Polish
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {aiActions.map(({ action, icon, hint }) => (
                <button
                  key={action}
                  type="button"
                  onClick={() => run(action, input)}
                  disabled={loading || !hasInput}
                  className="group rounded-2xl border border-slate-200 bg-white px-3 py-2 text-left transition hover:-translate-y-0.5 hover:border-indigo-300 hover:bg-indigo-50 hover:shadow-md active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:translate-y-0 dark:border-slate-700 dark:bg-slate-900 dark:hover:border-indigo-500/50 dark:hover:bg-slate-800"
                >
                  <span className="flex items-center gap-1.5 text-xs font-extrabold text-slate-700 dark:text-slate-100">
                    <span className="text-indigo-600 transition group-hover:scale-110 dark:text-indigo-300">
                      {loadingAction === action ? <Loader2 size={15} className="animate-spin" /> : icon}
                    </span>
                    {ACTION_LABELS[action]}
                  </span>
                  <span className="mt-0.5 block text-[10px] font-semibold text-slate-400 dark:text-slate-500">{hint}</span>
                </button>
              ))}
            </div>

            {error && (
              <p role="alert" className="mt-4 flex flex-wrap items-center gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs font-bold text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
                <TriangleAlert size={14} className="shrink-0" /> <span className="min-w-0 flex-1">{error}</span>
                {hasInput && (
                  <button type="button" onClick={() => run("translate", input)} className="shrink-0 rounded-lg bg-amber-500 px-2.5 py-1 font-black text-white transition hover:bg-amber-600 active:scale-95">
                    Retry
                  </button>
                )}
              </p>
            )}
            {note && (
              <p role="status" className="mt-3 rounded-2xl border border-sky-200 bg-sky-50 px-3 py-2.5 text-xs font-bold text-sky-800 dark:border-sky-500/30 dark:bg-sky-500/10 dark:text-sky-200">
                {note}
              </p>
            )}
            <p className="mt-3 text-[11px] leading-5 text-slate-500 dark:text-slate-400">
              Privacy: translation text is sent to the MyMemory free translation service — it leaves this computer, so do not paste passwords or very private details.
              AI writing tools send the text to the AI connected in Settings → Connections (Translator AI key, or the main AI key); if no AI is connected you will see a clear message,
              and Fix Grammar may use a basic local fix on this computer instead — it is labelled when that happens.
            </p>
          </div>

          <details className="premium-enter mt-4 rounded-3xl border border-white/70 bg-white/85 p-4 shadow-sm dark:border-slate-700/70 dark:bg-slate-900/85" style={{ animationDelay: "200ms" }}>
            <summary className="cursor-pointer text-xs font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Text Case Tools
            </summary>
            <div className="mt-3 flex flex-wrap gap-2">
              {([
                ["lowercase", () => setInput(input.toLowerCase())],
                ["UPPERCASE", () => setInput(input.toUpperCase())],
                ["Sentence case", () => setInput(sentenceCase(input))],
                ["Title Case", () => setInput(titleCase(input))],
                ["aLtErNaTiNg", () => setInput(alternating(input))],
                ["Output lowercase", () => setOutput(output.toLowerCase())],
                ["Output UPPERCASE", () => setOutput(output.toUpperCase())],
                ["Output Sentence", () => setOutput(sentenceCase(output))],
              ] as Array<[string, () => void]>).map(([label, fn]) => (
                <button key={label} type="button" onClick={fn} className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600 transition hover:border-indigo-300 hover:bg-indigo-50 active:scale-95 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800">
                  {label}
                </button>
              ))}
            </div>
          </details>

          {history.length > 0 && (
            <div className="premium-enter mt-4 rounded-3xl border border-white/70 bg-white/85 p-4 shadow-sm dark:border-slate-700/70 dark:bg-slate-900/85" style={{ animationDelay: "260ms" }}>
              <div className="mb-3 flex items-center justify-between">
                <b className="text-xs font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Recent — saved on this computer only
                </b>
                <button
                  type="button"
                  onClick={() => persistHistory([])}
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-bold text-red-500 transition hover:bg-red-50 dark:hover:bg-red-500/10"
                >
                  <Trash2 size={13} /> Clear all
                </button>
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                {history.map((item) => (
                  <div key={item.id} className="group relative rounded-2xl bg-slate-50 transition hover:bg-indigo-50 dark:bg-slate-800/70 dark:hover:bg-slate-800">
                    <button type="button" onClick={() => restoreHistory(item)} className="block w-full p-3 pr-9 text-left">
                      <span className="mb-1 flex flex-wrap items-center gap-1.5 text-[10px] font-black uppercase tracking-wide text-indigo-600 dark:text-indigo-300">
                        {ACTION_LABELS[item.action] || item.action}
                        <span className="font-semibold normal-case tracking-normal text-slate-400 dark:text-slate-500">
                          {item.sourceLanguage} → {item.targetLanguage} • {item.date}
                        </span>
                      </span>
                      <span className="block truncate text-xs font-semibold text-slate-700 dark:text-slate-200">{item.input}</span>
                      <span className="block truncate text-xs text-slate-500 dark:text-slate-400">{item.output}</span>
                    </button>
                    <button
                      type="button"
                      aria-label="Delete this history item"
                      onClick={() => persistHistory(historyRef.current.filter((x) => x.id !== item.id))}
                      className="absolute right-2 top-2 rounded-lg p-1 text-slate-300 transition hover:bg-red-100 hover:text-red-500 dark:text-slate-600 dark:hover:bg-red-500/15"
                    >
                      <X size={13} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
