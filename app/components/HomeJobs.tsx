"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, BriefcaseBusiness } from "lucide-react";
import { activeJobs, type PublicJob } from "@/lib/jobs-core";
import { useKeralaToday } from "./useKeralaToday";
import JobCard from "./JobCard";
import styles from "./HomeJobs.module.css";

// Homepage "ജോബ് തിരയാം" entry: gradient card + latest 3 announcements
// (mixed, source-free — /api/jobs strips staff fields server-side),
// linking to the full public /jobs page. Empty list = honest empty note,
// never sample jobs.

export default function HomeJobs() {
  const today = useKeralaToday();
  const [jobs, setJobs] = useState<PublicJob[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/jobs", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (cancelled) return;
        if (Array.isArray(data?.jobs)) setJobs(data.jobs);
        setLoaded(true);
      })
      .catch(() => { if (!cancelled) setLoaded(true); });
    return () => { cancelled = true; };
  }, []);

  const latest = activeJobs(jobs, today).slice(0, 3);

  return (
    <section id="jobs" className={styles.section}>
      <div className={styles.container}>
        <div className={styles.entryCard}>
          <div className={styles.entryIcon}><BriefcaseBusiness size={26} /></div>
          <div className={styles.entryText}>
            <span className={styles.eyebrow}>ജോലി അറിയിപ്പുകൾ</span>
            <h2>ജോബ് തിരയാം</h2>
            <p>
              പുതിയ ജോലി ഒഴിവുകൾ വന്നിട്ടുണ്ടോ എന്ന് ഇവിടെ നോക്കാം. യോഗ്യതയും
              അവസാന തീയതിയും കണ്ട്, അപേക്ഷിക്കാൻ സെന്ററിൽ വന്നാൽ മതി.
            </p>
          </div>
          <Link href="/jobs" className={styles.entryBtn}>
            എല്ലാ ജോലികളും കാണൂ <ArrowRight size={16} />
          </Link>
        </div>

        {latest.length ? (
          <ul className={styles.grid}>
            {latest.map((job) => (
              <JobCard
                key={`${job.postTitle}-${job.lastDate}`}
                job={job}
                today={today}
                compact
              />
            ))}
          </ul>
        ) : loaded ? (
          <p className={styles.empty}>
            ഇപ്പോൾ പുതിയ ജോലി അറിയിപ്പുകൾ ഒന്നുമില്ല. പുതിയ ഒഴിവുകൾ വരുമ്പോൾ
            ഇവിടെ കാണിക്കും — സംശയമുണ്ടെങ്കിൽ സെന്ററിൽ വിളിച്ച് ചോദിക്കൂ.
          </p>
        ) : null}
      </div>
    </section>
  );
}
