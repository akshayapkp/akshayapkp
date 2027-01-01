"use client";

import { showPopup } from "@/lib/components/AppPopup";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Newspaper, Search, Square, Volume2 } from "lucide-react";
import {
  NEWS_CATEGORIES, isNewsStale, newsCountsByCategory, relativeTimeMl,
  type NewsCategory, type NewsItem,
} from "@/lib/news-core";
import NewsCard, { speakNews, stopSpeaking } from "@/app/components/NewsCard";
import { useNowTick } from "@/app/components/useKeralaToday";
import styles from "./news.module.css";

// Public ഇന്നത്തെ വാർത്തകൾ page: elderly-friendly large Malayalam text,
// A-/A+ remembered per visitor, read-aloud, category filter + search.
// Instinct summaries primary; RSS backup joins server-side when stale.

const FONT_STEPS = [1, 1.12, 1.25, 1.4];
const SLOTS = ["രാവിലെ 7", "ഉച്ച 1", "വൈകുന്നേരം 6", "രാത്രി 9"];

export default function NewsPage() {
  const now = useNowTick();
  const [items, setItems] = useState<NewsItem[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [stale, setStale] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [nextUpdate, setNextUpdate] = useState("");
  const [category, setCategory] = useState<NewsCategory | "എല്ലാം">("എല്ലാം");
  const [search, setSearch] = useState("");
  const [fontStep, setFontStep] = useState(1);
  const [speakingAll, setSpeakingAll] = useState(false);

  useEffect(() => {
    const saved = Number(localStorage.getItem("akshaya-news-font") || "1");
    if (saved >= 0 && saved < FONT_STEPS.length) setFontStep(saved);
    let cancelled = false;
    fetch("/api/news", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((data) => {
        if (cancelled) return;
        setItems(Array.isArray(data?.items) ? data.items : []);
        setStale(!!data?.stale);
        setUpdatedAt(data?.updated_at ?? null);
        setNextUpdate(data?.next_update ?? "");
        setState("ready");
      })
      .catch(() => { if (!cancelled) setState("error"); });
    return () => { cancelled = true; stopSpeaking(); };
  }, []);

  const setFont = (step: number) => {
    const next = Math.min(FONT_STEPS.length - 1, Math.max(0, step));
    setFontStep(next);
    localStorage.setItem("akshaya-news-font", String(next));
  };

  const counts = useMemo(() => newsCountsByCategory(items), [items]);
  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((i) =>
      (category === "എല്ലാം" || i.category === category) &&
      (!q || `${i.headline} ${i.summary} ${i.source}`.toLowerCase().includes(q)));
  }, [items, category, search]);

  const listenAll = () => {
    if (speakingAll) { stopSpeaking(); setSpeakingAll(false); return; }
    const text = visible.slice(0, 10).map((i) => `${i.headline}. ${i.summary}`).join(" അടുത്ത വാർത്ത. ");
    const ok = speakNews(text || "വാർത്തകൾ ഒന്നുമില്ല", () => setSpeakingAll(false));
    setSpeakingAll(ok);
    if (!ok) void showPopup("ഈ phone/browser-ൽ വാർത്ത കേൾക്കാനുള്ള സൗകര്യം ഇല്ല.");
  };

  return (
    <main className={styles.page}>
      <div className={styles.container}>
        <Link href="/" className={styles.backLink}><ArrowLeft size={18} /> ഹോം പേജിലേക്ക്</Link>
        <header className={styles.hero}>
          <div className={styles.heroIcon}><Newspaper size={30} /></div>
          <div>
            <span className={styles.eyebrow}>AKSHAYA POOKIPARAMB · 24 മണിക്കൂർ updates</span>
            <h1>ഇന്നത്തെ വാർത്തകൾ</h1>
            <p>
              {updatedAt
                ? `അവസാനം update ചെയ്തത്: ${relativeTimeMl(updatedAt, now)}`
                : "വാർത്തകൾ update ചെയ്തുകൊണ്ടിരിക്കുന്നു"}
              {nextUpdate ? ` · ${nextUpdate}` : ""}
            </p>
          </div>
          <div className={styles.fontBtns} role="group" aria-label="അക്ഷര വലുപ്പം">
            <button type="button" onClick={() => setFont(fontStep - 1)} aria-label="അക്ഷരം ചെറുതാക്കൂ">A-</button>
            <button type="button" onClick={() => setFont(fontStep + 1)} aria-label="അക്ഷരം വലുതാക്കൂ">A+</button>
          </div>
        </header>

        <div className={styles.timeline} aria-label="Update സമയങ്ങൾ">
          {SLOTS.map((slot) => <span key={slot} className={styles.slot}>{slot}</span>)}
          <span className={styles.slotNote}>ദിവസം 4 തവണ പുതിയ വാർത്തകൾ</span>
        </div>

        {(stale || isNewsStale(updatedAt, now)) && items.length ? (
          <p className={styles.staleBanner}>
            പുതിയ update വരാൻ അല്പം വൈകുന്നു. താഴെ കാണുന്നത് ഏറ്റവും പുതിയ ലഭ്യമായ വാർത്തകളാണ്.
          </p>
        ) : null}

        <div className={styles.controls}>
          <label className={styles.searchBox}>
            <Search size={20} />
            <input value={search} onChange={(e) => setSearch(e.target.value)}
              placeholder="വാർത്ത തിരയുക…" aria-label="വാർത്ത തിരയുക" />
          </label>
          <button type="button" className={styles.listenAll} onClick={listenAll} aria-pressed={speakingAll}>
            {speakingAll ? <Square size={18} /> : <Volume2 size={18} />}
            {speakingAll ? "നിർത്തൂ" : "എല്ലാം കേൾക്കൂ"}
          </button>
        </div>
        <div className={styles.chips} role="group" aria-label="വാർത്താ വിഭാഗം">
          <button type="button" onClick={() => setCategory("എല്ലാം")}
            className={`${styles.chip} ${category === "എല്ലാം" ? styles.chipActive : ""}`}>
            എല്ലാം ({items.length})
          </button>
          {NEWS_CATEGORIES.map((c) => (
            <button key={c} type="button" onClick={() => setCategory(c)}
              className={`${styles.chip} ${category === c ? styles.chipActive : ""}`}>
              {c} ({counts[c]})
            </button>
          ))}
        </div>

        {state === "loading" ? <p className={styles.empty}>വാർത്തകൾ load ചെയ്യുന്നു…</p> : null}
        {state === "error" ? <p className={styles.empty}>വാർത്തകൾ load ചെയ്യാൻ പറ്റിയില്ല. Page refresh ചെയ്ത് നോക്കൂ.</p> : null}
        {state === "ready" && items.length === 0 ? (
          <p className={styles.empty}>
            ഇപ്പോൾ വാർത്തകൾ ഒന്നുമില്ല. {nextUpdate ? `${nextUpdate} പുതിയ വാർത്തകൾ വരും.` : "ഉടൻ പുതിയ വാർത്തകൾ വരും."}
          </p>
        ) : null}
        {state === "ready" && items.length > 0 && visible.length === 0 ? (
          <p className={styles.empty}>ഈ വിഭാഗത്തിൽ വാർത്തകൾ ഒന്നുമില്ല.</p>
        ) : null}

        <div className={styles.list}>
          {visible.map((item) => (
            <NewsCard key={item.id} item={item} fontScale={FONT_STEPS[fontStep]} now={now} />
          ))}
        </div>

        <footer className={styles.trust}>
          <strong>വിശ്വസനീയമായ വാർത്തകൾ മാത്രം.</strong> ഓരോ വാർത്തയിലും ഉറവിടവും
          സമയവും കാണിച്ചിരിക്കുന്നു. WhatsApp forward-കളും ഉറപ്പില്ലാത്ത വാർത്തകളും
          ഇവിടെ ഇടില്ല. തെറ്റ് ശ്രദ്ധയിൽപ്പെട്ടാൽ സെന്ററിൽ അറിയിക്കൂ, ഉടൻ തിരുത്തും.
        </footer>
      </div>
    </main>
  );
}
