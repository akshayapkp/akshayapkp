/* Application Forms Library — pure page logic (2026-12-30 upgrade).
 * Search / filter / sort / favourites / recently-used / URL builders.
 * No Drive key, no fetch, no browser APIs here: unit-testable with
 * dummy data (scripts/test-application-forms.mjs). The Drive listing
 * itself stays server-side in /api/google-drive/forms. */

export interface ApplicationFormFile {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  modifiedTime: string;
  thumbnailLink?: string;
  webViewLink: string;
  webContentLink?: string;
  iconLink?: string;
  department?: string;
  office?: string;
  isPinned?: boolean;
}

export const FORM_DEPARTMENTS = [
  "Civil Supplies", "Education", "EPF", "Health / Medical",
  "Income Tax Department", "Kerala Social Security Mission", "KSEB",
  "LSGD", "Revenue", "Transport", "Other",
] as const;

export const ALL_DEPARTMENTS = "All departments";
export const ALL_OFFICES = "All offices";

/* Malayalam department names shown on chips/cards alongside English. */
export const DEPARTMENT_ML: Record<string, string> = {
  "Civil Supplies": "സിവിൽ സപ്ലൈസ്",
  "Education": "വിദ്യാഭ്യാസം",
  "EPF": "EPF",
  "Health / Medical": "ആരോഗ്യം",
  "Income Tax Department": "ഇൻകം ടാക്സ്",
  "Kerala Social Security Mission": "സാമൂഹ്യ സുരക്ഷ / പെൻഷൻ",
  "KSEB": "KSEB",
  "LSGD": "തദ്ദേശ സ്വയംഭരണം",
  "Revenue": "റവന്യൂ",
  "Transport": "ഗതാഗതം",
  "Other": "മറ്റുള്ളവ",
};

/* Keep Malayalam letters (search by Malayalam name works when the
   Drive file name has them), strip punctuation to spaces. */
export const cleanFormText = (s: string) =>
  (s || "").toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim();

export function departmentForForm(file: Pick<ApplicationFormFile, "name" | "department">): string {
  if (file.department) return file.department;
  const n = cleanFormText(file.name);
  if (/ration|fair price|civil supplies|bpl|റേഷൻ/.test(n)) return "Civil Supplies";
  if (/scholarship|school|education|student|admission|study|സ്കോളർഷിപ്പ്/.test(n)) return "Education";
  if (/epf|pf claim|provident fund/.test(n)) return "EPF";
  if (/medical|fssi|health|hospital|doctor|ആരോഗ്യ/.test(n)) return "Health / Medical";
  if (/income tax|pan card|itr|tax return/.test(n)) return "Income Tax Department";
  if (/pension|social security|welfare|പെൻഷൻ/.test(n)) return "Kerala Social Security Mission";
  if (/kseb|electricity|power connection|വൈദ്യുതി/.test(n)) return "KSEB";
  if (/birth|death|marriage|building|property|panchayat|lsgd|ജനന|മരണ|വിവാഹ/.test(n)) return "LSGD";
  if (/income certificate|caste certificate|community certificate|possession|land|revenue|വരുമാന|ജാതി/.test(n)) return "Revenue";
  if (/driving licence|driving license|vehicle|rc book|transport|വാഹന/.test(n)) return "Transport";
  return "Other";
}

export const isPdfForm = (f: Pick<ApplicationFormFile, "name" | "mimeType">) =>
  (f.mimeType || "").includes("pdf") || f.name.toLowerCase().endsWith(".pdf");

export const prettyFormSize = (s?: string) => {
  if (!s) return "";
  const n = Number(s);
  if (!Number.isFinite(n) || n <= 0) return "";
  return n < 1048576 ? `${(n / 1024).toFixed(0)} KB` : `${(n / 1048576).toFixed(1)} MB`;
};

export const prettyFormDate = (iso?: string) => {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
};

/* Usage is tracked per browser on this computer only (localStorage) —
   it powers Recently used + Most used. It is NOT synced to server. */
