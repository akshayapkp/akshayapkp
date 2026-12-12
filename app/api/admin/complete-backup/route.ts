import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import JSZip from "jszip";
import { createHash } from "node:crypto";
import { getResumeSession } from "@/lib/resume-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const TABLES = [
  "akshaya_shared_records",
  "customer_service_applications",
  "feature_permissions",
  "income_affidavit_settings",
  "income_affidavit_submissions",
  "receipt_ocr_history",
  "resume_builder_resumes",
  "smart_contacts",
  "staff",
  "staff_attendance",
  "staff_attendance_qr_tokens",
  "staff_attendance_settings",
  "tv_advertisements",
  "tv_display_settings",
  "tv_displays",
] as const;

// Credential-bearing columns are intentionally excluded from downloadable backups.
const SAFE_SELECT: Record<string, string> = {
  staff: "id,staff_id,name,email,phone,role,salary,upi_id,created_at",
  staff_attendance_settings: "id,office_latitude,office_longitude,radius_meters,opening_time,closing_time,qr_validity_seconds,updated_at",
  staff_attendance_qr_tokens: "id,expires_at,created_at,created_by",
  tv_displays: "id,display_name,is_active,last_seen_at,created_at,updated_at",
};

const ORDER_BY: Record<string, string> = {
  tv_display_settings: "display_id",
};

function dbClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Server-side Supabase backup is not configured.");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

export async function GET() {
  const session = await getResumeSession();
  if (!session || session.role.toLowerCase() !== "admin") {
    return NextResponse.json({ error: "Admin access required." }, { status: 403, headers: { "Cache-Control": "no-store" } });
  }

  try {
    const db = dbClient();
    const zip = new JSZip();
    const exportedAt = new Date().toISOString();
    const tableManifest: Record<string, number> = {};
    const checksums: Record<string, string> = {};

    for (const table of TABLES) {
      const rows: Record<string, unknown>[] = [];
      const columns = SAFE_SELECT[table] || "*";
      for (let from = 0; ; from += 500) {
        let query = db.from(table).select(columns);
        if (table === "akshaya_shared_records") {
          query = query.order("storage_key", { ascending: true }).order("record_id", { ascending: true });
        } else {
          query = query.order(ORDER_BY[table] || "id", { ascending: true });
        }
        const { data, error } = await query.range(from, from + 499);
        if (error) throw new Error(`Backup failed for ${table}: ${error.message}`);
        const page = (data ?? []) as unknown[];
        for (const item of page) {
          if (item !== null && typeof item === "object" && !Array.isArray(item)) {
            rows.push(item as Record<string, unknown>);
          }
        }
        if (page.length < 500) break;
        if (rows.length > 100000) throw new Error(`Backup safety limit reached for ${table}; use a database-native export for very large tables.`);
      }
      tableManifest[table] = rows.length;
      const tableJson = JSON.stringify(rows, null, 2);
      zip.file(`database/${table}.json`, tableJson);
      checksums[`database/${table}.json`] = createHash("sha256").update(tableJson, "utf8").digest("hex");
    }

    const storageManifest: Array<{ bucket: string; path: string; bytes: number }> = [];
    const { data: buckets, error: bucketError } = await db.storage.listBuckets();
    if (bucketError) throw bucketError;
    for (const bucket of buckets ?? []) {
      // List first-level objects. Nested folders are traversed recursively below.
      const walk = async (prefix: string): Promise<void> => {
        for (let offset = 0; ; offset += 1000) {
          const { data: entries, error } = await db.storage.from(bucket.name).list(prefix, { limit: 1000, offset });
          if (error) throw new Error(`Storage listing failed for ${bucket.name}/${prefix}: ${error.message}`);
          const page = entries ?? [];
          for (const entry of page) {
            const path = prefix ? `${prefix}/${entry.name}` : entry.name;
            if (entry.id === null) { await walk(path); continue; }
            const { data: file, error: downloadError } = await db.storage.from(bucket.name).download(path);
            if (downloadError) throw new Error(`Storage download failed for ${bucket.name}/${path}: ${downloadError.message}`);
            const bytes = await file.arrayBuffer();
            zip.file(`storage/${bucket.name}/${path}`, bytes);
            checksums[`storage/${bucket.name}/${path}`] = createHash("sha256").update(Buffer.from(bytes)).digest("hex");
            storageManifest.push({ bucket: bucket.name, path, bytes: bytes.byteLength });
          }
          if (page.length < 1000) break;
        }
      };
      await walk("");
    }

    zip.file("RESTORE-GUIDE.md", [
      "# Akshaya PKP Backup Restore Guide",
      "",
      "1. Keep this ZIP unchanged as the original backup.",
      "2. Create or choose a separate Supabase test project before attempting a restore.",
      "3. Recreate the required schema and migrations in that project first.",
      "4. Import each JSON file under database/ into its matching public table, respecting foreign keys and unique constraints.",
      "5. Upload each file under storage/<bucket>/ to the matching Supabase Storage bucket and path.",
      "6. Verify row counts against manifest.json and calculate SHA-256 hashes against the checksums map.",
      "7. Test login, customer records, service entry, billing, wallet balances, attendance, and TV display before considering the restore complete.",
      "",
      "This archive is a data export, not a one-click restore package. It excludes Supabase Auth users, database roles, environment variables, signing secrets, staff passwords, attendance QR token hashes, TV display token hashes, and external Google Drive files.",
      "Never restore directly over Production without a separate tested recovery plan."
    ].join("\n"));

    zip.file("manifest.json", JSON.stringify({
      product: "Akshaya PKP",
      formatVersion: 1,
      exportedAt,
      projectRef: process.env.NEXT_PUBLIC_SUPABASE_URL?.match(/^https:\/\/([^.]+)/)?.[1] || "unknown",
      tables: tableManifest,
      storageFiles: storageManifest,
      checksums,
      excluded: ["staff.password", "staff_attendance_settings.permanent_qr_token", "staff_attendance_settings.permanent_qr_token_hash", "staff_attendance_qr_tokens.token_hash", "tv_displays.token_hash", "environment variables and signing secrets"],
      notes: ["This archive contains public-schema data and Supabase Storage objects.", "It does not contain Supabase Auth users, database roles, secrets, environment variables, or external Google Drive files.", "Restore into a separate test project first; this archive is not a one-click restore package."]
    }, null, 2));

    const blob = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE", compressionOptions: { level: 5 } });
    return new Response(blob as unknown as BodyInit, {
      status: 200,
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="AkshayaPKP-Backup-${exportedAt.slice(0, 10)}.zip"`,
        "Content-Length": String(blob.byteLength),
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("Akshaya PKP backup failed:", error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "Backup could not be created." }, { status: 500 });
  }
}
