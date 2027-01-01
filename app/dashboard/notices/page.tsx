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
import { daysLeft } from "@/app/components/HomeNotices";
import { useKeralaToday } from "@/app/components/useKeralaToday";
import {
  JOB_SOURCES, STAFF_JOBS_PAGE_SIZE, isEligible, isJobExpired, jobCountsBySource, jobDaysLeft, paginateJobs,
  sortJobsByLastDate, type JobNotice, type JobSource, type QualificationLevel,
} from "@/lib/jobs-core";
import { QUALIFICATION_LABELS, daysLeftLabelMl, formatJobDate } from "@/lib/jobs-display";
import { relativeTimeMl, type NewsItem } from "@/lib/news-core";
import styles from "./notices.module.css";

type StaffNewsItem = NewsItem & { hidden: boolean };

// Staff-only notices page (/dashboard/notices, behind the dashboard layout
// login guard). Same list as the homepage section, but staff also see the
// official website link and the documents checklist for each notice.
// Below the general notices: job notifications grouped by source category
// (PSC/UPSC/SSC/…) with category code + official link — staff-only, the
// customer ജോബ് തിരയാം page never names the source.
// Data: GET /api/notices/staff + GET /api/jobs/staff (session-cookie auth);
// the public APIs never send links/codes/source.

const MONTHS = [
  "ജനുവരി", "ഫെബ്രുവരി", "മാർച്ച്", "ഏപ്രിൽ", "മേയ്", "ജൂൺ",
  "ജൂലൈ", "ഓഗസ്റ്റ്", "സെപ്റ്റംബർ", "ഒക്ടോബർ", "നവംബർ", "ഡിസംബർ",
];