export type FormUsage = Record<string, { count: number; lastUsedAt: number }>;

export function recordFormUse(usage: FormUsage, id: string, now = Date.now()): FormUsage {
  const prev = usage[id] || { count: 0, lastUsedAt: 0 };
  return { ...usage, [id]: { count: prev.count + 1, lastUsedAt: now } };
}

export type FormSortMode = "latest" | "name" | "mostUsed" | "starred";

export interface FormFilter {
  search: string;
  department: string;
  office: string;
  sort: FormSortMode;
  starredIds: string[];
  usage: FormUsage;
}

/* Every search word must match somewhere (name / department EN+ML /
   office), so "income revenue" and "വരുമാനം" both narrow correctly. */
export function formMatchesSearch(file: ApplicationFormFile, search: string): boolean {
  const tokens = cleanFormText(search).split(" ").filter(Boolean);
  if (!tokens.length) return true;
  const dept = departmentForForm(file);
  const haystack = cleanFormText(
    `${file.name} ${dept} ${DEPARTMENT_ML[dept] || ""} ${file.office || ""}`
  );
  return tokens.every((t) => haystack.includes(t));
}

export function filterAndSortForms(files: ApplicationFormFile[], f: FormFilter): ApplicationFormFile[] {
  const starred = new Set(f.starredIds);
  const visible = files.filter((file) => {
    const dept = departmentForForm(file);
    return (
      formMatchesSearch(file, f.search) &&
      (f.department === ALL_DEPARTMENTS || dept === f.department) &&
      (f.office === ALL_OFFICES || (file.office || "") === f.office) &&
      (f.sort !== "starred" || starred.has(file.id))
    );
  });
  const byName = (a: ApplicationFormFile, b: ApplicationFormFile) => a.name.localeCompare(b.name);
  return visible.sort((a, b) => {
    if (f.sort === "name" || f.sort === "starred") return byName(a, b);
    if (f.sort === "mostUsed") {
      const d = (f.usage[b.id]?.count || 0) - (f.usage[a.id]?.count || 0);
      return d || byName(a, b);
    }
    return new Date(b.modifiedTime || 0).getTime() - new Date(a.modifiedTime || 0).getTime() || byName(a, b);
  });
}

/* Chip counts: how many forms in each department (search-aware). */
export function departmentCounts(files: ApplicationFormFile[], search: string): Record<string, number> {
  const counts: Record<string, number> = { [ALL_DEPARTMENTS]: 0 };
  for (const file of files) {
    if (!formMatchesSearch(file, search)) continue;
    counts[ALL_DEPARTMENTS]++;
    const dept = departmentForForm(file);
    counts[dept] = (counts[dept] || 0) + 1;
  }
  return counts;
}

export function recentlyUsedForms(files: ApplicationFormFile[], usage: FormUsage, limit = 6): ApplicationFormFile[] {
  return files
    .filter((f) => (usage[f.id]?.lastUsedAt || 0) > 0)
    .sort((a, b) => (usage[b.id]?.lastUsedAt || 0) - (usage[a.id]?.lastUsedAt || 0))
    .slice(0, limit);
}

export function favouriteForms(files: ApplicationFormFile[], starredIds: string[]): ApplicationFormFile[] {
  const starred = new Set(starredIds);
  return files.filter((f) => starred.has(f.id)).sort((a, b) => a.name.localeCompare(b.name));
}

/* URL shapes preserved exactly from the previous page. */
export const formPreviewUrl = (f: ApplicationFormFile) =>
  f.id.startsWith("local-preview-") ? f.webViewLink : `https://drive.google.com/file/d/${f.id}/preview`;
export const formDownloadUrl = (f: ApplicationFormFile) =>
  `https://drive.google.com/uc?export=download&id=${f.id}`;
export const formPrintUrl = (f: ApplicationFormFile) =>
  `/api/google-drive/print?fileId=${encodeURIComponent(f.id)}`;
