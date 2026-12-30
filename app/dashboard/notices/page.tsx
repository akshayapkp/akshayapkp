"use client";

import { useEffect, useMemo, useState } from "react";
import {
  BellRing,
  CalendarClock,
  Check,
  ChevronDown,
  Copy,
  ExternalLink,
  FileCheck2,
  Link2Off,
  Search,
} from "lucide-react";
import type { Notice } from "@/data/notices";
import { daysLeft, todayInKerala } from "@/app/components/HomeNotices";
import styles from "./notices.module.css";

// Staff-only notices page (/dashboard/notices, behind the dashboard layout
// login guard). Same list as the homepage section, but staff also see the
// official website link and the documents checklist for each notice.
// Data: GET /api/notices/staff (session-cookie auth, links included);
// the public /api/notices never sends links.

const MONTHS = [
  "ജനുവരി", "ഫെബ്രുവരി", "മാർച്ച്", "ഏപ്രിൽ", "മേയ്", "ജൂൺ",
  "ജൂലൈ", "ഓഗസ്റ്റ്", "സെപ്റ്റംബർ", "ഒക്ടോബർ", "നവംബർ", "ഡിസംബർ",
];

const TAGS = ["എല്ലാം", "പരീക്ഷ", "സ്കോളർഷിപ്പ്", "PSC", "മറ്റുള്ളവ"];
const STATUSES = ["എല്ലാം", "Active", "ഇന്ന് അവസാനിക്കും", "കഴിഞ്ഞു"] as const;

function formatLastDate(iso?: string): string {
  if (!iso) return "തീയതി പ്രഖ്യാപിച്ചിട്ടില്ല";
  const [year, month, day] = iso.split("-").map(Number);
  if (!year || !month || !day) return iso;
  return `${day} ${MONTHS[month - 1] || ""} ${year}`;
}

type Status = "expired" | "today" | "tomorrow" | "soon" | "active" | "undated";

function statusOf(notice: Notice, today: string): Status {
  const left = daysLeft(notice, today);
  if (left === null) return "undated";
  if (left < 0) return "expired";
  if (left === 0) return "today";
  if (left === 1) return "tomorrow";
  if (left <= 7) return "soon";
  return "active";
}

function statusLabel(notice: Notice, today: string): string {
  const left = daysLeft(notice, today);
  if (left === null) return "തീയതി വരാനിരിക്കുന്നു";
  if (left < 0) return "കഴിഞ്ഞു";
  if (left === 0) return "ഇന്ന് അവസാനിക്കും";
  if (left === 1) return "നാളെ അവസാനിക്കും";
  return `${left} ദിവസം ബാക്കി`;
}

function tagClass(tag?: string): string {
  switch (tag) {
    case "പരീക്ഷ": return styles.tagExam;
    case "സ്കോളർഷിപ്പ്": return styles.tagScholarship;
    case "PSC": return styles.tagPsc;
    default: return styles.tagOther;
  }
}

// Active first (soonest deadline first, undated after dated), expired last.
function sortForStaff(list: Notice[], today: string): Notice[] {
  const rank = (n: Notice) => {
    const s = statusOf(n, today);
    if (s === "expired") return 2;
    if (s === "undated") return 1;
    return 0;
  };
  return [...list].sort((a, b) => {
    const r = rank(a) - rank(b);
    if (r !== 0) return r;
    if (rank(a) === 2) return (b.lastDate || "").localeCompare(a.lastDate || "");
    return (a.lastDate || "9999-12-31").localeCompare(b.lastDate || "9999-12-31");
  });
}

