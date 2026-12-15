import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getDriveAccessToken } from "@/lib/print-station-drive";
import { PDFDocument } from "pdf-lib";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

type UploadedFile = {
  id: string;
  name: string;
  originalName: string;
  mimeType: string;
  size: number;
  webViewLink?: string;
  options: {
    cardSide?: "front" | "back" | "both" | null;
    outputKind?: string;
    photoCount?: number;
    photoSize?: string;
    pages?: number[];
    colour?: "bw" | "colour";
    sides?: "single" | "double";
    copies?: number;
    rotate?: number;
    filter?: string;
  };
};

function copiesOf(value: unknown) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(1, Math.min(100, Math.floor(n))) : 1;
}

export async function POST(req: Request) {
  const uploadedIds: string[] = [];
  let accessToken = "";
  try {
    const body = await req.json();
    const orderId = String(body.orderId || "");
    const files = Array.isArray(body.files) ? body.files as UploadedFile[] : [];
    const name = String(body.customerName || "").trim().slice(0, 100) || "Walk-in customer";
    const mobile = String(body.mobile || "").trim().slice(0, 20);
    const service = String(body.service || "").trim();
    const payment = String(body.paymentMethod || "counter");
    if (!/^[0-9a-f-]{36}$/i.test(orderId) || !service || !files.length || files.length > 30) {
      return NextResponse.json({ error: "Order details are incomplete. Please try again." }, { status: 400 });
    }
    if (!["gpay", "cash"].includes(payment)) {
      return NextResponse.json({ error: "Choose a valid payment method." }, { status: 400 });
    }
    if (files.some((file) => !file.id || !file.name || !file.options || typeof file.options !== "object")) {
      return NextResponse.json({ error: "One or more uploaded files are missing their settings." }, { status: 400 });
    }

    const url = process.env.PRINT_STATION_SUPABASE_URL || process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;
    if (!url || !key) throw new Error("Server storage credentials are missing.");
    const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }).schema("public");
    const { data: settingsRow, error: settingsError } = await db.from("print_station_settings").select("settings").eq("id", "akshaya-pkp").maybeSingle();
    if (settingsError) throw settingsError;
    const settings = settingsRow?.settings || {};
    const fallback = [
      { id: "a4", name: "A4", price: 0.8, unit: "page" },
      { id: "passport", name: "Passport Size Photo", price: 50, unit: "set" },
      { id: "idcopy", name: "ID Card Copy", price: 5, unit: "sheet" },
      { id: "pvc", name: "PVC ID Card", price: 50, unit: "card" },
      { id: "mini", name: "Mini Print / Collage", price: 15, unit: "sheet" },
    ];
    const services = Array.isArray(settings.pricing?.services) && settings.pricing.services.length ? settings.pricing.services : fallback;
    const selected = services.find((item: any) => item.id === service);
    if (!selected) return NextResponse.json({ error: "Selected service is no longer available. Refresh and try again." }, { status: 400 });

    const { accessToken: token, connection } = await getDriveAccessToken();
    accessToken = token;
    if (!connection.drive_folder_id) throw new Error("The connected Google Drive folder is missing.");

    const verifiedFiles: Array<{ file: UploadedFile; drive: any; copies: number; pageCount: number }> = [];
    for (const file of files) {
      const response = await fetch("https://www.googleapis.com/drive/v3/files/" + encodeURIComponent(file.id) + "?fields=id,name,mimeType,size,parents,webViewLink,description", {
        headers: { Authorization: "Bearer " + accessToken }, cache: "no-store",
      });
      const drive = await response.json();
      if (!response.ok || drive.id !== file.id || !Array.isArray(drive.parents) || !drive.parents.includes(connection.drive_folder_id) || !String(drive.description || "").includes("Akshaya PKP Print Station order " + orderId)) {
        throw new Error("A submitted file could not be verified for this order in the connected Drive folder.");
      }
      uploadedIds.push(file.id);
      let pageCount = 1;
      if (drive.mimeType === "application/pdf") {
        const media = await fetch("https://www.googleapis.com/drive/v3/files/" + encodeURIComponent(file.id) + "?alt=media", {
          headers: { Authorization: "Bearer " + accessToken }, cache: "no-store",
        });
        if (!media.ok) throw new Error("Could not verify the page count for " + String(drive.name || file.name) + ".");
        const pdf = await PDFDocument.load(new Uint8Array(await media.arrayBuffer()));
        pageCount = pdf.getPageCount();
      }
      verifiedFiles.push({ file, drive, copies: copiesOf(file.options.copies), pageCount });
    }

    const isIdCard = ["pvc", "idcopy"].includes(service);
    const rate = Math.max(0, Number(selected.price) || 0);
    const pack = String(body.passportPack || "4");
    const packMultiplier: Record<string, number> = { "4": 0.5, "8": 1 };
    if (service === "pvc" && (verifiedFiles.length !== 1 || verifiedFiles[0].drive.mimeType !== "application/pdf" || verifiedFiles[0].pageCount !== 2 || verifiedFiles[0].file.options.outputKind !== "pvc-card-pdf")) {
      throw new Error("PVC ID Card needs a two-page ATM-size PDF with Front and Back sides.");
    }
    if (service === "idcopy" && (verifiedFiles.length !== 1 || verifiedFiles[0].drive.mimeType !== "application/pdf" || verifiedFiles[0].pageCount !== 1 || verifiedFiles[0].file.options.outputKind !== "id-card-pdf")) {
      throw new Error("ID Card Copy needs one print-ready A4 PDF containing both sides.");
    }
    if (service === "passport" && (verifiedFiles.length !== 1 || verifiedFiles[0].drive.mimeType !== "application/pdf" || verifiedFiles[0].file.options.outputKind !== "passport-sheet-pdf" || verifiedFiles[0].pageCount !== Math.ceil(Number(pack) / 8))) {
      throw new Error("Passport Photo needs a valid 4 × 6 inch print-ready photo sheet.");
    }
    if (service === "mini" && (verifiedFiles.length !== 1 || verifiedFiles[0].drive.mimeType !== "application/pdf" || verifiedFiles[0].file.options.outputKind !== "collage-sheet-pdf")) {
      throw new Error("Mini Print / Collage needs a print-ready A4 collage PDF.");
    }
    const layout = body.sheetLayout && typeof body.sheetLayout === "object" ? body.sheetLayout : {};
    const perFileAmounts = verifiedFiles.map(({ file, copies, pageCount }) => {
      if (isIdCard) return rate * copies;
      if (service === "passport") return rate * (packMultiplier[pack] || 1);
      if (service === "mini") return rate * pageCount;
      if (selected.unit === "book") return rate * copies;
      return rate * pageCount * copies;
    });
    const totalAmount = perFileAmounts.reduce((sum, amount) => sum + amount, 0);

    const createdAt = new Date().toISOString();
    const rows = verifiedFiles.map(({ file, drive, copies }, index) => ({
      customer_name: name,
      customer_mobile: mobile || null,
      file_name: drive.name || file.name,
      drive_file_id: drive.id,
      drive_file_url: drive.webViewLink || file.webViewLink || null,
      copies,
      colour_mode: file.options.colour === "colour" ? "colour" : "bw",
      paper_size: String(selected.name || service),
      amount: perFileAmounts[index] || 0,
      status: "pending",
      created_at: createdAt,
      order_id: orderId,
      payment_method: payment,
      payment_status: "pending",
      document_options: {
        ...file.options,
        originalPageSelection: file.options.pages || [1],
        outputPageCount: verifiedFiles[index].pageCount,
        originalFileName: file.originalName || file.name,
        uploadedFileName: drive.name || file.name,
        service,
        idLayout: String(body.idLayout || ""),
        idSize: String(body.idSize || ""),
        pvcOrientation: String(body.pvcOrientation || "sideways"),
        passportPack: pack,
        sheetLayout: layout,
        note: String(body.note || "").slice(0, 1000),
        paymentChoice: payment,
      },
    }));
    const { error: insertError } = await db.from("print_station_jobs").insert(rows);
    if (insertError) throw insertError;

    return NextResponse.json({ success: true, orderId, files: rows.map((row) => ({ id: row.drive_file_id, name: row.file_name, amount: row.amount })), amount: totalAmount, paymentStatus: "pending" });
  } catch (error) {
    if (accessToken && uploadedIds.length) {
      await Promise.allSettled(uploadedIds.map((id) => fetch("https://www.googleapis.com/drive/v3/files/" + encodeURIComponent(id), {
        method: "DELETE", headers: { Authorization: "Bearer " + accessToken }, cache: "no-store",
      })));
    }
    console.error("Print Station upload finalize:", error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not complete the order." }, { status: 500 });
  }
}
