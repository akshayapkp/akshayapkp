"use client";

/* Tips & Tricks + Aadhaar Desk (2027-01-01, Irfan) — staff full-page
 * tool. Error-code/problem search with Malayalam fixes, staff tips
 * with admin approval, real connected-AI help box, and the Aadhaar
 * Desk (UCL checklists, latest-SOP entries + watcher alerts,
 * document checker, rejection recovery). Aadhaar numbers are blocked
 * in search/AI/tip text. */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AADHAAR_BLOCK_MESSAGE,
  CATEGORY_ICONS,
  DOC_CHECKER,
  EXAMPLE_CHIPS,
  MORNING_CHECKLIST,
  PRESUBMIT_CHECKLIST,
  QC_CODES,
  TIP_CATEGORIES,
  checklistProgress,
  containsAadhaarNumber,
  escalationText,
  rejectionGuidance,
  searchTips,
  type ChecklistState,
  type SopEntry,
  type StaffTip,
  type Tip,
  type WatcherAlert,
} from "@/lib/tips-aadhaar-core";

interface DeskState {
  seedTips: Tip[];
  staffTips: StaffTip[];
  pendingCount: number;
  sopEntries: SopEntry[];
  watcher: { lastCheckedAt: string; pendingAlerts: WatcherAlert[] };
  isAdmin: boolean;
  username: string;
  checklist: ChecklistState;
}

const card =
  "rounded-3xl border border-slate-200 bg-white/95 p-5 shadow-lg shadow-slate-900/5 dark:border-slate-700 dark:bg-slate-900/90";
const inputCls =
  "w-full rounded-2xl border-2 border-slate-300 bg-white px-4 py-3 text-slate-900 outline-none focus:border-teal-600 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-50";
const btn =
  "rounded-2xl bg-gradient-to-r from-teal-600 to-blue-700 px-5 py-3 font-bold text-white transition hover:-translate-y-0.5 hover:shadow-lg disabled:opacity-50";
const chip =
  "cursor-pointer rounded-full border border-sky-200 bg-sky-50 px-3 py-1.5 text-sm font-bold text-sky-800 transition hover:bg-sky-100 dark:border-sky-800 dark:bg-sky-950 dark:text-sky-200";

