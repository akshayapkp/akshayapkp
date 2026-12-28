import { notices, type Notice } from "@/data/notices";
import styles from "./HomeNotices.module.css";

// Homepage "പുതിയ അറിയിപ്പുകളും അവസരങ്ങളും" section.
// Data comes from data/notices.ts (curated list Irfan forwards weekly from
// Instinct; Muse updates the file after his OK). No external fetch/tracking:
// rendering is local, links open official sites in a new tab.
// Expired items hide themselves; undated items sort last.

const MONTHS = [
  "ജനുവരി", "ഫെബ്രുവരി", "മാർച്ച്", "ഏപ്രിൽ", "മേയ്", "ജൂൺ",
  "ജൂലൈ", "ഓഗസ്റ്റ്", "സെപ്റ്റംബർ", "ഒക്ടോബർ", "നവംബർ", "ഡിസംബർ",
];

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

export function getVisibleNotices(today: string): Notice[] {
  return notices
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

export default function HomeNotices() {
  const today = todayInKerala();
  const visible = getVisibleNotices(today);

  return (
    <section id="notices" className={styles.section} suppressHydrationWarning>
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
        ) : (
          <ul className={styles.grid}>
            {visible.map((notice, index) => {
              const left = daysLeft(notice, today);
              return (
                <li
                  key={notice.title}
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
                  <div className={styles.cardFooter}>
                    <span className={styles.daysLeft}>
                      {left !== null && left >= 0 ? daysLeftLabel(left) : "അവസാന തീയതി വരാനിരിക്കുന്നു"}
                    </span>
                    {notice.link ? (
                      <a
                        href={notice.link}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={styles.detailsLink}
                      >
                        വിശദാംശം →
                      </a>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
