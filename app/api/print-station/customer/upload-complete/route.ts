import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getDriveAccessToken } from "@/lib/print-station-drive";
import { PDFDocument } from "pdf-lib";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type UploadedFile = {
  id: string;
  name: string;
  originalName: string;
  mimeType: string;
  size: number;
  webViewLink?: string;
  options: {
    cardSide?: "front" | "back" | null;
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
    if (!["gpay", "cash", "hand", "counter", "online"].includes(payment)) {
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
      { id: "a4", name: "A4", price: 0.8, unit: "page" }, { id: "a3", name: "A3", price: 3, unit: "page" },
      { id: "legal", name: "Legal", price: 2, unit: "page" }, { id: "pvc", name: "PVC ID Card", price: 50, unit: "card" },
      { id: "laminated", name: "Laminated ID Card", price: 30, unit: "card" }, { id: "mini", name: "Mini Print / Collage", price: 15, unit: "sheet" },
      { id: "idcopy", name: "ID Card Copy", price: 5, unit: "sheet" }, { id: "passport", name: "Passport Photo", price: 50, unit: "set" },
      { id: "binding", name: "Thermal Binding", price: 60, unit: "book" },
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
      let pageCount = 1;
      if (drive.mimeType === "application/pdf") {
        const media = await fetch("https://www.googleapis.com/drive/v3/files/" + encodeURIComponent(file.id) + "?alt=media", {
          headers: { Authorization: "Bearer " + accessToken }, cache: "no-store",
        });
        if (!media.ok) throw new Error("Could not verify the page count for " + String(drive.name || file.name) + ".");
        const pdf = await PDFDocument.load(new Uint8Array(await media.arrayBuffer()));
        pageCount = pdf.getPageCount();
      }
      uploadedIds.push(file.id);
      verifiedFiles.push({ file, drive, copies: copiesOf(file.options.copies), pageCount });
    }

    const isIdCard = ["pvc", "laminated", "idcopy"].includes(service);
    if (isIdCard) {
      const front = verifiedFiles.reduce((sum, item) => sum + (item.file.options.cardSide === "front" ? item.copies : 0), 0);
      const back = verifiedFiles.reduce((sum, item) => sum + (item.file.options.cardSide === "back" ? item.copies : 0), 0);
      if (!front || front !== back) throw new Error("Upload matching Front and Back images with the same number of copies.");
    }
    if (isIdCard && verifiedFiles.some((item) => !item.drive.mimeType.startsWith("image/"))) {
      throw new Error("ID card services require image files for both Front and Back.");
    }
    if (service === "passport" && (verifiedFiles.length !== 1 || !verifiedFiles[0].drive.mimeType.startsWith("image/"))) {
      throw new Error("Passport Photo requires exactly one image.");
    }
    if (service === "mini" && verifiedFiles.some((item) => !item.drive.mimeType.startsWith("image/"))) {
      throw new Error("Mini Print / Collage accepts image files only.");
    }

    const rate = Math.max(0, Number(selected.price) || 0);
    const pack = String(body.passportPack || "8");
    const packMultiplier: Record<string, number> = { "8": 1, "16": 1.6, "32": 2.4 };
    const layout = body.sheetLayout && typeof body.sheetLayout === "object" ? body.sheetLayout : {};
    const perSheet = Math.max(1, Math.min(12, Number(String(layout.photoSize || "1/6").split("/")[1]) || 6));
    const photoCopies = verifiedFiles.reduce((sum, item) => sum + (item.drive.mimeType.startsWith("image/") ? item.copies : 0), 0);
    const perFileAmounts = verifiedFiles.map(({ file, drive, copies, pageCount }) => {
      if (isIdCard) return file.options.cardSide === "front" ? rate * copies : 0;
      if (service === "passport") return drive.mimeType.startsWith("image/") ? rate * (packMultiplier[pack] || 1) : 0;
      if (service === "mini" || selected.unit === "sheet") return 0;
      if (selected.unit === "book") return rate * copies;
      return rate * pageCount * copies;
    });
    let totalAmount = 0;
    if (service === "mini") {
      totalAmount = Math.ceil(photoCopies / perSheet) * rate;
      let prior = 0;
      verifiedFiles.forEach(({ copies, drive }, index) => {
        if (!drive.mimeType.startsWith("image/")) return;
        const next = prior + copies;
        perFileAmounts[index] = (Math.ceil(next / perSheet) - Math.ceil(prior / perSheet)) * rate;
        prior = next;
      });
    } else totalAmount = perFileAmounts.reduce((sum, amount) => sum + amount, 0);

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
