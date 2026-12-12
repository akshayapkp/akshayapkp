import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getResumeSession } from "@/lib/resume-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function database() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Application database is not configured.");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}


async function requireAdmin() {
  const session = await getResumeSession();
  if (!session) return { response: NextResponse.json({ error: "Please sign in again." }, { status: 401 }) };
  if (String(session.role).toLowerCase() !== "admin") return { response: NextResponse.json({ error: "Admin access required." }, { status: 403 }) };
  return { session };
}

export async function GET(request: Request) {
  const number = new URL(request.url).searchParams.get("number");
  return number ? lookupApplication(request) : listApplications();
}

async function listApplications() {
  const auth = await requireAdmin();
  if ("response" in auth) return auth.response;
  try {
    const db = database();
    const { data, error } = await db.from("customer_service_applications")
      .select("application_number,service,audience,customer,document_names,submitted_at,status,note,updated_at")
      .order("submitted_at", { ascending: false });
    if (error) throw error;
    return NextResponse.json({ applications: (data || []).map(row => ({
      applicationNumber: row.application_number,
      service: row.service,
      audience: row.audience,
      customer: row.customer,
      documentNames: row.document_names || [],
      submittedAt: row.submitted_at,
      status: row.status,
      note: row.note || "",
      updatedAt: row.updated_at,
    })) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[customer-applications] Admin list failed:", error);
    return NextResponse.json({ error: "Customer applications could not be loaded.", diagnostic: error instanceof Error ? error.message : "Unknown database error" }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  const auth = await requireAdmin();
  if ("response" in auth) return auth.response;
  try {
    const body = await request.json();
    const number = String(body?.applicationNumber || "").replace(/\D/g, "").slice(0, 4);
    if (number.length !== 4) return NextResponse.json({ error: "Invalid application number." }, { status: 400 });
    const { data, error } = await database().from("customer_service_applications")
      .update({ status: String(body?.status || "Submitted").slice(0, 80), note: String(body?.note || "").slice(0, 1000), updated_at: new Date().toISOString() })
      .eq("application_number", number)
      .select("application_number")
      .maybeSingle();
    if (error) throw error;
    if (!data) return NextResponse.json({ error: "Application not found." }, { status: 404 });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[customer-applications] Admin update failed:", error);
    return NextResponse.json({ error: "Application update failed.", diagnostic: error instanceof Error ? error.message : "Unknown database error" }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  const auth = await requireAdmin();
  if ("response" in auth) return auth.response;
  try {
    const number = new URL(request.url).searchParams.get("number")?.replace(/\D/g, "").slice(0, 4) || "";
    if (number.length !== 4) return NextResponse.json({ error: "Invalid application number." }, { status: 400 });
    const { data, error } = await database().from("customer_service_applications")
      .delete().eq("application_number", number).select("application_number").maybeSingle();
    if (error) throw error;
    if (!data) return NextResponse.json({ error: "Application not found." }, { status: 404 });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[customer-applications] Admin delete failed:", error);
    return NextResponse.json({ error: "Application delete failed.", diagnostic: error instanceof Error ? error.message : "Unknown database error" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const service = String(body?.service || "").trim().slice(0, 200);
    const audience = String(body?.audience || "").trim().slice(0, 80);
    const customer = body?.customer;
    if (!service || !audience || !customer || typeof customer !== "object" || Array.isArray(customer)) {
      return NextResponse.json({ error: "Required application details are missing." }, { status: 400 });
    }
    const allowed = ["name", "mobile", "address", "dob", "aadhaar", "parentName"];
    const safeCustomer: Record<string, string> = {};
    for (const key of allowed) safeCustomer[key] = String(customer[key] || "").trim().slice(0, 300);
    if (!safeCustomer.name || !safeCustomer.mobile) {
      return NextResponse.json({ error: "Applicant name and mobile number are required." }, { status: 400 });
    }
    const db = database();
    const { data, error } = await db.from("customer_service_applications")
      .insert({ service, audience, customer: safeCustomer, document_names: [], status: "Submitted" })
      .select("application_number,service,audience,customer,document_names,submitted_at,status")
      .single();
    if (error) throw error;
    return NextResponse.json({ success: true, application: {
      applicationNumber: data.application_number,
      service: data.service,
      audience: data.audience,
      customer: data.customer,
      documentNames: data.document_names,
      submittedAt: data.submitted_at,
      status: data.status,
    } }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[customer-applications] Submit failed:", error);
    return NextResponse.json({ error: "Application could not be saved. Please try again.", diagnostic: error instanceof Error ? error.message : "Unknown database error" }, { status: 500 });
  }
}

async function lookupApplication(request: Request) {
  const number = new URL(request.url).searchParams.get("number")?.replace(/\D/g, "").slice(0, 4) || "";
  if (number.length !== 4) return NextResponse.json({ error: "Enter a valid 4-digit application number." }, { status: 400 });
  try {
    const db = database();
    const { data, error } = await db.from("customer_service_applications")
      .select("application_number,service,audience,customer,submitted_at,status,note,updated_at")
      .eq("application_number", number).maybeSingle();
    if (error) throw error;
    if (!data) return NextResponse.json({ error: "ഈ അപേക്ഷ നമ്പർ കണ്ടെത്താനായില്ല." }, { status: 404 });
    return NextResponse.json({ application: {
      applicationNumber: data.application_number,
      service: data.service,
      audience: data.audience,
      customer: data.customer,
      submittedAt: data.submitted_at,
      status: data.status,
      note: data.note,
      updatedAt: data.updated_at,
    } }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[customer-applications] Status lookup failed:", error);
    return NextResponse.json({ error: "Status could not be checked right now." }, { status: 500 });
  }
}
