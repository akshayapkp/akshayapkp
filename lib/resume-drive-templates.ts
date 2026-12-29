import "server-only";
import { getDriveAccessToken } from "@/lib/print-station-drive";

/* Google Drive resume templates.
 *
 * Staff keep editable templates (Google Docs or DOCX) in a Drive folder
 * named "Resume Templates" (or RESUME_TEMPLATES_FOLDER_ID). A template
 * uses placeholders like {{name}} / {{skills}}; filling a template copies
 * it in Drive (DOCX copies are converted to Google Docs), replaces every
 * placeholder with the current CV data via the Docs API, and exports a
 * PDF. The copy stays in Drive as an editable Google Doc.
 *
 * Flat PDF templates cannot be auto-filled (no editable fields), so they
 * are listed with editable:false and the UI explains why.
 *
 * Reuses the Print Station Drive connection (same Google account, full
 * drive scope already granted) — no second OAuth setup.
 */

export const TEMPLATE_FOLDER_NAME = "Resume Templates";

export const GOOGLE_DOC_MIME = "application/vnd.google-apps.document";
export const DOCX_MIME =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
export const PDF_MIME = "application/pdf";
const FOLDER_MIME = "application/vnd.google-apps.folder";

export type DriveTemplate = {
  id: string;
  name: string;
  mimeType: string;
  kind: "google-doc" | "docx" | "pdf" | "other";
  editable: boolean;
  thumbnailLink: string | null;
  modifiedTime: string | null;
};

export function classifyTemplate(mimeType: string): DriveTemplate["kind"] {
  if (mimeType === GOOGLE_DOC_MIME) return "google-doc";
  if (mimeType === DOCX_MIME) return "docx";
  if (mimeType === PDF_MIME) return "pdf";
  return "other";
}

type AnyRecord = Record<string, unknown>;

function str(value: unknown, max = 2000): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function items(value: unknown): AnyRecord[] {
  if (Array.isArray(value)) return value as AnyRecord[];
  const wrapped = value as AnyRecord | null;
  if (wrapped && Array.isArray(wrapped.items)) return wrapped.items as AnyRecord[];
  return [];
}

function listText(value: unknown): string {
  const raw = items(value);
  if (raw.length) {
    return raw
      .map((item) =>
        typeof item === "string" ? item : str(item.name ?? item.title),
      )
      .filter(Boolean)
      .join(", ");
  }
  if (Array.isArray(value))
    return value.map((v) => str(v)).filter(Boolean).join(", ");
  return str(value);
}

function formatDob(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : iso;
}

