// ജോബ് തിരയാം — pure job-notification logic (no server/client imports,
// so API routes, pages and dummy tests all share it).
//
// Irfan's firm rule: customers see ONLY the announcement (post, vacancies,
// qualification, documents, start + end dates), all sources mixed. The
// source (PSC/SSC/UPSC/Railway/…), category code and official link are
// staff-only: stripped from the public API payload server-side, and the
// validator rejects source words in customer-facing fields so an update
// can never leak the source to the homepage.

export const JOB_SOURCES = [
  "PSC", "UPSC", "SSC", "Railway", "Forest", "GD", "Bank", "Defence", "Other",
] as const;
export type JobSource = (typeof JOB_SOURCES)[number];

export const MAX_JOBS = 200;
export const CUSTOMER_JOBS_PAGE_SIZE = 20;
export const STAFF_JOBS_PAGE_SIZE = 10;

export const QUALIFICATION_LEVELS = ["SSLC", "PlusTwo", "Degree", "Other"] as const;
export type QualificationLevel = (typeof QUALIFICATION_LEVELS)[number];

export interface JobNotice {
  /** Customer-facing generic post name — must be source-free. */
  postTitle: string;
  /** Staff-only full title (may name the source). */
  staffTitle: string;
  source: JobSource;
  /** Staff-only, e.g. PSC category number "503/2027". */
  categoryCode?: string;
  vacancies?: number;
  qualificationLevel: QualificationLevel;
  /** Customer-facing qualification text — must be source-free. */
  qualification: string;
  age?: string;
  startDate: string; // YYYY-MM-DD
  lastDate: string; // YYYY-MM-DD
  /** Customer-facing — must be source-free. */
  description: string;
  documents?: string[];
  /** Staff-only official link. */
  link?: string;
  sourceCheckedDate?: string; // YYYY-MM-DD
}

/** What the public API may send: no source/staffTitle/categoryCode/link. */
export type PublicJob = Omit<
  JobNotice,
  "staffTitle" | "source" | "categoryCode" | "link" | "sourceCheckedDate"
>;

export function toPublicJob(job: JobNotice): PublicJob {
  const {
    staffTitle: _staffTitle,
    source: _source,
    categoryCode: _categoryCode,
    link: _link,
    sourceCheckedDate: _sourceCheckedDate,
    ...rest
  } = job;
  return rest;
}

const SOURCE_WORDS_LATIN =
  /\b(PSC|SSC|UPSC|Railway|Forest|GD|Bank|Defence|Defense|KeralaPSC|RRB)\b/i;
const SOURCE_WORDS_MALAYALAM = /(റെയിൽവേ|ഫോറസ്റ്റ്|ബാങ്ക്|പി\.?എസ്\.?സി|യു\.?പി\.?എസ്\.?സി|എസ്\.?എസ്\.?സി)/;
const CATEGORY_CODE_LIKE = /\b\d{1,4}\s*\/\s*(?:19|20)\d{2}\b/;
const URL_LIKE = /https?:\/\/|www\./i;

/** Returns the offending pattern label, or null when the text is clean. */
export function customerFieldLeak(text: string): string | null {
  if (SOURCE_WORDS_LATIN.test(text) || SOURCE_WORDS_MALAYALAM.test(text)) {
    return "source name (PSC/SSC/UPSC/Railway/Forest/GD/Bank/Defence or Malayalam form)";
  }
  if (CATEGORY_CODE_LIKE.test(text)) return "category-code-like number (e.g. 503/2027)";
  if (URL_LIKE.test(text)) return "website link";
  return null;
}

const ALLOWED_KEYS = new Set([
  "postTitle", "staffTitle", "source", "categoryCode", "vacancies",
  "qualificationLevel", "qualification", "age", "startDate", "lastDate",
  "description", "documents", "link", "sourceCheckedDate",
]);
const HTML_ISH = /<[^>]*>|javascript:|data:/i;
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F]/;

function cleanString(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.replace(/\s+/g, " ").trim();
  if (!trimmed || trimmed.length > max || HTML_ISH.test(trimmed) || CONTROL_CHARS.test(value)) {
    return null;
  }
  return trimmed;
}

