"use client";

import { useState } from "react";
import { CalendarClock, ChevronDown, MessageCircle, Phone, Users } from "lucide-react";
import {
  isClosingSoon, isJobNew, jobDaysLeft, type PublicJob,
} from "@/lib/jobs-core";
import {
  CENTRE_CALL, daysLeftLabelMl, formatJobDate, jobWhatsappHref,
} from "@/lib/jobs-display";
import styles from "./JobCard.module.css";

// Customer job card: announcement only — post, vacancies, qualification,
// documents, start + end dates. No source/code/link exists in PublicJob,
// so nothing staff-only can render here.

export default function JobCard({
  job, today, compact = false,
}: {
  job: PublicJob;
  today: string;
  compact?: boolean;
}) {
  const [docsOpen, setDocsOpen] = useState(false);
  const left = jobDaysLeft(job, today);
  const closing = isClosingSoon(job, today);
  const fresh = isJobNew(job, today);

  return (
    <li className={`${styles.card} ${closing ? styles.cardClosing : ""}`}>
      <div className={styles.cardTop}>
        <span className={styles.badges}>
          {fresh ? <span className={styles.newBadge}>പുതിയത്</span> : null}
          {closing ? <span className={styles.closingBadge}>ഉടൻ അവസാനിക്കും</span> : null}
        </span>
        <span className={`${styles.daysBadge} ${closing ? styles.daysUrgent : ""}`}>
          {daysLeftLabelMl(left)}
        </span>
      </div>

      <strong className={styles.title}>{job.postTitle}</strong>
      {!compact ? <p className={styles.description}>{job.description}</p> : null}

      <div className={styles.meta}>
        {job.vacancies ? (
          <span><Users size={14} /> {job.vacancies.toLocaleString("en-IN")} ഒഴിവുകൾ</span>
        ) : null}
        <span className={styles.qual}>{job.qualification}</span>
        {job.age ? <span>പ്രായം: {job.age}</span> : null}
      </div>

      <p className={styles.dates}>
        <CalendarClock size={14} />
        അപേക്ഷ തുടങ്ങിയത്: <strong>{formatJobDate(job.startDate)}</strong>
        {" · "}അവസാന തീയതി: <strong>{formatJobDate(job.lastDate)}</strong>
      </p>

      {!compact && job.documents?.length ? (
        <div className={styles.docsBox}>
          <button
            type="button"
            className={styles.docsToggle}
            aria-expanded={docsOpen}
            onClick={() => setDocsOpen((v) => !v)}
          >
            കൊണ്ടുവരേണ്ട രേഖകൾ ({job.documents.length})
            <ChevronDown size={16} className={docsOpen ? styles.chevOpen : ""} />
          </button>
          {docsOpen ? (
            <ul className={styles.docsList}>
              {job.documents.map((doc) => (
                <li key={doc}><span className={styles.docCheck} aria-hidden="true" />{doc}</li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}

      <div className={styles.actions}>
        <a
          className={styles.whatsappBtn}
          href={jobWhatsappHref(job.postTitle)}
          target="_blank"
          rel="noopener noreferrer"
        >
          <MessageCircle size={15} /> അപേക്ഷിക്കാൻ WhatsApp ചെയ്യൂ
        </a>
        <a className={styles.callBtn} href={`tel:+91${CENTRE_CALL}`}>
          <Phone size={15} /> വിളിക്കൂ
        </a>
      </div>
    </li>
  );
}
