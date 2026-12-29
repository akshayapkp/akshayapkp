/* Application Forms Library — Google Drive listing helpers.
 *
 * SECURITY (2026-12-30): the Drive API key and folder id used to be
 * hard-coded in client code (app/lib/googledrive.ts), so anyone could
 * read the key from the browser bundle. They now come ONLY from
 * server environment variables and are used ONLY in server routes:
 *   DRIVE_FORMS_API_KEY    (fallback: GOOGLE_DRIVE_API_KEY)
 *   DRIVE_FORMS_FOLDER_ID  (fallback: GOOGLE_DRIVE_APPLICATION_FORMS_FOLDER_ID)
 * This module is pure logic so it can be unit-tested with dummy values;
 * it must never contain a real key or folder id literal. */

export const DRIVE_FORMS_SETUP_MESSAGE =
  "Application Forms Drive setup is not complete on the server yet. " +
  "Admin: set DRIVE_FORMS_API_KEY and DRIVE_FORMS_FOLDER_ID in Vercel, then redeploy. " +
  "(Forms list setup server-ൽ complete ആയിട്ടില്ല — admin Vercel-ൽ set ചെയ്യണം.)";

export type DriveFormsConfig = { apiKey: string; folderId: string };

type EnvLike = Record<string, string | undefined>;

export function driveFormsConfig(env: EnvLike): DriveFormsConfig | null {
  const apiKey = (env.DRIVE_FORMS_API_KEY || env.GOOGLE_DRIVE_API_KEY || "").trim();
  const folderId = (
    env.DRIVE_FORMS_FOLDER_ID ||
    env.GOOGLE_DRIVE_APPLICATION_FORMS_FOLDER_ID ||
    ""
  ).trim();
  if (!apiKey || !folderId) return null;
  return { apiKey, folderId };
}

export function driveFormsApiKey(env: EnvLike): string {
  return (env.DRIVE_FORMS_API_KEY || env.GOOGLE_DRIVE_API_KEY || "").trim();
}

const FIELDS =
  "files(id,name,mimeType,size,modifiedTime,iconLink,webViewLink,webContentLink,thumbnailLink)";

/* Server-side only: the returned URL contains the API key and must
 * never be sent to the browser or logged. */
export function buildDriveFormsListUrl(config: DriveFormsConfig): string {
  const params = new URLSearchParams({
    q: `'${config.folderId}' in parents and trashed=false`,
    fields: FIELDS,
    pageSize: "1000",
    key: config.apiKey,
  });
  return `https://www.googleapis.com/drive/v3/files?${params.toString()}`;
}

export type DriveFormFile = {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  modifiedTime: string;
  iconLink?: string;
  webViewLink: string;
  webContentLink?: string;
  thumbnailLink?: string;
};

const str = (v: unknown): string => (typeof v === "string" ? v : "");

/* Keep only the metadata the Forms page needs — nothing else from the
 * Google response reaches the browser. */
export function sanitizeDriveFiles(raw: unknown): DriveFormFile[] {
  const files = (raw as { files?: unknown })?.files;
  if (!Array.isArray(files)) return [];
  const out: DriveFormFile[] = [];
  for (const item of files) {
    if (!item || typeof item !== "object") continue;
    const f = item as Record<string, unknown>;
    const id = str(f.id);
    const name = str(f.name);
    if (!id || !name) continue;
    const file: DriveFormFile = {
      id,
      name,
      mimeType: str(f.mimeType),
      modifiedTime: str(f.modifiedTime),
      webViewLink: str(f.webViewLink),
    };
    if (str(f.size)) file.size = str(f.size);
    if (str(f.iconLink)) file.iconLink = str(f.iconLink);
    if (str(f.webContentLink)) file.webContentLink = str(f.webContentLink);
    if (str(f.thumbnailLink)) file.thumbnailLink = str(f.thumbnailLink);
    out.push(file);
  }
  return out;
}
