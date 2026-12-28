"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { notices as staticNotices, type Notice } from "@/data/notices";
import styles from "./HomeNotices.module.css";

// Homepage "പുതിയ അറിയിപ്പുകളും അവസരങ്ങളും" section.
// Data comes from data/notices.ts (curated list Irfan forwards weekly from
// Instinct; Muse updates the file after his OK). No external fetch/tracking:
// rendering is local; notice links stay in the data for staff/reference only and are not shown publicly.
// Expired items hide themselves; undated items sort last.
// Default view shows ONE wide notice at a time (desktop + phones),
// auto-rolling to the next every ~4s; "എല്ലാം കാണുക" expands the full grid.

const MONTHS = [
  "ജനുവരി", "ഫെബ്രുവരി", "മാർച്ച്", "ഏപ്രിൽ", "മേയ്", "ജൂൺ",
  "ജൂലൈ", "ഓഗസ്റ്റ്", "സെപ്റ്റംബർ", "ഒക്ടോബർ", "നവംബർ", "ഡിസംബർ",
];

const ROLL_MS = 4000;

export function todayInKerala(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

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

function NoticeCard({ notice, today, index, variant = "grid", onDocsOpenChange }: { notice: Notice; today: string; index: number; variant?: "grid" | "single"; onDocsOpenChange?: (open: boolean) => void }) {
  if (variant === "single") {
    const left = daysLeft(notice, today);
    return (
      <li className={`${styles.card} ${styles.singleCard}`}>
        <div className={`${styles.singleLayout} ${notice.documents?.length ? styles.singleHasDocs : ""}`}>
          <div className={styles.singleMain}>
            {notice.tag ? <span className={`${styles.tag} ${tagClass(notice.tag)}`}>{notice.tag}</span> : null}
            <strong className={styles.singleTitle}>{notice.title}</strong>
            <p className={styles.description}>{notice.description}</p>
          </div>
          <DocumentsBox notice={notice} onOpenChange={onDocsOpenChange} />
          <div className={styles.singleDate}>
            <span className={styles.singleDateLabel}>അവസാന തീയതി</span>
            <span className={`${styles.dateBadge} ${styles.singleDateBadge} ${urgencyClass(left)}`}>
              {notice.lastDate ? formatLastDate(notice.lastDate) : "തീയതി പ്രഖ്യാപിച്ചിട്ടില്ല"}
            </span>
            <span className={styles.daysLeft}>
              {left !== null && left >= 0 ? daysLeftLabel(left) : "അവസാന തീയതി വരാനിരിക്കുന്നു"}
            </span>
          </div>
        </div>
        {/* notice.link is staff/reference only — not shown publicly. */}
      </li>
    );
  }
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
      <DocumentsBox notice={notice} />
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
  const today = todayInKerala();
  // Static list first (works before migration/token setup); replace with
  // the auto-updated list from /api/notices when one is stored.
  const [source, setSource] = useState<Notice[]>(staticNotices);
  useEffect(() => {
    let cancelled = false;
    fetch("/api/notices")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!cancelled && Array.isArray(data?.notices) && data.notices.length) {
          setSource(data.notices);
          setIndex(0);
        }
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);
  const visible = useMemo(() => getVisibleNotices(today, source), [today, source]);

  const [expanded, setExpanded] = useState(false);
  const [index, setIndex] = useState(0);
  const [direction, setDirection] = useState<1 | -1>(1);
  const [paused, setPaused] = useState(false);
  const [docsOpen, setDocsOpen] = useState(false);
  const [inView, setInView] = useState(true);
  const sectionRef = useRef<HTMLElement | null>(null);
  const touchX = useRef<number | null>(null);

  const count = visible.length;
  const current = count ? ((index % count) + count) % count : 0;

  const go = (dir: 1 | -1) => {
    setDocsOpen(false);
    setDirection(dir);
    setIndex((i) => i + dir);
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
    if (expanded || paused || docsOpen || !inView || count <= 1) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = window.setInterval(() => {
      if (document.hidden) return;
      setDirection(1);
      setIndex((i) => i + 1);
    }, ROLL_MS);
    return () => window.clearInterval(id);
  }, [expanded, paused, docsOpen, inView, count, current]);

  const rolling = !expanded && count > 1;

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
        if (start === null || expanded || count <= 1) return;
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
              key={current}
              className={`${styles.singleList} ${direction === 1 ? styles.rollNext : styles.rollPrev}`}
              aria-live="off"
            >
              {visible[current] ? (
                <NoticeCard key={visible[current].title} notice={visible[current]} today={today} index={current} variant="single" onDocsOpenChange={setDocsOpen} />
              ) : null}
            </ul>
            {rolling ? (
              <div className={styles.progressTrack} aria-hidden="true">
                <span
                  key={current}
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

        {visible.length > 1 ? (
          <div className={styles.controls}>
            {rolling ? (
              <div className={styles.navGroup}>
                <button type="button" className={styles.arrow} aria-label="മുമ്പത്തെ അറിയിപ്പ്" onClick={() => go(-1)}>
                  ‹
                </button>
                <button type="button" className={styles.arrow} aria-label="അടുത്ത അറിയിപ്പ്" onClick={() => go(1)}>
                  ›
                </button>
                <span className={styles.setCounter}>
                  {current + 1} / {count}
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
