"use client";

/**
 * Floating AI assistant for staff pages (dashboard + staff tools).
 * Sits in the bottom-right corner where Petty used to be; Petty moved
 * to bottom-left. Answers are grounded in the Portal Websites
 * catalogue via /api/staff-assistant (Gemini when configured, local
 * catalogue answer otherwise). Staff only: renders nothing without a
 * logged-in staff member, and is never mounted on the homepage.
 */

import React, { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  Bot,
  Copy,
  Eraser,
  ExternalLink,
  MessageCircleQuestion,
  Minus,
  Send,
  Sparkles,
  X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useFeatureAccess } from "@/app/components/FeatureGate";
import { currentStaffName } from "@/app/dashboard/lib/pettyService";
import {
  CHAT_GREETED_SESSION_KEY,
  CHAT_STORAGE_KEY,
  GREETING_ID,
  appendMessage,
  clearedMessages,
  messagesOnOpen,
  parseSavedMessages,
  persistedMessages,
} from "@/lib/staff-assistant/chat-state";
import {
  AADHAAR_NUMBER_WARNING,
  CHECKLIST_CHIPS,
  addChecklistItem,
  annexureDraftHtml,
  checklistPrintHtml,
  checklistProgress,
  checklistShareText,
  containsAadhaarNumber,
  documentSuggestions,
  parseAadhaarNameQuery,
  removeChecklistItem,
  reportPrintHtml,
  reportShareText,
  toggleChecklistItem,
  type AadhaarAnswers,
  type AadhaarReport,
  type Checklist,
} from "@/lib/staff-assistant/aadhaar-assistant";

type Source = { name: string; ml: string; portalName: string; portalUrl: string; toolHref: string };
type Msg = {
  id: string;
  role: "user" | "assistant";
  text: string;
  sources?: Source[];
  mode?: string;
  /** Tool-control: navigate here after showing the confirm bubble. */
  action?: { href: string; label: string };
  /** Tool-control ambiguous: tappable choices, each re-asks its command. */
  choices?: { label: string; command: string }[];
  /** Aadhaar mode report card (SOP engine verdict). */
  aadhaarReport?: AadhaarReport;
  /** Document Checklist (editable copy, this customer only). */
  checklist?: Checklist;
  docPool?: Array<{ en: string; ml: string }>;
};


const subscribeToLogin = (onChange: () => void) => {
  window.addEventListener("storage", onChange);
  return () => window.removeEventListener("storage", onChange);
};

const GREETING: Msg = {
  id: GREETING_ID,
  role: "assistant",
  text: "നമസ്കാരം! ഞാൻ AKSHAYA assistant ആണ്. Tool തുറക്കാനും പറയാം — ഉദാ: \"PDF Editor open ആക്കൂ\", \"Service Entry open ആക്കൂ\", \"Aadhaar Gazette tool open ആക്കൂ\". Service സംശയങ്ങളും report-ഉം ചോദിക്കാം — ഉദാ: \"ഇന്നത്തെ service charge എത്ര?\", \"Credit balance എത്ര?\"\n\nനിങ്ങളുടെ login-ലെ data മാത്രമേ കാണിക്കൂ. Customer-ന്റെ Aadhaar / mobile / password ഇവിടെ type ചെയ്യരുത്.",
};

function renderText(text: string) {
  return text.split("\n").map((line, i) => {
    const parts = line.split(/(\*\*[^*]+\*\*)/g).map((part, j) =>
      part.startsWith("**") && part.endsWith("**") ? (
        <strong key={j}>{part.slice(2, -2)}</strong>
      ) : (
        <React.Fragment key={j}>{part}</React.Fragment>
      ),
    );
    return (
      <p key={i} className={line.trim() ? "mb-1 last:mb-0" : "mb-2"}>
        {parts}
      </p>
    );
  });
}

