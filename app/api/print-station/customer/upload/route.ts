import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import {
  getDriveAccessToken,
  getDriveDateFolder,
} from "@/lib/print-station-drive";
import {
  MAX_FILES_PER_ORDER,
  MAX_FILE_BYTES,
  MAX_TOTAL_BYTES,
  a4PageRate,
  idSheetRate,
  mimeMatchesKind,
  checkRateLimit,
  miniAmount,
  normalizePaymentSettings,
  passportAmount,
  paymentMethodAllowed,
  pvcAmount,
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
    const payment = String(form.get("paymentMethod") || "hand");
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
    if (!["gpay", "hand"].includes(payment))
      return NextResponse.json(
        { error: "Choose a valid payment method." },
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
    const paymentSettings = normalizePaymentSettings(s.payment);
    if (!paymentMethodAllowed(paymentSettings, payment))
      return NextResponse.json(
        {
          error:
            "ഈ payment രീതി ഇപ്പോൾ ലഭ്യമല്ല. മറ്റൊന്ന് തിരഞ്ഞെടുക്കൂ. (That payment method is not available.)",
        },
        { status: 400 },
      );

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

    const { accessToken, connection } = await getDriveAccessToken();
    // Customer files go into today's (IST) date folder inside the
    // connected Print Station Drive folder.
    const { folderId: dateFolderId, folderName: dateFolderName } =
      await getDriveDateFolder(accessToken, connection.drive_folder_id);
    const orderId = crypto.randomUUID();
    const createdAt = new Date().toISOString();
    const results: {
      id: string;
      name: string;
      url: string | null;
      amount: number;
    }[] = [];
    let total = 0;

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const opt = options[i] || {};
      const pages =
        Array.isArray(opt.pages) && opt.pages.length ? opt.pages : [1];
      const copies = Math.max(
        minimumCopies,
        Math.min(100, Number(opt.copies) || 1),
      );
      const colour = opt.colour === "bw" ? "bw" : "colour";

      let amount = 0;
      if (isIdCopy) {
        // Composed sheet carries the whole amount; a legacy back row is 0.
        amount =
          opt.cardSide === "back" && !opt.composedSheet
            ? 0
            : idSheetRate(pricing, colour) * copies;
      } else if (isPvc) {
        amount =
          opt.cardSide === "back"
            ? 0
            : pvcAmount(pricing, Number(opt.pvcQuantity) || 1);
      } else if (service === "passport") {
        amount = passportAmount(pricing, Number(opt.passportPack) || 4);
      } else if (service === "mini") {
        // Composed collage sheets: whole amount on the first sheet row.
        amount =
          i === 0
            ? miniAmount(
                pricing,
                Math.max(1, Math.min(200, Number(opt.sheets) || 1)),
                Math.max(1, Math.min(100, Number(opt.miniCopies) || 1)),
              )
            : 0;
      } else {
        // A4 (and any document service): pages × copies × colour rate.
        amount =
          service === "a4"
            ? a4PageRate(pricing, colour) * pages.length * copies
            : Number(selected.price || 0) * pages.length * copies;
      }
      amount = Math.round(amount * 100) / 100;

      const metadata = {
        name: file.name,
        parents: [dateFolderId],
        description:
          "Akshaya Pookiparamb Print Station order " +
          orderId +
          " | " +
          name +
          " | " +
          mobile +
          " | " +
          selected.name +
          " | " +
          payment +
          " | " +
          dateFolderName,
      };
      const boundary =
        "----AkshayaUpload" + crypto.randomUUID().replace(/-/g, "");
      const bytes = fileBytes[i];
      const head = new TextEncoder().encode(
        "--" +
          boundary +
          "\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n" +
          JSON.stringify(metadata) +
          "\r\n--" +
          boundary +
          "\r\nContent-Type: " +
          (file.type || "application/octet-stream") +
          "\r\n\r\n",
      );
      const tail = new TextEncoder().encode("\r\n--" + boundary + "--");
      const body = new Uint8Array(head.length + bytes.length + tail.length);
      body.set(head);
      body.set(bytes, head.length);
      body.set(tail, head.length + bytes.length);
      const response = await fetch(
        "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink",
        {
          method: "POST",
          headers: {
            Authorization: "Bearer " + accessToken,
            "Content-Type": "multipart/related; boundary=" + boundary,
          },
          body,
          cache: "no-store",
        },
      );
      const uploaded = await response.json();
      if (!response.ok)
        throw new Error(
          uploaded?.error?.message || "Google Drive upload failed.",
        );

      const row = {
        customer_name: name || "Walk-in customer",
        customer_mobile: mobile || null,
        file_name: file.name,
        drive_file_id: uploaded.id,
        drive_file_url: uploaded.webViewLink || null,
        copies,
        amount,
        status: "pending",
        paper_size: selected.name,
        created_at: createdAt,
        order_id: orderId,
        payment_method: payment,
        payment_status: "pending",
        document_options: { ...opt, serviceId: service, copies },
      };
      const { error: je } = await db.from("print_station_jobs").insert(row);
      if (je) throw je;
      total += amount;
      results.push({
        id: uploaded.id,
        name: file.name,
        url: uploaded.webViewLink || null,
        amount,
      });
    }

    return NextResponse.json({
      success: true,
      orderId,
      files: results,
      amount: Math.round(total * 100) / 100,
      paymentMethod: payment,
      paymentStatus: "pending",
      driveFolder: dateFolderName,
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
