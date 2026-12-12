import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getResumeSession } from "@/lib/resume-auth";
import { decryptGoogleToken, googleOAuthConfig } from "@/lib/google-drive";
export const runtime = "nodejs";
export const maxDuration = 60;
export async function POST(request: NextRequest) {
  const session = await getResumeSession();
  if (!session || session.role.toLowerCase() !== "admin") return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  try {
    const folderId = process.env.GOOGLE_DRIVE_BACKUP_FOLDER_ID?.trim();
    if (!folderId) throw new Error("GOOGLE_DRIVE_BACKUP_FOLDER_ID is missing in Vercel Preview settings.");
    const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
    const { data: connection, error } = await db.from("google_drive_backup_connection").select("*").eq("id", true).maybeSingle();
    if (error || !connection) throw new Error("ആദ്യം Google Drive connect ചെയ്യുക.");
    const config = googleOAuthConfig();
    const tokenResponse = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ client_id: config.clientId, client_secret: config.clientSecret, refresh_token: decryptGoogleToken(connection.refresh_token_encrypted), grant_type: "refresh_token" }) });
    const token = await tokenResponse.json();
    if (!tokenResponse.ok || !token.access_token) throw new Error("Google access token refresh പരാജയപ്പെട്ടു. Drive വീണ്ടും connect ചെയ്യുക.");
    const origin = new URL(request.url).origin;
    const backupResponse = await fetch(new URL("/api/admin/complete-backup", origin), { headers: { cookie: request.headers.get("cookie") || "" }, cache: "no-store" });
    if (!backupResponse.ok) throw new Error("Full Data ZIP സൃഷ്ടിക്കാൻ കഴിഞ്ഞില്ല.");
    const zip = await backupResponse.arrayBuffer();
    const metadata = { name: `AkshayaPKP-Full-Backup-${new Date().toISOString().slice(0,10)}.zip`, mimeType: "application/zip", parents: [folderId] };
    const boundary = "akp_" + crypto.randomUUID();
    const prefix = new TextEncoder().encode(`--${boundary}\\r\\nContent-Type: application/json; charset=UTF-8\\r\\n\\r\\n${JSON.stringify(metadata)}\\r\\n--${boundary}\\r\\nContent-Type: application/zip\\r\\n\\r\\n`);
    const suffix = new TextEncoder().encode(`\\r\\n--${boundary}--`);
    const body = new Uint8Array(prefix.length + zip.byteLength + suffix.length);
    body.set(prefix); body.set(new Uint8Array(zip), prefix.length); body.set(suffix, prefix.length + zip.byteLength);
    const upload = await fetch("https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,createdTime,parents", { method: "POST", headers: { Authorization: `Bearer ${token.access_token}`, "Content-Type": `multipart/related; boundary=${boundary}` }, body });
    const result = await upload.json();
    if (!upload.ok) throw new Error(result.error?.message || "Google Drive upload failed.");
    const { error: updateError } = await db.from("google_drive_backup_connection").update({ last_backup_at: new Date().toISOString(), last_backup_file_id: result.id, updated_at: new Date().toISOString() }).eq("id", true);
    if (updateError) console.error("Could not update Google Drive backup status", updateError);
    return NextResponse.json({ success: true, fileName: result.name, fileId: result.id, folderId });
  } catch (error) {
    console.error("Google Drive backup failed", error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "Google Drive backup failed." }, { status: 500 });
  }
}
