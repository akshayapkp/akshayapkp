"use client";

/* Settings → Connections (2026-12-30, admin only).
 * One place to see and change every external connection:
 * Gemini key, ChatGPT (OpenAI) key + text-AI choice, Google Drive
 * accounts. Keys are pasted into a password field, sent once to the
 * admin server API, stored encrypted, and only ever shown back as a
 * masked last-4 hint. Instinct token + database stay server-only. */

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft, Bot, CheckCircle2, Database, HardDrive, KeyRound,
  PlugZap, RefreshCw, ShieldCheck, Sparkles, Trash2, TriangleAlert,
} from "lucide-react";

type AiStatus = {
  connected: boolean;
  source: "stored" | "server" | "none";
  maskedHint: string | null;
  updatedBy: string | null;
  updatedAt: string | null;
  model: string;
  imageModel?: string;
  usedIn: string[];
};
type Status = {
  storageReady: boolean;
  encryptionReady: boolean;
  textAiProvider: "gemini" | "openai";
  gemini: AiStatus;
  openai: AiStatus;
  driveMain: {
    connected: boolean;
    email: string | null;
    folderName: string | null;
    usedIn: string[];
    changeAccountPath: string;
    statusError?: string;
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

type ToolStatus = {
  toolId: string;
  label: string;
  kind: "text" | "image";
  help: string;
  mode: "main" | "own";
  provider: "gemini" | "openai" | null;
  maskedHint: string | null;
  updatedBy: string | null;
  updatedAt: string | null;
  effective: { provider: "gemini" | "openai"; source: string } | null;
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

export default function ConnectionsPage() {
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [status, setStatus] = useState<Status | null>(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [geminiKey, setGeminiKey] = useState("");
  const [openaiKey, setOpenaiKey] = useState("");
  const [openaiModel, setOpenaiModel] = useState("");
  const [allowedEmail, setAllowedEmail] = useState("");
  const [toolKeys, setToolKeys] = useState<Record<string, string>>({});
  const [toolProviders, setToolProviders] = useState<Record<string, "gemini" | "openai">>({});
  const [openTool, setOpenTool] = useState<string>("");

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
      setAllowedEmail(data.driveLegacy?.allowedEmail || "");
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
        if (action === "test-key" && data.ok === false) setError(data.message);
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
    if (!window.confirm("Disconnect this Google Drive account? Print Station uploads and Resume Templates will stop until another account is connected. Files stay in the old account."))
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
    return <div className="p-8 text-sm text-slate-500">Loading…</div>;
  if (!allowed)
    return (
      <div className="p-8 text-sm font-semibold text-rose-600">
        Admin access required. Connections can only be changed by the admin.
      </div>
    );

  const aiCard = (
    provider: "gemini" | "openai",
    title: string,
    icon: React.ReactNode,
    ai: AiStatus | undefined,
    keyValue: string,
    setKeyValue: (v: string) => void,
    help: string,
  ) => (
    <section className={card}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="rounded-2xl bg-gradient-to-br from-teal-500 to-emerald-600 p-3 text-white shadow-lg">
            {icon}
          </div>
          <div>
            <h2 className="text-lg font-black text-slate-900 dark:text-white">{title}</h2>
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Model: {ai?.model || "—"}
              {ai?.imageModel ? " · Image: " + ai.imageModel : ""}
            </p>
          </div>
        </div>
        <StatusChip
          connected={!!ai?.connected}
          label={
            ai?.connected
              ? ai.source === "stored"
                ? "Connected — key saved here"
                : "Connected — server key"
              : "Not connected"
          }
        />
      </div>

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

      <label className="mt-4 block text-xs font-black uppercase tracking-wide text-slate-500 dark:text-slate-400">
        New API key
      </label>
      <input
        type="password"
        autoComplete="off"
        value={keyValue}
        onChange={(e) => setKeyValue(e.target.value)}
        placeholder="Paste the new key here"
        className={input + " mt-1.5"}
      />
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          className={btn + " bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200"}
          disabled={busy !== ""}
          onClick={() => act("test-key", { provider, apiKey: keyValue || undefined }, provider + "-test")}
        >
          <RefreshCw size={14} /> {busy === provider + "-test" ? "Testing…" : keyValue ? "Test this key" : "Test current key"}
        </button>
        <button
          className={btn + " bg-teal-600 text-white hover:bg-teal-500"}
          disabled={busy !== "" || !keyValue.trim()}
          onClick={async () => {
            const data = await act("save-key", { provider, apiKey: keyValue }, provider + "-save");
            if (data?.success) setKeyValue("");
          }}
        >
          <KeyRound size={14} /> {busy === provider + "-save" ? "Saving…" : "Save key"}
        </button>
        {ai?.source === "stored" && (
          <button
            className={btn + " bg-rose-50 text-rose-700 hover:bg-rose-100 dark:bg-rose-950 dark:text-rose-300"}
            disabled={busy !== ""}
            onClick={() => {
              if (window.confirm("Remove the saved key? The server key (if any) will be used again."))
                act("remove-key", { provider }, provider + "-remove");
            }}
          >
            <Trash2 size={14} /> Remove saved key
          </button>
        )}
      </div>
      <p className="mt-3 text-[11px] font-semibold text-slate-400">
        The key is stored encrypted on the server. The full key is never shown again — only the last 4 characters.
      </p>
    </section>
  );

  return (
    <main className="mx-auto w-full max-w-5xl p-4 sm:p-8">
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
            ഓരോ tool-നും വെവ്വേറെ AI കൊടുക്കാം. മാറ്റം വേണ്ട tool-ന്റെ card തുറന്ന് key paste ചെയ്ത് Test, Save — മറ്റുള്ളവ മാറില്ല.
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

      <div className="mt-6 grid gap-5 lg:grid-cols-2">
        {aiCard(
          "gemini",
          "Main Gemini key",
          <Sparkles size={22} />,
          status?.gemini,
          geminiKey,
          setGeminiKey,
          "This is the default key for every tool set to \"Use main key\". When the Gemini limit or billing ends: get a key from the other Google account (Google AI Studio), paste it here, Test, then Save. No redeploy needed.",
        )}
        {aiCard(
          "openai",
          "Main ChatGPT (OpenAI) key",
          <Bot size={22} />,
          status?.openai,
          openaiKey,
          setOpenaiKey,
          "Optional main ChatGPT key. Choose it below for text tools, or give ChatGPT to one tool only in the next section.",
        )}
      </div>

      <section className={card + " mt-5"}>
        <h2 className="text-lg font-black text-slate-900 dark:text-white">Main AI for text tools</h2>
        <p className="mt-1 text-xs font-semibold leading-5 text-slate-500 dark:text-slate-400">
          Resume Builder, Application Writer, Translator and Staff Chatbot follow this choice.
          If ChatGPT is chosen but no ChatGPT key is connected, Gemini is used so tools never break.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          {(["gemini", "openai"] as const).map((provider) => (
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
              {provider === "gemini" ? "Gemini (default)" : "ChatGPT (OpenAI)"}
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
        </div>
      </section>

      <section className="mt-8">
        <h2 className="text-xl font-black text-slate-900 dark:text-white">
          Each tool separately
        </h2>
        <p className="mt-1 max-w-3xl text-sm font-semibold leading-6 text-slate-500 dark:text-slate-400">
          Every AI tool below uses the <strong>main key</strong> unless you give it its own.
          Example: give AI Poster picture its own ChatGPT key — only the poster changes,
          Resume Builder and everything else stay as they are.
        </p>
        <p className="mt-1 text-sm font-bold text-teal-700 dark:text-teal-300">
          ഉദാഹരണം: AI Poster picture-ന് മാത്രം ChatGPT കൊടുക്കാം — ബാക്കി എല്ലാം പഴയതുപോലെ.
        </p>

        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          {(status?.tools || []).map((tool) => {
            const provider = toolProviders[tool.toolId] || tool.provider || "gemini";
            const keyValue = toolKeys[tool.toolId] || "";
            const open = openTool === tool.toolId;
            const nowUsing = !tool.effective
              ? "No AI key connected yet"
              : tool.mode === "own"
                ? "Own " + (tool.provider === "openai" ? "ChatGPT" : "Gemini") + " key " + (tool.maskedHint || "")
                : "Main " + (tool.effective.provider === "openai" ? "ChatGPT" : "Gemini") + " key";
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
                      <KeyRound size={14} /> {tool.mode === "own" ? "Change this tool's AI" : "Give this tool its own AI"}
                    </button>
                    {tool.mode === "own" && (
                      <button
                        className={btn + " bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200"}
                        disabled={busy !== ""}
                        onClick={() => act("remove-tool-key", { toolId: tool.toolId }, tool.toolId + "-main")}
                      >
                        Use main key
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="mt-4 rounded-2xl bg-slate-50 p-4 dark:bg-slate-950/60">
                    <p className="text-xs font-black uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      Step 1 — Choose AI
                    </p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {(["gemini", "openai"] as const).map((p) => (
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
                          {p === "gemini" ? "Gemini" : "ChatGPT (OpenAI)"}
                          {provider === p ? " ✓" : ""}
                        </button>
                      ))}
                    </div>
                    <p className="mt-4 text-xs font-black uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      Step 2 — Paste that account&apos;s API key
                    </p>
                    <input
                      type="password"
                      autoComplete="off"
                      value={keyValue}
                      onChange={(e) => setToolKeys({ ...toolKeys, [tool.toolId]: e.target.value })}
                      placeholder="Paste the key here"
                      className={input + " mt-1.5"}
                    />
                    <p className="mt-4 text-xs font-black uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      Step 3 — Test, then Save
                    </p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <button
                        className={btn + " bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100 dark:bg-slate-900 dark:text-slate-200 dark:ring-slate-700"}
                        disabled={busy !== ""}
                        onClick={() =>
                          act("test-tool-key", { toolId: tool.toolId, provider, apiKey: keyValue || undefined }, tool.toolId + "-test")
                        }
                      >
                        <RefreshCw size={14} /> {busy === tool.toolId + "-test" ? "Testing…" : "Test"}
                      </button>
                      <button
                        className={btn + " bg-teal-600 text-white hover:bg-teal-500"}
                        disabled={busy !== "" || !keyValue.trim()}
                        onClick={async () => {
                          const data = await act(
                            "save-tool-key",
                            { toolId: tool.toolId, provider, apiKey: keyValue },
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

      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <section className={card}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="rounded-2xl bg-gradient-to-br from-sky-500 to-cyan-600 p-3 text-white shadow-lg">
                <HardDrive size={22} />
              </div>
              <div>
                <h2 className="text-lg font-black text-slate-900 dark:text-white">Google Drive — Print &amp; Templates</h2>
                <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  {status?.driveMain.connected
                    ? status.driveMain.email +
                      (status.driveMain.folderName ? " · Folder: " + status.driveMain.folderName : "")
                    : status?.driveMain.statusError || "No account connected"}
                </p>
              </div>
            </div>
            <StatusChip connected={!!status?.driveMain.connected} label={status?.driveMain.connected ? "Connected" : "Not connected"} />
          </div>
          <UsedIn items={status?.driveMain.usedIn || []} />
          <p className="mt-3 rounded-2xl bg-amber-50 p-3 text-xs font-bold leading-5 text-amber-800 dark:bg-amber-950 dark:text-amber-200">
            Changing account: files and folders stay in the OLD account. New print uploads and
            Resume Templates will use the NEW account (a “Resume Templates” folder must exist there).
          </p>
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
        </section>

        <section className={card}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="rounded-2xl bg-gradient-to-br from-blue-500 to-indigo-600 p-3 text-white shadow-lg">
                <HardDrive size={22} />
              </div>
              <div>
                <h2 className="text-lg font-black text-slate-900 dark:text-white">Google Drive — Forms &amp; Reports</h2>
                <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  Allowed account: {status?.driveLegacy.allowedEmail || "not set"}
                  {status?.driveLegacy.allowedEmail
                    ? " (" + (status.driveLegacy.allowedEmailSource === "settings" ? "set here" : "server setting") + ")"
                    : ""}
                </p>
              </div>
            </div>
            <StatusChip
              connected={!!status?.driveLegacy.connectedInThisBrowser}
              label={status?.driveLegacy.connectedInThisBrowser ? "Connected in this browser" : "Connect in this browser"}
            />
          </div>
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
        </section>
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-2">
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
            Status only. The Instinct token stays in Vercel + Instinct&apos;s Vault by design —
            it is never shown or typed on this site.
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
    </main>
  );
}
