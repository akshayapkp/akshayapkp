import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { PDFDocument } from "pdf-lib";
import { getDriveAccessToken } from "@/lib/print-station-drive";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type DocumentOption = {
  fileName?: string;
  cardSide?: "front" | "back" | null;
  pages?: number[];
  colour?: "bw" | "colour";
  sides?: "single" | "double";
  copies?: number;
  rotate?: number;
  filter?: string;
};

const DEFAULT_SERVICES = [
  { id: "a4", name: "A4", price: 0.8, unit: "page", group: "PRINT DOCUMENTS" },
  { id: "a3", name: "A3", price: 3, unit: "page", group: "PRINT DOCUMENTS" },
  { id: "legal", name: "Legal", price: 2, unit: "page", group: "PRINT DOCUMENTS" },
  { id: "pvc", name: "PVC ID Card", price: 50, unit: "card", group: "PHOTOS & ID" },
  { id: "laminated", name: "Laminated ID Card", price: 30, unit: "card", group: "PHOTOS & ID" },
  { id: "mini", name: "Mini Print / Collage", price: 15, unit: "sheet", group: "PHOTOS & ID" },
  { id: "idcopy", name: "ID Card Copy", price: 5, unit: "sheet", group: "PHOTOS & ID" },
  { id: "passport", name: "Passport Photo", price: 50, unit: "set", group: "PHOTOS & ID" },
  { id: "binding", name: "Thermal Binding", price: 60, unit: "book", group: "BINDING" },
];

function parseOptions(values: FormDataEntryValue[]): DocumentOption[] {
  return values.map((value) => {
    try {
      const parsed = JSON.parse(String(value));
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      throw new Error("Invalid document settings. Please review the files and try again.");
    }
  });
}

function safeCopies(value: unknown) {
  const copies = Number(value);
  return Number.isFinite(copies) ? Math.max(1, Math.min(100, Math.floor(copies))) : 1;
}

function selectedPages(value: unknown, pageCount: number) {
  if (!Array.isArray(value)) return Array.from({ length: pageCount }, (_, i) => i + 1);
  const pages = [...new Set(value.map(Number).filter((n) => Number.isInteger(n) && n >= 1 && n <= pageCount))].sort((a, b) => a - b);
  return pages;
}

async function prepareFile(file: File, option: DocumentOption) {
  const originalBytes = new Uint8Array(await file.arrayBuffer());
  if (file.type !== "application/pdf") {
    return {
      bytes: originalBytes,
      mimeType: file.type || "application/octet-stream",
      fileName: file.name,
      selectedPages: [1],
      pageCount: 1,
      isPrintReadyPdf: false,
    };
  }

  const source = await PDFDocument.load(originalBytes);
  const pageCount = source.getPageCount();
  const pages = selectedPages(option.pages, pageCount);
  if (!pages.length) throw new Error(`Select at least one valid page from ${file.name}.`);
  const output = await PDFDocument.create();
  const copied = await output.copyPages(source, pages.map((page) => page - 1));
  copied.forEach((page) => output.addPage(page));
  const bytes = await output.save();
  const outputBytes = new Uint8Array(bytes.byteLength);
  outputBytes.set(bytes);
  const baseName = file.name.replace(/\.pdf$/i, "");
  const suffix = pages.length === pageCount ? "" : "-selected-pages";
  return {
    bytes: outputBytes,
    mimeType: "application/pdf",
    fileName: `${baseName}${suffix}.pdf`,
    selectedPages: pages,
    pageCount,
    isPrintReadyPdf: true,
  };
}

async function deleteDriveFiles(accessToken: string, ids: string[]) {
  await Promise.allSettled(ids.map((id) => fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: "no-store",
  })));
}

