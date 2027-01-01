"use client";

/* Settings → Connections (2026-12-30, admin only).
 * One place to see and change every external connection:
 * Gemini, ChatGPT (OpenAI), Claude (Anthropic), Groq, NVIDIA
 * (Testing, per-tool only), Kilo (Testing, free models, keyless)
 * and Custom AI
 * (OpenAI-compatible) keys + text-AI choice, Google Drive
 * accounts. Keys are pasted into a password field, sent once to the
 * admin server API, stored encrypted, and only ever shown back as a
 * masked last-4 hint. Instinct token + database stay server-only. */

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft, Bot, CheckCircle2, Database, ExternalLink, HardDrive, KeyRound,
  ChevronDown, MessageSquareText, PlugZap, Plus, RefreshCw, ShieldCheck, Sparkles, Trash2, TriangleAlert,
} from "lucide-react";
import { confirmPopup } from "@/lib/components/AppPopup";
import Fast2SmsCard from "@/app/dashboard/settings/sms/Fast2SmsCard";

type AiStatus = {
  connected: boolean;
  source: "stored" | "server" | "none";
  maskedHint: string | null;
  updatedBy: string | null;
  updatedAt: string | null;
  model: string;
  imageModel?: string;
  usedIn: string[];
  keys?: SavedKey[];
  activeKeyName?: string | null;
};
type Provider = "gemini" | "openai" | "claude" | "groq" | "nvidia" | "kilo" | "custom";
type CustomConfig = { name: string; baseUrl: string; model: string };
type SavedKey = { id: string; name: string; maskedHint: string | null; active: boolean; custom: CustomConfig | null };
const PROVIDER_LABEL: Record<Provider, string> = {
  gemini: "Gemini",
  openai: "ChatGPT",
  claude: "Claude",
  groq: "Groq",
  nvidia: "NVIDIA",
  kilo: "Kilo",
  custom: "Custom AI",
};
/** Simple "how to get the key" steps, shown on each main key card. */
const KEY_HELP: Record<Provider, { url?: string; linkLabel?: string; billingUrl?: string; steps: string[]; ml: string }> = {
  gemini: {
    url: "https://aistudio.google.com/apikey",
    linkLabel: "aistudio.google.com/apikey",
    steps: [
      "Open the link and sign in with the Google account you want.",
      "Press Create API key and copy the key.",
      "Paste it here, press Test key — check it works, then Save.",
    ],
    ml: "രണ്ട് Gemini account ഉണ്ടെങ്കിൽ ഓരോ email-നും വെവ്വേറെ key ഉണ്ടാക്കി ഓരോ tool-നും കൊടുക്കാം.",
  },
  openai: {
    url: "https://platform.openai.com/api-keys",
    linkLabel: "platform.openai.com → API keys",
    billingUrl: "https://platform.openai.com/settings/organization/billing/overview",
    steps: [
      "Open the link and sign in (or create an account).",
      "Add credits first: Settings → Billing → Add to credit balance.",
      "API keys → Create new secret key, copy it (shown only once).",
      "Paste it here, press Test key — check it works, then Save.",
    ],
    ml: "ChatGPT Plus subscription വേറെ, API credit വേറെ — API-ക്ക് പ്രത്യേകം credit വാങ്ങണം.",
  },
  claude: {
    url: "https://platform.claude.com/settings/keys",
    linkLabel: "platform.claude.com → API keys",
    billingUrl: "https://platform.claude.com/settings/billing",
    steps: [
      "Open the link and sign in (or create an account).",
      "Buy credits first: Billing → Buy credits.",
      "API keys → Create key, copy it (starts with sk-ant-, shown only once).",
      "Paste it here, press Test key — check it works, then Save.",
    ],
    ml: "Claude chat subscription വേറെ, API credit വേറെ. Claude-ന് picture വരയ്ക്കാൻ പറ്റില്ല — text tool-കൾക്ക് മാത്രം.",
  },
  groq: {
    url: "https://console.groq.com/keys",
    linkLabel: "console.groq.com/keys",
    steps: [
      "Open the link and sign in (free account, no card needed).",
      "API Keys → Create API Key, copy it (starts with gsk_).",
      "Paste it here, press Test key — check it works, then Save.",
      "Free limit: 100 requests a day per model, 10 a minute, for the whole account — extra keys do not raise it.",
    ],
    ml: "Groq free ആണ്, വേഗവും കൂടുതലാണ് — പക്ഷേ ദിവസം 100 request മാത്രം. Backup ആയി നല്ലതാണ്; Malayalam quality Gemini-യെക്കാൾ കുറയാം, customer-ന്റെ private വിവരങ്ങൾ free AI-ക്ക് കൊടുക്കരുത്.",
  },
  nvidia: {
    url: "https://build.nvidia.com/settings/api-keys",
    linkLabel: "build.nvidia.com → API Keys",
    steps: [
      "Open the link and create a free NVIDIA account (no card; phone verification may be asked).",
      "Press Generate API Key and copy it (starts with nvapi-).",
      "Paste it here, press Test key — check it works, then Save.",
      "Testing only: free trial limits can change. If Test passes, give it to ONE text tool below — it never becomes main AI.",
    ],
    ml: "NVIDIA testing-ന് മാത്രമാണ് — main AI Gemini തന്നെ. Test OK ആയാൽ ഒരു tool-ന് മാത്രം കൊടുക്കാം; error ആയാൽ Remove ചെയ്ത് വേറെ key/model test ചെയ്യാം. Customer-ന്റെ private വിവരങ്ങൾ ഇതിലൂടെ അയക്കരുത്.",
  },
  kilo: {
    url: "https://app.kilo.ai/profile",
    linkLabel: "app.kilo.ai/profile",
    steps: [
      "No key needed: free models work keyless — key vendaathe test cheyyaam. Just press Test below.",
      "Optional: create a free Kilo account at the link and copy an API key from your profile, then paste it here.",
      "Model kilo-auto/free picks a free model automatically; or copy an exact :free model ID from kilo.ai/models.",
      "Testing only: free limit is per hour and can change. If Test passes, give Kilo to ONE text tool below — it never becomes main AI.",
    ],
    ml: "Kilo testing-ന് മാത്രമാണ് — main AI Gemini തന്നെ. Key vendaathe test cheyyaam. Free model-കൾ text സൂക്ഷിക്കാനോ training-ന് ഉപയോഗിക്കാനോ സാധ്യതയുണ്ട് — customer-ന്റെ private വിവരങ്ങൾ ഇതിലൂടെ അയക്കരുത്. Error ആയാൽ model മാറ്റി വീണ്ടും test ചെയ്യാം.",
  },
  custom: {
    steps: [
      "Use this only if some other company or service gives you an AI API.",
      "Ask them for 4 things: endpoint base URL (https), model name, API key, and limit/cost + privacy details.",
      "Fill name, base URL and model below, paste the key, press Test key — check it works, then Save.",
      "It must be OpenAI-compatible (chat completions). If they cannot give a base URL + model, it cannot be added here.",
    ],
    ml: "ഏതെങ്കിലും company/service AI API തന്നാൽ മാത്രം ഇവിടെ add ചെയ്യാം — പക്ഷേ key മാത്രം പോരാ, base URL-ഉം model name-ഉം കൂടി ചോദിക്കണം. Key chat-ൽ അയക്കരുത്, ഇവിടെ മാത്രം paste ചെയ്യൂ.",
  },
};

type UsageSummary = {
  provider: Provider;
  label: string;
  status: "working" | "limit" | "key-problem" | "failed" | "not-tested" | "no-key";
  today: { requests: number; ok: number; tokensTotal: number };
  month: { requests: number; ok: number; tokensTotal: number };
  lastUsedAt: string | null;
  lastCheckedAt: string | null;
  lastError: string | null;
  rateLimit: { remainingRequests: number | null; remainingTokens: number | null; resetAt: string | null; capturedAt: string } | null;
  nextResetAt: string | null;
  balance: { kind: "usd" | "requests" | "tokens"; amount: number; date: string; usedRequests: number; usedTokens: number; remaining: number | null; spentUsd: number | null; costPer1kTokens: number | null } | null;
  balanceLink: { url: string; label: string } | null;
  trackingSince: string | null;
};
type Status = {
  usage?: UsageSummary[];
  storageReady: boolean;
  encryptionReady: boolean;
  textAiProvider: Provider;
  gemini: AiStatus;
  openai: AiStatus;
  claude: AiStatus;
  groq: AiStatus;
  nvidia: AiStatus;
  kilo: AiStatus;
  custom: AiStatus & { custom: CustomConfig | null };
  driveMain: {
    connected: boolean;
    email: string | null;
    folderName: string | null;
    usedIn: string[];
    changeAccountPath: string;
    statusError?: string;
    accounts?: { id: string; email: string; name: string; folderName: string | null; active: boolean }[];
    pool?: DrivePoolStatus | null;
  };
  driveLegacy: {
    connectedInThisBrowser: boolean;
    allowedEmail: string | null;
    allowedEmailSource: string;
    usedIn: string[];
    changeAccountPath: string;
  };
  tools: ToolStatus[];
  instinct: { configured: boolean };
  database: { configured: boolean };
};

type DriveQuota = { limitBytes: number | null; usedBytes: number; freeBytes: number | null; usedPercent: number | null };
type DrivePoolStatus = {
  config: { autoSplit: boolean; scope: { printStation: boolean; customerForms: boolean; staffReports: boolean } };
  serverReady: boolean;
  routingActive: boolean;
  accounts: { id: string; email: string; name: string; folderName: string | null; active: boolean; quota: DriveQuota | null; error: string | null }[];
  totals: { accountCount: number; countedCount: number; limitBytes: number; usedBytes: number; freeBytes: number; hasUnlimited: boolean };
};
function fmtGb(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined) return "Unlimited";
  const gb = bytes / 1e9;
  if (gb >= 100) return gb.toFixed(0) + " GB";
  if (gb >= 10) return gb.toFixed(1) + " GB";
  if (gb >= 1) return gb.toFixed(2) + " GB";
  return Math.max(0, Math.round(bytes / 1e6)) + " MB";
}
function PoolToggle({ on, disabled, onChange, label }: { on: boolean; disabled?: boolean; onChange?: (v: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled}
      onClick={() => onChange?.(!on)}
      className={"relative h-7 w-12 shrink-0 rounded-full transition disabled:cursor-not-allowed disabled:opacity-40 " + (on ? "bg-teal-500" : "bg-slate-300 dark:bg-slate-600")}>
      <span className={"absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all " + (on ? "left-[22px]" : "left-0.5")} />
    </button>
  );
}

type ToolStatus = {
  toolId: string;
  label: string;
  kind: "text" | "image";
  help: string;
  mode: "main" | "own" | "saved";
  keyId?: string | null;
  keyName?: string | null;
  provider: Provider | null;
  maskedHint: string | null;
  updatedBy: string | null;
  updatedAt: string | null;
  effective: { provider: Provider; source: string } | null;
  custom: CustomConfig | null;
};

const card =
  "rounded-3xl border border-slate-200/90 bg-white/95 p-6 shadow-[0_10px_30px_rgba(15,23,42,0.05)] dark:border-slate-700 dark:bg-slate-900/95";
const btn =
  "inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-extrabold transition disabled:cursor-not-allowed disabled:opacity-50";