function cleanDate(value: unknown): string | null {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const year = Number(value.slice(0, 4));
  if (year < 2020 || year > 2100) return null;
  const d = new Date(value + "T00:00:00Z");
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== value) return null;
  return value;
}

export function validateJobs(payload: unknown): { jobs: JobNotice[] } | { error: string } {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return { error: "Body must be JSON: {\"jobs\":[...]}" };
  }
  for (const key of Object.keys(payload as Record<string, unknown>)) {
    if (key !== "jobs") return { error: `unknown top-level field "${key}"` };
  }
  const list = (payload as Record<string, unknown>).jobs;
  if (!Array.isArray(list) || list.length === 0 || list.length > MAX_JOBS) {
    return { error: `jobs must be an array of 1-${MAX_JOBS} items` };
  }

  const jobs: JobNotice[] = [];
  for (const [i, raw] of list.entries()) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      return { error: `jobs[${i}] must be an object` };
    }
    const item = raw as Record<string, unknown>;
    for (const key of Object.keys(item)) {
      if (!ALLOWED_KEYS.has(key)) return { error: `jobs[${i}]: unknown field "${key}"` };
    }

    const postTitle = cleanString(item.postTitle, 160);
    if (!postTitle) return { error: `jobs[${i}].postTitle: required, max 160 chars, no HTML` };
    const staffTitle = cleanString(item.staffTitle, 200);
    if (!staffTitle) return { error: `jobs[${i}].staffTitle: required, max 200 chars, no HTML` };
    const description = cleanString(item.description, 600);
    if (!description) return { error: `jobs[${i}].description: required, max 600 chars, no HTML` };
    const qualification = cleanString(item.qualification, 200);
    if (!qualification) return { error: `jobs[${i}].qualification: required, max 200 chars, no HTML` };

    if (!(JOB_SOURCES as readonly string[]).includes(item.source as string)) {
      return { error: `jobs[${i}].source must be one of: ${JOB_SOURCES.join(", ")}` };
    }
    if (!(QUALIFICATION_LEVELS as readonly string[]).includes(item.qualificationLevel as string)) {
      return { error: `jobs[${i}].qualificationLevel must be one of: ${QUALIFICATION_LEVELS.join(", ")}` };
    }

    const startDate = cleanDate(item.startDate);
    if (!startDate) return { error: `jobs[${i}].startDate must be a real YYYY-MM-DD date` };
    const lastDate = cleanDate(item.lastDate);
    if (!lastDate) return { error: `jobs[${i}].lastDate must be a real YYYY-MM-DD date` };
    if (startDate > lastDate) {
      return { error: `jobs[${i}]: startDate must be on or before lastDate` };
    }

    const job: JobNotice = {
      postTitle,
      staffTitle,
      source: item.source as JobSource,
      qualificationLevel: item.qualificationLevel as QualificationLevel,
      qualification,
      startDate,
      lastDate,
      description,
    };

    if (item.categoryCode !== undefined && item.categoryCode !== null && item.categoryCode !== "") {
      const code = cleanString(item.categoryCode, 40);
      if (!code) return { error: `jobs[${i}].categoryCode: max 40 chars, no HTML` };
      job.categoryCode = code;
    }
    if (item.vacancies !== undefined && item.vacancies !== null) {
      if (typeof item.vacancies !== "number" || !Number.isInteger(item.vacancies)
        || item.vacancies < 1 || item.vacancies > 10000000) {
        return { error: `jobs[${i}].vacancies must be a positive whole number` };
      }
      job.vacancies = item.vacancies;
    }
    if (item.age !== undefined && item.age !== null && item.age !== "") {
      const age = cleanString(item.age, 80);
      if (!age) return { error: `jobs[${i}].age: max 80 chars, no HTML` };
      job.age = age;
    }
    if (item.link !== undefined && item.link !== null && item.link !== "") {
      const link = cleanString(item.link, 500);
      if (!link || /\s/.test(link) || !link.startsWith("https://")) {
        return { error: `jobs[${i}].link must be an https URL` };
      }
      try { new URL(link); } catch { return { error: `jobs[${i}].link is not a valid URL` }; }
      job.link = link; // staff-only; stripped from the public payload
    }
    if (item.sourceCheckedDate !== undefined && item.sourceCheckedDate !== null
      && item.sourceCheckedDate !== "") {
      const checked = cleanDate(item.sourceCheckedDate);
      if (!checked) return { error: `jobs[${i}].sourceCheckedDate must be a real YYYY-MM-DD date` };
      job.sourceCheckedDate = checked;
    }
    if (item.documents !== undefined && item.documents !== null) {
      if (!Array.isArray(item.documents) || item.documents.length > 12) {
        return { error: `jobs[${i}].documents must be an array of max 12 strings` };
      }
      const docs: string[] = [];
      for (const doc of item.documents) {
        const cleaned = cleanString(doc, 140);
        if (!cleaned) return { error: `jobs[${i}].documents: each max 140 chars, no HTML` };
        docs.push(cleaned);
      }
      if (docs.length) job.documents = docs;
    }

    // Customer-facing fields must never name the source / code / link.
    const customerFields: Array<[string, string]> = [
      ["postTitle", job.postTitle],
      ["description", job.description],
      ["qualification", job.qualification],
      ...(job.age ? [["age", job.age] as [string, string]] : []),
      ...(job.documents ?? []).map(
        (doc, d) => [`documents[${d}]`, doc] as [string, string],
      ),
    ];
    for (const [field, text] of customerFields) {
      const leak = customerFieldLeak(text);
      if (leak) {
        return {
          error: `jobs[${i}].${field} must not contain a ${leak} — customers see the announcement only; put source/code/link in staffTitle/source/categoryCode/link`,
        };
      }
    }

    jobs.push(job);
  }
  return { jobs };
}

