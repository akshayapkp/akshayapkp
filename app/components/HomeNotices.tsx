"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { notices as staticNotices, type Notice } from "@/data/notices";
import styles from "./HomeNotices.module.css";
import { todayInKerala } from "@/lib/kerala-date";
import { useKeralaToday } from "./useKeralaToday";

export { todayInKerala };

// Homepage "പുതിയ അറിയിപ്പുകളും അവസരങ്ങളും" section.
// Data comes from data/notices.ts (curated list Irfan forwards weekly from
// Instinct; Muse updates the file after his OK). No external fetch/tracking:
// rendering is local; notice links stay in the data for staff/reference only and are not shown publicly.
// Expired items hide themselves; undated items sort last.
// Default view rolls through sets of 3 small cards on desktop (2 tablet,
// 1 on phones) every ~4s; "എല്ലാം കാണുക" expands the full grid.
// Documents stay behind a click-to-open button; opening pauses the roll.

const MONTHS = [
  "ജനുവരി", "ഫെബ്രുവരി", "മാർച്ച്", "ഏപ്രിൽ", "മേയ്", "ജൂൺ",
  "ജൂലൈ", "ഓഗസ്റ്റ്", "സെപ്റ്റംബർ", "ഒക്ടോബർ", "നവംബർ", "ഡിസംബർ",
];

const ROLL_MS = 4000;

export function daysLeft(notice: Notice, today: string): number | null {
  if (!notice.lastDate) return null;
  const end = Date.parse(notice.lastDate + "T00:00:00+05:30");
  const start = Date.parse(today + "T00:00:00+05:30");
  if (Number.isNaN(end) || Number.isNaN(start)) return null;
  return Math.round((end - start) / 86400000);
}

export function getVisibleNotices(today: string, list: Notice[] = staticNotices): Notice[] {
  return list
    .filter((notice) => {
      const left = daysLeft(notice, today);
      return left === null || left >= 0;
    })
    .sort((a, b) =>
      (a.lastDate || "9999-12-31").localeCompare(b.lastDate || "9999-12-31"),
    );
}

function formatLastDate(iso: string): string {
  const parts = iso.split("-").map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return iso;
  const [year, month, day] = parts;
  return `${day} ${MONTHS[month - 1] || ""} ${year}`;
}

function tagClass(tag?: string): string {
  switch (tag) {
    case "പരീക്ഷ":
      return styles.tagExam;
    case "സ്കോളർഷിപ്പ്":
      return styles.tagScholarship;
    case "PSC":
      return styles.tagPsc;
    default:
      return styles.tagOther;
  }
}

function urgencyClass(left: number | null): string {
  if (left === null) return styles.dateUndated;
  if (left <= 1) return styles.dateUrgent;
  if (left <= 7) return styles.dateSoon;
  return styles.dateNormal;
}

function daysLeftLabel(left: number): string {
  if (left === 0) return "ഇന്ന് അവസാനിക്കും";
  if (left === 1) return "നാളെ അവസാനിക്കും";
  return `${left} ദിവസം ബാക്കി`;
}