const input =
  "w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-800 outline-none focus:border-teal-400 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100";

function StatusChip({ connected, label }: { connected: boolean; label: string }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-black ${
        connected
          ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
          : "bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300"
      }`}
    >
      {connected ? <CheckCircle2 size={13} /> : <TriangleAlert size={13} />}
      {label}
    </span>
  );
}

function UsedIn({ items }: { items: string[] }) {
  return (
    <div className="mt-3 flex flex-wrap gap-1.5">
      {items.map((item) => (
        <span
          key={item}
          className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300"
        >
          {item}
        </span>
      ))}
    </div>
  );
}

/** Direct button to the provider's official key page (+ billing where
 *  the URL is certain). Custom AI has no public key page — the company
 *  gives the key — so nothing renders for it. */
function GetApiKeyButtons({ provider }: { provider: Provider }) {
  const help = KEY_HELP[provider];
  if (!help.url) return null;
  return (
    <div className="mt-2.5 flex flex-wrap gap-2">
      <a
        href={help.url}
        target="_blank"
        rel="noreferrer"
        className={btn + " bg-teal-600 text-white shadow hover:bg-teal-500"}
      >
        <ExternalLink size={14} /> Get {PROVIDER_LABEL[provider]} API key ↗ · API key
        എടുക്കാൻ ഇവിടെ click ചെയ്യൂ
      </a>
      {help.billingUrl && (
        <a
          href={help.billingUrl}
          target="_blank"
          rel="noreferrer"
          className={
            btn +
            " bg-white text-teal-700 ring-1 ring-teal-300 hover:bg-teal-50 dark:bg-slate-900 dark:text-teal-300 dark:ring-teal-800 dark:hover:bg-slate-800"
          }
        >
          <ExternalLink size={14} /> Add credits / billing ↗ · credit ചേർക്കാൻ
        </a>
      )}
    </div>
  );
}

/** Accordion section: heading + arrow; only one open at a time so
 *  the page stays small (Irfan 2026-12-30). */
function Accordion({ title, subtitle, icon, chip, open, onToggle, children }: {
  title: string; subtitle?: string; icon: React.ReactNode; chip?: React.ReactNode;
  open: boolean; onToggle: () => void; children: React.ReactNode;
}) {
  return (
    <section className={card + " !p-0 overflow-hidden"}>
      <button type="button" onClick={onToggle} aria-expanded={open}
        className="flex w-full items-center gap-3 px-5 py-4 text-left transition hover:bg-slate-50 dark:hover:bg-slate-800/60">
        <span className="rounded-2xl bg-gradient-to-br from-teal-500 to-emerald-600 p-2.5 text-white shadow">{icon}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-base font-black text-slate-900 dark:text-white">{title}</span>
          {subtitle && <span className="block truncate text-xs font-semibold text-slate-500 dark:text-slate-400">{subtitle}</span>}
        </span>
        {chip}
        <ChevronDown size={20} className={"shrink-0 text-slate-400 transition-transform duration-300 " + (open ? "rotate-180" : "")} />
      </button>
      <div className="grid transition-[grid-template-rows] duration-300 ease-in-out" style={{ gridTemplateRows: open ? "1fr" : "0fr" }}>
        <div className="overflow-hidden"><div className="px-5 pb-5 pt-1">{open && children}</div></div>
      </div>
    </section>
  );
}

export default function ConnectionsPage() {
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [status, setStatus] = useState<Status | null>(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [geminiKey, setGeminiKey] = useState("");
  const [openaiKey, setOpenaiKey] = useState("");
  const [claudeKey, setClaudeKey] = useState("");
  const [groqKey, setGroqKey] = useState("");
  const [nvidiaKey, setNvidiaKey] = useState("");
  const [kiloKey, setKiloKey] = useState("");
  const [customKey, setCustomKey] = useState("");
  const [customName, setCustomName] = useState("");
  const [customBaseUrl, setCustomBaseUrl] = useState("");
  const [customModel, setCustomModel] = useState("");
  const [openaiModel, setOpenaiModel] = useState("");
  const [claudeModel, setClaudeModel] = useState("");
  const [groqModel, setGroqModel] = useState("");
  const [nvidiaModel, setNvidiaModel] = useState("");
  const [kiloModel, setKiloModel] = useState("");
  const [allowedEmail, setAllowedEmail] = useState("");
  const [toolKeys, setToolKeys] = useState<Record<string, string>>({});
  const [toolProviders, setToolProviders] = useState<Record<string, Provider>>({});
  const [toolCustom, setToolCustom] = useState<Record<string, CustomConfig>>({});
  const [openTool, setOpenTool] = useState<string>("");
  const [openSection, setOpenSection] = useState<string>("usage");
  const [balanceDrafts, setBalanceDrafts] = useState<Record<string, { kind: string; amount: string; date: string; cost: string }>>({});
  const toggleSection = (id: string) => setOpenSection(openSection === id ? "" : id);
  const [keyNames, setKeyNames] = useState<Record<string, string>>({});
  const [renameDraft, setRenameDraft] = useState<Record<string, string>>({});
  const [driveName, setDriveName] = useState("");

  const load = useCallback(async () => {
    const response = await fetch("/api/connections", { cache: "no-store" });
    if (response.status === 403) {
      setAllowed(false);
      return;
    }
    const data = await response.json().catch(() => null);
    if (data) {
      setStatus(data);
      setOpenaiModel(data.openai?.model || "");
      setClaudeModel(data.claude?.model || "");
      setGroqModel(data.groq?.model || "");
      setNvidiaModel(data.nvidia?.model || "");
      setKiloModel(data.kilo?.model || "kilo-auto/free");
      if (data.custom?.custom) {
        setCustomName(data.custom.custom.name || "");
        setCustomBaseUrl(data.custom.custom.baseUrl || "");
        setCustomModel(data.custom.custom.model || "");
      }
      setAllowedEmail(data.driveLegacy?.allowedEmail || "");
      if (Array.isArray(data.usage)) {
        const drafts: Record<string, { kind: string; amount: string; date: string; cost: string }> = {};
        for (const u of data.usage)
          drafts[u.provider] = u.balance
            ? { kind: u.balance.kind, amount: String(u.balance.amount), date: u.balance.date, cost: u.balance.costPer1kTokens ? String(u.balance.costPer1kTokens) : "" }
            : { kind: u.provider === "openai" || u.provider === "claude" ? "usd" : "requests", amount: "", date: new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }), cost: "" };
        setBalanceDrafts((prev) => ({ ...drafts, ...prev }));
      }
    }
  }, []);

  useEffect(() => {
    try {
      const user = JSON.parse(localStorage.getItem("loggedInUser") || "null");
      if (String(user?.role || "").toLowerCase() !== "admin") {
        setAllowed(false);
        return;
      }
      setAllowed(true);
      load();
    } catch {
      setAllowed(false);
    }
  }, [load]);

  async function act(action: string, payload: Record<string, unknown>, busyKey: string) {
    setBusy(busyKey);
    setNotice("");
    setError("");
    try {
      const response = await fetch("/api/connections", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, ...payload }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(data?.error || "Something went wrong. Try again.");
        return data;
      }
      if (data?.status) setStatus(data.status);
      if (data?.message) {
        if ((action === "test-key" || action === "test-tool-key") && data.ok === false) setError(data.message);
        else setNotice(data.message);
      }
      return data;
    } catch {
      setError("Could not reach the server. Try again.");
      return null;
    } finally {
      setBusy("");
    }
  }

  async function disconnectDriveMain() {
    if (!await confirmPopup("Disconnect this Google Drive account? Print Station uploads and Resume Templates will stop until another account is connected. Files stay in the old account.", { danger: true }))
      return;
    setBusy("drive-disconnect");
    setNotice("");
    setError("");
    try {
      const response = await fetch("/api/print-station/drive/disconnect", { method: "POST" });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) setError(data?.error || "Could not disconnect Drive.");
      else {
        setNotice("Google Drive disconnected. Connect the new account when ready.");
        await load();
      }
    } catch {
      setError("Could not disconnect Drive. Try again.");
    } finally {
      setBusy("");
    }
  }

  if (allowed === null)
    return <div className="staff-fill items-center justify-center p-8 text-sm text-slate-500">Loading…</div>;
  if (!allowed)
    return (
      <div className="staff-fill items-center justify-center p-8 text-center text-sm font-semibold text-rose-600">
        Admin access required. Connections can only be changed by the admin.
      </div>
    );

  const aiCard = (
    provider: Provider,
    title: string,
    icon: React.ReactNode,
    ai: AiStatus | undefined,
    keyValue: string,
    setKeyValue: (v: string) => void,
    help: string,
  ) => (
    <div>
      <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">Model: {ai?.model || "—"}{ai?.imageModel ? " · Image: " + ai.imageModel : ""}</p>
      {ai?.connected && (
        <p className="mt-3 text-xs font-bold text-slate-500 dark:text-slate-400">
          Current key: {ai.maskedHint || "••••"}
          {ai.source === "stored" && ai.updatedAt
            ? " · changed " +
              new Date(ai.updatedAt).toLocaleString("en-IN") +
              (ai.updatedBy ? " by " + ai.updatedBy : "")
            : " · set on the server (Vercel)"}
        </p>
      )}
      <UsedIn items={ai?.usedIn || []} />
      <p className="mt-3 text-xs font-semibold leading-5 text-slate-500 dark:text-slate-400">{help}</p>
      <div className="mt-3 rounded-2xl bg-teal-50 p-3.5 dark:bg-teal-950/60">
        <p className="text-[11px] font-black uppercase tracking-wide text-teal-700 dark:text-teal-300">
          How to get the key — key എങ്ങനെ കിട്ടും
        </p>
        <ol className="mt-1.5 list-decimal space-y-1 pl-4 text-xs font-semibold leading-5 text-slate-600 dark:text-slate-300">
          {KEY_HELP[provider].steps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
        <GetApiKeyButtons provider={provider} />
        <p className="mt-1.5 text-xs font-bold leading-5 text-teal-700 dark:text-teal-300">
          {KEY_HELP[provider].ml}
        </p>
        <p className="mt-1 text-[11px] font-bold leading-5 text-rose-600 dark:text-rose-300">
          Key is like a password — never share it or send it in chat. Paste it only here.
          App subscription (ChatGPT Plus / Gemini app / Claude chat) is separate from API billing. Do not send customer private details to free AI tiers.
        </p>
      </div>

      {(ai?.keys?.length ?? 0) > 0 && (
        <div className="mt-4 rounded-2xl bg-slate-50 p-3.5 dark:bg-slate-950/60">
          <p className="text-[11px] font-black uppercase tracking-wide text-slate-500 dark:text-slate-400">
            {provider === "nvidia" || provider === "kilo" ? "Saved testing keys — select which key to use · ഏത് testing key ഉപയോഗിക്കണമെന്ന് select ചെയ്യൂ" : "Saved keys — select which is main · ഏത് key main ആകണമെന്ന് select ചെയ്യൂ"}
          </p>
          <div className="mt-2 space-y-2">
            {(ai?.keys || []).map((k) => {
              const draftKey = provider + ":" + k.id;
              return (
                <div key={k.id} className={"flex flex-wrap items-center gap-2 rounded-xl px-3 py-2 " + (k.active ? "bg-teal-50 ring-1 ring-teal-300 dark:bg-teal-950/60 dark:ring-teal-700" : "bg-white ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-700")}>
                  <button disabled={busy !== "" || k.active} onClick={() => act("set-active-key", { provider, keyId: k.id }, provider + "-active-" + k.id)}
                    className={btn + (k.active ? " bg-teal-600 text-white" : " bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200")}>
                    {provider === "nvidia" || provider === "kilo" ? (k.active ? "✓ Selected key" : "Use this key") : k.active ? "✓ Main key" : "Use as main"}
                  </button>
                  {renameDraft[draftKey] !== undefined ? (
                    <>
                      <input value={renameDraft[draftKey]} onChange={(e) => setRenameDraft({ ...renameDraft, [draftKey]: e.target.value })}
                        placeholder="Name — example: irfan@gmail.com" className={input + " !w-56 !py-1.5"} />
                      <button disabled={busy !== ""} className={btn + " bg-teal-600 text-white"}
                        onClick={async () => { const d = await act("rename-key", { provider, keyId: k.id, name: renameDraft[draftKey] }, provider + "-rename"); if (d?.success) { const n = { ...renameDraft }; delete n[draftKey]; setRenameDraft(n); } }}>Save name</button>
                    </>
                  ) : (
                    <span className="text-sm font-extrabold text-slate-800 dark:text-slate-100">{k.name} <span className="font-bold text-slate-400">{k.maskedHint || ""}</span></span>
                  )}
                  <span className="ml-auto flex gap-1.5">
                    <button disabled={busy !== ""} className={btn + " bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200"}
                      onClick={() => setRenameDraft({ ...renameDraft, [draftKey]: k.name })}>Rename</button>
                    <button disabled={busy !== ""} className={btn + " bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200"}
                      onClick={() => act("test-key", { provider, keyId: k.id }, provider + "-test-" + k.id)}>Test</button>
                    <button disabled={busy !== ""} className={btn + " bg-rose-50 text-rose-700 dark:bg-rose-950 dark:text-rose-300"}
                      onClick={async () => { if (await confirmPopup("Remove saved key \"" + k.name + "\"? Tools using it will fall back to the main key.", { danger: true })) act("remove-named-key", { provider, keyId: k.id }, provider + "-remove-" + k.id); }}>
                      <Trash2 size={13} /> Remove</button>
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
      <label className="mt-4 block text-xs font-black uppercase tracking-wide text-slate-500 dark:text-slate-400">
        {provider === "kilo" ? "Optional key — name (key vendaathe test cheyyaam; key ഉണ്ടെങ്കിൽ മാത്രം)" : "Add another key — name (email name കൊടുത്താൽ പെട്ടെന്ന് തിരിച്ചറിയാം)"}
      </label>
      <input value={keyNames[provider] || ""} onChange={(e) => setKeyNames({ ...keyNames, [provider]: e.target.value })}
        placeholder={"Example: irfan@gmail.com " + PROVIDER_LABEL[provider]} className={input + " mt-1.5"} />
      <label className="mt-3 block text-xs font-black uppercase tracking-wide text-slate-500 dark:text-slate-400">
        {provider === "kilo" ? "API key (optional — free models need no key)" : "New API key"}
      </label>
      <input
        type="password"
        autoComplete="off"
        value={keyValue}
        onChange={(e) => setKeyValue(e.target.value)}
        placeholder={provider === "kilo" ? "Optional — leave blank to test keyless" : "Paste the new key here"}
        className={input + " mt-1.5"}
      />
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          className={btn + " bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200"}
          disabled={busy !== ""}
          onClick={() => act("test-key", { provider, apiKey: keyValue || undefined, ...(provider === "nvidia" ? { model: nvidiaModel || undefined } : provider === "kilo" ? { model: kiloModel || undefined } : {}) }, provider + "-test")}
        >
          <RefreshCw size={14} /> {busy === provider + "-test" ? "Checking…" : keyValue ? "Test key — check it works" : provider === "kilo" ? "Test free — key vendaathe test cheyyaam" : "Test saved key — check it works"}
        </button>
        <button
          className={btn + " bg-teal-600 text-white hover:bg-teal-500"}
          disabled={busy !== "" || !keyValue.trim()}
          onClick={async () => {
            const data = await act("save-key", { provider, apiKey: keyValue, name: keyNames[provider] || undefined }, provider + "-save");
            if (data?.success) { setKeyValue(""); setKeyNames({ ...keyNames, [provider]: "" }); }
          }}
        >
          <KeyRound size={14} /> {busy === provider + "-save" ? "Saving…" : "Save key"}
        </button>
      </div>
      <p className="mt-3 text-[11px] font-semibold leading-5 text-slate-400">
        <strong>Test</strong> only checks the key works — nothing changes until you press{" "}
        <strong>Save key</strong>. Test = key work ചെയ്യുമോ എന്ന് check ചെയ്യൽ മാത്രം; Save അമർത്തിയാലേ മാറൂ.
        <br />
        The key is stored encrypted on the server. The full key is never shown again — only the last 4 characters.
      </p>
    </div>
  );

  return (
    <main className="staff-fill mx-auto w-full max-w-5xl p-4 sm:p-8">
      <Link
        href="/dashboard/settings"
        className="inline-flex items-center gap-2 text-xs font-extrabold text-teal-700 hover:text-teal-500 dark:text-teal-300"
      >
        <ArrowLeft size={14} /> Back to Settings
      </Link>

      <header className="mt-4 flex flex-wrap items-center gap-4">
        <div className="rounded-3xl bg-gradient-to-br from-teal-500 to-emerald-600 p-4 text-white shadow-lg">
          <PlugZap size={28} />
        </div>
        <div>
          <h1 className="text-2xl font-black text-slate-900 dark:text-white">Connections</h1>
          <p className="text-sm font-semibold text-slate-500 dark:text-slate-400">
            AI keys and Google Drive accounts — change them here when a limit ends or an account changes.
          </p>
          <p className="mt-1 text-sm font-bold text-teal-700 dark:text-teal-300">
            ഓരോ tool-നും വെവ്വേറെ AI കൊടുക്കാം. മാറ്റം വേണ്ട tool-ന്റെ card തുറന്ന് key paste ചെയ്യൂ, Test അമർത്തി key work ചെയ്യുന്നുണ്ടോ എന്ന് check ചെയ്യൂ, പിന്നെ Save — മറ്റുള്ളവ മാറില്ല.
          </p>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-amber-700 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-300">
          <ShieldCheck size={11} /> Admin only
        </span>
      </header>

      {status && (!status.storageReady || !status.encryptionReady) && (
        <div className="mt-5 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm font-semibold leading-6 text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200" role="alert">
          <strong>Setup needed before saving new keys:</strong>{" "}
          {!status.storageReady &&
            "run the site_connections migration in Supabase (Jan 1 manual step). "}
          {!status.encryptionReady &&
            "set CONNECTIONS_ENCRYPTION_SECRET in Vercel. "}
          Until then the site keeps using the current server keys — nothing breaks.
        </div>
      )}
      {notice && (
        <div className="mt-5 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-bold text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-200" role="status">
          {notice}
        </div>
      )}
      {error && (
        <div className="mt-5 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm font-bold text-rose-700 dark:border-rose-900 dark:bg-rose-950 dark:text-rose-200" role="alert">
          {error}
        </div>
      )}

      <div className="mt-6 flex-1 space-y-3">
        <Accordion title="AI Usage & Balance · AI ഉപയോഗവും ബാക്കിയും" subtitle="Today / this month use through this website + balance links" icon={<Sparkles size={20} />} chip={<StatusChip connected label={(status?.usage || []).filter((u) => u.status === "working").length + " working"} />} open={openSection === "usage"} onToggle={() => toggleSection("usage")}>
          <div className="rounded-2xl bg-amber-50 p-3.5 text-xs font-semibold leading-5 text-amber-900 dark:bg-amber-950/60 dark:text-amber-200">
            AI companies do not send the remaining balance to this website, so this page
            counts only AI use <strong>through this website</strong>. If the same key is used
            somewhere else, that use will not show here. Exact balance is on the company
            page — press the green button on each card.
            <span className="mt-1 block font-bold">
              Company-കൾ ബാക്കി balance ഈ site-ലേക്ക് അയക്കില്ല. അതുകൊണ്ട് ഈ website വഴി
              ഉപയോഗിച്ചത് മാത്രമാണ് ഇവിടെ എണ്ണുന്നത്. ശരിയായ balance കാണാൻ ഓരോ card-ലെയും
              green button അമർത്തൂ.
            </span>
          </div>
          <div className="mt-4 grid gap-3 md:grid-cols-2">
            {(status?.usage || []).map((u) => {
              const draft = balanceDrafts[u.provider] || { kind: "requests", amount: "", date: "", cost: "" };
              const setDraft = (patch: Partial<typeof draft>) =>
                setBalanceDrafts((prev) => ({ ...prev, [u.provider]: { ...draft, ...patch } }));
              const fmt = (n: number) => n.toLocaleString("en-IN");
              const fmtTime = (iso: string | null) =>
                iso
                  ? new Date(iso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) + " IST"
                  : "—";
              const chip =
                u.status === "working"
                  ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
                  : u.status === "limit" || u.status === "key-problem" || u.status === "failed"
                    ? "bg-rose-50 text-rose-700 dark:bg-rose-950 dark:text-rose-300"
                    : "bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300";
              const chipLabel =
                u.status === "working" ? "● Working · Work ചെയ്യുന്നു"
                : u.status === "limit" ? "● Limit reached · Limit തീർന്നു"
                : u.status === "key-problem" ? "● Key problem · Key-യിൽ പ്രശ്നം"
                : u.status === "failed" ? "● Last try failed · അവസാന ശ്രമം fail"
                : u.status === "no-key" ? "● No key saved · Key ഇല്ല"
                : "● Not tested yet · Test ചെയ്തിട്ടില്ല";
              return (
                <div key={u.provider} className="rounded-3xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-700 dark:bg-slate-800/50">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base font-black text-slate-900 dark:text-white">{u.label}</h3>
                    <span className={"ml-auto rounded-full px-2.5 py-1 text-[11px] font-black " + chip}>{chipLabel}</span>
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-2 text-center">
                    <div className="rounded-2xl bg-white p-3 dark:bg-slate-900">
                      <p className="text-[11px] font-black uppercase tracking-wide text-slate-400">Today · ഇന്ന്</p>
                      <p className="mt-1 text-xl font-black text-slate-900 dark:text-white">{fmt(u.today.requests)} <span className="text-xs font-bold text-slate-400">requests</span></p>
                      <p className="text-xs font-bold text-slate-500 dark:text-slate-400">{fmt(u.today.tokensTotal)} tokens</p>
                    </div>
                    <div className="rounded-2xl bg-white p-3 dark:bg-slate-900">
                      <p className="text-[11px] font-black uppercase tracking-wide text-slate-400">This month · ഈ മാസം</p>
                      <p className="mt-1 text-xl font-black text-slate-900 dark:text-white">{fmt(u.month.requests)} <span className="text-xs font-bold text-slate-400">requests</span></p>
                      <p className="text-xs font-bold text-slate-500 dark:text-slate-400">{fmt(u.month.tokensTotal)} tokens</p>
                    </div>
                  </div>
                  <dl className="mt-3 space-y-1 text-xs font-semibold leading-5 text-slate-600 dark:text-slate-300">
                    <div className="flex justify-between gap-2"><dt>Last used · അവസാനം ഉപയോഗിച്ചത്</dt><dd className="font-bold">{fmtTime(u.lastUsedAt)}</dd></div>
                    {u.lastCheckedAt && <div className="flex justify-between gap-2"><dt>Last Test key check</dt><dd className="font-bold">{fmtTime(u.lastCheckedAt)}</dd></div>}
                    {u.rateLimit && (u.rateLimit.remainingRequests !== null || u.rateLimit.remainingTokens !== null) && (
                      <div className="flex justify-between gap-2">
                        <dt>Limit left (company said) · ബാക്കി limit</dt>
                        <dd className="font-bold">
                          {u.rateLimit.remainingRequests !== null ? fmt(u.rateLimit.remainingRequests) + " requests" : ""}
                          {u.rateLimit.remainingRequests !== null && u.rateLimit.remainingTokens !== null ? " · " : ""}
                          {u.rateLimit.remainingTokens !== null ? fmt(u.rateLimit.remainingTokens) + " tokens" : ""}
                        </dd>
                      </div>
                    )}
                    <div className="flex justify-between gap-2">
                      <dt>{u.provider === "kilo" ? "Free limit · Free limit" : u.nextResetAt ? "Daily reset · Limit വീണ്ടും കിട്ടുന്നത്" : u.rateLimit?.resetAt ? "Limit window resets · Limit window reset" : "Reset · Limit വീണ്ടും കിട്ടുന്നത്"}</dt>
                      <dd className="text-right font-bold">
                        {u.provider === "kilo"
                          ? "Hourly free limit (per IP) — wait a little if reached · മണിക്കൂർ limit, തീർന്നാൽ കുറച്ച് wait ചെയ്യൂ"
                          : u.nextResetAt
                            ? fmtTime(u.nextResetAt)
                            : u.rateLimit?.resetAt
                              ? fmtTime(u.rateLimit.resetAt)
                              : "No daily reset — balance based · Balance തീരും വരെ"}
                      </dd>
                    </div>
                  </dl>
                  {u.lastError && (
                    <p className="mt-2 rounded-xl bg-rose-50 px-3 py-2 text-xs font-bold leading-5 text-rose-700 dark:bg-rose-950 dark:text-rose-300">{u.lastError}</p>
                  )}
                  {u.balance && (
                    <div className="mt-3 rounded-2xl bg-teal-50 p-3 text-xs font-semibold leading-5 text-teal-900 dark:bg-teal-950/60 dark:text-teal-200">
                      <p className="font-black">
                        {u.balance.kind === "usd" ? "Balance added: $" + u.balance.amount : u.balance.kind === "requests" ? "Limit set: " + fmt(u.balance.amount) + " requests" : "Limit set: " + fmt(u.balance.amount) + " tokens"}
                        {" "}on {u.balance.date}
                      </p>
                      <p>Used through this website since then: {fmt(u.balance.usedRequests)} requests · {fmt(u.balance.usedTokens)} tokens</p>
                      {u.balance.remaining !== null ? (
                        <p className="text-sm font-black">
                          Estimated remaining · ഏകദേശം ബാക്കി:{" "}
                          {u.balance.kind === "usd" ? "$" + u.balance.remaining.toFixed(2) : fmt(Math.max(0, Math.round(u.balance.remaining))) + " " + u.balance.kind}
                        </p>
                      ) : (
                        <p>Enter cost per 1,000 tokens below to see estimated $ remaining. · $ ബാക്കി കാണാൻ താഴെ cost fill ചെയ്യൂ.</p>
                      )}
                      <p className="text-[11px] font-bold opacity-80">Estimate — only counts use through this website · ഏകദേശ കണക്ക് മാത്രം</p>
                    </div>
                  )}
                  {u.balanceLink ? (
                    <a href={u.balanceLink.url} target="_blank" rel="noreferrer"
                      className={btn + " mt-3 w-full justify-center bg-teal-600 py-2.5 text-white shadow hover:bg-teal-500"}>
                      <ExternalLink size={14} /> {u.balanceLink.label}
                    </a>
                  ) : (
                    <p className="mt-3 text-[11px] font-bold leading-5 text-slate-400">
                      No company page for Custom AI — ask that company for balance/limit details. · Custom AI-യുടെ balance ആ company-യോട് ചോദിക്കണം.
                    </p>
                  )}
                  <div className="mt-3 border-t border-slate-200 pt-3 dark:border-slate-700">
                    <p className="text-[11px] font-black uppercase tracking-wide text-slate-400">
                      My balance / limit · ഞാൻ ചേർത്ത balance/limit
                    </p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <select value={draft.kind} onChange={(e) => setDraft({ kind: e.target.value })}
                        className="rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100">
                        <option value="usd">$ balance added</option>
                        <option value="requests">Request limit</option>
                        <option value="tokens">Token limit</option>
                      </select>
                      <input value={draft.amount} onChange={(e) => setDraft({ amount: e.target.value })} inputMode="decimal"
                        placeholder="Amount" className={input + " !w-28"} />
                      <input type="date" value={draft.date} onChange={(e) => setDraft({ date: e.target.value })} className={input + " !w-40"} />
                      {draft.kind === "usd" && (
                        <input value={draft.cost} onChange={(e) => setDraft({ cost: e.target.value })} inputMode="decimal"
                          placeholder="Cost $/1k tokens" className={input + " !w-52"} />
                      )}
                    </div>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <button className={btn + " bg-slate-900 text-white hover:bg-slate-700 dark:bg-slate-100 dark:text-slate-900"}
                        disabled={busy !== "" || !draft.amount || !draft.date}
                        onClick={() => act("set-usage-balance", { provider: u.provider, balance: { kind: draft.kind, amount: Number(draft.amount), date: draft.date, costPer1kTokens: draft.cost ? Number(draft.cost) : null } }, u.provider + "-balance")}>
                        {busy === u.provider + "-balance" ? "Saving…" : "Save balance / limit"}
                      </button>
                      {u.balance && (
                        <button className={btn + " bg-rose-50 text-rose-700 hover:bg-rose-100 dark:bg-rose-950 dark:text-rose-300"}
                          disabled={busy !== ""}
                          onClick={() => act("set-usage-balance", { provider: u.provider, balance: null }, u.provider + "-balance-clear")}>
                          Clear
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          {(status?.usage || []).length === 0 && (
            <p className="mt-3 text-sm font-semibold text-slate-500">Usage counting starts after the next AI use. · അടുത്ത AI ഉപയോഗം മുതൽ എണ്ണിത്തുടങ്ങും.</p>
          )}
        </Accordion>
        <Accordion title="Gemini" subtitle="Main Gemini key + saved Gemini accounts" icon={<Sparkles size={20} />} chip={<StatusChip connected={!!status?.gemini?.connected} label={status?.gemini?.connected ? (status?.gemini.activeKeyName ? "Main: " + status?.gemini.activeKeyName : status?.gemini.source === "stored" ? "Connected — key saved here" : "Connected — server key") : "Not connected"} />} open={openSection === "gemini"} onToggle={() => toggleSection("gemini")}>
        {aiCard(
          "gemini",
          "Main Gemini key (shared default)",
          <Sparkles size={22} />,
          status?.gemini,
          geminiKey,
          setGeminiKey,
          "The \"main key\" is ONE shared Gemini key. Every tool set to \"Use main key\" uses this one. When its limit or billing ends: get a key from the other Google account (Google AI Studio), paste it here, press \"Test key — check it works\", then Save. No redeploy needed. Tools with their own key below are not affected.",
        )}</Accordion>
        <Accordion title="ChatGPT (OpenAI)" subtitle="Main ChatGPT key + saved ChatGPT accounts" icon={<Bot size={20} />} chip={<StatusChip connected={!!status?.openai?.connected} label={status?.openai?.connected ? (status?.openai.activeKeyName ? "Main: " + status?.openai.activeKeyName : status?.openai.source === "stored" ? "Connected — key saved here" : "Connected — server key") : "Not connected"} />} open={openSection === "openai"} onToggle={() => toggleSection("openai")}>
        {aiCard(
          "openai",
          "Main ChatGPT (OpenAI) key (shared default)",
          <Bot size={22} />,
          status?.openai,
          openaiKey,
          setOpenaiKey,
          "Optional main ChatGPT key. Choose it below for text tools, or give ChatGPT to one tool only in the next section.",
        )}</Accordion>
        <Accordion title="Claude (Anthropic)" subtitle="Main Claude key + saved Claude accounts" icon={<Bot size={20} />} chip={<StatusChip connected={!!status?.claude?.connected} label={status?.claude?.connected ? (status?.claude.activeKeyName ? "Main: " + status?.claude.activeKeyName : status?.claude.source === "stored" ? "Connected — key saved here" : "Connected — server key") : "Not connected"} />} open={openSection === "claude"} onToggle={() => toggleSection("claude")}>
        {aiCard(
          "claude",
          "Main Claude (Anthropic) key (shared default)",
          <Bot size={22} />,
          status?.claude,
          claudeKey,
          setClaudeKey,
          "Optional main Claude key for text tools (Resume, Application Writer, Translator, Chatbot, Poster text). Claude cannot draw pictures, so poster picture stays on Gemini/ChatGPT.",
        )}</Accordion>
        <Accordion title="Groq — free backup AI" subtitle="Main Groq key + saved Groq accounts" icon={<Bot size={20} />} chip={<StatusChip connected={!!status?.groq?.connected} label={status?.groq?.connected ? (status?.groq.activeKeyName ? "Main: " + status?.groq.activeKeyName : status?.groq.source === "stored" ? "Connected — key saved here" : "Connected — server key") : "Not connected"} />} open={openSection === "groq"} onToggle={() => toggleSection("groq")}>
        {aiCard(
          "groq",
          "Main Groq key — free backup AI (shared default)",
          <Bot size={22} />,
          status?.groq,
          groqKey,
          setGroqKey,
          "Free, very fast text AI — good as a backup when Gemini limit ends. Free limit is small (100 requests a day per model, 10 a minute, whole account; extra keys do not raise it) and Malayalam quality may be weaker than Gemini. Do not send customer private details to free AI tiers. Poster picture cannot use Groq.",
        )}</Accordion>
        <Accordion title="NVIDIA (Testing) — free trial AI" subtitle="Testing key only — never main AI" icon={<Bot size={20} />} chip={<StatusChip connected={!!status?.nvidia?.connected} label={status?.nvidia?.connected ? "Testing key saved" : "Not connected"} />} open={openSection === "nvidia"} onToggle={() => toggleSection("nvidia")}>
        {aiCard(
          "nvidia",
          "NVIDIA (Testing) key",
          <Bot size={22} />,
          status?.nvidia,
          nvidiaKey,
          setNvidiaKey,
          "⚠️ Testing only / free trial — limits can change and it is NOT the main AI (Gemini stays main). Paste a key, Test it; if there is an error, Remove it and test another key or model. Only if Test passes, give it to ONE text tool below. Do not send customer private details through it. Poster picture cannot use NVIDIA.",
        )}
        <div className="mt-4 flex flex-wrap items-end gap-2">
          <div className="min-w-56 flex-1">
            <label className="block text-xs font-black uppercase tracking-wide text-slate-500 dark:text-slate-400">
              NVIDIA model name (exact ID from build.nvidia.com)
            </label>
            <input
              value={nvidiaModel}
              onChange={(e) => setNvidiaModel(e.target.value)}
              placeholder="meta/llama-3.3-70b-instruct"
              className={input + " mt-1.5"}
            />
          </div>
          <button
            className={btn + " bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200"}
            disabled={busy !== ""}
            onClick={() => act("set-nvidia-model", { model: nvidiaModel }, "nvidia-model")}
          >
            Save model
          </button>
        </div>
        <p className="mt-2 text-[11px] font-semibold leading-5 text-slate-400">
          Test uses the model name typed above. If Test says model not available, copy the exact model ID from build.nvidia.com, Save model, then Test again. · Model കിട്ടിയില്ലെങ്കിൽ build.nvidia.com-ൽ നിന്ന് exact model ID copy ചെയ്യൂ.
        </p>
        </Accordion>
        <Accordion title="Kilo (Testing) — free models" subtitle="Free models, key venda — never main AI" icon={<Bot size={20} />} chip={<StatusChip connected label={status?.kilo?.connected ? "Testing key saved" : "Free — key venda"} />} open={openSection === "kilo"} onToggle={() => toggleSection("kilo")}>
        {aiCard(
          "kilo",
          "Kilo (Testing) — free models",
          <Bot size={22} />,
          status?.kilo,
          kiloKey,
          setKiloKey,
          "⚠️ Testing only / free models — key vendaathe test cheyyaam (no key needed). Free limit is per hour, can change, and Kilo is NOT the main AI (Gemini stays main). Press Test; if there is an error, change the model below and test again. Only if Test passes, give it to ONE text tool below. Free models may log prompts or use them for training — do not send customer private details through Kilo. Poster picture cannot use Kilo.",
        )}
        <div className="mt-4 flex flex-wrap items-end gap-2">
          <div className="min-w-56 flex-1">
            <label className="block text-xs font-black uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Kilo model name (kilo-auto/free or exact :free ID from kilo.ai/models)
            </label>
            <input
              value={kiloModel}
              onChange={(e) => setKiloModel(e.target.value)}
              placeholder="kilo-auto/free"
              className={input + " mt-1.5"}
            />
          </div>
          <button
            className={btn + " bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200"}
            disabled={busy !== ""}
            onClick={() => act("set-kilo-model", { model: kiloModel }, "kilo-model")}
          >
            Save model
          </button>
        </div>
        <p className="mt-2 text-[11px] font-semibold leading-5 text-slate-400">
          Test uses the model name typed above. If Test says model not available, copy an exact free model ID (ending :free) from kilo.ai/models, Save model, then Test again. · Model കിട്ടിയില്ലെങ്കിൽ kilo.ai/models-ൽ നിന്ന് exact :free model ID copy ചെയ്യൂ.
        </p>
        </Accordion>
        <Accordion title="Custom AI — other company's AI" subtitle="Saved Custom AI connections" icon={<PlugZap size={20} />} chip={<StatusChip connected={!!status?.custom?.connected} label={status?.custom?.connected ? (status?.custom.activeKeyName ? "Main: " + status?.custom.activeKeyName : status?.custom.source === "stored" ? "Connected — key saved here" : "Connected — server key") : "Not connected"} />} open={openSection === "custom"} onToggle={() => toggleSection("custom")}>
        <div>
          <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">{status?.custom?.custom ? status.custom.custom.name + " · Model: " + status.custom.custom.model : "Not set up — only for an API given by another company or service"}</p>
          {status?.custom?.connected && (
            <p className="mt-3 text-xs font-bold text-slate-500 dark:text-slate-400">
              Current key: {status.custom.maskedHint || "••••"}
            </p>
          )}
          <UsedIn items={status?.custom?.usedIn || []} />
          <div className="mt-3 rounded-2xl bg-teal-50 p-3.5 dark:bg-teal-950/60">
            <p className="text-[11px] font-black uppercase tracking-wide text-teal-700 dark:text-teal-300">
              How to get the key — key എങ്ങനെ കിട്ടും
            </p>
            <ol className="mt-1.5 list-decimal space-y-1 pl-4 text-xs font-semibold leading-5 text-slate-600 dark:text-slate-300">
              {KEY_HELP.custom.steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
            <p className="mt-1.5 text-xs font-bold leading-5 text-teal-700 dark:text-teal-300">
              {KEY_HELP.custom.ml}
            </p>
            <p className="mt-1 text-[11px] font-bold leading-5 text-rose-600 dark:text-rose-300">
              Key is like a password — never share it or send it in chat. Paste it only here.
            </p>
          </div>
          <label className="mt-4 block text-xs font-black uppercase tracking-wide text-slate-500 dark:text-slate-400">
            AI name (example: Company AI)
          </label>
          <input value={customName} onChange={(e) => setCustomName(e.target.value)} placeholder="Company AI" className={input + " mt-1.5"} />
          <label className="mt-3 block text-xs font-black uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Base URL (https, example: https://api.example.com/v1)
          </label>
          <input value={customBaseUrl} onChange={(e) => setCustomBaseUrl(e.target.value)} placeholder="https://api.example.com/v1" className={input + " mt-1.5"} />
          <label className="mt-3 block text-xs font-black uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Model name
          </label>
          <input value={customModel} onChange={(e) => setCustomModel(e.target.value)} placeholder="model-name" className={input + " mt-1.5"} />
          <label className="mt-3 block text-xs font-black uppercase tracking-wide text-slate-500 dark:text-slate-400">
            API key
          </label>
          <input
            type="password"
            autoComplete="off"
            value={customKey}
            onChange={(e) => setCustomKey(e.target.value)}
            placeholder={status?.custom?.connected ? "Paste a new key, or leave blank to keep saved key" : "Paste the key here"}
            className={input + " mt-1.5"}
          />
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              className={btn + " bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200"}
              disabled={busy !== ""}
              onClick={() =>
                act(
                  "test-key",
                  {
                    provider: "custom",
                    apiKey: customKey || undefined,
                    custom: { name: customName, baseUrl: customBaseUrl, model: customModel },
                  },
                  "custom-test",
                )
              }
            >
              <RefreshCw size={14} /> {busy === "custom-test" ? "Checking…" : "Test key — check it works"}
            </button>
            <button
              className={btn + " bg-teal-600 text-white hover:bg-teal-500"}
              disabled={busy !== "" || !customName.trim() || !customBaseUrl.trim() || !customModel.trim()}
              onClick={async () => {
                const data = await act(
                  "save-key",
                  {
                    provider: "custom",
                    apiKey: customKey || undefined,
                    custom: { name: customName, baseUrl: customBaseUrl, model: customModel },
                  },
                  "custom-save",
                );
                if (data?.success) setCustomKey("");
              }}
            >
              <KeyRound size={14} /> {busy === "custom-save" ? "Saving…" : "Save Custom AI"}
            </button>
            {status?.custom?.source === "stored" && (
              <button
                className={btn + " bg-rose-50 text-rose-700 hover:bg-rose-100 dark:bg-rose-950 dark:text-rose-300"}
                disabled={busy !== ""}
                onClick={async () => {
                  if (await confirmPopup("Remove the saved Custom AI key? Tools using it will fall back to Gemini.", { danger: true }))
                    act("remove-key", { provider: "custom" }, "custom-remove");
                }}
              >
                <Trash2 size={14} /> Remove saved key
              </button>
            )}
          </div>
          <p className="mt-3 text-[11px] font-semibold leading-5 text-slate-400">
            <strong>Test</strong> only checks the key works — nothing changes until you press{" "}
            <strong>Save</strong>. The key is stored encrypted; only the last 4 characters are ever shown.
          </p>
          {(status?.custom?.keys?.length ?? 0) > 0 && (
            <div className="mt-3 flex flex-wrap gap-2">
              {(status?.custom?.keys || []).map((k) => (
                <button key={k.id} disabled={busy !== "" || k.active}
                  onClick={() => act("set-active-key", { provider: "custom", keyId: k.id }, "custom-active-" + k.id)}
                  className={btn + (k.active ? " bg-teal-600 text-white" : " bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200")}>
                  {k.active ? "✓ Main: " : "Use as main: "}{k.name} {k.maskedHint || ""}
                </button>
              ))}
            </div>
          )}
        </div></Accordion>
      </div>

      <div className="mt-3">
      <Accordion title="Main AI for text tools" subtitle="Which AI text tools use + model names" icon={<Bot size={20} />}
        chip={<StatusChip connected label={"Now: " + PROVIDER_LABEL[status?.textAiProvider || "gemini"]} />}
        open={openSection === "main-ai"} onToggle={() => toggleSection("main-ai")}>
        <div>
        <h2 className="text-lg font-black text-slate-900 dark:text-white">Main AI for text tools</h2>
        <p className="mt-1 text-xs font-semibold leading-5 text-slate-500 dark:text-slate-400">
          Resume Builder, Application Writer, Translator, Staff Chatbot and AI Poster text
          follow this choice. If the chosen AI has no key connected, Gemini is used so tools
          never break. Poster picture stays on Gemini/ChatGPT only — Claude, Groq,
          NVIDIA, Kilo and Custom AI cannot draw pictures here. NVIDIA (Testing)
          and Kilo (Testing) are not listed here on purpose: they can only be
          given to one text tool below.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          {(["gemini", "openai", "claude", "groq", "custom"] as const).map((provider) => (
            <button
              key={provider}
              disabled={busy !== ""}
              onClick={() => act("set-provider", { provider }, "provider")}
              className={
                btn +
                (status?.textAiProvider === provider
                  ? " bg-teal-600 text-white"
                  : " bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200")
              }
            >
              {provider === "gemini"
                ? "Gemini (default)"
                : provider === "openai"
                  ? "ChatGPT (OpenAI)"
                  : provider === "claude"
                    ? "Claude (Anthropic)"
                    : provider === "groq"
                      ? "Groq (free)"
                      : "Custom AI"}
              {status?.textAiProvider === provider ? " ✓" : ""}
            </button>
          ))}
        </div>
        <div className="mt-5 flex flex-wrap items-end gap-2">
          <div className="min-w-56 flex-1">
            <label className="block text-xs font-black uppercase tracking-wide text-slate-500 dark:text-slate-400">
              ChatGPT model name
            </label>
            <input
              value={openaiModel}
              onChange={(e) => setOpenaiModel(e.target.value)}
              placeholder="gpt-4o-mini"
              className={input + " mt-1.5"}
            />
          </div>
          <button
            className={btn + " bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200"}
            disabled={busy !== ""}
            onClick={() => act("set-openai-model", { model: openaiModel }, "model")}
          >
            Save model
          </button>
          <div className="min-w-56 flex-1">
            <label className="block text-xs font-black uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Claude model name
            </label>
            <input
              value={claudeModel}
              onChange={(e) => setClaudeModel(e.target.value)}
              placeholder="claude-haiku-5-5"
              className={input + " mt-1.5"}
            />
          </div>
          <button
            className={btn + " bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200"}
            disabled={busy !== ""}
            onClick={() => act("set-claude-model", { model: claudeModel }, "claude-model")}
          >
            Save model
          </button>
          <div className="min-w-56 flex-1">
            <label className="block text-xs font-black uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Groq model name
            </label>
            <input
              value={groqModel}
              onChange={(e) => setGroqModel(e.target.value)}
              placeholder="openai/gpt-oss-120b"
              className={input + " mt-1.5"}
            />
          </div>
          <button
            className={btn + " bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200"}
            disabled={busy !== ""}
            onClick={() => act("set-groq-model", { model: groqModel }, "groq-model")}
          >
            Save model
          </button>
        </div>
        </div>
      </Accordion>
      </div>

      <div className="mt-3">
      <Accordion title="Each tool separately" subtitle="Give one tool its own saved key — no re-pasting" icon={<KeyRound size={20} />}
        open={openSection === "tools"} onToggle={() => toggleSection("tools")}>
      <section>
        <h2 className="text-xl font-black text-slate-900 dark:text-white">
          Each tool separately
        </h2>
        <p className="mt-1 max-w-3xl text-sm font-semibold leading-6 text-slate-500 dark:text-slate-400">
          Every AI tool below uses the <strong>main key</strong> (the one shared default key
          above) unless you give it its own. Two different Gemini accounts also work at the
          same time — example: Resume Builder on Gemini key ••••1111 (first email) and
          AI Poster on Gemini key ••••2222 (second email). Or give AI Poster picture its own
          ChatGPT key — only the poster changes, everything else stays as it is.
        </p>
        <p className="mt-1 text-sm font-bold leading-6 text-teal-700 dark:text-teal-300">
          ഉദാഹരണം: രണ്ട് Gemini account ഉണ്ടെങ്കിൽ Resume Builder-ന് ഒന്നാമത്തെ email-ന്റെ key-യും
          AI Poster-ന് രണ്ടാമത്തെ email-ന്റെ key-യും ഒരേ സമയം കൊടുക്കാം — ഓരോ tool-ഉം അതിന്റെ
          സ്വന്തം key തന്നെ ഉപയോഗിക്കും.
        </p>

        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          {(status?.tools || []).map((tool) => {
            const provider = toolProviders[tool.toolId] || tool.provider || "gemini";
            const keyValue = toolKeys[tool.toolId] || "";
            const ownCustom: CustomConfig =
              toolCustom[tool.toolId] ||
              tool.custom || { name: "", baseUrl: "", model: "" };
            const setOwnCustom = (patch: Partial<CustomConfig>) =>
              setToolCustom({ ...toolCustom, [tool.toolId]: { ...ownCustom, ...patch } });
            const open = openTool === tool.toolId;
            const nowUsing = !tool.effective
              ? "No AI key connected yet"
              : tool.mode === "saved"
                ? "Saved " + PROVIDER_LABEL[tool.provider || "gemini"] + " key: " + (tool.keyName || "") + " " + (tool.maskedHint || "")
                : tool.mode === "own"
                ? "Own " +
                  (tool.provider === "custom" && tool.custom?.name
                    ? tool.custom.name
                    : PROVIDER_LABEL[tool.provider || "gemini"]) +
                  " key " +
                  (tool.maskedHint || "")
                : "Main " + PROVIDER_LABEL[tool.effective.provider] + " key (shared)";
            return (
              <section key={tool.toolId} className={card}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="text-base font-black text-slate-900 dark:text-white">{tool.label}</h3>
                    <p className="mt-0.5 text-xs font-semibold leading-5 text-slate-500 dark:text-slate-400">{tool.help}</p>
                  </div>
                  <StatusChip connected={!!tool.effective} label={nowUsing} />
                </div>

                {!open ? (
                  <div className="mt-4 flex flex-wrap gap-2">
                    <button
                      className={btn + " bg-teal-600 text-white hover:bg-teal-500"}
                      onClick={() => setOpenTool(tool.toolId)}
                    >
                      <KeyRound size={14} /> {tool.mode !== "main" ? "Change this tool's AI" : "Give this tool its own AI"}
                    </button>
                    {tool.mode !== "main" && (
                      <button
                        className={btn + " bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200"}
                        disabled={busy !== ""}
                        onClick={() => act("remove-tool-key", { toolId: tool.toolId }, tool.toolId + "-main")}
                      >
                        Use main key (shared default)
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="mt-4 rounded-2xl bg-slate-50 p-4 dark:bg-slate-950/60">
                    <p className="text-xs font-black uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      Step 1 — Choose AI
                    </p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {(tool.kind === "image"
                        ? (["gemini", "openai"] as const)
                        : (["gemini", "openai", "claude", "groq", "nvidia", "kilo", "custom"] as const)
                      ).map((p) => (
                        <button
                          key={p}
                          onClick={() => setToolProviders({ ...toolProviders, [tool.toolId]: p })}
                          className={
                            btn +
                            (provider === p
                              ? " bg-teal-600 text-white"
                              : " bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100 dark:bg-slate-900 dark:text-slate-200 dark:ring-slate-700")
                          }
                        >
                          {p === "gemini"
                            ? "Gemini"
                            : p === "openai"
                              ? "ChatGPT (OpenAI)"
                              : p === "claude"
                                ? "Claude (Anthropic)"
                                : p === "groq"
                                  ? "Groq (free)"
                                  : p === "nvidia"
                                    ? "NVIDIA (testing)"
                                    : p === "kilo"
                                      ? "Kilo (testing)"
                                      : "Custom AI"}
                          {provider === p ? " ✓" : ""}
                        </button>
                      ))}
                    </div>
                    {tool.kind === "image" && (
                      <p className="mt-2 text-[11px] font-bold leading-5 text-amber-700 dark:text-amber-300">
                        Claude, Groq, NVIDIA, Kilo and Custom AI cannot draw pictures here, so poster
                        picture stays on Gemini or ChatGPT. ഇവയ്ക്ക് picture വരയ്ക്കാൻ പറ്റില്ല.
                      </p>
                    )}
                    {provider === "groq" && (
                      <p className="mt-2 text-[11px] font-bold leading-5 text-amber-700 dark:text-amber-300">
                        Groq is free and fast, but only 100 requests a day per model
                        (10 a minute). Malayalam quality may be weaker than Gemini —
                        good as a backup. Get the key with the button in Step 2 below.
                      </p>
                    )}
                    {provider === "nvidia" && (
                      <p className="mt-2 text-[11px] font-bold leading-5 text-amber-700 dark:text-amber-300">
                        NVIDIA is testing only (free trial, limits can change) — only
                        this tool will use it, main AI stays Gemini. Test first; if
                        error, remove and try another key/model. Do not send customer
                        private details through it. Get the key with the button in Step 2.
                      </p>
                    )}
                    {provider === "kilo" && (
                      <p className="mt-2 text-[11px] font-bold leading-5 text-amber-700 dark:text-amber-300">
                        Kilo is testing only (free models, key vendaathe test
                        cheyyaam — no key needed, hourly limit can change) — only
                        this tool will use it, main AI stays Gemini. Free models
                        may log prompts / use them for training: do not send
                        customer private details through Kilo.
                      </p>
                    )}
                    {provider === "custom" && (
                      <div className="mt-3">
                        <p className="text-[11px] font-bold leading-5 text-amber-700 dark:text-amber-300">
                          Only for an AI given by another company or service: ask them for
                          base URL (https), model name, API key, limit/cost and privacy
                          details. It must be OpenAI-compatible.
                        </p>
                        <label className="mt-3 block text-xs font-black uppercase tracking-wide text-slate-500 dark:text-slate-400">
                          AI name (example: Company AI)
                        </label>
                        <input value={ownCustom.name} onChange={(e) => setOwnCustom({ name: e.target.value })} placeholder="Company AI" className={input + " mt-1.5"} />
                        <label className="mt-3 block text-xs font-black uppercase tracking-wide text-slate-500 dark:text-slate-400">
                          Base URL (https)
                        </label>
                        <input value={ownCustom.baseUrl} onChange={(e) => setOwnCustom({ baseUrl: e.target.value })} placeholder="https://api.example.com/v1" className={input + " mt-1.5"} />
                        <label className="mt-3 block text-xs font-black uppercase tracking-wide text-slate-500 dark:text-slate-400">
                          Model name
                        </label>
                        <input value={ownCustom.model} onChange={(e) => setOwnCustom({ model: e.target.value })} placeholder="model-name" className={input + " mt-1.5"} />
                      </div>
                    )}
                    <p className="mt-4 text-xs font-black uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      Step 2 — Use a saved key (no re-pasting) or paste a new one
                    </p>
                    {provider === "kilo" && (
                      <div className="mt-2 flex flex-wrap gap-2">
                        <button disabled={busy !== ""}
                          onClick={async () => { const d = await act("set-tool-saved-key", { toolId: tool.toolId, provider, keyId: "keyless" }, tool.toolId + "-kilo-keyless"); if (d?.success) setOpenTool(""); }}
                          className={btn + (tool.mode === "saved" && tool.keyId === "keyless" ? " bg-teal-600 text-white" : " bg-white text-teal-700 ring-1 ring-teal-300 hover:bg-teal-50 dark:bg-slate-900 dark:text-teal-300")}>
                          {tool.mode === "saved" && tool.keyId === "keyless" ? "✓ " : ""}Use Kilo free — no key (key venda)
                        </button>
                      </div>
                    )}
                    {((status?.[provider]?.keys?.length ?? 0) > 0) ? (
                      <div className="mt-2 flex flex-wrap gap-2">
                        {(status?.[provider]?.keys || []).map((k) => (
                          <button key={k.id} disabled={busy !== ""}
                            onClick={async () => { const d = await act("set-tool-saved-key", { toolId: tool.toolId, provider, keyId: k.id }, tool.toolId + "-saved-" + k.id); if (d?.success) setOpenTool(""); }}
                            className={btn + (tool.mode === "saved" && tool.keyId === k.id ? " bg-teal-600 text-white" : " bg-white text-teal-700 ring-1 ring-teal-300 hover:bg-teal-50 dark:bg-slate-900 dark:text-teal-300")}>
                            {tool.mode === "saved" && tool.keyId === k.id ? "✓ " : ""}Use saved {PROVIDER_LABEL[provider]} key: {k.name} {k.maskedHint || ""}
                          </button>
                        ))}
                      </div>
                    ) : (
                      <p className="mt-1 text-[11px] font-semibold leading-5 text-slate-400">{provider === "kilo" ? "No saved Kilo key — none needed for free models. Use the free button above, or paste an optional account key below." : "No saved " + PROVIDER_LABEL[provider] + " key yet — add one in the " + PROVIDER_LABEL[provider] + " section above, then select it here by name. Paste below also works."}</p>
                    )}
                    <p className="mt-3 text-xs font-black uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      {provider === "kilo" ? "Or paste an optional Kilo account key" : "Or paste that account's API key"}
                    </p>
                    <GetApiKeyButtons provider={provider} />
                    <input
                      type="password"
                      autoComplete="off"
                      value={keyValue}
                      onChange={(e) => setToolKeys({ ...toolKeys, [tool.toolId]: e.target.value })}
                      placeholder={provider === "kilo" ? "Optional — leave blank for free keyless" : "Paste the key here"}
                      className={input + " mt-1.5"}
                    />
                    <p className="mt-4 text-xs font-black uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      Step 3 — Test the key (check it works), then Save
                    </p>
                    <p className="mt-1 text-[11px] font-semibold leading-5 text-slate-400">
                      Test only checks the pasted key works — nothing changes until you press
                      Save. Test = key work ചെയ്യുമോ എന്ന് check ചെയ്യൽ മാത്രം; Save അമർത്തിയാലേ ഈ tool മാറൂ.
                    </p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <button
                        className={btn + " bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100 dark:bg-slate-900 dark:text-slate-200 dark:ring-slate-700"}
                        disabled={busy !== ""}
                        onClick={() =>
                          act(
                            "test-tool-key",
                            {
                              toolId: tool.toolId,
                              provider,
                              apiKey: keyValue || undefined,
                              ...(provider === "custom" ? { custom: ownCustom } : {}),
                            },
                            tool.toolId + "-test",
                          )
                        }
                      >
                        <RefreshCw size={14} /> {busy === tool.toolId + "-test" ? "Checking…" : provider === "kilo" && !keyValue ? "Test free — key vendaathe test cheyyaam" : "Test key — check it works"}
                      </button>
                      <button
                        className={btn + " bg-teal-600 text-white hover:bg-teal-500"}
                        disabled={busy !== "" || (!keyValue.trim() && provider !== "kilo")}
                        onClick={async () => {
                          const data = await act(
                            "save-tool-key",
                            {
                              toolId: tool.toolId,
                              provider,
                              apiKey: keyValue,
                              ...(provider === "custom" ? { custom: ownCustom } : {}),
                            },
                            tool.toolId + "-save",
                          );
                          if (data?.success) {
                            setToolKeys({ ...toolKeys, [tool.toolId]: "" });
                            setOpenTool("");
                          }
                        }}
                      >
                        <KeyRound size={14} /> {busy === tool.toolId + "-save" ? "Saving…" : "Save for this tool only"}
                      </button>
                      <button
                        className={btn + " bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200"}
                        onClick={() => setOpenTool("")}
                      >
                        Close
                      </button>
                    </div>
                    <p className="mt-3 text-[11px] font-semibold leading-5 text-slate-400">
                      Only this tool changes. The key is stored encrypted; the full key is never shown again.
                    </p>
                  </div>
                )}
              </section>
            );
          })}
        </div>
      </section>
      </Accordion>
      </div>

      <div className="mt-3 space-y-3">
        <Accordion title="Google Drive — Print & Templates" subtitle={status?.driveMain.connected ? status.driveMain.email || "" : "No account connected"}
          icon={<HardDrive size={20} />} chip={<StatusChip connected={!!status?.driveMain.connected} label={status?.driveMain.connected ? "Connected" : "Not connected"} />}
          open={openSection === "drive-main"} onToggle={() => toggleSection("drive-main")}>
        <div>
                <h2 className="text-lg font-black text-slate-900 dark:text-white">Google Drive — Print &amp; Templates</h2>
                <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  {status?.driveMain.connected
                    ? status.driveMain.email +
                      (status.driveMain.folderName ? " · Folder: " + status.driveMain.folderName : "")
                    : status?.driveMain.statusError || "No account connected"}
                </p>
          <UsedIn items={status?.driveMain.usedIn || []} />
          <p className="mt-3 rounded-2xl bg-amber-50 p-3 text-xs font-bold leading-5 text-amber-800 dark:bg-amber-950 dark:text-amber-200">
            Changing account: files and folders stay in the OLD account. New print uploads and
            Resume Templates will use the NEW account (a “Resume Templates” folder must exist there).
          </p>
          {/* Drive Storage Pool — light theme (Irfan 2027-01-01) */}
          {(() => {
            const pool = status?.driveMain.pool;
            const poolAccounts = pool?.accounts?.length ? pool.accounts : (status?.driveMain.accounts || []).map((a) => ({ ...a, quota: null, error: null }));
            const cfg = pool?.config || { autoSplit: true, scope: { printStation: true, customerForms: false, staffReports: false } };
            const savePool = (next: typeof cfg) => act("drive-pool-config", { pool: next }, "drive-pool-config");
            return (
            <div className="mt-4 rounded-3xl border border-sky-100 bg-gradient-to-br from-sky-50 via-white to-teal-50 p-4 shadow-sm dark:border-slate-700 dark:from-slate-900 dark:via-slate-900 dark:to-slate-800">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="text-base font-black text-slate-900 dark:text-white">Drive Storage Pool</h3>
                  <p className="mt-0.5 max-w-xl text-xs font-semibold leading-5 text-slate-500 dark:text-slate-400">
                    Connect 2–4 centre Gmail accounts — Print Station uploads automatically go to the account with the most free space.
                    <span className="block">2–4 mail connect ചെയ്താൽ, കൂടുതൽ free space ഉള്ള account-ലേക്ക് file താനേ പോകും.</span>
                  </p>
                </div>
                {pool && (
                  <div className="rounded-2xl bg-white/90 px-4 py-3 text-right shadow-sm ring-1 ring-sky-100 dark:bg-slate-950/70 dark:ring-slate-700">
                    <p className="text-[10px] font-black uppercase tracking-wide text-slate-400">Total pool · ആകെ</p>
                    <p className="text-xl font-black text-slate-900 dark:text-white">{fmtGb(pool.totals.limitBytes)}{pool.totals.hasUnlimited ? " + Unlimited" : ""}</p>
                    <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">Used {fmtGb(pool.totals.usedBytes)} · Free <span className="text-teal-600 dark:text-teal-300">{fmtGb(pool.totals.freeBytes)}</span> · {pool.totals.accountCount} account{pool.totals.accountCount === 1 ? "" : "s"}</p>
                    {pool.totals.countedCount < pool.totals.accountCount && <p className="text-[11px] font-bold text-amber-600">ചില account-ന്റെ storage കിട്ടിയില്ല — താഴെ നോക്കൂ</p>}
                  </div>
                )}
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-3 rounded-2xl bg-white/80 px-4 py-3 ring-1 ring-sky-100 dark:bg-slate-950/60 dark:ring-slate-700">
                <PoolToggle label="Auto Split" on={cfg.autoSplit} disabled={busy !== ""} onChange={(v) => savePool({ ...cfg, autoSplit: v })} />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-extrabold text-slate-800 dark:text-slate-100">Auto Split {cfg.autoSplit ? "ON" : "OFF"}</p>
                  <p className="text-[11px] font-semibold leading-4 text-slate-500 dark:text-slate-400">
                    {poolAccounts.length < 2
                      ? "ഒരു account മാത്രമുള്ളപ്പോൾ ഇപ്പോഴത്തെ പോലെ തന്നെ പ്രവർത്തിക്കും. രണ്ടാമത്തെ mail add ചെയ്താൽ pool തുടങ്ങും."
                      : cfg.autoSplit
                        ? "Upload കൂടുതൽ free space ഉള്ള account-ലേക്ക് താനേ പോകും. ഒന്ന് full ആയാൽ അടുത്തതിലേക്ക് മാറും."
                        : "Manual mode: താഴെ 'Use this account' തിരഞ്ഞെടുത്ത account-ലേക്ക് മാത്രം upload പോകും."}
                  </p>
                </div>
                <span className={"rounded-full px-3 py-1 text-[11px] font-black " + (pool?.serverReady ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300" : "bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300")}>
                  {pool?.serverReady ? "Server setup ready ✓" : "Server setup pending"}
                </span>
              </div>

              <div className="mt-3 grid gap-3 md:grid-cols-2">
                {poolAccounts.map((a) => {
                  const pct = a.quota?.usedPercent ?? null;
                  const full = pct !== null && pct >= 97;
                  const almost = pct !== null && pct >= 90 && !full;
                  return (
                  <div key={a.id} className={"rounded-2xl bg-white/90 p-4 shadow-sm ring-1 dark:bg-slate-950/60 " + (a.active ? "ring-teal-300 dark:ring-teal-700" : "ring-sky-100 dark:ring-slate-700")}>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-extrabold text-slate-800 dark:text-slate-100">{a.name}</span>
                      {a.active && <span className="rounded-full bg-teal-600 px-2.5 py-0.5 text-[10px] font-black text-white">Using now · Pinned for Templates</span>}
                      {full && <span className="rounded-full bg-rose-100 px-2.5 py-0.5 text-[10px] font-black text-rose-700 dark:bg-rose-950 dark:text-rose-300">FULL</span>}
                      {almost && <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[10px] font-black text-amber-700 dark:bg-amber-950 dark:text-amber-300">Almost full</span>}
                    </div>
                    <p className="mt-0.5 break-all text-[11px] font-bold text-slate-400">{a.email}{a.folderName ? " · Folder: " + a.folderName : ""}</p>
                    {a.quota ? (
                      <>
                        <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                          <div className={"h-full rounded-full transition-all duration-700 " + (full ? "bg-rose-500" : almost ? "bg-amber-400" : "bg-gradient-to-r from-sky-400 to-teal-400")} style={{ width: Math.max(2, Math.min(100, pct ?? 2)) + "%" }} />
                        </div>
                        <p className="mt-1.5 text-[11px] font-bold text-slate-500 dark:text-slate-400">
                          Used {fmtGb(a.quota.usedBytes)} / {fmtGb(a.quota.limitBytes)} · Free <span className="text-teal-600 dark:text-teal-300">{fmtGb(a.quota.freeBytes)}</span>{pct !== null ? " · " + pct.toFixed(0) + "%" : ""}
                        </p>
                      </>
                    ) : (
                      <p className="mt-2 rounded-xl bg-amber-50 px-3 py-2 text-[11px] font-bold leading-4 text-amber-800 dark:bg-amber-950 dark:text-amber-200">{a.error || "Storage വിവരം ഇപ്പോൾ കിട്ടിയില്ല. Page refresh ചെയ്ത് നോക്കൂ."}</p>
                    )}
                    <div className="mt-3 flex flex-wrap items-center gap-1.5">
                      <button disabled={busy !== "" || a.active} onClick={() => act("drive-switch", { rowId: a.id }, "drive-switch-" + a.id)}
                        className={btn + (a.active ? " bg-teal-600 text-white" : " bg-sky-50 text-sky-700 ring-1 ring-sky-200 hover:bg-sky-100 dark:bg-slate-800 dark:text-slate-200 dark:ring-slate-700")}>
                        {a.active ? "✓ Using now" : "Use this account"}</button>
                      <input value={renameDraft[a.id] ?? ""} onChange={(e) => setRenameDraft({ ...renameDraft, [a.id]: e.target.value })}
                        placeholder="New name" className={input + " !w-32 !px-3 !py-1.5 !text-xs"} />
                      <button disabled={busy !== "" || !(renameDraft[a.id] || "").trim()} className={btn + " bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200"}
                        onClick={() => act("drive-rename", { rowId: a.id, name: (renameDraft[a.id] || "").trim() }, "drive-rename-" + a.id)}>Rename</button>
                      <button disabled={busy !== ""} className={btn + " bg-rose-50 text-rose-700 dark:bg-rose-950 dark:text-rose-300"}
                        onClick={async () => { if (await confirmPopup("Remove this Drive account from the site? Files stay in that Google account.", { danger: true })) act("drive-remove-account", { rowId: a.id }, "drive-remove-" + a.id); }}>
                        <Trash2 size={13} /> Remove</button>
                    </div>
                  </div>
                  );
                })}
                {poolAccounts.length === 0 && (
                  <p className="rounded-2xl bg-white/80 px-4 py-3 text-xs font-bold text-slate-500 ring-1 ring-sky-100 dark:bg-slate-950/60 dark:text-slate-400 dark:ring-slate-700">
                    ആദ്യം ഒരു Google Drive account connect ചെയ്യൂ — താഴെയുള്ള steps നോക്കൂ.
                  </p>
                )}
              </div>

              <div className="mt-3 grid gap-3 lg:grid-cols-2">
                <div className="rounded-2xl bg-white/80 p-4 ring-1 ring-sky-100 dark:bg-slate-950/60 dark:ring-slate-700">
                  <p className="text-[11px] font-black uppercase tracking-wide text-slate-500 dark:text-slate-400">ഓരോ mail-ഉം എങ്ങനെ connect ചെയ്യാം</p>
                  <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-xs font-semibold leading-5 text-slate-600 dark:text-slate-300">
                    <li>താഴെ account-ന് ഒരു പേര് കൊടുത്ത് <strong>Add account</strong> അമർത്തൂ.</li>
                    <li>Google sign-in page തുറക്കും — connect ചെയ്യേണ്ട mail തിരഞ്ഞെടുക്കൂ (അല്ലെങ്കിൽ ആ mail-ൽ sign in ചെയ്യൂ).</li>
                    <li>Google ചോദിക്കുമ്പോൾ Drive access <strong>Allow / Continue</strong> കൊടുക്കൂ. Site-ലേക്ക് താനേ തിരിച്ചു വരും.</li>
                    <li>അടുത്ത mail-നും ഇതേ steps ആവർത്തിക്കൂ. ഓരോ mail-ഉം വെവ്വേറെ card ആയി മുകളിൽ വരും.</li>
                  </ol>
                  <p className="mt-2 rounded-xl bg-sky-50 px-3 py-2 text-[11px] font-bold leading-4 text-sky-800 dark:bg-sky-950 dark:text-sky-200">
                    API key ഓരോ mail-നും വേണ്ട — ഒന്നും paste ചെയ്യാനില്ല. Google-മായുള്ള ഒറ്റ setup server-ൽ ഇതിനകം ഉണ്ട്; ഓരോ mail-ഉം മുകളിലെ sign-in വഴി connect ചെയ്താൽ മതി. Password / OTP site-ൽ ഒരിക്കലും type ചെയ്യരുത് — അത് Google page-ൽ മാത്രം.
                  </p>
                  <label className="mt-3 block text-xs font-black uppercase tracking-wide text-slate-500 dark:text-slate-400">Add account — name (email name)</label>
                  <div className="mt-1.5 flex flex-wrap gap-2">
                    <input value={driveName} onChange={(e) => setDriveName(e.target.value)} placeholder="Example: centre2@gmail.com" className={input + " !w-64"} />
                    <a href={"/api/print-station/drive/auth?mode=add&returnTo=/dashboard/settings/connections&name=" + encodeURIComponent(driveName)}
                      className={btn + " bg-teal-600 text-white hover:bg-teal-500"}><Plus size={14} /> Add account</a>
                  </div>
                  <p className="mt-2 text-[11px] font-semibold leading-4 text-slate-400">New account becomes the pinned/active one; switch back any time above. Files stay in the account they were uploaded to. Centre-ന്റെ സ്വന്തം, recovery ഉള്ള accounts മാത്രം ഉപയോഗിക്കൂ. 15 GB എന്നത് Gmail + Photos + Drive ചേർന്നതാണ്.</p>
                </div>
                <div className="rounded-2xl bg-white/80 p-4 ring-1 ring-sky-100 dark:bg-slate-950/60 dark:ring-slate-700">
                  <p className="text-[11px] font-black uppercase tracking-wide text-slate-500 dark:text-slate-400">ഏതൊക്കെ uploads pool ഉപയോഗിക്കും</p>
                  <div className="mt-2 space-y-2.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
                    <div className="flex items-center gap-3">
                      <PoolToggle label="Print Station uploads" on={cfg.scope.printStation} disabled={busy !== ""} onChange={(v) => savePool({ ...cfg, scope: { ...cfg.scope, printStation: v } })} />
                      <span><strong className="text-slate-800 dark:text-slate-100">Print Station uploads</strong><span className="block text-[11px] text-slate-400">Customer print files — pool-ലേക്ക് split ആകും. Cleanup എല്ലാ account-ലും നടക്കും, pending jobs delete ആകില്ല.</span></span>
                    </div>
                    <div className="flex items-center gap-3 opacity-60">
                      <PoolToggle label="Customer Forms" on={false} disabled />
                      <span><strong className="text-slate-800 dark:text-slate-100">Customer Forms</strong><span className="block text-[11px] text-slate-400">Preview check കഴിഞ്ഞ് ചേർക്കും — ഇപ്പോൾ പഴയ Forms Drive connection തന്നെ (താഴെ).</span></span>
                    </div>
                    <div className="flex items-center gap-3 opacity-60">
                      <PoolToggle label="Staff Reports" on={false} disabled />
                      <span><strong className="text-slate-800 dark:text-slate-100">Staff Reports</strong><span className="block text-[11px] text-slate-400">Preview check കഴിഞ്ഞ് ചേർക്കും — ഇപ്പോൾ പഴയ രീതി തന്നെ.</span></span>
                    </div>
                    <p className="rounded-xl bg-slate-50 px-3 py-2 text-[11px] font-bold leading-4 text-slate-500 dark:bg-slate-900 dark:text-slate-400">
                      Resume Templates + Application Forms Library ഒരു account-ൽ തന്നെ pinned ആണ് (folder-ൽ നിന്ന് read ചെയ്യുന്നതുകൊണ്ട്) — “Using now” account ആണ് അവയ്ക്ക്.
                    </p>
                  </div>
                </div>
              </div>
            </div>
            );
          })()}
          <div className="mt-4 flex flex-wrap gap-2">
            <a
              href={status?.driveMain.changeAccountPath || "/api/print-station/drive/auth"}
              className={btn + " bg-teal-600 text-white hover:bg-teal-500"}
            >
              <RefreshCw size={14} /> Change Google account
            </a>
            {status?.driveMain.connected && (
              <button
                className={btn + " bg-rose-50 text-rose-700 hover:bg-rose-100 dark:bg-rose-950 dark:text-rose-300"}
                disabled={busy !== ""}
                onClick={disconnectDriveMain}
              >
                Disconnect
              </button>
            )}
          </div>
        </div></Accordion>

        <Accordion title="Google Drive — Forms & Reports" subtitle={"Allowed: " + (status?.driveLegacy.allowedEmail || "not set")}
          icon={<HardDrive size={20} />} chip={<StatusChip connected={!!status?.driveLegacy.connectedInThisBrowser} label={status?.driveLegacy.connectedInThisBrowser ? "Connected in this browser" : "Connect in this browser"} />}
          open={openSection === "drive-legacy"} onToggle={() => toggleSection("drive-legacy")}>
        <div>
                <h2 className="text-lg font-black text-slate-900 dark:text-white">Google Drive — Forms &amp; Reports</h2>
                <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  Allowed account: {status?.driveLegacy.allowedEmail || "not set"}
                  {status?.driveLegacy.allowedEmail
                    ? " (" + (status.driveLegacy.allowedEmailSource === "settings" ? "set here" : "server setting") + ")"
                    : ""}
                </p>
          <UsedIn items={status?.driveLegacy.usedIn || []} />
          <p className="mt-3 text-xs font-semibold leading-5 text-slate-500 dark:text-slate-400">
            This older connection is per-browser and only accepts the allowed account below.
            To change account: save the new account email, then Change Google account and pick it.
            Form PDFs stay in the old account&apos;s folder unless shared/moved.
          </p>
          <label className="mt-4 block text-xs font-black uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Allowed Google account email
          </label>
          <input
            type="email"
            value={allowedEmail}
            onChange={(e) => setAllowedEmail(e.target.value)}
            placeholder="centre@gmail.com"
            className={input + " mt-1.5"}
          />
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              className={btn + " bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200"}
              disabled={busy !== ""}
              onClick={() => act("set-drive-allowed-email", { email: allowedEmail }, "allowed-email")}
            >
              Save allowed email
            </button>
            <a
              href={status?.driveLegacy.changeAccountPath || "/api/google-drive/auth?returnTo=/dashboard/settings/connections"}
              className={btn + " bg-teal-600 text-white hover:bg-teal-500"}
            >
              <RefreshCw size={14} /> Change Google account
            </a>
          </div>
        </div></Accordion>
      </div>

      <div className="mt-3">
      <Accordion title="Fast2SMS — SMS wallet & recharge" subtitle="Customer SMS key, wallet balance, UPI recharge (payment Fast2SMS site-ൽ)" icon={<MessageSquareText size={20} />}
        open={openSection === "sms"} onToggle={() => toggleSection("sms")}>
        <Fast2SmsCard />
        <p className="mt-3 text-xs font-semibold leading-5 text-slate-500 dark:text-slate-400">
          SMS master switch, DLT Sender ID, templates, monthly cap എന്നിവ{" "}
          <Link href="/dashboard/settings/sms" className="font-black text-sky-600 underline">Settings → SMS Notifications</Link>
          {" "}page-ൽ ആണ്. Master switch OFF ആയിരിക്കുന്നിടത്തോളം SMS ഒന്നും പോകില്ല.
        </p>
      </Accordion>
      </div>

      <div className="mt-3">
      <Accordion title="Server connections" subtitle="Instinct notices + Database (status only)" icon={<ShieldCheck size={20} />}
        open={openSection === "server"} onToggle={() => toggleSection("server")}>
      <div className="grid gap-5 lg:grid-cols-2">
        <section className={card}>
          <div className="flex items-center justify-between gap-3">
            <h2 className="flex items-center gap-2 text-base font-black text-slate-900 dark:text-white">
              <ShieldCheck size={18} className="text-teal-600" /> Instinct notices
            </h2>
            <StatusChip
              connected={!!status?.instinct.configured}
              label={status?.instinct.configured ? "Connected (server)" : "Setup pending"}
            />
          </div>
          <p className="mt-2 text-xs font-semibold leading-5 text-slate-500 dark:text-slate-400">
            Status only. Instinct updates the notices list with a token that stays in
            Vercel + Instinct&apos;s Vault, never shown or typed on this site.{" "}
            <strong>
              This token is ONLY for updating notices — it is not an AI or chatbot key
              and cannot be used for the chatbot.
            </strong>{" "}
            ഈ token notices update ചെയ്യാൻ മാത്രമാണ് — chatbot-ന് ഉപയോഗിക്കാൻ
            പറ്റില്ല. The chatbot stays on the Gemini API above.
          </p>
        </section>
        <section className={card}>
          <div className="flex items-center justify-between gap-3">
            <h2 className="flex items-center gap-2 text-base font-black text-slate-900 dark:text-white">
              <Database size={18} className="text-teal-600" /> Database (Supabase)
            </h2>
            <StatusChip
              connected={!!status?.database.configured}
              label={status?.database.configured ? "Connected (server)" : "Not configured"}
            />
          </div>
          <p className="mt-2 text-xs font-semibold leading-5 text-slate-500 dark:text-slate-400">
            Status only. The database holds all centre data, so it is changed only on the
            server (Vercel), never from this page.
          </p>
        </section>
      </div>
      </Accordion>
      </div>
    </main>
  );
}