// ---- Shared display helpers -------------------------------------------------

export function jobDaysLeft(job: { lastDate: string }, today: string): number {
  const end = Date.parse(job.lastDate + "T00:00:00+05:30");
  const start = Date.parse(today + "T00:00:00+05:30");
  return Math.round((end - start) / 86400000);
}

export function isJobExpired(job: { lastDate: string }, today: string): boolean {
  return jobDaysLeft(job, today) < 0;
}

export function isJobNew(job: { startDate: string }, today: string): boolean {
  const start = Date.parse(job.startDate + "T00:00:00+05:30");
  const now = Date.parse(today + "T00:00:00+05:30");
  const diff = Math.round((now - start) / 86400000);
  return diff >= 0 && diff <= 7;
}

export function isClosingSoon(job: { lastDate: string }, today: string): boolean {
  const left = jobDaysLeft(job, today);
  return left >= 0 && left <= 14;
}

const LEVEL_RANK: Record<QualificationLevel, number> = {
  SSLC: 1, PlusTwo: 2, Degree: 3, Other: 99,
};

/** "എന്റെ യോഗ്യത" filter: a person can apply to jobs at or below their level. */
export function isEligible(
  job: { qualificationLevel: QualificationLevel },
  myLevel: QualificationLevel | "All",
): boolean {
  if (myLevel === "All") return true;
  if (job.qualificationLevel === "Other") return false;
  return LEVEL_RANK[job.qualificationLevel] <= LEVEL_RANK[myLevel];
}

export function sortJobsByLastDate<T extends { lastDate: string }>(list: T[]): T[] {
  return [...list].sort((a, b) => a.lastDate.localeCompare(b.lastDate));
}

export function activeJobs<T extends { lastDate: string }>(list: T[], today: string): T[] {
  return sortJobsByLastDate(list.filter((job) => !isJobExpired(job, today)));
}

export function jobCountsBySource(
  list: JobNotice[], today: string, includeExpired = false,
): Record<JobSource, number> {
  const counts = Object.fromEntries(JOB_SOURCES.map((s) => [s, 0])) as Record<JobSource, number>;
  for (const job of list) {
    if (!includeExpired && isJobExpired(job, today)) continue;
    counts[job.source] += 1;
  }
  return counts;
}

/** Pagination slice for large lists (190+ jobs): first page, then
 *  "show more" steps. Pure so dummy tests can verify counts. */
export function paginateJobs<T>(list: T[], shown: number, pageSize: number): {
  items: T[]; shownCount: number; total: number; hasMore: boolean;
} {
  const total = list.length;
  const shownCount = Math.max(0, Math.min(shown, total));
  return {
    items: list.slice(0, shownCount),
    shownCount,
    total,
    hasMore: shownCount < total,
  };
}