function DocumentsBox({ notice, onOpenChange }: { notice: Notice; onOpenChange?: (open: boolean) => void }) {
  const [open, setOpen] = useState(false);
  if (!notice.documents?.length) return null;
  const toggle = () => {
    setOpen((v) => {
      onOpenChange?.(!v);
      return !v;
    });
  };
  return (
    <div className={styles.documentsBox}>
      <button type="button" className={styles.documentsToggle} aria-expanded={open} onClick={toggle}>
        <span className={styles.documentsHeading}>
          <span className={styles.documentsIcon} aria-hidden="true">✓</span>
          കൊണ്ടുവരേണ്ട രേഖകൾ ({notice.documents.length})
        </span>
        <span className={`${styles.documentsChevron} ${open ? styles.documentsChevronOpen : ""}`} aria-hidden="true">›</span>
      </button>
      {open ? (
        <>
          <p className={styles.documentsHint}>സെന്ററിൽ വരുമ്പോൾ ഇവ കൂടി കൊണ്ടുവരിക</p>
          <ul className={styles.documentsList}>
            {notice.documents.map((doc) => (
              <li key={doc} className={styles.documentsItem}>
                <span className={styles.documentsCheck} aria-hidden="true" />
                <span>{doc}</span>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </div>
  );
}

function NoticeCard({ notice, today, index, onDocsOpenChange }: { notice: Notice; today: string; index: number; onDocsOpenChange?: (open: boolean) => void }) {
  const left = daysLeft(notice, today);
  return (
    <li
      className={styles.card}
      style={{ "--notice-delay": `${Math.min(index, 11) * 45}ms` } as React.CSSProperties}
    >
      <div className={styles.cardTop}>
        {notice.tag ? (
          <span className={`${styles.tag} ${tagClass(notice.tag)}`}>{notice.tag}</span>
        ) : (
          <span />
        )}
        <span className={`${styles.dateBadge} ${urgencyClass(left)}`}>
          {notice.lastDate ? formatLastDate(notice.lastDate) : "തീയതി പ്രഖ്യാപിച്ചിട്ടില്ല"}
        </span>
      </div>
      <strong className={styles.title}>{notice.title}</strong>
      <p className={styles.description}>{notice.description}</p>
      <DocumentsBox notice={notice} onOpenChange={onDocsOpenChange} />
      <div className={styles.cardFooter}>
        <span className={styles.daysLeft}>
          {left !== null && left >= 0 ? daysLeftLabel(left) : "അവസാന തീയതി വരാനിരിക്കുന്നു"}
        </span>
        {/* notice.link is staff/reference only — not shown publicly. */}
      </div>
    </li>
  );
}

export default function HomeNotices() {
  const today = useKeralaToday();
  // Static list first (works before migration/token setup); replace with
  // the auto-updated list from /api/notices when one is stored.
  const [source, setSource] = useState<Notice[]>(staticNotices);
  useEffect(() => {
    let cancelled = false;
    fetch("/api/notices", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!cancelled && Array.isArray(data?.notices) && data.notices.length) {
          setSource(data.notices);
          setSetIndex(0);
        }
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);
  const visible = useMemo(() => getVisibleNotices(today, source), [today, source]);

  const [expanded, setExpanded] = useState(false);
  const [setIndex, setSetIndex] = useState(0);
  const [pageSize, setPageSize] = useState(3);
  const [direction, setDirection] = useState<1 | -1>(1);
  const [paused, setPaused] = useState(false);
  const [docsOpen, setDocsOpen] = useState(false);
  const [inView, setInView] = useState(true);
  const sectionRef = useRef<HTMLElement | null>(null);
  const touchX = useRef<number | null>(null);

  // 3 cards on desktop, 2 on tablet, 1 on phones.
  useEffect(() => {
    const phone = window.matchMedia("(max-width: 620px)");
    const tablet = window.matchMedia("(max-width: 980px)");
    const update = () => setPageSize(phone.matches ? 1 : tablet.matches ? 2 : 3);
    update();
    phone.addEventListener("change", update);
    tablet.addEventListener("change", update);
    return () => {
      phone.removeEventListener("change", update);
      tablet.removeEventListener("change", update);
    };
  }, []);

  const sets = useMemo(() => {
    const chunks: Notice[][] = [];
    for (let i = 0; i < visible.length; i += pageSize) {
      chunks.push(visible.slice(i, i + pageSize));
    }
    return chunks;
  }, [visible, pageSize]);

  const setCount = sets.length;
  const current = setCount ? ((setIndex % setCount) + setCount) % setCount : 0;

  const go = (dir: 1 | -1) => {
    setDocsOpen(false);
    setDirection(dir);
    setSetIndex((i) => i + dir);
  };
  const goTo = (i: number) => {
    setDocsOpen(false);
    setDirection(i >= current ? 1 : -1);
    setSetIndex(i);
  };

  // Pause rolling while the section is off-screen.
  useEffect(() => {
    const node = sectionRef.current;
    if (!node || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => setInView(entries.some((e) => e.isIntersecting)),
      { threshold: 0.15 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  // Auto-roll every ~4s unless expanded/paused/hidden/reduced-motion.
  useEffect(() => {
    if (expanded || paused || docsOpen || !inView || setCount <= 1) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (document.documentElement.dataset.animIntensity === "off") return; // admin Animation Off
    const id = window.setInterval(() => {
      if (document.hidden) return;
      setDirection(1);
      setSetIndex((i) => i + 1);
    }, ROLL_MS);
    return () => window.clearInterval(id);
  }, [expanded, paused, docsOpen, inView, setCount, current]);

  const rolling = !expanded && setCount > 1;

  return (
    <section
      id="notices"
      ref={sectionRef}
      className={styles.section}
      suppressHydrationWarning
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      onTouchStart={(e) => {
        setPaused(true);
        touchX.current = e.touches[0]?.clientX ?? null;
      }}
      onTouchEnd={(e) => {
        const start = touchX.current;
        touchX.current = null;
        window.setTimeout(() => setPaused(false), 2500);
        if (start === null || expanded || setCount <= 1) return;
        const dx = (e.changedTouches[0]?.clientX ?? start) - start;
        if (Math.abs(dx) > 45) go(dx < 0 ? 1 : -1);
      }}
    >
      <div className={styles.container}>
        <div className={styles.heading}>
          <div>
            <span className={styles.eyebrow}>അറിയിപ്പുകൾ · Notifications</span>
            <h2>പുതിയ അറിയിപ്പുകളും അവസരങ്ങളും</h2>
            <p>പരീക്ഷ, സ്കോളർഷിപ്പ്, PSC — അവസാന തീയതി അനുസരിച്ച് അടുക്കിയത്. തീയതി കഴിഞ്ഞവ തനിയെ ഒഴിവാകും.</p>
          </div>
          <span className={styles.countPill}>{visible.length} അറിയിപ്പുകൾ</span>
        </div>

        {visible.length === 0 ? (
          <p className={styles.empty}>ഇപ്പോൾ പുതിയ അറിയിപ്പുകൾ ഒന്നുമില്ല.</p>
        ) : expanded ? (
          <ul className={styles.grid}>
            {visible.map((notice, index) => (
              <NoticeCard key={notice.title} notice={notice} today={today} index={index} />
            ))}
          </ul>
        ) : (
          <div className={styles.rollViewport}>
            <ul
              key={`${current}-${pageSize}`}
              className={`${styles.grid} ${styles.rollRow} ${direction === 1 ? styles.rollNext : styles.rollPrev}`}
              aria-live="off"
            >
              {(sets[current] ?? []).map((notice, index) => (
                <NoticeCard key={notice.title} notice={notice} today={today} index={index} onDocsOpenChange={setDocsOpen} />
              ))}
            </ul>
            {rolling ? (
              <div className={styles.progressTrack} aria-hidden="true">
                <span
                  key={`${current}-${pageSize}`}
                  className={styles.progressBar}
                  style={{
                    animationDuration: `${ROLL_MS}ms`,
                    animationPlayState: paused || docsOpen || !inView ? "paused" : "running",
                  }}
                />
              </div>
            ) : null}
          </div>
        )}

        {visible.length > pageSize ? (
          <div className={styles.controls}>
            {rolling ? (
              <div className={styles.navGroup}>
                <button type="button" className={styles.arrow} aria-label="മുമ്പത്തെ അറിയിപ്പുകൾ" onClick={() => go(-1)}>
                  ‹
                </button>
                <div className={styles.dots}>
                  {sets.map((_, i) => (
                    <button
                      key={i}
                      type="button"
                      aria-label={`${i + 1}-ാം കൂട്ടം അറിയിപ്പുകൾ`}
                      aria-current={i === current}
                      className={i === current ? styles.dotActive : styles.dot}
                      onClick={() => goTo(i)}
                    />
                  ))}
                </div>
                <button type="button" className={styles.arrow} aria-label="അടുത്ത അറിയിപ്പുകൾ" onClick={() => go(1)}>
                  ›
                </button>
                <span className={styles.setCounter}>
                  {current + 1} / {setCount}
                </span>
              </div>
            ) : (
              <span />
            )}
            <button
              type="button"
              className={styles.viewAll}
              aria-expanded={expanded}
              onClick={() => setExpanded((v) => !v)}
            >
              {expanded ? "ചുരുക്കുക ↑" : `എല്ലാം കാണുക (${visible.length}) ↓`}
            </button>
          </div>
        ) : null}
      </div>
    </section>
  );
}