function formatMonth(iso: string): string {
  const match = /^(\d{4})-(\d{2})/.exec(iso);
  if (!match) return iso;
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${months[Number(match[2]) - 1]} ${match[1]}`;
}

/** Placeholder -> value map from the Resume Builder collectResumeData()
 *  payload shape. Missing fields become "" so placeholders never leak
 *  into the finished CV. */
export function buildPlaceholderValues(data: AnyRecord): Record<string, string> {
  const personal = (data.personal ?? {}) as AnyRecord;
  const gulf = (data.gulf ?? {}) as AnyRecord;
  const declaration = (data.declaration ?? {}) as AnyRecord;
  const contacts = items(data.contacts);
  const phone = contacts.map((c) => str(c.number)).filter(Boolean).join(", ");

  const education = items(data.education)
    .map((e) =>
      [
        str(e.degree),
        [str(e.school), str(e.grade)].filter(Boolean).join(" · "),
        str(e.date),
      ]
        .filter(Boolean)
        .join(" — "),
    )
    .filter(Boolean)
    .join("\n");

  const experience = items(data.experience)
    .map((e) => {
      const dates =
        str(e.date) ||
        [formatMonth(str(e.start)), e.current ? "Present" : formatMonth(str(e.end))]
          .filter(Boolean)
          .join(" - ");
      return [
        [str(e.title), str(e.company)].filter(Boolean).join(", "),
        dates,
        str(e.desc),
      ]
        .filter(Boolean)
        .join("\n");
    })
    .filter(Boolean)
    .join("\n\n");

  const projects = items(data.projects)
    .map((p) => [str(p.name), str(p.tech), str(p.desc)].filter(Boolean).join(" — "))
    .filter(Boolean)
    .join("\n");

  const certifications = items(data.certifications)
    .map((c) => [str(c.name), str(c.issuer)].filter(Boolean).join(" — "))
    .filter(Boolean)
    .join("\n");

  const achievements = items(data.achievements)
    .map((a) => [str(a.title), str(a.year), str(a.desc)].filter(Boolean).join(" — "))
    .filter(Boolean)
    .join("\n");

  const references = items(data.references)
    .map((r) =>
      [str(r.name), str(r.desig), str(r.comp), str(r.mob), str(r.email)]
        .filter(Boolean)
        .join(", "),
    )
    .filter(Boolean)
    .join("\n");

  const summaryRaw = data.summary as AnyRecord | string | undefined;

  return {
    name: str(personal.name, 160),
    job_title: str(personal.title, 160),
    title: str(personal.title, 160),
    phone,
    email: str(personal.email, 200),
    address: str(personal.address, 300),
    gender: str(personal.gender, 60),
    marital_status: str(personal.marital, 60),
    nationality: str(personal.nationality, 80),
    dob: formatDob(str(personal.dob, 20)),
    linkedin: str(personal.linkedin, 200),
    passport: str(gulf.passport, 60),
    passport_expiry: formatMonth(str(gulf.passportExpiry, 20)),
    visa_status: str(gulf.visaStatus, 80),
    driving_licence: str(gulf.drivingLicence, 80),
    summary: typeof summaryRaw === "string" ? str(summaryRaw) : str(summaryRaw?.text),
    skills: listText(data.skills),
    languages: listText(data.languages),
    hobbies: listText(data.hobbies),
    strengths: listText(data.strengths),
    education,
    experience,
    projects,
    certifications,
    achievements,
    references,
    declaration: str(declaration.text),
    place: str(declaration.place, 120),
    date: formatDob(str(declaration.date, 20)),
  };
}

export const PLACEHOLDER_KEYS = Object.keys(buildPlaceholderValues({}));

/** Replace {{key}} placeholders in plain text (demo/tests; the live path
 *  uses the Docs API replaceAllText with the same map). Unknown
 *  placeholders are left untouched so staff can spot typos. */
export function replacePlaceholders(
  text: string,
  values: Record<string, string>,
): string {
  return text.replace(/\{\{\s*([a-z_]+)\s*\}\}/gi, (whole, key: string) => {
    const normalized = key.toLowerCase();
    return normalized in values ? values[normalized] : whole;
  });
}

async function driveFetch(
  accessToken: string,
  url: string,
  init: RequestInit = {},
): Promise<Response> {
  return fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(init.headers ?? {}),
    },
    cache: "no-store",
  });
}

async function driveJson<T>(
  accessToken: string,
  url: string,
  init: RequestInit = {},
): Promise<T> {
  const response = await driveFetch(accessToken, url, init);
  const payload = (await response.json().catch(() => ({}))) as AnyRecord;
  if (!response.ok) {
    const message =
      (payload.error as AnyRecord | undefined)?.message ||
      `Google Drive request failed (${response.status}).`;
    throw new Error(String(message));
  }
  return payload as T;
}

/** Folder holding templates: RESUME_TEMPLATES_FOLDER_ID env wins,
 *  otherwise find a folder named "Resume Templates" in the connected
 *  Drive. Returns null when neither exists (UI shows setup steps). */
export async function findTemplateFolder(
  accessToken: string,
): Promise<{ id: string; name: string } | null> {
  const configured = process.env.RESUME_TEMPLATES_FOLDER_ID?.trim();
  if (configured) {
    const folder = await driveJson<AnyRecord>(
      accessToken,
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(configured)}?fields=id,name,mimeType,trashed`,
    );
    if (folder.trashed || folder.mimeType !== FOLDER_MIME) return null;
    return { id: String(folder.id), name: String(folder.name) };
  }
  const q = encodeURIComponent(
    `name='${TEMPLATE_FOLDER_NAME}' and mimeType='${FOLDER_MIME}' and trashed=false`,
  );
  const result = await driveJson<{ files?: AnyRecord[] }>(
    accessToken,
    `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)&pageSize=10&orderBy=createdTime`,
  );
  const first = result.files?.[0];
  return first ? { id: String(first.id), name: String(first.name) } : null;
}