export default function StaffAssistant() {
  const router = useRouter();
  const staffName = useSyncExternalStore(subscribeToLogin, currentStaffName, () => "");
  const featureAccess = useFeatureAccess("Staff AI Chatbot"); // Feature Permissions toggle
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [copiedId, setCopiedId] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const loadedRef = useRef(false);
  const askGenRef = useRef(0);
  const idCounterRef = useRef(0);
  const nextId = (prefix: string) => `${prefix}-${Date.now()}-${++idCounterRef.current}`;

  useEffect(() => {
    if (loadedRef.current) return;
    loadedRef.current = true;
    try {
      setMessages(parseSavedMessages<Msg>(localStorage.getItem(CHAT_STORAGE_KEY)));
    } catch {
      /* fresh chat */
    }
    setHydrated(true);
  }, []);

  // Greeting only on the first panel open of this browser session and
  // only when there is no history. Clear Chat sets the same session
  // flag, so the greeting never comes back after a clear/reopen/reload
  // in this session; a brand-new session with empty history greets once.
  useEffect(() => {
    if (!open || !hydrated) return;
    let greeted = false;
    try {
      greeted = sessionStorage.getItem(CHAT_GREETED_SESSION_KEY) === "1";
      sessionStorage.setItem(CHAT_GREETED_SESSION_KEY, "1");
    } catch {
      /* session storage blocked — greeting once per mount at most */
    }
    setMessages((prev) => messagesOnOpen(prev, greeted, GREETING));
  }, [open, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    try {
      const toSave = persistedMessages(messages).map(
        ({ aadhaarReport: _r, checklist: _c, docPool: _d, ...rest }) => rest,
      );
      if (toSave.length) localStorage.setItem(CHAT_STORAGE_KEY, JSON.stringify(toSave));
      else localStorage.removeItem(CHAT_STORAGE_KEY);
    } catch {
      /* storage full/blocked — chat still works in session */
    }
  }, [messages, hydrated]);

  // Normal chat order: chronological, newest at the bottom, kept in view.
  useEffect(() => {
    if (!open) return;
    const raf = window.requestAnimationFrame(() => {
      const el = scrollRef.current;
      if (el) el.scrollTop = el.scrollHeight;
    });
    return () => window.cancelAnimationFrame(raf);
  }, [messages, busy, open]);

  useEffect(() => {
    if (open) window.setTimeout(() => inputRef.current?.focus(), 80);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  if (!staffName || featureAccess !== true) return null;

  const ask = async (
    raw: string,
    aadhaarPayload?: { oldName: string; newName: string; answers: AadhaarAnswers },
  ) => {
    const question = raw.trim();
    if (!question || busy) return;
    if (containsAadhaarNumber(question)) {
      // Never appended, persisted or sent — warning only.
      setInput("");
      setMessages((prev) =>
        appendMessage(prev, {
          id: nextId("a"),
          role: "assistant",
          text: AADHAAR_NUMBER_WARNING,
          mode: "aadhaar-blocked",
        }),
      );
      return;
    }
    const gen = askGenRef.current;
    const userMsg: Msg = { id: nextId("u"), role: "user", text: question };
    const history = messages
      // Aadhaar name-check exchanges stay out of AI history entirely.
      .filter(
        (m) =>
          m.id !== GREETING_ID &&
          !m.aadhaarReport &&
          !parseAadhaarNameQuery(m.text),
      )
      .slice(-6)
      .map((m) => ({ role: m.role, text: m.text }));
    setMessages((prev) => appendMessage(prev, userMsg));
    setInput("");
    setBusy(true);
    try {
      const res = await fetch("/api/staff-assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question, history, aadhaar: aadhaarPayload }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || "Assistant unavailable");
      const action =
        data.action && typeof data.action.href === "string" && data.action.href.startsWith("/")
          ? { href: data.action.href, label: String(data.action.label || "") }
          : undefined;
      if (gen !== askGenRef.current) return; // cleared while waiting
      setMessages((prev) =>
        appendMessage(prev, {
          id: nextId("a"),
          role: "assistant",
          text: String(data.answer || ""),
          sources: Array.isArray(data.sources) ? data.sources : [],
          mode: data.mode,
          action,
          choices: Array.isArray(data.choices) ? data.choices : undefined,
          aadhaarReport: data.aadhaarReport || undefined,
          checklist: data.checklist || undefined,
          docPool: Array.isArray(data.docPool) ? data.docPool : undefined,
        }),
      );
      if (action) {
        // Confirm bubble first ("PDF Editor തുറക്കുന്നു…"), then open
        // the tool full-page and close the panel.
        window.setTimeout(() => {
          setOpen(false);
          router.push(action.href);
        }, 800);
      }
    } catch (err) {
      if (gen !== askGenRef.current) return; // cleared while waiting
      setMessages((prev) =>
        appendMessage(prev, {
          id: nextId("a"),
          role: "assistant",
          text:
            err instanceof Error
              ? err.message
              : "ഇപ്പോൾ ഉത്തരം കിട്ടിയില്ല. വീണ്ടും ശ്രമിക്കൂ, അല്ലെങ്കിൽ Portal Websites tool-ൽ search ചെയ്യൂ.",
        }),
      );
    } finally {
      setBusy(false);
    }
  };

  const clearChat = () => {
    // Entire history gone — messages, greeting, persisted copy — and
    // any in-flight answer is discarded. Panel is left fully empty.
    askGenRef.current++;
    setBusy(false);
    setInput("");
    setMessages(clearedMessages<Msg>());
    try {
      localStorage.removeItem(CHAT_STORAGE_KEY);
      sessionStorage.setItem(CHAT_GREETED_SESSION_KEY, "1");
    } catch {
      /* ignore */
    }
  };

  const copyMsg = async (msg: Msg) => {
    try {
      await navigator.clipboard.writeText(msg.text.replace(/\*\*/g, ""));
      setCopiedId(msg.id);
      window.setTimeout(() => setCopiedId(""), 1500);
    } catch {
      /* clipboard blocked */
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="AI Assistant — staff doubts chatbot"
        aria-expanded={open}
        title="AI Assistant — സംശയങ്ങൾ ചോദിക്കൂ"
        data-testid="staff-assistant-button"
        data-intro-hide="button"
        className="fixed bottom-6 right-6 z-[90] flex h-14 w-14 cursor-pointer flex-col items-center justify-center gap-0 rounded-full border border-cyan-300/70 bg-gradient-to-br from-indigo-600 via-violet-600 to-fuchsia-600 text-white shadow-xl shadow-violet-950/40 transition-all hover:-translate-y-0.5 hover:shadow-2xl active:scale-95 motion-reduce:transition-none"
      >
        <MessageCircleQuestion size={20} strokeWidth={2.4} />
        <span className="text-[9px] font-black uppercase tracking-[0.14em] leading-none">Ask AI</span>
        <span className="absolute -right-0.5 -top-0.5 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-emerald-400 ring-2 ring-white dark:ring-[#171233]">
          <Sparkles size={9} className="text-emerald-900" />
        </span>
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="AKSHAYA AI Assistant"
          data-testid="staff-assistant-panel"
          className="fixed inset-0 z-[96] flex flex-col overflow-hidden bg-white shadow-2xl shadow-violet-950/40 dark:bg-[#171233] sm:inset-auto sm:bottom-24 sm:right-6 sm:h-[min(640px,calc(100dvh-8rem))] sm:w-[400px] sm:max-w-[calc(100vw-2rem)] sm:rounded-3xl sm:border sm:border-violet-200/80 dark:sm:border-amber-300/25"
        >
          <div className="flex items-center gap-3 bg-gradient-to-r from-indigo-700 via-violet-700 to-fuchsia-700 px-4 py-3 text-white">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/15 ring-1 ring-white/30">
              <Bot size={22} />
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="truncate text-[15px] font-black tracking-tight">AKSHAYA Assistant</h2>
              <p className="truncate text-[11px] font-semibold text-violet-100/90">
                Staff സംശയങ്ങൾ • {staffName}
              </p>
            </div>
            <button
              type="button"
              onClick={clearChat}
              aria-label="Clear chat"
              title="Clear chat"
              className="cursor-pointer rounded-full p-2 transition hover:bg-white/15"
            >
              <Eraser size={17} />
            </button>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Minimize assistant"
              title="Minimize"
              className="cursor-pointer rounded-full p-2 transition hover:bg-white/15"
            >
              <Minus size={17} />
            </button>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close assistant"
              className="cursor-pointer rounded-full p-2 transition hover:bg-white/15"
            >
              <X size={17} />
            </button>
          </div>

          <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto bg-violet-50/60 px-3 py-3 dark:bg-white/[0.03]">
            <div className="flex min-h-full flex-col">
              <div className="flex-1" aria-hidden="true" />
            {messages.map((msg) => (
              <div key={msg.id} className={`mb-3 flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}>
                <div
                  className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-[13.5px] leading-relaxed shadow-sm ${
                    msg.role === "user"
                      ? "rounded-br-md bg-gradient-to-br from-violet-600 to-fuchsia-600 text-white"
                      : "rounded-bl-md border border-violet-100 bg-white text-slate-800 dark:border-white/10 dark:bg-white/[0.07] dark:text-violet-50"
                  }`}
                >
                  {renderText(msg.text)}
                  {msg.role === "assistant" && msg.sources && msg.sources.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5 border-t border-violet-100 pt-2 dark:border-white/10">
                      {msg.sources.slice(0, 3).map((s) => (
                        <a
                          key={s.name}
                          href={s.toolHref}
                          className="inline-flex items-center gap-1 rounded-full bg-violet-100 px-2 py-1 text-[10.5px] font-bold text-violet-800 transition hover:bg-violet-200 dark:bg-white/10 dark:text-violet-100"
                        >
                          {s.name} <ExternalLink size={10} />
                        </a>
                      ))}
                    </div>
                  )}
                  {msg.role === "assistant" && msg.choices && msg.choices.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5 border-t border-violet-100 pt-2 dark:border-white/10">
                      {msg.choices.map((choice) => (
                        <button
                          key={choice.command}
                          type="button"
                          disabled={busy}
                          onClick={() => void ask(choice.command)}
                          className="cursor-pointer rounded-full bg-gradient-to-r from-violet-600 to-fuchsia-600 px-3 py-1.5 text-[12px] font-bold text-white shadow-sm transition hover:scale-[1.03] active:scale-95 disabled:opacity-50 motion-reduce:transition-none"
                        >
                          {choice.label}
                        </button>
                      ))}
                    </div>
                  )}
                  {msg.role === "assistant" && msg.aadhaarReport && (
                    <AadhaarReportCard
                      report={msg.aadhaarReport}
                      busy={busy}
                      onClarify={(answers) =>
                        void ask(
                          msg.aadhaarReport!.clarify?.options.find(
                            (o) =>
                              o.value ===
                              answers[msg.aadhaarReport!.clarify!.kind],
                          )?.label || "Aadhaar name check",
                          {
                            oldName: msg.aadhaarReport!.oldName,
                            newName: msg.aadhaarReport!.newName,
                            answers: { ...msg.aadhaarReport!.answers, ...answers },
                          },
                        )
                      }
                      onNavigate={(href) => {
                        setOpen(false);
                        router.push(href);
                      }}
                    />
                  )}
                  {msg.role === "assistant" && msg.checklist && (
                    <ChecklistCard initial={msg.checklist} docPool={msg.docPool || []} />
                  )}
                  {msg.role === "assistant" && msg.id !== GREETING_ID && (
                    <button
                      type="button"
                      onClick={() => void copyMsg(msg)}
                      className="mt-1.5 inline-flex cursor-pointer items-center gap-1 text-[10.5px] font-bold text-violet-500 transition hover:text-violet-700 dark:text-violet-300"
                    >
                      <Copy size={11} /> {copiedId === msg.id ? "Copied ✓" : "Copy answer"}
                    </button>
                  )}
                </div>
              </div>
            ))}
            {busy && (
              <div className="mb-3 flex justify-start" aria-label="Assistant is typing">
                <div className="flex items-center gap-1.5 rounded-2xl rounded-bl-md border border-violet-100 bg-white px-4 py-3 dark:border-white/10 dark:bg-white/[0.07]">
                  {[0, 1, 2].map((i) => (
                    <span
                      key={i}
                      className="h-2 w-2 animate-bounce rounded-full bg-violet-500 motion-reduce:animate-none"
                      style={{ animationDelay: `${i * 150}ms` }}
                    />
                  ))}
                </div>
              </div>
            )}
            </div>
          </div>

          <div className="border-t border-violet-100 bg-white px-3 pb-3 pt-2 dark:border-white/10 dark:bg-[#171233]">
            <div className="mb-2 flex gap-1.5 overflow-x-auto pb-1" aria-label="Quick actions">
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setInput("Aadhaar name:  -> ");
                  window.setTimeout(() => inputRef.current?.focus(), 30);
                }}
                className="shrink-0 cursor-pointer rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-bold text-amber-900 transition hover:bg-amber-200 disabled:opacity-50 dark:bg-amber-400/15 dark:text-amber-200"
              >
                🪪 Aadhaar name check
              </button>
              {CHECKLIST_CHIPS.map((chip) => (
                <button
                  key={chip.catalogueName}
                  type="button"
                  disabled={busy}
                  onClick={() => void ask(chip.query)}
                  className="shrink-0 cursor-pointer rounded-full bg-violet-100 px-2.5 py-1 text-[11px] font-bold text-violet-800 transition hover:bg-violet-200 disabled:opacity-50 dark:bg-white/10 dark:text-violet-100"
                >
                  {chip.label}
                </button>
              ))}
            </div>
            <p className="mb-2 text-center text-[10.5px] font-semibold text-amber-600 dark:text-amber-300">
              ⚠ Customer Aadhaar / mobile / password type ചെയ്യരുത്
            </p>
            <div className="flex items-end gap-2">
              <textarea
                ref={inputRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    void ask(input);
                  }
                }}
                rows={2}
                placeholder="സംശയം ചോദിക്കൂ… (Malayalam / Roman / English)"
                aria-label="Ask the assistant"
                className="min-h-[44px] flex-1 resize-none rounded-2xl border border-violet-200 bg-violet-50/60 px-3.5 py-2.5 text-[14px] text-slate-900 outline-none transition focus:border-violet-500 focus:ring-2 focus:ring-violet-300/50 dark:border-white/15 dark:bg-white/[0.06] dark:text-white"
              />
              <button
                type="button"
                disabled={busy || !input.trim()}
                onClick={() => void ask(input)}
                aria-label="Send question"
                className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full bg-gradient-to-br from-violet-600 to-fuchsia-600 text-white shadow-md shadow-violet-600/30 transition hover:scale-105 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 motion-reduce:transition-none"
              >
                <Send size={18} />
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