export async function POST(req: Request) {
  let accessToken = "";
  const uploadedIds: string[] = [];
  try {
    const form = await req.formData();
    const files = form.getAll("files").filter((value): value is File => value instanceof File);
    const name = String(form.get("customerName") || "").trim().slice(0, 100);
    const mobile = String(form.get("mobile") || "").trim().slice(0, 20);
    const service = String(form.get("service") || "").trim();
    const payment = String(form.get("paymentMethod") || "counter");
    if (!files.length || !service) return NextResponse.json({ error: "Choose a service and upload at least one file." }, { status: 400 });
    if (files.length > 30) return NextResponse.json({ error: "A maximum of 30 files can be submitted in one order." }, { status: 400 });
    if (!["gpay", "cash", "hand", "counter", "online"].includes(payment)) return NextResponse.json({ error: "Choose a valid payment method." }, { status: 400 });
    if (files.some((file) => file.size > 50 * 1024 * 1024)) return NextResponse.json({ error: "Each file must be 50 MB or less." }, { status: 413 });
    const allowedTypes = [
      "application/pdf", "image/jpeg", "image/png", "image/webp",
      "application/msword", "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ];
    if (files.some((file) => !allowedTypes.includes(file.type))) return NextResponse.json({ error: "Only PDF, JPG, PNG, WEBP or Word documents are accepted." }, { status: 415 });

    const options = parseOptions(form.getAll("documentOptions"));
    if (options.length !== files.length) return NextResponse.json({ error: "File settings are incomplete. Please reselect your files." }, { status: 400 });

    const url = process.env.PRINT_STATION_SUPABASE_URL || process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;
    if (!url || !key) throw new Error("Server storage credentials are missing.");
    const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }).schema("public");
    const { data: settingsRow, error: settingsError } = await db.from("print_station_settings").select("settings").eq("id", "akshaya-pkp").maybeSingle();
    if (settingsError) throw settingsError;
    const settings = settingsRow?.settings || {};
    const services = Array.isArray(settings.pricing?.services) && settings.pricing.services.length ? settings.pricing.services : DEFAULT_SERVICES;
    const selected = services.find((item: any) => item.id === service);
    if (!selected) return NextResponse.json({ error: "Selected service is no longer available. Refresh and try again." }, { status: 400 });

    const isIdCard = ["pvc", "laminated", "idcopy"].includes(service);
    const copies = options.map((option) => safeCopies(option.copies));
    if (isIdCard) {
      const frontCopies = options.reduce((sum, option, i) => sum + (option.cardSide === "front" ? copies[i] : 0), 0);
      const backCopies = options.reduce((sum, option, i) => sum + (option.cardSide === "back" ? copies[i] : 0), 0);
      if (!frontCopies || frontCopies !== backCopies) {
        return NextResponse.json({ error: "Upload matching Front and Back images with the same number of copies." }, { status: 400 });
      }
    }
    if (service === "passport" && !files.some((file) => file.type.startsWith("image/"))) {
      return NextResponse.json({ error: "Upload a passport photo image to create the photo sheet." }, { status: 400 });
    }
    if (service === "mini" && !files.some((file) => file.type.startsWith("image/"))) {
      return NextResponse.json({ error: "Mini Print requires at least one photo." }, { status: 400 });
    }

    const rate = Math.max(0, Number(selected.price) || 0);
    const passportPack = String(form.get("passportPack") || "8");
    const passportMultiplier: Record<string, number> = { "8": 1, "16": 1.6, "32": 2.4 };
    const sheetLayout = (() => { try { return JSON.parse(String(form.get("sheetLayout") || "{}")); } catch { return {}; } })();
    const photoSize = String(sheetLayout.photoSize || "1/6");
    const perSheet = Math.max(1, Math.min(12, Number(photoSize.split("/")[1]) || 6));
    const totalPhotoCopies = options.reduce((sum, option, i) => sum + (files[i].type.startsWith("image/") ? copies[i] : 0), 0);

    let totalAmount = 0;
    const perFileAmounts = files.map((file, i) => {
      const option = options[i];
      if (isIdCard) return option.cardSide === "front" ? rate * copies[i] : 0;
      if (service === "passport") return i === files.findIndex((candidate) => candidate.type.startsWith("image/")) ? rate * (passportMultiplier[passportPack] || 1) : 0;
      if (service === "mini") {
        if (!file.type.startsWith("image/")) return 0;
        return 0;
      }
      if (String(selected.unit || "page") === "book") return rate * copies[i];
      const pages = Array.isArray(option.pages) ? option.pages.length : 1;
      return rate * pages * copies[i];
    });
    if (service === "mini") totalAmount = Math.ceil(totalPhotoCopies / perSheet) * rate;
    else totalAmount = perFileAmounts.reduce((sum, amount) => sum + amount, 0);
    if (service === "mini" && perFileAmounts.length) {
      let remaining = totalAmount;
      for (let i = 0; i < files.length; i++) {
        if (!files[i].type.startsWith("image/")) continue;
        const previousPhotos = options.slice(0, i).reduce((sum, option, j) => sum + (files[j].type.startsWith("image/") ? copies[j] : 0), 0);
        const currentPhotos = previousPhotos + copies[i];
        const previousSheets = Math.ceil(previousPhotos / perSheet);
        const currentSheets = Math.ceil(currentPhotos / perSheet);
        perFileAmounts[i] = Math.max(0, currentSheets - previousSheets) * rate;
        remaining -= perFileAmounts[i];
      }
      if (remaining > 0) {
        const firstPhoto = files.findIndex((file) => file.type.startsWith("image/"));
        if (firstPhoto >= 0) perFileAmounts[firstPhoto] += remaining;
      }
    }

    const { accessToken: token, connection } = await getDriveAccessToken();
    accessToken = token;
    if (!connection.drive_folder_id) throw new Error("The connected Google Drive folder is missing.");
    const orderId = crypto.randomUUID();
    const createdAt = new Date().toISOString();
    const rows = [];
    const results = [];

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const option = options[i];
      const prepared = await prepareFile(file, option);
      const metadata = {
        name: prepared.fileName,
        parents: [connection.drive_folder_id],
        description: `Akshaya PKP Print Station order ${orderId} | ${name || "Walk-in customer"} | ${mobile} | ${selected.name} | ${payment}`,
      };
      const boundary = "----AkshayaUpload" + crypto.randomUUID().replace(/-/g, "");
      const head = new TextEncoder().encode(
        `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n--${boundary}\r\nContent-Type: ${prepared.mimeType}\r\n\r\n`,
      );
      const tail = new TextEncoder().encode(`\r\n--${boundary}--`);
      const body = new Uint8Array(head.length + prepared.bytes.length + tail.length);
      body.set(head);
      body.set(prepared.bytes, head.length);
      body.set(tail, head.length + prepared.bytes.length);

      const response = await fetch("https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink", {
        method: "POST",
        headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": `multipart/related; boundary=${boundary}` },
        body,
        cache: "no-store",
      });
      const uploaded = await response.json();
      if (!response.ok || !uploaded?.id) throw new Error(uploaded?.error?.message || `Google Drive upload failed for ${file.name}.`);
      uploadedIds.push(uploaded.id);

      const optionRecord = {
        ...option,
        pages: prepared.selectedPages,
        originalPageCount: prepared.pageCount,
        originalFileName: file.name,
        uploadedFileName: prepared.fileName,
        printReadyPdf: prepared.isPrintReadyPdf,
        service,
        idLayout: String(form.get("idLayout") || ""),
        idSize: String(form.get("idSize") || ""),
        passportPack,
        sheetLayout,
        note: String(form.get("note") || "").slice(0, 1000),
        paymentChoice: payment,
      };
      rows.push({
        customer_name: name || "Walk-in customer",
        customer_mobile: mobile || null,
        file_name: prepared.fileName,
        drive_file_id: uploaded.id,
        drive_file_url: uploaded.webViewLink || null,
        copies: copies[i],
        colour_mode: option.colour === "colour" ? "colour" : "bw",
        paper_size: String(selected.name || service),
        amount: perFileAmounts[i] || 0,
        status: "pending",
        created_at: createdAt,
        order_id: orderId,
        payment_method: payment,
        payment_status: "pending",
        document_options: optionRecord,
      });
      results.push({ id: uploaded.id, name: prepared.fileName, url: uploaded.webViewLink || null, amount: perFileAmounts[i] || 0 });
    }

    const { error: insertError } = await db.from("print_station_jobs").insert(rows);
    if (insertError) throw insertError;

    return NextResponse.json({
      success: true,
      orderId,
      files: results,
      amount: totalAmount,
      paymentMethod: payment,
      paymentStatus: "pending",
      message: "Order submitted and files sent to Google Drive.",
    });
  } catch (error) {
    if (accessToken && uploadedIds.length) await deleteDriveFiles(accessToken, uploadedIds);
    console.error("Print Station order submit:", error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "Order upload failed." }, { status: 500 });
  }
}