export default function StaffNoticesPage() {
  const today = todayInKerala();
  const [notices, setNotices] = useState<Notice[]>([]);
  const [source, setSource] = useState<string>("");
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "unauthorized" | "error">("loading");
  const [search, setSearch] = useState("");
  const [tag, setTag] = useState("എല്ലാം");
  const [status, setStatus] = useState<(typeof STATUSES)[number]>("എല്ലാം");
  const [openTitle, setOpenTitle] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [checkedDocs, setCheckedDocs] = useState<Record<string, boolean>>({});

  useEffect(() => {
    let cancelled = false;
    fetch("/api/notices/staff", { cache: "no-store" })
      .then(async (res) => {
        if (res.status === 401) { if (!cancelled) setState("unauthorized"); return; }
        if (!res.ok) throw new Error(String(res.status));
        const data = await res.json();
        if (cancelled) return;
        setNotices(Array.isArray(data.notices) ? data.notices : []);
        setSource(data.source || "");
        setUpdatedAt(data.updated_at || null);
        setState("ready");
      })
      .catch(() => { if (!cancelled) setState("error"); });
    return () => { cancelled = true; };
  }, []);

  const counts = useMemo(() => {
    let active = 0, todayCount = 0, expired = 0;
    for (const n of notices) {
      const s = statusOf(n, today);
      if (s === "expired") expired += 1;
      else active += 1;
      if (s === "today") todayCount += 1;
    }
    return { total: notices.length, active, todayCount, expired };
  }, [notices, today]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sortForStaff(notices, today).filter((n) => {
      if (tag !== "എല്ലാം" && (n.tag || "മറ്റുള്ളവ") !== tag) return false;
      const s = statusOf(n, today);
      if (status === "Active" && s === "expired") return false;
      if (status === "ഇന്ന് അവസാനിക്കും" && s !== "today") return false;
      if (status === "കഴിഞ്ഞു" && s !== "expired") return false;
      if (!q) return true;
      return [n.title, n.description, n.tag || "", ...(n.documents || [])]
        .join(" ").toLowerCase().includes(q);
    });
  }, [notices, search, tag, status, today]);

  async function copyLink(notice: Notice) {
    if (!notice.link) return;
    try {
      await navigator.clipboard.writeText(notice.link);
      setCopied(notice.title);
      window.setTimeout(() => setCopied((c) => (c === notice.title ? null : c)), 1800);
    } catch { /* clipboard unavailable */ }
  }

  return (
    <div className={`${styles.page} staff-fill`}>
      <header className={styles.header}>
        <div className={styles.headerIcon}><BellRing size={24} /></div>
        <div className={styles.headerText}>
          <span className={styles.eyebrow}>Staff · അറിയിപ്പുകൾ</span>
          <h1>അറിയിപ്പുകളും അവസരങ്ങളും</h1>
          <p>
            Homepage-ൽ customer കാണുന്ന അതേ അറിയിപ്പുകൾ — staff-ന് website link-ഉം
            വേണ്ട രേഖകളും കൂടി. Click ചെയ്താൽ വിശദാംശം തുറക്കും.
          </p>
        </div>
        <div className={styles.summary}>
          <div><strong>{counts.total}</strong><span>ആകെ</span></div>
          <div><strong>{counts.active}</strong><span>Active</span></div>
          <div className={counts.todayCount ? styles.summaryAlert : ""}>
            <strong>{counts.todayCount}</strong><span>ഇന്ന് അവസാനിക്കും</span>
          </div>
          <div><strong>{counts.expired}</strong><span>കഴിഞ്ഞു</span></div>
        </div>
      </header>

      <div className={styles.toolbar}>
        <label className={styles.searchBox}>
          <Search size={16} />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="അറിയിപ്പ് തിരയുക… (പേര് / രേഖ / tag)"
            aria-label="അറിയിപ്പ് തിരയുക"
          />
        </label>
        <div className={styles.chips} role="group" aria-label="Tag filter">
          {TAGS.map((t) => (
            <button key={t} type="button" onClick={() => setTag(t)}
              className={`${styles.chip} ${tag === t ? styles.chipActive : ""}`}>{t}</button>
          ))}
        </div>
        <div className={styles.chips} role="group" aria-label="Status filter">
          {STATUSES.map((s) => (
            <button key={s} type="button" onClick={() => setStatus(s)}
              className={`${styles.chip} ${status === s ? styles.chipActive : ""}`}>{s}</button>
          ))}
        </div>
      </div>

      {source ? (
        <p className={styles.sourceNote}>
          {source === "auto"
            ? `Auto-update list${updatedAt ? ` · അവസാന update: ${new Date(updatedAt).toLocaleString("ml-IN", { timeZone: "Asia/Kolkata" })}` : ""}`
            : "Static list (auto-update setup ആകുന്നത് വരെ)"}
          {" · "}{visible.length} കാണിക്കുന്നു
        </p>
      ) : null}

      {state === "loading" ? <p className={styles.empty}>അറിയിപ്പുകൾ load ചെയ്യുന്നു…</p> : null}
      {state === "unauthorized" ? (
        <p className={styles.empty}>Session കഴിഞ്ഞു. വീണ്ടും login ചെയ്ത് വരൂ — <a href="/login">Login</a></p>
      ) : null}
      {state === "error" ? (
        <p className={styles.empty}>അറിയിപ്പുകൾ load ചെയ്യാൻ പറ്റിയില്ല. Page refresh ചെയ്ത് നോക്കൂ.</p>
      ) : null}
      {state === "ready" && visible.length === 0 ? (
        <p className={styles.empty}>ഈ filter-ൽ അറിയിപ്പുകൾ ഒന്നുമില്ല.</p>
      ) : null}

      <ul className={styles.list}>
        {visible.map((notice) => {
          const s = statusOf(notice, today);
          const open = openTitle === notice.title;
          return (
            <li key={notice.title}
              className={`${styles.card} ${s === "expired" ? styles.cardExpired : ""} ${open ? styles.cardOpen : ""}`}>
              <button type="button" className={styles.cardHead}
                onClick={() => setOpenTitle(open ? null : notice.title)}
                aria-expanded={open}>
                <span className={`${styles.tag} ${tagClass(notice.tag)}`}>{notice.tag || "മറ്റുള്ളവ"}</span>
                <span className={styles.cardTitle}>{notice.title}</span>
                <span className={`${styles.statusBadge} ${styles[`status_${s}`]}`}>
                  {statusLabel(notice, today)}
                </span>
                <span className={styles.dateText}>
                  <CalendarClock size={14} /> {formatLastDate(notice.lastDate)}
                </span>
                <ChevronDown size={18} className={`${styles.chevron} ${open ? styles.chevronOpen : ""}`} />
              </button>

              {open ? (
                <div className={styles.detail}>
                  <p className={styles.description}>{notice.description}</p>
                  <div className={styles.detailGrid}>
                    <section className={styles.docBox}>
                      <h3><FileCheck2 size={16} /> വേണ്ട രേഖകൾ</h3>
                      {notice.documents?.length ? (
                        <ul className={styles.docList}>
                          {notice.documents.map((doc) => {
                            const key = `${notice.title}::${doc}`;
                            const checked = !!checkedDocs[key];
                            return (
                              <li key={doc}>
                                <label className={checked ? styles.docChecked : ""}>
                                  <input type="checkbox" checked={checked}
                                    onChange={() => setCheckedDocs((prev) => ({ ...prev, [key]: !prev[key] }))} />
                                  <span>{doc}</span>
                                  {checked ? <Check size={14} /> : null}
                                </label>
                              </li>
                            );
                          })}
                        </ul>
                      ) : (
                        <p className={styles.noDocs}>
                          രേഖകൾ ഇതുവരെ ഉറപ്പാക്കിയിട്ടില്ല — Instinct update-ൽ വരും.
                          Customer-നോട് ഉറപ്പില്ലാത്ത രേഖ പറയരുത്.
                        </p>
                      )}
                    </section>
                    <section className={styles.linkBox}>
                      <h3>ഔദ്യോഗിക വെബ്സൈറ്റ്</h3>
                      {notice.link ? (
                        <>
                          <p className={styles.linkUrl}>{notice.link}</p>
                          <div className={styles.linkActions}>
                            <a className={styles.openBtn} href={notice.link}
                              target="_blank" rel="noopener noreferrer">
                              <ExternalLink size={15} /> ഔദ്യോഗിക വെബ്സൈറ്റ് തുറക്കുക
                            </a>
                            <button type="button" className={styles.copyBtn}
                              onClick={() => copyLink(notice)}>
                              {copied === notice.title ? <Check size={15} /> : <Copy size={15} />}
                              {copied === notice.title ? "Copy ചെയ്തു" : "Link copy"}
                            </button>
                          </div>
                        </>
                      ) : (
                        <p className={styles.noDocs}><Link2Off size={15} /> Link ഇല്ല — list-ൽ ചേർത്തിട്ടില്ല.</p>
                      )}
                      <p className={styles.metaLine}>
                        അവസാന തീയതി: <strong>{formatLastDate(notice.lastDate)}</strong>
                        {" · "}{statusLabel(notice, today)}
                      </p>
                    </section>
                  </div>
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
