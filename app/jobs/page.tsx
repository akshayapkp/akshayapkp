"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, BriefcaseBusiness, Search, X } from "lucide-react";
import {
  CUSTOMER_JOBS_PAGE_SIZE, activeJobs, isClosingSoon, isEligible, paginateJobs,
  type PublicJob, type QualificationLevel,
} from "@/lib/jobs-core";
import { QUALIFICATION_LABELS } from "@/lib/jobs-display";
import { useKeralaToday } from "@/app/components/useKeralaToday";
import JobCard from "@/app/components/JobCard";
import styles from "./jobs.module.css";

// Public ജോബ് തിരയാം page: all job announcements mixed together, sorted
// by last date. Source/category code/official link never reach this page
// (/api/jobs strips them server-side). Expired jobs are auto-hidden.

const LEVELS: Array<QualificationLevel | "All"> = ["All", "SSLC", "PlusTwo", "Degree"];

export default function JobsPage() {
  const today = useKeralaToday();
  const [jobs, setJobs] = useState<PublicJob[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [search, setSearch] = useState("");
  const [level, setLevel] = useState<QualificationLevel | "All">("All");
  const [shown, setShown] = useState(CUSTOMER_JOBS_PAGE_SIZE);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/jobs", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((data) => {
        if (cancelled) return;
        setJobs(Array.isArray(data?.jobs) ? data.jobs : []);
        setState("ready");
      })
      .catch(() => { if (!cancelled) setState("error"); });
    return () => { cancelled = true; };
  }, []);

  const active = useMemo(() => activeJobs(jobs, today), [jobs, today]);
  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return active.filter((job) => {
      if (!isEligible(job, level)) return false;
      if (!q) return true;
      return [job.postTitle, job.description, job.qualification]
        .join(" ").toLowerCase().includes(q);
    });
  }, [active, search, level]);

  const page = paginateJobs(visible, shown, CUSTOMER_JOBS_PAGE_SIZE);

  const totalVacancies = active.reduce((sum, job) => sum + (job.vacancies ?? 0), 0);
  const closingSoon = active.filter((job) => isClosingSoon(job, today)).length;

  return (
    <main className={styles.page}>
      <div className={styles.container}>
        <Link href="/" className={styles.backLink}>
          <ArrowLeft size={16} /> ഹോം പേജിലേക്ക്
        </Link>

        <header className={styles.header}>
          <div className={styles.headerIcon}><BriefcaseBusiness size={26} /></div>
          <div className={styles.headerText}>
            <span className={styles.eyebrow}>AKSHAYA POOKIPARAMB · ജോലി അറിയിപ്പുകൾ</span>
            <h1>ജോബ് തിരയാം</h1>
            <p>
              പുതിയ ജോലി ഒഴിവുകൾ ഇവിടെ കാണാം. യോഗ്യതയും അവസാന തീയതിയും നോക്കി,
              അപേക്ഷിക്കാൻ സെന്ററിൽ വന്നാൽ മതി — ബാക്കി ഞങ്ങൾ ചെയ്തുതരാം.
            </p>
          </div>
          <div className={styles.stats}>
            <div><strong>{active.length}</strong><span>ജോലി അറിയിപ്പുകൾ</span></div>
            <div><strong>{totalVacancies.toLocaleString("en-IN")}</strong><span>ആകെ ഒഴിവുകൾ</span></div>
            <div className={closingSoon ? styles.statAlert : ""}>
              <strong>{closingSoon}</strong><span>ഉടൻ അവസാനിക്കും</span>
            </div>
          </div>
        </header>

        <div className={styles.toolbar}>
          <label className={styles.searchBox}>
            <Search size={16} />
            <input
              value={search}
              onChange={(e) => { setSearch(e.target.value); setShown(CUSTOMER_JOBS_PAGE_SIZE); }}
              placeholder="ജോലി തിരയുക… (ഉദാ: കോൺസ്റ്റബിൾ, ക്ലർക്ക്)"
              aria-label="ജോലി തിരയുക"
            />
            {search ? (
              <button type="button" aria-label="Search മായ്ക്കുക" onClick={() => { setSearch(""); setShown(CUSTOMER_JOBS_PAGE_SIZE); }}>
                <X size={15} />
              </button>
            ) : null}
          </label>
          <div className={styles.levelGroup} role="group" aria-label="എന്റെ യോഗ്യത">
            <span className={styles.levelLabel}>എന്റെ യോഗ്യത:</span>
            {LEVELS.map((l) => (
              <button
                key={l}
                type="button"
                onClick={() => { setLevel(l); setShown(CUSTOMER_JOBS_PAGE_SIZE); }}
                className={`${styles.chip} ${level === l ? styles.chipActive : ""}`}
                aria-pressed={level === l}
              >
                {QUALIFICATION_LABELS[l]}
              </button>
            ))}
          </div>
        </div>

        {state === "loading" ? (
          <p className={styles.empty}>ജോലി അറിയിപ്പുകൾ load ചെയ്യുന്നു…</p>
        ) : null}
        {state === "error" ? (
          <p className={styles.empty}>
            അറിയിപ്പുകൾ load ചെയ്യാൻ പറ്റിയില്ല. Page refresh ചെയ്ത് നോക്കൂ,
            അല്ലെങ്കിൽ സെന്ററിൽ വിളിച്ച് ചോദിക്കൂ.
          </p>
        ) : null}
        {state === "ready" && active.length === 0 ? (
          <p className={styles.empty}>
            ഇപ്പോൾ പുതിയ ജോലി അറിയിപ്പുകൾ ഒന്നുമില്ല. പുതിയ ഒഴിവുകൾ വരുമ്പോൾ
            ഇവിടെ കാണിക്കും. സംശയമുണ്ടെങ്കിൽ സെന്ററിൽ വിളിച്ച് ചോദിക്കൂ.
          </p>
        ) : null}
        {state === "ready" && active.length > 0 && visible.length === 0 ? (
          <p className={styles.empty}>
            ഈ search / യോഗ്യതയിൽ ജോലികൾ ഒന്നുമില്ല. വേറെ വാക്ക് നോക്കൂ,
            അല്ലെങ്കിൽ “എല്ലാം” തിരഞ്ഞെടുക്കൂ.
          </p>
        ) : null}

        {visible.length ? (
          <>
            <p className={styles.countLine} aria-live="polite">
              {page.total}-ൽ {page.shownCount} കാണിക്കുന്നു
            </p>
            <ul className={styles.grid}>
              {page.items.map((job) => (
                <JobCard key={`${job.postTitle}-${job.lastDate}`} job={job} today={today} />
              ))}
            </ul>
            {page.hasMore ? (
              <button
                type="button"
                className={styles.moreBtn}
                onClick={() => setShown((n) => n + CUSTOMER_JOBS_PAGE_SIZE)}
              >
                കൂടുതൽ കാണിക്കൂ ({page.total - page.shownCount} ബാക്കി)
              </button>
            ) : null}
          </>
        ) : null}

        <p className={styles.footerNote}>
          അപേക്ഷിക്കാൻ വേണ്ട രേഖകളുമായി സെന്ററിൽ വരൂ. അവസാന തീയതിക്ക് മുമ്പ്
          വരാൻ ശ്രദ്ധിക്കൂ — തീയതി കഴിഞ്ഞ അറിയിപ്പുകൾ ഇവിടെ നിന്ന് തനിയെ ഒഴിവാകും.
        </p>
      </div>
    </main>
  );
}