const TAGS = ["എല്ലാം", "പരീക്ഷ", "സ്കോളർഷിപ്പ്", "PSC", "മറ്റുള്ളവ"];
const STATUSES = ["എല്ലാം", "Active", "ഇന്ന് അവസാനിക്കും", "കഴിഞ്ഞു"] as const;
const JOB_LEVELS: Array<QualificationLevel | "All"> = ["All", "SSLC", "PlusTwo", "Degree"];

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
  const today = useKeralaToday();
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
  const [jobs, setJobs] = useState<JobNotice[]>([]);
  const [jobsState, setJobsState] = useState<"loading" | "ready" | "error">("loading");
  const [jobsUpdatedAt, setJobsUpdatedAt] = useState<string | null>(null);
  const [jobSource, setJobSource] = useState<JobSource | "All">("All");
  const [jobLevel, setJobLevel] = useState<QualificationLevel | "All">("All");
  const [showExpiredJobs, setShowExpiredJobs] = useState(false);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  // Per-category rendering cap so 190 jobs never render all cards at once;
  // search/filter still run over the full list, counts tally to total.
  const [jobShown, setJobShown] = useState<Record<string, number>>({});
  const [newsItems, setNewsItems] = useState<StaffNewsItem[]>([]);
  const [newsState, setNewsState] = useState<"loading" | "ready" | "error">("loading");
  const [newsMeta, setNewsMeta] = useState<{ updated_at: string | null; stale: boolean; rss_fetched_at: string | null; rss_feeds: Array<{ name: string; ok: boolean; count: number }> } | null>(null);
  const [newsBusy, setNewsBusy] = useState(false);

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
    fetch("/api/jobs/staff", { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) throw new Error(String(res.status));
        const data = await res.json();
        if (cancelled) return;
        setJobs(Array.isArray(data.jobs) ? data.jobs : []);
        setJobsUpdatedAt(data.updated_at || null);
        setJobsState("ready");
      })
      .catch(() => { if (!cancelled) setJobsState("error"); });
    fetch("/api/news/staff", { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) throw new Error(String(res.status));
        const data = await res.json();
        if (cancelled) return;
        setNewsItems(Array.isArray(data.items) ? data.items : []);
        setNewsMeta(data);
        setNewsState("ready");
      })
      .catch(() => { if (!cancelled) setNewsState("error"); });
    return () => { cancelled = true; };
  }, []);

  async function newsAction(body: Record<string, unknown>) {
    setNewsBusy(true);
    try {
      const res = await fetch("/api/news/staff", {
        method: "POST", cache: "no-store", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data) { setNewsItems(Array.isArray(data.items) ? data.items : []); setNewsMeta(data); }
    } catch { /* keep current list */ }
    setNewsBusy(false);
  }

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

  const jobCounts = useMemo(
    () => jobCountsBySource(jobs, today, showExpiredJobs),
    [jobs, today, showExpiredJobs],
  );
  const activeJobCount = useMemo(
    () => jobs.filter((job) => !isJobExpired(job, today)).length,
    [jobs, today],
  );
  // One search box covers general notices AND jobs (staff may search by
  // source / category code here — customers never see those words).
  const jobSections = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = sortJobsByLastDate(jobs).filter((job) => {
      if (!showExpiredJobs && isJobExpired(job, today)) return false;
      if (jobSource !== "All" && job.source !== jobSource) return false;
      if (!isEligible(job, jobLevel)) return false;
      if (!q) return true;
      return [
        job.staffTitle, job.postTitle, job.source, job.categoryCode || "",
        job.description, job.qualification, ...(job.documents || []),
      ].join(" ").toLowerCase().includes(q);
    });
    return JOB_SOURCES
      .map((source) => ({ source, items: filtered.filter((job) => job.source === source) }))
      .filter((section) => section.items.length > 0);
  }, [jobs, today, search, jobSource, jobLevel, showExpiredJobs]);
  const visibleJobCount = jobSections.reduce((sum, s) => sum + s.items.length, 0);

  async function copyCode(job: JobNotice) {
    if (!job.categoryCode) return;
    try {
      await navigator.clipboard.writeText(job.categoryCode);
      const key = `${job.source}-${job.categoryCode}`;
      setCopiedCode(key);
      window.setTimeout(() => setCopiedCode((c) => (c === key ? null : c)), 1800);
    } catch { /* clipboard unavailable */ }
  }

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
            വേണ്ട രേഖകളും കൂടി. താഴെ ജോലി അറിയിപ്പുകൾ വിഭാഗം തിരിച്ച്, category
            code-ഉം official link-ഉം staff-ന് മാത്രം. Click ചെയ്താൽ വിശദാംശം തുറക്കും.
          </p>
        </div>
        <div className={styles.summary}>
          <div><strong>{counts.total}</strong><span>ആകെ</span></div>
          <div><strong>{counts.active}</strong><span>Active</span></div>
          <div className={counts.todayCount ? styles.summaryAlert : ""}>
            <strong>{counts.todayCount}</strong><span>ഇന്ന് അവസാനിക്കും</span>
          </div>
          <div><strong>{counts.expired}</strong><span>കഴിഞ്ഞു</span></div>
          <div><strong>{activeJobCount}</strong><span>ജോലികൾ</span></div>
        </div>
      </header>

      <div className={styles.toolbar}>
        <label className={styles.searchBox}>
          <Search size={16} />
          <input
            value={search}
            onChange={(e) => { setSearch(e.target.value); setJobShown({}); }}
            placeholder="അറിയിപ്പ് / ജോലി തിരയുക… (പേര് / രേഖ / PSC / code)"
            aria-label="അറിയിപ്പ് അല്ലെങ്കിൽ ജോലി തിരയുക"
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

      <h2 className={styles.sectionTitle}>പൊതു അറിയിപ്പുകൾ</h2>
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

      <section className={styles.jobsSection}>
        <div className={styles.jobsHead}>
          <h2 className={styles.sectionTitle}>ജോലി അറിയിപ്പുകൾ — വിഭാഗം തിരിച്ച്</h2>
          <span className={styles.jobsCount}>
            {visibleJobCount} ജോലികൾ
            {jobsUpdatedAt
              ? ` · അവസാന update: ${new Date(jobsUpdatedAt).toLocaleString("ml-IN", { timeZone: "Asia/Kolkata" })}`
              : ""}
          </span>
        </div>
        <p className={styles.jobsNote}>
          Customer homepage-ൽ source / category code / link കാണിക്കില്ല — അറിയിപ്പ്
          മാത്രം കണ്ട് സെന്ററിൽ വരും. ഇവിടെ staff-ന് വിഭാഗം തിരിച്ച് എല്ലാം കാണാം.
        </p>

        <div className={styles.toolbar}>
          <div className={styles.chips} role="group" aria-label="Job category filter">
            <button type="button" onClick={() => { setJobSource("All"); setJobShown({}); }}
              className={`${styles.chip} ${jobSource === "All" ? styles.chipActive : ""}`}>
              എല്ലാം ({Object.values(jobCounts).reduce((a, b) => a + b, 0)})
            </button>
            {JOB_SOURCES.map((source) => (
              <button key={source} type="button" onClick={() => { setJobSource(source); setJobShown({}); }}
                className={`${styles.chip} ${jobSource === source ? styles.chipActive : ""}`}>
                {source} ({jobCounts[source]})
              </button>
            ))}
          </div>
          <div className={styles.chips} role="group" aria-label="Job qualification filter">
            {JOB_LEVELS.map((level) => (
              <button key={level} type="button" onClick={() => { setJobLevel(level); setJobShown({}); }}
                className={`${styles.chip} ${jobLevel === level ? styles.chipActive : ""}`}>
                {QUALIFICATION_LABELS[level]}
              </button>
            ))}
            <button type="button" onClick={() => { setShowExpiredJobs((v) => !v); setJobShown({}); }}
              aria-pressed={showExpiredJobs}
              className={`${styles.chip} ${showExpiredJobs ? styles.chipActive : ""}`}>
              കാലാവധി കഴിഞ്ഞവയും
            </button>
          </div>
        </div>

        {jobsState === "loading" ? <p className={styles.empty}>ജോലി അറിയിപ്പുകൾ load ചെയ്യുന്നു…</p> : null}
        {jobsState === "error" ? (
          <p className={styles.empty}>ജോലി അറിയിപ്പുകൾ load ചെയ്യാൻ പറ്റിയില്ല. Page refresh ചെയ്ത് നോക്കൂ.</p>
        ) : null}
        {jobsState === "ready" && jobs.length === 0 ? (
          <p className={styles.empty}>
            ഇപ്പോൾ ജോലി അറിയിപ്പുകൾ ഒന്നുമില്ല. Instinct ആദ്യ update അയക്കുമ്പോൾ
            ഇവിടെ വിഭാഗം തിരിച്ച് വരും, customer-ന്റെ ജോബ് തിരയാം page-ലും കാണിക്കും.
          </p>
        ) : null}
        {jobsState === "ready" && jobs.length > 0 && visibleJobCount === 0 ? (
          <p className={styles.empty}>ഈ filter-ൽ ജോലികൾ ഒന്നുമില്ല.</p>
        ) : null}

        {jobSections.map((section) => {
          const page = paginateJobs(
            section.items,
            jobShown[section.source] ?? STAFF_JOBS_PAGE_SIZE,
            STAFF_JOBS_PAGE_SIZE,
          );
          return (
          <div key={section.source} className={styles.jobGroup}>
            <h3 className={styles.jobGroupTitle}>
              {section.source} <span>({section.items.length}-ൽ {page.shownCount} കാണിക്കുന്നു)</span>
            </h3>
            <ul className={styles.list}>
              {page.items.map((job) => {
                const expired = isJobExpired(job, today);
                const left = jobDaysLeft(job, today);
                const codeKey = `${job.source}-${job.categoryCode || ""}`;
                return (
                  <li key={`${job.source}-${job.staffTitle}-${job.lastDate}`}
                    className={`${styles.card} ${expired ? styles.cardExpired : ""}`}>
                    <div className={styles.jobCardBody}>
                      <div className={styles.jobCardTop}>
                        <span className={`${styles.tag} ${styles.tagPsc}`}>{job.source}</span>
                        <span className={styles.cardTitle}>{job.staffTitle}</span>
                        <span className={`${styles.statusBadge} ${expired ? styles.status_expired : left <= 7 ? styles.status_soon : styles.status_active}`}>
                          {daysLeftLabelMl(left)}
                        </span>
                      </div>
                      <p className={styles.description}>{job.description}</p>
                      <div className={styles.jobMeta}>
                        {job.vacancies ? <span>{job.vacancies.toLocaleString("en-IN")} ഒഴിവുകൾ</span> : null}
                        <span>{job.qualification}</span>
                        {job.age ? <span>പ്രായം: {job.age}</span> : null}
                        <span>
                          തുടങ്ങിയത്: {formatJobDate(job.startDate)} · അവസാനം: {formatJobDate(job.lastDate)}
                        </span>
                        {job.sourceCheckedDate ? (
                          <span>Source checked: {formatJobDate(job.sourceCheckedDate)}</span>
                        ) : null}
                      </div>
                      {job.documents?.length ? (
                        <p className={styles.jobDocs}>
                          രേഖകൾ: {job.documents.join(" · ")}
                        </p>
                      ) : null}
                      <div className={styles.staffOnlyBox}>
                        <span className={styles.staffOnlyLabel}>STAFF ONLY</span>
                        {job.categoryCode ? (
                          <span className={styles.codeText}>
                            Category code: <strong>{job.categoryCode}</strong>
                            <button type="button" className={styles.copyBtn}
                              onClick={() => copyCode(job)}>
                              {copiedCode === codeKey ? <Check size={14} /> : <Copy size={14} />}
                              {copiedCode === codeKey ? "Copy ചെയ്തു" : "Code copy"}
                            </button>
                          </span>
                        ) : (
                          <span className={styles.codeText}>Category code ഇല്ല</span>
                        )}
                        {job.link ? (
                          <a className={styles.openBtn} href={job.link}
                            target="_blank" rel="noopener noreferrer">
                            <ExternalLink size={14} /> ഔദ്യോഗിക വെബ്സൈറ്റ്
                          </a>
                        ) : (
                          <span className={styles.codeText}><Link2Off size={14} /> Link ഇല്ല</span>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
            {page.hasMore ? (
              <button type="button" className={styles.chip}
                onClick={() => setJobShown((m) => ({
                  ...m,
                  [section.source]: (m[section.source] ?? STAFF_JOBS_PAGE_SIZE) + STAFF_JOBS_PAGE_SIZE,
                }))}>
                {section.source}-ൽ കൂടുതൽ കാണിക്കൂ ({page.total - page.shownCount} ബാക്കി)
              </button>
            ) : null}
          </div>
          );
        })}
      </section>

      <section aria-label="വാർത്തകൾ staff control">
        <div className={styles.jobsHead}>
          <h2 className={styles.sectionTitle}>വാർത്തകൾ — Staff control</h2>
          <p className={styles.jobsNote}>
            ഇന്നത്തെ വാർത്തകൾ: Instinct update {newsMeta?.updated_at ? relativeTimeMl(newsMeta.updated_at) : "ഇതുവരെ ഇല്ല"}
            {newsMeta?.stale ? " (വൈകിയിരിക്കുന്നു — RSS backup കാണിക്കുന്നു)" : ""}
            {" · "}RSS അവസാന fetch: {newsMeta?.rss_fetched_at ? relativeTimeMl(newsMeta.rss_fetched_at) : "ഇല്ല"}
            {newsMeta?.rss_feeds?.length ? ` (${newsMeta.rss_feeds.map((f) => `${f.name}: ${f.ok ? f.count : "fail"}`).join(", ")})` : ""}
          </p>
          <button type="button" className={styles.chip} disabled={newsBusy}
            onClick={() => newsAction({ action: "refresh-rss" })}>
            RSS ഇപ്പോൾ refresh ചെയ്യൂ
          </button>
        </div>
        {newsState === "loading" ? <p className={styles.empty}>വാർത്തകൾ load ചെയ്യുന്നു…</p> : null}
        {newsState === "error" ? <p className={styles.empty}>വാർത്തകൾ load ചെയ്യാൻ പറ്റിയില്ല.</p> : null}
        {newsState === "ready" && newsItems.length === 0 ? (
          <p className={styles.empty}>ഇപ്പോൾ വാർത്തകൾ ഒന്നുമില്ല. Instinct ആദ്യ update അയക്കുമ്പോൾ ഇവിടെയും customer page-ലും വരും.</p>
        ) : null}
        <ul className={styles.list}>
          {newsItems.map((item) => (
            <li key={item.id} className={`${styles.card} ${item.hidden ? styles.cardExpired : ""}`}>
              <div className={styles.jobCardBody}>
                <div className={styles.jobCardTop}>
                  <span className={`${styles.tag} ${styles.tagPsc}`}>{item.category}</span>
                  <span className={styles.cardTitle}>{item.headline}</span>
                  <span className={`${styles.statusBadge} ${item.hidden ? styles.status_expired : styles.status_active}`}>
                    {item.hidden ? "മറച്ചിരിക്കുന്നു" : "കാണിക്കുന്നു"}
                  </span>
                </div>
                <p className={styles.description}>{item.summary}</p>
                <div className={styles.jobMeta}>
                  <span>{item.origin === "rss" ? "RSS backup" : "Instinct"}</span>
                  <span>ഉറവിടം: {item.source}</span>
                  <span>{relativeTimeMl(item.publishedAt)}</span>
                  {item.link ? (
                    <a href={item.link} target="_blank" rel="noopener noreferrer">
                      <ExternalLink size={14} /> ഉറവിടം
                    </a>
                  ) : null}
                </div>
                <button type="button" className={styles.chip} disabled={newsBusy}
                  onClick={() => newsAction({ action: "set-hidden", id: item.id, hidden: !item.hidden })}>
                  {item.hidden ? "വീണ്ടും കാണിക്കൂ" : "ഈ വാർത്ത മറയ്ക്കൂ"}
                </button>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