/* ---------- Aadhaar mode + Document Checklist cards ---------- */

function openPrintHtml(html: string) {
  const blob = new Blob([html], { type: "text/html" });
  const url = URL.createObjectURL(blob);
  window.open(url, "_blank");
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

function openWhatsApp(text: string) {
  window.open(
    `https://web.whatsapp.com/send?text=${encodeURIComponent(text)}`,
    "_blank",
  );
}

const cardBtn =
  "cursor-pointer rounded-full bg-violet-100 px-2.5 py-1 text-[11px] font-bold text-violet-800 transition hover:bg-violet-200 disabled:opacity-50 dark:bg-white/10 dark:text-violet-100";

function AadhaarReportCard({
  report,
  busy,
  onClarify,
  onNavigate,
}: {
  report: AadhaarReport;
  busy: boolean;
  onClarify: (answers: AadhaarAnswers) => void;
  onNavigate: (href: string) => void;
}) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="mt-2 border-t border-violet-100 pt-2 dark:border-white/10">
      <p className="rounded-lg bg-amber-100 px-2 py-1 text-[11px] font-bold text-amber-900 dark:bg-amber-400/15 dark:text-amber-200">
        {report.sopStrip}
      </p>
      <p className="mt-2 font-bold">കൊണ്ടുവരേണ്ടത്:</p>
      <ul className="list-disc pl-5">
        {report.documents.map((d) => (
          <li key={d}>{d}</li>
        ))}
      </ul>
      {report.nextSteps.length > 0 && (
        <>
          <p className="mt-2 font-bold">അടുത്ത steps:</p>
          <ol className="list-decimal pl-5">
            {report.nextSteps.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ol>
        </>
      )}
      {report.notes.map((n) => (
        <p key={n} className="mt-1.5 text-[12px] opacity-80">
          ℹ {n}
        </p>
      ))}
      {report.clarify && (
        <div className="mt-2 rounded-xl bg-violet-50 p-2.5 dark:bg-white/[0.06]">
          <p className="font-semibold">{report.clarify.question}</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {report.clarify.options.map((o) => (
              <button
                key={o.label}
                type="button"
                disabled={busy}
                onClick={() =>
                  onClarify({ [report.clarify!.kind]: o.value } as AadhaarAnswers)
                }
                className="cursor-pointer rounded-full bg-gradient-to-r from-violet-600 to-fuchsia-600 px-3 py-1.5 text-[12px] font-bold text-white shadow-sm transition hover:scale-[1.03] active:scale-95 disabled:opacity-50"
              >
                {o.label}
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="mt-2.5 flex flex-wrap gap-1.5">
        {report.annexure && (
          <button
            type="button"
            className={cardBtn}
            onClick={() => openPrintHtml(annexureDraftHtml(report))}
          >
            🖨 {report.annexure} form (pre-filled)
          </button>
        )}
        <button type="button" className={cardBtn} onClick={() => onNavigate("/affidavit-writer")}>
          ✍ Affidavit Writer
        </button>
        <button type="button" className={cardBtn} onClick={() => onNavigate("/aadhaar-name-check")}>
          🪪 Aadhaar Name Check
        </button>
        {report.gazetteNeeded && (
          <button
            type="button"
            className={cardBtn}
            onClick={() => onNavigate("/dashboard/tools/kerala-gazette")}
          >
            📰 Gazette procedure
          </button>
        )}
        <button type="button" className={cardBtn} onClick={() => openWhatsApp(reportShareText(report))}>
          💬 WhatsApp checklist
        </button>
        <button type="button" className={cardBtn} onClick={() => openPrintHtml(reportPrintHtml(report))}>
          🖨 Report print
        </button>
        <button
          type="button"
          className={cardBtn}
          onClick={() => {
            void navigator.clipboard.writeText(reportShareText(report)).then(() => {
              setCopied(true);
              window.setTimeout(() => setCopied(false), 1500);
            });
          }}
        >
          {copied ? "Copied ✓" : "Copy"}
        </button>
      </div>
    </div>
  );
}

function ChecklistCard({
  initial,
  docPool,
}: {
  initial: Checklist;
  docPool: Array<{ en: string; ml: string }>;
}) {
  const [list, setList] = useState<Checklist>(initial);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const { done, total } = checklistProgress(list);
  const suggestions = documentSuggestions(
    [{ id: "pool", name: "", ml: "", docs: docPool }],
    draft,
    list.items,
  );
  const add = (en: string, ml = "") => {
    const result = addChecklistItem(list, en, ml);
    setList(result.list);
    setError(result.error || "");
    if (!result.error) setDraft("");
  };
  return (
    <div className="mt-2 border-t border-violet-100 pt-2 dark:border-white/10">
      <div className="flex items-center justify-between gap-2">
        <p className="font-bold">
          {list.serviceMl} <span className="font-semibold opacity-70">({list.serviceName})</span>
        </p>
        <span className="shrink-0 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-black text-emerald-800 dark:bg-emerald-400/15 dark:text-emerald-200">
          {done}/{total}
        </span>
      </div>
      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-violet-100 dark:bg-white/10">
        <div
          className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-500 transition-all"
          style={{ width: total ? `${(done / total) * 100}%` : "0%" }}
        />
      </div>
      <ul className="mt-2 space-y-1">
        {list.items.map((item, i) => (
          <li key={`${item.en}-${i}`} className="flex items-center gap-2">
            <label className="flex flex-1 cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={item.brought}
                onChange={() => setList(toggleChecklistItem(list, i))}
                className="h-4 w-4 shrink-0 accent-violet-600"
              />
              <span className={item.brought ? "line-through opacity-60" : ""}>
                {item.ml || item.en}
                {item.ml && item.en ? <span className="opacity-70"> ({item.en})</span> : null}
                {item.added ? <span className="opacity-70"> • added</span> : null}
              </span>
            </label>
            <button
              type="button"
              aria-label={`Remove ${item.en}`}
              title="ഈ customer-ന് മാത്രം remove"
              onClick={() => setList(removeChecklistItem(list, i))}
              className="cursor-pointer rounded-full px-1.5 text-[12px] font-black text-rose-500 transition hover:bg-rose-100 dark:hover:bg-rose-400/15"
            >
              ✕
            </button>
          </li>
        ))}
      </ul>
      <div className="relative mt-2 flex gap-1.5">
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              add(draft);
            }
          }}
          placeholder="Document add ചെയ്യൂ…"
          aria-label="Add document"
          className="min-w-0 flex-1 rounded-full border border-violet-200 bg-white px-3 py-1.5 text-[12.5px] outline-none focus:border-violet-500 dark:border-white/15 dark:bg-white/[0.06]"
        />
        <button type="button" className={cardBtn} onClick={() => add(draft)}>
          + Add
        </button>
        {suggestions.length > 0 && (
          <div className="absolute bottom-full left-0 z-10 mb-1 w-full overflow-hidden rounded-xl border border-violet-200 bg-white shadow-lg dark:border-white/15 dark:bg-[#241b4d]">
            {suggestions.map((s) => (
              <button
                key={s.en}
                type="button"
                onClick={() => add(s.en, s.ml)}
                className="block w-full cursor-pointer px-3 py-1.5 text-left text-[12.5px] transition hover:bg-violet-50 dark:hover:bg-white/10"
              >
                {s.ml || s.en} <span className="opacity-60">({s.en})</span>
              </button>
            ))}
          </div>
        )}
      </div>
      {error && <p className="mt-1 text-[12px] font-semibold text-rose-600">{error}</p>}
      <div className="mt-2.5 flex flex-wrap gap-1.5">
        <button type="button" className={cardBtn} onClick={() => openPrintHtml(checklistPrintHtml(list))}>
          🖨 Print slip
        </button>
        <button
          type="button"
          className={cardBtn}
          onClick={() => {
            void navigator.clipboard.writeText(checklistShareText(list)).then(() => {
              setCopied(true);
              window.setTimeout(() => setCopied(false), 1500);
            });
          }}
        >
          {copied ? "Copied ✓" : "📋 Copy"}
        </button>
        <button type="button" className={cardBtn} onClick={() => openWhatsApp(checklistShareText(list))}>
          💬 WhatsApp
        </button>
        <button
          type="button"
          className={cardBtn}
          onClick={() => {
            setList(initial);
            setDraft("");
            setError("");
          }}
        >
          ↺ Reset
        </button>
      </div>
    </div>
  );
}