export default function TipsAadhaarTool() {
  const [desk, setDesk] = useState<DeskState | null>(null);
  const [loadError, setLoadError] = useState("");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Tip | null>(null);
  const [notFound, setNotFound] = useState("");
  const [category, setCategory] = useState<string>("");
  const [toast, setToast] = useState("");
  const [busy, setBusy] = useState("");
  const [aiQuestion, setAiQuestion] = useState("");
  const [aiAnswer, setAiAnswer] = useState("");
  const [aiError, setAiError] = useState("");
  const [rejText, setRejText] = useState("");
  const [rejOut, setRejOut] = useState("");
  const [service, setService] = useState("");
  const [tipForm, setTipForm] = useState({
    title: "",
    cat: TIP_CATEGORIES[0] as string,
    what: "",
    why: "",
    steps: "",
    dont: "",
    keys: "",
  });
  const [sopForm, setSopForm] = useState<SopEntry | null>(null);
  const [sopAlertId, setSopAlertId] = useState("");
  const resultRef = useRef<HTMLDivElement>(null);
  const toastTimer = useRef<number | undefined>(undefined);

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(""), 3200);
  }, []);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/tips-aadhaar", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || "load failed");
      setDesk(data as DeskState);
      setLoadError("");
    } catch (error) {
      setLoadError(
        error instanceof Error && error.message !== "load failed"
          ? error.message
          : "Tips Desk തുറക്കാൻ കഴിഞ്ഞില്ല. വീണ്ടും try ചെയ്യൂ.",
      );
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const post = useCallback(
    async (body: Record<string, unknown>, busyKey: string) => {
      setBusy(busyKey);
      try {
        const res = await fetch("/api/tips-aadhaar", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        const data = await res.json();
        if (!res.ok || !data.success) {
          showToast(data.error || "Save ചെയ്യാൻ കഴിഞ്ഞില്ല.");
          return null;
        }
        if (data.seedTips) {
          setDesk((prev) =>
            prev ? { ...prev, ...data, checklist: data.checklist ?? prev.checklist } : prev,
          );
        }
        if (data.message) showToast(data.message);
        return data;
      } catch {
        showToast("Internet പ്രശ്നം — വീണ്ടും try ചെയ്യൂ.");
        return null;
      } finally {
        setBusy("");
      }
    },
    [showToast],
  );

  const allTips = useMemo<Tip[]>(() => {
    if (!desk) return [];
    const approved = desk.staffTips.filter((t) => t.status === "approved");
    return [...approved, ...desk.seedTips];
  }, [desk]);

  const listedTips = category ? allTips.filter((t) => t.cat === category) : allTips;

  const doSearch = useCallback(
    (raw?: string) => {
      const q = (raw ?? query).trim();
      if (!q) return showToast("Error code / പ്രശ്നം type ചെയ്യൂ");
      if (containsAadhaarNumber(q)) {
        setSelected(null);
        setNotFound(AADHAAR_BLOCK_MESSAGE);
        return;
      }
      const hits = searchTips(q, allTips);
      if (hits.length) {
        setSelected(hits[0]);
        setNotFound("");
      } else {
        setSelected(null);
        setNotFound(
          `🤔 "${q}" — Tips list-ൽ ഇത് ഇല്ല. താഴെ AI box-ൽ ചോദിക്കൂ (connected AI ഉത്തരം തരും), അല്ലെങ്കിൽ error-ന്റെ photo എടുത്ത് admin-ന് അയക്കൂ.`,
        );
      }
      resultRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    },
    [allTips, query, showToast],
  );

  const saveChecklist = useCallback(
    (next: ChecklistState) => {
      setDesk((prev) => (prev ? { ...prev, checklist: next } : prev));
      void post({ action: "checklist", checklist: next }, "checklist");
    },
    [post],
  );

  if (loadError && !desk) {
    return (
      <div className="mx-auto max-w-3xl p-6">
        <div className={card}>
          <h2 className="text-xl font-black">⚠️ {loadError}</h2>
          <button className={`${btn} mt-4`} onClick={() => void load()}>
            വീണ്ടും try ചെയ്യൂ
          </button>
        </div>
      </div>
    );
  }
  if (!desk) {
    return (
      <div className="mx-auto max-w-3xl p-6 text-center font-bold text-slate-600 dark:text-slate-300">
        🛠️ Tips &amp; Aadhaar Desk തുറക്കുന്നു…
      </div>
    );
  }

  const progress = checklistProgress(desk.checklist);
  const pendingTips = desk.staffTips.filter((t) => t.status === "pending");
  const myPending = pendingTips.filter((t) => t.submittedBy === desk.username);

  const toggleCheck = (kind: "morning" | "presubmit", index: number) => {
    const next: ChecklistState = {
      ...desk.checklist,
      [kind]: desk.checklist[kind].map((v, i) => (i === index ? !v : v)),
    };
    saveChecklist(next);
  };

  const toggleSopRead = (id: string, read: boolean) => {
    saveChecklist({
      ...desk.checklist,
      sopRead: read
        ? Array.from(new Set([...desk.checklist.sopRead, id]))
        : desk.checklist.sopRead.filter((x) => x !== id),
    });
  };

  const askAi = async () => {
    const q = aiQuestion.trim();
    if (!q) return showToast("ചോദ്യം type ചെയ്യൂ");
    if (containsAadhaarNumber(q)) {
      setAiError(AADHAAR_BLOCK_MESSAGE);
      setAiAnswer("");
      return;
    }
    setAiError("");
    setAiAnswer("");
    const data = await post({ action: "ai-ask", question: q }, "ai");
    if (data?.answer) setAiAnswer(data.answer);
    else if (data === null) setAiError("AI ഉത്തരം കിട്ടിയില്ല — മുകളിലെ message നോക്കൂ.");
  };

  const submitTip = async () => {
    const data = await post(
      {
        action: "submit-tip",
        title: tipForm.title,
        cat: tipForm.cat,
        what: tipForm.what,
        why: tipForm.why,
        steps: tipForm.steps,
        dont: tipForm.dont,
        keys: tipForm.keys.split(",").map((k) => k.trim()).filter(Boolean),
      },
      "tip",
    );
    if (data) setTipForm({ title: "", cat: TIP_CATEGORIES[0], what: "", why: "", steps: "", dont: "", keys: "" });
  };

  return (
    <div
      className="mx-auto w-full max-w-7xl space-y-5 p-4 sm:p-6"
      style={{ animation: "dashboard-content-in .5s ease both" }}
    >
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-black text-slate-900 dark:text-white sm:text-4xl">
            🛠️ Tips &amp; Tricks <span className="text-teal-600">+ Aadhaar Desk</span>
          </h1>
          <p className="mt-1 font-semibold text-slate-600 dark:text-slate-300">
            AKSHAYA POOKIPARAMB • Staff tool • Error code അടിച്ചാൽ കാരണവും പരിഹാരവും മലയാളത്തിൽ
          </p>
        </div>
        {desk.isAdmin && desk.pendingCount > 0 && (
          <span className="rounded-full bg-amber-400 px-4 py-2 font-black text-amber-950">
            ⏳ {desk.pendingCount} tip approval കാത്തിരിക്കുന്നു
          </span>
        )}
      </header>

      <div className="rounded-2xl border-2 border-amber-400 bg-amber-50 px-4 py-3 font-bold text-amber-900 dark:bg-amber-950 dark:text-amber-100">
        🔒 സുരക്ഷ: OTP / Password / Aadhaar number ഇവിടെ ഒരിക്കലും അടിക്കരുത്. Official driver
        മാത്രം install ചെയ്യുക. Registry blind ആയി edit ചെയ്യരുത്.
      </div>

      {desk.watcher.pendingAlerts.length > 0 && (
        <section className="rounded-3xl border-2 border-rose-400 bg-rose-50 p-5 dark:bg-rose-950">
          <h2 className="text-xl font-black text-rose-900 dark:text-rose-100">
            📢 പുതിയ UIDAI SOP / Circular കണ്ടു!
          </h2>
          <p className="mt-1 font-semibold text-rose-800 dark:text-rose-200">
            Daily watcher UIDAI official pages-ൽ പുതിയത് കണ്ടു. Admin വായിച്ച് confirm ചെയ്ത
            ശേഷം മാത്രം SOP entry ആക്കും — അതുവരെ പഴയ rule തന്നെ.
          </p>
          <ul className="mt-3 space-y-3">
            {desk.watcher.pendingAlerts.map((alert) => (
              <li key={alert.id} className="rounded-2xl bg-white/80 p-3 dark:bg-slate-900/70">
                <b>{alert.title}</b>
                <div className="text-sm font-semibold text-slate-500">
                  {alert.page} page • {alert.foundAt.slice(0, 10)}
                </div>
                <div className="mt-2 flex flex-wrap gap-2">
                  {alert.link && (
                    <a className={chip} href={alert.link} target="_blank" rel="noreferrer">
                      📄 Official page തുറക്കൂ
                    </a>
                  )}
                  {desk.isAdmin && (
                    <>
                      <button
                        className={chip}
                        onClick={() => {
                          setSopAlertId(alert.id);
                          setSopForm({
                            id: "",
                            title: alert.title,
                            date: alert.foundAt.slice(0, 10),
                            detail: "",
                            source: `Source: UIDAI ${alert.page} page (watcher ${alert.foundAt.slice(0, 10)})`,
                            link: alert.link,
                            isNew: true,
                          });
                        }}
                      >
                        ✅ വായിച്ചു — SOP entry ആക്കൂ
                      </button>
                      <button
                        className={chip}
                        disabled={busy === "alert"}
                        onClick={() => void post({ action: "alert-dismiss", id: alert.id }, "alert")}
                      >
                        ✖ Dismiss
                      </button>
                    </>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* ---- Search ---- */}
      <section className={card}>
        <div className="flex flex-wrap gap-3">
          <input
            className={`${inputCls} min-w-64 flex-1 text-lg`}
            placeholder="🔍 Error code / പ്രശ്നം paste ചെയ്യൂ — ഉദാ: printer offline"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && doSearch()}
          />
          <button className={btn} onClick={() => doSearch()}>
            പരിഹാരം കാണൂ →
          </button>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {EXAMPLE_CHIPS.map((example) => (
            <button
              key={example}
              className={chip}
              onClick={() => {
                setQuery(example);
                doSearch(example);
              }}
            >
              {example}
            </button>
          ))}
        </div>
        <div ref={resultRef}>
          {notFound && (
            <div className="mt-4 rounded-2xl border-l-8 border-amber-500 bg-amber-50 p-4 font-semibold dark:bg-amber-950">
              {notFound}
            </div>
          )}
          {selected && (
            <article className="mt-4 rounded-2xl border-l-8 border-teal-600 bg-teal-50 p-5 dark:bg-teal-950/60">
              <div className="font-black text-teal-700 dark:text-teal-300">
                {selected.icon} {selected.cat}
              </div>
              <h2 className="mt-1 text-2xl font-black">{selected.title}</h2>
              <div className="mt-4 grid gap-4 md:grid-cols-2">
                <div className="rounded-2xl bg-white p-4 dark:bg-slate-900">
                  <h3 className="font-black">❓ എന്താണ് പ്രശ്നം</h3>
                  <p className="mt-1">{selected.what}</p>
                  {selected.why && (
                    <>
                      <h3 className="mt-3 font-black">🔎 എന്തുകൊണ്ട് വരുന്നു</h3>
                      <p className="mt-1">{selected.why}</p>
                    </>
                  )}
                </div>
                <div className="rounded-2xl bg-white p-4 dark:bg-slate-900">
                  <h3 className="font-black">✅ പരിഹാരം (step-by-step)</h3>
                  <ol className="mt-1 list-decimal space-y-1 pl-5 leading-relaxed">
                    {selected.steps.map((step, i) => (
                      <li key={i}>{step}</li>
                    ))}
                  </ol>
                </div>
                <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 dark:bg-rose-950/60">
                  <h3 className="font-black">🚫 ചെയ്യരുതാത്തത്</h3>
                  <ul className="mt-1 list-disc space-y-1 pl-5">
                    {selected.dont.map((line, i) => (
                      <li key={i}>{line}</li>
                    ))}
                  </ul>
                </div>
                <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 dark:bg-amber-950/60">
                  <h3 className="font-black">📞 എന്നിട്ടും ശരിയായില്ലെങ്കിൽ</h3>
                  <p className="mt-1">{selected.esc}</p>
                  <button
                    className={`${btn} mt-3`}
                    onClick={() => {
                      void navigator.clipboard?.writeText(escalationText(selected));
                      showToast("📋 Copy ആയി — WhatsApp-ൽ paste ചെയ്യൂ");
                    }}
                  >
                    📋 Escalation text copy ചെയ്യൂ
                  </button>
                </div>
              </div>
            </article>
          )}
        </div>
      </section>

      {/* ---- Categories + list ---- */}
      <section>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {TIP_CATEGORIES.map((cat) => (
            <button
              key={cat}
              onClick={() => setCategory(category === cat ? "" : cat)}
              className={`${card} text-left transition hover:-translate-y-1 ${
                category === cat ? "ring-4 ring-teal-500" : ""
              }`}
            >
              <div className="text-3xl">{CATEGORY_ICONS[cat]}</div>
              <h3 className="mt-1 font-black">{cat}</h3>
              <p className="text-sm font-semibold text-slate-500 dark:text-slate-400">
                {allTips.filter((t) => t.cat === cat).length} tips
              </p>
            </button>
          ))}
        </div>
        <h2 className="mb-3 mt-6 text-2xl font-black">
          {category ? `📂 ${category}` : "📚 എല്ലാ Tips-ഉം"}
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {listedTips.map((tip) => (
            <button
              key={tip.id}
              onClick={() => {
                setSelected(tip);
                setNotFound("");
                resultRef.current?.scrollIntoView({ behavior: "smooth" });
              }}
              className={`${card} text-left transition hover:-translate-y-1 hover:shadow-xl`}
            >
              <div className="text-2xl">{tip.icon}</div>
              <h3 className="mt-1 font-black">{tip.title}</h3>
              <p className="mt-1 text-sm font-medium text-slate-600 dark:text-slate-300">
                {tip.what}
              </p>
            </button>
          ))}
        </div>
        {listedTips.length === 0 && <p className="font-bold">ഈ category-യിൽ tips ഇല്ല.</p>}
      </section>

      {/* ---- Aadhaar Desk ---- */}
      <section className="rounded-3xl bg-gradient-to-br from-orange-600 via-rose-600 to-violet-700 p-5 text-white shadow-xl sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-2xl font-black sm:text-3xl">🪪 Aadhaar Desk — Aadhaar staff-ന് പ്രത്യേകം ⭐</h2>
            <p className="mt-1 font-semibold text-white/90">
              UCL error, sync, RD service, QC rejection, പുതിയ SOP — എല്ലാം ഒരിടത്ത്.
            </p>
          </div>
          <Link
            href="/aadhaar-name-check"
            className="rounded-2xl bg-white px-4 py-2.5 font-black text-rose-700 transition hover:-translate-y-0.5"
          >
            Aadhaar Name Check (Gazette വേണോ?) →
          </Link>
        </div>
      </section>

      <div className="grid gap-5 lg:grid-cols-2">
        <section className={card}>
          <h3 className="text-xl font-black">🌅 UCL Morning Readiness Checklist</h3>
          <p className="text-sm font-semibold text-slate-500">
            ഇന്നത്തെ checklist — നിങ്ങളുടെ login-ന് മാത്രം, നാളെ താനേ reset ആകും.
          </p>
          <div className="mt-3 h-3 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
            <div
              className="h-full rounded-full bg-gradient-to-r from-teal-500 to-blue-600 transition-all"
              style={{ width: `${progress.total ? (progress.done / progress.total) * 100 : 0}%` }}
            />
          </div>
          <p className="mt-1 font-black">
            {progress.done} / {progress.total} ready
            {progress.done === progress.total ? " — 🎉 UCL തുടങ്ങാം!" : ""}
          </p>
          <div className="mt-3 space-y-2">
            {MORNING_CHECKLIST.map((item, i) => (
              <label key={item} className="flex cursor-pointer items-start gap-3 font-semibold">
                <input
                  type="checkbox"
                  className="mt-1 h-5 w-5 accent-teal-600"
                  checked={desk.checklist.morning[i] === true}
                  onChange={() => toggleCheck("morning", i)}
                />
                <span className={desk.checklist.morning[i] ? "line-through opacity-60" : ""}>
                  {item}
                </span>
              </label>
            ))}
          </div>
        </section>

        <section className={card}>
          <h3 className="text-xl font-black">✅ Submit-ന് മുമ്പ് QC Checklist</h3>
          <p className="text-sm font-semibold text-slate-500">
            ഓരോ customer-നും submit-ന് മുമ്പ് — rejection ഒഴിവാക്കാൻ.
          </p>
          <div className="mt-3 space-y-2">
            {PRESUBMIT_CHECKLIST.map((item, i) => (
              <label key={item} className="flex cursor-pointer items-start gap-3 font-semibold">
                <input
                  type="checkbox"
                  className="mt-1 h-5 w-5 accent-teal-600"
                  checked={desk.checklist.presubmit[i] === true}
                  onChange={() => toggleCheck("presubmit", i)}
                />
                <span className={desk.checklist.presubmit[i] ? "line-through opacity-60" : ""}>
                  {item}
                </span>
              </label>
            ))}
          </div>
          <button
            className={`${chip} mt-3`}
            onClick={() =>
              saveChecklist({ ...desk.checklist, presubmit: PRESUBMIT_CHECKLIST.map(() => false) })
            }
          >
            ↺ അടുത്ത customer-ന് reset
          </button>
        </section>
      </div>

      <section className={card}>
        <h3 className="text-xl font-black">🚫 QC Rejection കാരണങ്ങൾ (simple ആയി)</h3>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-125 text-left">
            <thead>
              <tr className="border-b-2 border-slate-200 dark:border-slate-700">
                <th className="py-2 pr-4">Code</th>
                <th className="py-2">അർത്ഥം</th>
              </tr>
            </thead>
            <tbody>
              {QC_CODES.map((row) => (
                <tr key={row.code} className="border-b border-slate-100 dark:border-slate-800">
                  <td className="py-2 pr-4 font-black text-rose-600">{row.code}</td>
                  <td className="py-2 font-medium">{row.meaning}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-sm font-semibold text-slate-500">
          * Simple explanation — സംശയമെങ്കിൽ latest UIDAI QC/SOP നിർദ്ദേശം ഉറപ്പിക്കൂ.
        </p>
      </section>

      <section className={card}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-xl font-black">📢 SOP / Circular Updates</h3>
          <span className="text-sm font-bold text-slate-500">
            {desk.watcher.lastCheckedAt
              ? `Watcher അവസാനം check ചെയ്തത്: ${desk.watcher.lastCheckedAt.slice(0, 10)}`
              : "Watcher ഇതുവരെ run ചെയ്തിട്ടില്ല"}
          </span>
        </div>
        <div className="mt-3 rounded-2xl border-2 border-violet-300 bg-violet-50 p-4 font-semibold dark:bg-violet-950">
          📜 <b>Latest SOP rule:</b> എല്ലാ Aadhaar work-ഉം <b>ഏറ്റവും പുതിയ UIDAI SOP</b>{" "}
          പ്രകാരം മാത്രം — പഴയ SOP ഒരിക്കലും ഉപയോഗിക്കില്ല. Daily watcher UIDAI Circulars +
          Official Memorandums pages check ചെയ്യും; പുതിയ SOP വന്നാൽ മുകളിൽ alert വരും,{" "}
          <b>admin confirm ചെയ്ത ശേഷം മാത്രം</b> entry മാറും.
        </div>
        <div className="mt-4 space-y-3">
          {desk.sopEntries.map((sop) => {
            const read = desk.checklist.sopRead.includes(sop.id);
            return (
              <article
                key={sop.id}
                className={`rounded-2xl border border-slate-200 p-4 dark:border-slate-700 ${read ? "opacity-60" : ""}`}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <b>{sop.title}</b>
                  {sop.isNew && (
                    <span className="rounded-full bg-rose-600 px-2.5 py-0.5 text-xs font-black text-white">
                      പുതിയത്
                    </span>
                  )}
                </div>
                <p className="mt-1 font-medium">{sop.detail}</p>
                {sop.source && (
                  <p className="mt-1 text-sm font-semibold text-slate-500">{sop.source}</p>
                )}
                <div className="mt-2 flex flex-wrap items-center gap-3">
                  {sop.link && (
                    <a className={chip} href={sop.link} target="_blank" rel="noreferrer">
                      📄 Official UIDAI page
                    </a>
                  )}
                  <label className="flex cursor-pointer items-center gap-2 font-bold">
                    <input
                      type="checkbox"
                      className="h-5 w-5 accent-teal-600"
                      checked={read}
                      onChange={(e) => toggleSopRead(sop.id, e.target.checked)}
                    />
                    വായിച്ചു
                  </label>
                  {desk.isAdmin && (
                    <>
                      <button
                        className={chip}
                        onClick={() => {
                          setSopAlertId("");
                          setSopForm({ ...sop });
                        }}
                      >
                        ✏️ Edit
                      </button>
                      <button
                        className={chip}
                        disabled={busy === "sop"}
                        onClick={() => void post({ action: "sop-delete", id: sop.id }, "sop")}
                      >
                        🗑 Delete
                      </button>
                    </>
                  )}
                </div>
              </article>
            );
          })}
          {desk.sopEntries.length === 0 && (
            <p className="font-bold">SOP entries ഇല്ല — admin ചേർക്കണം.</p>
          )}
        </div>
        {desk.isAdmin && (
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              className={btn}
              disabled={busy === "watcher"}
              onClick={() => void post({ action: "watcher-check" }, "watcher")}
            >
              🔄 ഇപ്പോൾ UIDAI pages check ചെയ്യൂ
            </button>
            <button
              className={chip}
              onClick={() => {
                setSopAlertId("");
                setSopForm({ id: "", title: "", date: "", detail: "", source: "", link: "", isNew: true });
              }}
            >
              ➕ പുതിയ SOP entry (manual)
            </button>
          </div>
        )}
        {desk.isAdmin && sopForm && (
          <div className="mt-4 space-y-3 rounded-2xl border-2 border-dashed border-teal-500 p-4">
            <h4 className="font-black">{sopForm.id ? "✏️ SOP entry edit" : "➕ SOP entry ചേർക്കൂ"}</h4>
            <input
              className={inputCls}
              placeholder="Title — ഉദാ: SOP for Updating Name in Aadhaar — 18-09-2026"
              value={sopForm.title}
              onChange={(e) => setSopForm({ ...sopForm, title: e.target.value })}
            />
            <div className="grid gap-3 sm:grid-cols-2">
              <input
                className={inputCls}
                type="date"
                value={sopForm.date}
                onChange={(e) => setSopForm({ ...sopForm, date: e.target.value })}
              />
              <input
                className={inputCls}
                placeholder="Official link (https://uidai.gov.in/…)"
                value={sopForm.link}
                onChange={(e) => setSopForm({ ...sopForm, link: e.target.value })}
              />
            </div>
            <textarea
              className={inputCls}
              rows={3}
              placeholder="ചുരുക്കം — staff അറിയേണ്ടത് എന്ത്, ഏത് work-ന് ബാധകം"
              value={sopForm.detail}
              onChange={(e) => setSopForm({ ...sopForm, detail: e.target.value })}
            />
            <input
              className={inputCls}
              placeholder="Source — ഉദാ: Source: UIDAI Circulars page (checked 2027-01-01)"
              value={sopForm.source}
              onChange={(e) => setSopForm({ ...sopForm, source: e.target.value })}
            />
            <label className="flex cursor-pointer items-center gap-2 font-bold">
              <input
                type="checkbox"
                className="h-5 w-5 accent-teal-600"
                checked={sopForm.isNew}
                onChange={(e) => setSopForm({ ...sopForm, isNew: e.target.checked })}
              />
              &quot;പുതിയത്&quot; badge കാണിക്കൂ
            </label>
            <div className="flex flex-wrap gap-2">
              <button
                className={btn}
                disabled={busy === "sop"}
                onClick={async () => {
                  const data = await post(
                    { action: "sop-save", entry: sopForm, alertId: sopAlertId },
                    "sop",
                  );
                  if (data) {
                    setSopForm(null);
                    setSopAlertId("");
                  }
                }}
              >
                💾 Save ചെയ്യൂ
              </button>
              <button className={chip} onClick={() => setSopForm(null)}>
                Cancel
              </button>
            </div>
          </div>
        )}
      </section>

      <div className="grid gap-5 lg:grid-cols-2">
        <section className={card}>
          <h3 className="text-xl font-black">📄 Service Document Checker</h3>
          <select
            className={`${inputCls} mt-3`}
            value={service}
            onChange={(e) => setService(e.target.value)}
          >
            <option value="">— Service തിരഞ്ഞെടുക്കൂ —</option>
            {Object.keys(DOC_CHECKER).map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
          {service ? (
            <div className="mt-3">
              <b>{service}</b>
              <ul className="mt-1 list-disc space-y-1 pl-5 font-medium">
                {DOC_CHECKER[service].map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
              <p className="mt-2 text-sm font-semibold text-slate-500">
                * Fee ഇവിടെ പറയുന്നില്ല — നിലവിലെ rate chart / latest UIDAI നിർദ്ദേശം ഉറപ്പിച്ച്
                മാത്രം customer-നോട് പറയൂ.
              </p>
              {service === "പേര് മാറ്റം" && (
                <Link href="/aadhaar-name-check" className={`${chip} mt-2 inline-block`}>
                  🔎 Aadhaar Name Check തുറക്കൂ →
                </Link>
              )}
            </div>
          ) : (
            <p className="mt-3 font-medium text-slate-500">
              Service തിരഞ്ഞെടുത്താൽ കൊണ്ടുവരേണ്ട documents-ഉം SOP hint-ഉം കാണിക്കും.
            </p>
          )}
        </section>

        <section className={card}>
          <h3 className="text-xl font-black">↩️ Rejection / Status Recovery</h3>
          <input
            className={`${inputCls} mt-3`}
            placeholder="Status message paste ചെയ്യൂ — ഉദാ: DOE-2 document rejected"
            value={rejText}
            onChange={(e) => setRejText(e.target.value)}
            onKeyDown={(e) =>
              e.key === "Enter" && setRejOut(rejectionGuidance(rejText))
            }
          />
          <button className={`${btn} mt-3`} onClick={() => setRejOut(rejectionGuidance(rejText))}>
            അടുത്ത step എന്ത്?
          </button>
          {rejOut && (
            <div className="mt-3 rounded-2xl bg-teal-50 p-4 font-semibold dark:bg-teal-950/60">
              {rejOut}
              <div className="mt-2 font-black">📞 UIDAI Helpline: 1947 (toll-free)</div>
            </div>
          )}
          <p className="mt-3 font-black">📞 UIDAI Helpline: 1947 (toll-free)</p>
        </section>
      </div>

      {/* ---- AI help + add tip ---- */}
      <div className="grid gap-5 lg:grid-cols-2">
        <section className={card}>
          <h3 className="text-xl font-black">🤖 AI-യോട് ചോദിക്കൂ</h3>
          <p className="text-sm font-semibold text-slate-500">
            Connected AI (Settings → Connections-ൽ തിരഞ്ഞെടുത്ത key) മലയാളത്തിൽ step-by-step
            ഉത്തരം തരും. Key ഇല്ലെങ്കിൽ അത് തുറന്ന് പറയും — offline ഉത്തരം AI എന്ന് പറയില്ല.
          </p>
          <textarea
            className={`${inputCls} mt-3`}
            rows={3}
            placeholder="പ്രശ്നം എഴുതൂ — ഉദാ: network printer connect ചെയ്യുമ്പോൾ 0x00000709 വരുന്നു"
            value={aiQuestion}
            onChange={(e) => setAiQuestion(e.target.value)}
          />
          <button className={`${btn} mt-3`} disabled={busy === "ai"} onClick={() => void askAi()}>
            {busy === "ai" ? "🤖 AI ചിന്തിക്കുന്നു…" : "AI-യോട് ചോദിക്കൂ"}
          </button>
          {aiError && (
            <div className="mt-3 rounded-2xl border-l-8 border-rose-500 bg-rose-50 p-4 font-semibold dark:bg-rose-950">
              {aiError}
            </div>
          )}
          {aiAnswer && (
            <div className="mt-3 whitespace-pre-wrap rounded-2xl bg-teal-50 p-4 font-medium leading-relaxed dark:bg-teal-950/60">
              🤖 {aiAnswer}
            </div>
          )}
        </section>

        <section className={card}>
          <h3 className="text-xl font-black">✍️ സ്വന്തം Tip ചേർക്കൂ</h3>
          <p className="text-sm font-semibold text-slate-500">
            Staff ചേർക്കുന്ന tip admin approve ചെയ്ത ശേഷം മാത്രം എല്ലാവർക്കും കാണും.
          </p>
          <div className="mt-3 space-y-3">
            <input
              className={inputCls}
              placeholder="Tip title — ഉദാ: Printer paper എടുക്കുന്നില്ല"
              value={tipForm.title}
              onChange={(e) => setTipForm({ ...tipForm, title: e.target.value })}
            />
            <select
              className={inputCls}
              value={tipForm.cat}
              onChange={(e) => setTipForm({ ...tipForm, cat: e.target.value })}
            >
              {TIP_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {CATEGORY_ICONS[cat]} {cat}
                </option>
              ))}
            </select>
            <input
              className={inputCls}
              placeholder="പ്രശ്നം എന്താണ് (ചുരുക്കി)"
              value={tipForm.what}
              onChange={(e) => setTipForm({ ...tipForm, what: e.target.value })}
            />
            <input
              className={inputCls}
              placeholder="എന്തുകൊണ്ട് വരുന്നു (optional)"
              value={tipForm.why}
              onChange={(e) => setTipForm({ ...tipForm, why: e.target.value })}
            />
            <textarea
              className={inputCls}
              rows={4}
              placeholder={"പരിഹാരം — ഓരോ വരിയും ഓരോ step\nStep 1…\nStep 2…"}
              value={tipForm.steps}
              onChange={(e) => setTipForm({ ...tipForm, steps: e.target.value })}
            />
            <textarea
              className={inputCls}
              rows={2}
              placeholder="ചെയ്യരുതാത്തത് (ഓരോ വരിയും ഒന്ന്, optional)"
              value={tipForm.dont}
              onChange={(e) => setTipForm({ ...tipForm, dont: e.target.value })}
            />
            <input
              className={inputCls}
              placeholder="Search words, comma ഇട്ട് — ഉദാ: paper pickup, roller"
              value={tipForm.keys}
              onChange={(e) => setTipForm({ ...tipForm, keys: e.target.value })}
            />
            <button className={btn} disabled={busy === "tip"} onClick={() => void submitTip()}>
              {desk.isAdmin ? "Tip ചേർക്കൂ" : "Admin approval-ന് അയക്കൂ"}
            </button>
          </div>
          {myPending.length > 0 && !desk.isAdmin && (
            <p className="mt-3 font-bold text-amber-700 dark:text-amber-300">
              ⏳ നിങ്ങളുടെ {myPending.length} tip admin approval കാത്തിരിക്കുന്നു.
            </p>
          )}
        </section>
      </div>

      {/* ---- Admin approval queue ---- */}
      {desk.isAdmin && pendingTips.length > 0 && (
        <section className={card}>
          <h3 className="text-xl font-black">⏳ Admin Approval — Pending Tips ({pendingTips.length})</h3>
          <div className="mt-3 space-y-3">
            {pendingTips.map((tip) => (
              <article
                key={tip.id}
                className="rounded-2xl border border-amber-300 bg-amber-50 p-4 dark:bg-amber-950/60"
              >
                <b>
                  {tip.icon} {tip.title}
                </b>{" "}
                <span className="text-sm font-bold text-slate-500">
                  {tip.cat} • {tip.submittedBy} • {tip.submittedAt.slice(0, 10)}
                </span>
                <p className="mt-1 font-medium">{tip.what}</p>
                <ol className="mt-1 list-decimal pl-5 font-medium">
                  {tip.steps.map((step, i) => (
                    <li key={i}>{step}</li>
                  ))}
                </ol>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    className={btn}
                    disabled={busy === "decide"}
                    onClick={() =>
                      void post({ action: "decide-tip", id: tip.id, decision: "approved" }, "decide")
                    }
                  >
                    ✅ Approve — എല്ലാവർക്കും കാണിക്കൂ
                  </button>
                  <button
                    className={chip}
                    disabled={busy === "decide"}
                    onClick={() =>
                      void post({ action: "decide-tip", id: tip.id, decision: "rejected" }, "decide")
                    }
                  >
                    ✖ Reject
                  </button>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      {desk.isAdmin && desk.staffTips.some((t) => t.status === "approved") && (
        <section className={card}>
          <h3 className="text-xl font-black">🗂 Staff Tips (approved)</h3>
          <ul className="mt-2 space-y-2">
            {desk.staffTips
              .filter((t) => t.status === "approved")
              .map((tip) => (
                <li key={tip.id} className="flex flex-wrap items-center justify-between gap-2 font-semibold">
                  <span>
                    {tip.icon} {tip.title}{" "}
                    <span className="text-sm text-slate-500">({tip.submittedBy})</span>
                  </span>
                  <button
                    className={chip}
                    disabled={busy === "decide"}
                    onClick={() => void post({ action: "delete-tip", id: tip.id }, "decide")}
                  >
                    🗑 Delete
                  </button>
                </li>
              ))}
          </ul>
        </section>
      )}

      {toast && (
        <div className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-2xl bg-slate-900 px-5 py-3 font-bold text-white shadow-2xl dark:bg-white dark:text-slate-900">
          {toast}
        </div>
      )}
    </div>
  );
}