export async function listDriveTemplates(): Promise<{
  folder: { id: string; name: string } | null;
  templates: DriveTemplate[];
}> {
  const { accessToken } = await getDriveAccessToken();
  const folder = await findTemplateFolder(accessToken);
  if (!folder) return { folder: null, templates: [] };
  const q = encodeURIComponent(`'${folder.id}' in parents and trashed=false`);
  const result = await driveJson<{ files?: AnyRecord[] }>(
    accessToken,
    `https://www.googleapis.com/drive/v3/files?q=${q}` +
      `&fields=files(id,name,mimeType,thumbnailLink,modifiedTime)&pageSize=100&orderBy=name`,
  );
  const templates = (result.files ?? [])
    .filter((file) => file.mimeType !== FOLDER_MIME)
    .map((file) => {
      const kind = classifyTemplate(String(file.mimeType));
      return {
        id: String(file.id),
        name: String(file.name),
        mimeType: String(file.mimeType),
        kind,
        editable: kind === "google-doc" || kind === "docx",
        thumbnailLink: file.thumbnailLink ? String(file.thumbnailLink) : null,
        modifiedTime: file.modifiedTime ? String(file.modifiedTime) : null,
      } satisfies DriveTemplate;
    });
  return { folder, templates };
}

export type FilledTemplate = {
  docId: string;
  docUrl: string;
  pdfBase64: string;
  filename: string;
};

/** Copy the template in Drive (DOCX -> Google Doc), replace placeholders,
 *  export PDF. The filled copy stays in the templates folder's parent
 *  account as an editable Doc named "<Candidate> Resume". */
export async function fillDriveTemplate(input: {
  templateId: string;
  data: AnyRecord;
}): Promise<FilledTemplate> {
  const { accessToken } = await getDriveAccessToken();
  const folder = await findTemplateFolder(accessToken);
  if (!folder) throw new Error("Resume Templates folder not found in Google Drive.");

  // Only files inside the templates folder may be filled — never an
  // arbitrary Drive file id from the client.
  const meta = await driveJson<AnyRecord>(
    accessToken,
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(input.templateId)}?fields=id,name,mimeType,parents,trashed`,
  );
  const parents = Array.isArray(meta.parents) ? meta.parents.map(String) : [];
  if (meta.trashed || !parents.includes(folder.id)) {
    throw new Error("That template is not in the Resume Templates folder.");
  }
  const kind = classifyTemplate(String(meta.mimeType));
  if (kind === "pdf") {
    throw new Error(
      "PDF templates cannot be auto-filled. Use a Google Docs or Word (.docx) template with {{placeholders}}.",
    );
  }
  if (kind !== "google-doc" && kind !== "docx") {
    throw new Error("Only Google Docs and Word (.docx) templates can be filled.");
  }

  const values = buildPlaceholderValues(input.data);
  const candidate = values.name || "Candidate";
  const copyName = `${candidate} Resume`;

  const copy = await driveJson<AnyRecord>(
    accessToken,
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(input.templateId)}/copy?fields=id,name,webViewLink`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: copyName,
        // Converting on copy makes DOCX templates editable + fillable.
        mimeType: GOOGLE_DOC_MIME,
      }),
    },
  );
  const docId = String(copy.id);

  const requests = Object.entries(values).map(([key, value]) => ({
    replaceAllText: {
      containsText: { text: `{{${key}}}`, matchCase: false },
      replaceText: value,
    },
  }));
  await driveJson(
    accessToken,
    `https://docs.googleapis.com/v1/documents/${encodeURIComponent(docId)}:batchUpdate`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ requests }),
    },
  );

  const pdfResponse = await driveFetch(
    accessToken,
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(docId)}/export?mimeType=${encodeURIComponent(PDF_MIME)}`,
  );
  if (!pdfResponse.ok) {
    throw new Error(`PDF export failed (${pdfResponse.status}).`);
  }
  const pdfBase64 = Buffer.from(await pdfResponse.arrayBuffer()).toString("base64");
  const safeName = candidate.replace(/[^\p{L}\p{N}]+/gu, "_").replace(/^_+|_+$/g, "");

  return {
    docId,
    docUrl:
      (copy.webViewLink ? String(copy.webViewLink) : "") ||
      `https://docs.google.com/document/d/${docId}/edit`,
    pdfBase64,
    filename: `${safeName || "Candidate"}_Resume.pdf`,
  };
}
