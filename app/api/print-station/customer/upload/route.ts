import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import {
  getDriveDateFolder,
  getDrivePoolUploadCandidates,
} from "@/lib/print-station-drive";
import { isDriveStorageError } from "@/lib/drive-storage-pool-core";
import {
  MAX_FILES_PER_ORDER,
  MAX_FILE_BYTES,
  MAX_TOTAL_BYTES,
  mimeMatchesKind,
  checkRateLimit,
  sanitizeDocumentOptions,
  sniffFileKind,
  validateCustomer,
} from "@/lib/print-station-core";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/* No location verification (removed at the centre's direction). Abuse
   control is the file caps below plus this generous per-IP limit —
   generous because centre customers can share one public IP. */
const uploadHits = new Map<string, number[]>();

const ACCEPTED_MIME = [
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
];

export async function POST(req: Request) {
  try {
    const form = await req.formData();
    const files = form
      .getAll("files")
      .filter((x): x is File => x instanceof File);
    const name = String(form.get("customerName") || "")
      .trim()
      .slice(0, 80);
    const mobile = String(form.get("mobile") || "")
      .trim()
      .slice(0, 20);
    const service = String(form.get("service") || "").trim();
    // No payment method anymore — counter collects. Any legacy
    // paymentMethod field from an old cached page is ignored.
    const clientIp =
      (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() ||
      req.headers.get("x-real-ip") ||
      "unknown";
    if (!checkRateLimit(uploadHits, clientIp, Date.now()))
      return NextResponse.json(
        {
          error:
            "കുറച്ച് സമയത്തിന് ശേഷം വീണ്ടും ശ്രമിക്കൂ, അല്ലെങ്കിൽ സെന്ററിൽ നേരിട്ട് പറയൂ. (Too many orders — please wait a little.)",
        },
        { status: 429 },
      );

    if (!files.length || !service)
      return NextResponse.json(
        { error: "Choose a service and upload at least one file." },
        { status: 400 },
      );
    const customerError = validateCustomer(name, mobile);
    if (customerError)
      return NextResponse.json({ error: customerError }, { status: 400 });
    if (files.length > MAX_FILES_PER_ORDER)
      return NextResponse.json(
        { error: `Maximum ${MAX_FILES_PER_ORDER} files per order.` },
        { status: 413 },
      );
    if (files.some((f) => f.size > MAX_FILE_BYTES))
      return NextResponse.json(
        { error: "Each file must be 50 MB or less." },
        { status: 413 },
      );
    if (files.reduce((sum, f) => sum + f.size, 0) > MAX_TOTAL_BYTES)
      return NextResponse.json(
        { error: "Total upload must be 100 MB or less." },
        { status: 413 },
      );
    if (files.some((f) => !ACCEPTED_MIME.includes(f.type)))
      return NextResponse.json(
        { error: "Only PDF, image or Word documents are accepted." },
        { status: 415 },
      );

    const url =
      process.env.PRINT_STATION_SUPABASE_URL ||
      process.env.SUPABASE_URL ||
      process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key =
      process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;
    if (!url || !key)
      throw new Error("Server storage credentials are missing.");
    const db = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    }).schema("public");

    const { data: sd, error: se } = await db
      .from("print_station_settings")
      .select("settings")
      .eq("id", "akshaya-pkp")
      .single();
    if (se) throw se;
    const s = sd.settings || {};
    const pricing = s.pricing || {};

    const services = Array.isArray(pricing.services) ? pricing.services : [];
    const selected = services.find((x: { id: string }) => x.id === service);
    if (!selected)
      return NextResponse.json(
        {
          error:
            "Selected service is no longer available. Refresh and try again.",
        },
        { status: 400 },
      );

    const rawOptions = form.getAll("documentOptions");
    if (rawOptions.some((x) => String(x).length > 4000))
      return NextResponse.json(
        { error: "Print options are too large." },
        { status: 413 },
      );
    const options = rawOptions.map((x) => {
      try {
        return sanitizeDocumentOptions(JSON.parse(String(x)));
      } catch {
        return {};
      }
    });

    const minimumCopies = Math.max(
      1,
      Math.floor(Number(pricing.minimumCopies) || 1),
    );
    const isIdCopy = service === "idcopy";
    const isPvc = service === "pvc" || service === "laminated";

    if (isIdCopy) {
      // One composed print-ready A4 sheet (front+back baked in), or the
      // legacy front/back pair. Back is optional.
      const composed = options.some((o) => o.composedSheet);
      const front = options.filter((o) => o.cardSide === "front").length;
      if (!front && !composed)
        return NextResponse.json(
          { error: "Upload the Front side of the ID card." },
          { status: 400 },
        );
    }
    if (isPvc) {
      // Front-only PVC is allowed; back is optional.
      const front = options.filter((o) => o.cardSide === "front").length;
      if (!front)
        return NextResponse.json(
          { error: "Upload the Front side of the ID card." },
          { status: 400 },
        );
    }

    // Magic-byte check before anything reaches Drive.
    const fileBytes: Uint8Array[] = [];
    for (const file of files) {
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (!mimeMatchesKind(file.type, sniffFileKind(bytes)))
        return NextResponse.json(
          {
            error: `File "${file.name.slice(0, 60)}" is not a valid PDF/image/Word file.`,
          },
          { status: 415 },
        );
      fileBytes.push(bytes);
    }

    /* Drive Storage Pool: whole job goes to ONE account chosen by
     * total size (most free space). Manual/single-account mode is
     * the active account, exactly as before. On a Google storage
     * error, retry the whole job once on the next pool account —
     * job rows are inserted only after every file uploaded, so a
     * retry never duplicates rows. */
    const totalBytes = files.reduce((sum, f) => sum + f.size, 0);
    const { candidates } = await getDrivePoolUploadCandidates(totalBytes);
    const orderId = crypto.randomUUID();
    const createdAt = new Date().toISOString();
    let lastError: Error | null = null;
    let done: { results: { id: string; name: string; url: string | null }[]; dateFolderName: string } | null = null;

    for (let attempt = 0; attempt < Math.min(candidates.length, 2) && !done; attempt++) {
      const { accessToken, connection } = candidates[attempt];
      try {
        const { folderId: dateFolderId, folderName: dateFolderName } =
          await getDriveDateFolder(accessToken, connection.drive_folder_id);
        const uploadedFiles: { id: string; name: string; url: string | null }[] = [];
        for (let i = 0; i < files.length; i++) {
          const file = files[i];
          const opt = options[i] || {};
          const metadata = {
            name: file.name,
            parents: [dateFolderId],
            description:
              "Akshaya Pookiparamb Print Station order " +
              orderId + " | " + name + " | " + mobile + " | " +
              selected.name + " | " + dateFolderName,
          };
          const boundary = "----AkshayaUpload" + crypto.randomUUID().replace(/-/g, "");
          const bytes = fileBytes[i];
          const head = new TextEncoder().encode(
            "--" + boundary + "\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n" +
            JSON.stringify(metadata) + "\r\n--" + boundary +
            "\r\nContent-Type: " + (file.type || "application/octet-stream") + "\r\n\r\n",
          );
          const tail = new TextEncoder().encode("\r\n--" + boundary + "--");
          const body = new Uint8Array(head.length + bytes.length + tail.length);
          body.set(head); body.set(bytes, head.length); body.set(tail, head.length + bytes.length);
          const response = await fetch(
            "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink",
            {
              method: "POST",
              headers: {
                Authorization: "Bearer " + accessToken,
                "Content-Type": "multipart/related; boundary=" + boundary,
              },
              body, cache: "no-store",
            },
          );
          const uploaded = await response.json().catch(() => ({}));
          if (!response.ok) {
            const message = uploaded?.error?.message || "Google Drive upload failed.";
            const err = new Error(message) as Error & { storageError?: boolean };
            err.storageError = isDriveStorageError(response.status, message);
            throw err;
          }
          uploadedFiles.push({ id: uploaded.id, name: file.name, url: uploaded.webViewLink || null });
          void opt;
        }
        // All files uploaded — now insert job rows.
        for (let i = 0; i < files.length; i++) {
          const file = files[i];
          const opt = options[i] || {};
          const copies = Math.max(minimumCopies, Math.min(100, Number(opt.copies) || 1));
          const row: Record<string, unknown> = {
            customer_name: name || "Walk-in customer",
            customer_mobile: mobile || null,
            file_name: file.name,
            drive_file_id: uploadedFiles[i].id,
            drive_file_url: uploadedFiles[i].url,
            drive_account_id: connection.id,
            copies,
            amount: 0,
            status: "pending",
            paper_size: selected.name,
            created_at: createdAt,
            order_id: orderId,
            payment_method: null,
            payment_status: null,
            document_options: { ...opt, serviceId: service, copies },
          };
          let { error: je } = await db.from("print_station_jobs").insert(row);
          if (je && /drive_account_id/.test(je.message || "")) {
            // Migration 20270101 not run yet — keep working without it.
            delete row.drive_account_id;
            ({ error: je } = await db.from("print_station_jobs").insert(row));
          }
          if (je) throw je;
        }
        done = { results: uploadedFiles, dateFolderName };
      } catch (e) {
        lastError = e instanceof Error ? e : new Error("Order upload failed.");
        const storageError = !!(e as { storageError?: boolean })?.storageError;
        if (!storageError || attempt >= Math.min(candidates.length, 2) - 1) throw lastError;
        // else: fall through to next pool account, once.
      }
    }
    if (!done) throw lastError || new Error("Order upload failed.");

    return NextResponse.json({
      success: true,
      orderId,
      files: done.results,
      driveFolder: done.dateFolderName,
      message: "Order submitted and files sent to Google Drive.",
    });
  } catch (e) {
    console.error("Print Station order submit:", e);
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Order upload failed." },
      { status: 500 },
    );
  }
}
