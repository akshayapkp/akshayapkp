import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getResumeSession } from "@/lib/resume-auth";
import {
  isVisualFormInput, validateVisualForm, visualFromStored, type VisualForm,
} from "@/lib/custom-form-builder";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function db() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Affidavit form templates database is not configured.");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

const FIELD_TYPES = new Set(["text", "textarea", "date"]);
/** Visual payloads ride in fields jsonb as one "__visual" entry (see
 *  lib/custom-form-builder.ts) — no template-table migration needed. */
const MAX_BODY_CHARS = 4_200_000;

interface CleanForm {
  id: string; title: string; subtitle: string; declaration: string;
  fields: any[]; visual: VisualForm | null;
}

function cleanForm(input: any): { form: CleanForm } | { error: string } {
  if (!input || typeof input !== "object") return { error: "Form data is missing." };

  if (isVisualFormInput(input)) {
    const checked = validateVisualForm({
      id: input.id, title: input.title, sub: input.sub,
      pages: input.pages || input.visual?.pages,
      fields: input.visual?.fields || input.fields,
    });
    if ("error" in checked) return checked;
    const visual = checked.form;
    // Plain field entries keep older readers (and the form list) working;
    // the full visual payload is the last entry.
    const fields: any[] = visual.fields.map((f) => ({
      id: f.id,
      label: f.labelMl,
      labelMl: f.labelMl,
      labelEn: f.labelEn,
      type: f.type === "textarea" ? "textarea" : f.type === "date" ? "date" : "text",
    }));
    fields.push({ id: "__visual", visual: { pages: visual.pages, fields: visual.fields } });
    return {
      form: {
        id: visual.id, title: visual.title, subtitle: visual.sub,
        declaration: "", fields, visual,
      },
    };
  }

  const id = String(input.id || "");
  const title = String(input.title || "").trim();
  const fields = Array.isArray(input.fields) ? input.fields : [];
  if (!/^custom_[a-zA-Z0-9_-]{5,80}$/.test(id) || !title || title.length > 140 || fields.length < 1 || fields.length > 80) {
    return { error: "Please provide a title and at least one valid field (maximum 80)." };
  }
  const cleanFields = fields.map((field: any, index: number) => ({
    id: "f_" + index,
    label: String(field?.label || "").trim().slice(0, 160),
    type: FIELD_TYPES.has(field?.type) ? field.type : "text",
  })).filter((field: any) => field.label);
  if (!cleanFields.length) return { error: "Please provide a title and at least one valid field (maximum 80)." };
  return {
    form: {
      id, title, subtitle: String(input.sub || "").trim().slice(0, 240),
      declaration: String(input.declaration || "").trim().slice(0, 6000),
      fields: cleanFields, visual: null,
    },
  };
}

async function requireAdmin() {
  const session = await getResumeSession();
  if (!session) return { error: NextResponse.json({ error: "Staff login required." }, { status: 401 }) };
  if (String(session.role).toLowerCase() !== "admin") return { error: NextResponse.json({ error: "Only Admin can manage form templates." }, { status: 403 }) };
  return { session };
}

export async function GET() {
  const session = await getResumeSession();
  if (!session) return NextResponse.json({ error: "Staff login required." }, { status: 401 });
  try {
    const { data, error } = await db().from("affidavit_form_templates")
      .select("id,title,subtitle,declaration,fields,is_active,created_at,updated_at")
      .eq("is_active", true).order("created_at", { ascending: true }).limit(200);
    if (error) throw error;
    const forms = (data || []).map((row: any) => {
      const stored = {
        id: row.id, title: row.title, sub: row.subtitle || "",
        declaration: row.declaration || "", fields: Array.isArray(row.fields) ? row.fields : [],
      };
      const visual = visualFromStored(stored);
      return visual
        ? { ...stored, fields: stored.fields.filter((f: any) => f.id !== "__visual"), visual }
        : stored;
    });
    return NextResponse.json({ success: true, forms }, { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch (error) {
    console.error("Affidavit form templates read failed:", error);
    return NextResponse.json({ success: false, forms: [], error: "Form templates database is not ready. Apply the supplied Supabase migration." }, { status: 503 });
  }
}

export async function POST(request: Request) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;
  try {
    const raw = await request.text();
    if (raw.length > MAX_BODY_CHARS) {
      return NextResponse.json({
        error: "The form is too large to save. Use fewer pages or a smaller scan. / ഫോം വളരെ വലുതാണ് — പേജുകൾ കുറയ്ക്കുക അല്ലെങ്കിൽ ചെറിയ scan ഉപയോഗിക്കുക.",
      }, { status: 413 });
    }
    const body = JSON.parse(raw || "{}");
    const checked = cleanForm(body?.form);
    if ("error" in checked) return NextResponse.json({ error: checked.error }, { status: 400 });
    const form = checked.form;
    const { data, error } = await db().from("affidavit_form_templates").upsert({
      id: form.id, title: form.title, subtitle: form.subtitle,
      declaration: form.declaration, fields: form.fields,
      is_active: true, created_by: auth.session!.username,
      updated_at: new Date().toISOString(),
    }, { onConflict: "id" }).select("id").single();
    if (error) throw error;
    return NextResponse.json({ success: true, id: data.id }, { status: 201 });
  } catch (error) {
    console.error("Affidavit form template save failed:", error);
    return NextResponse.json({ error: "Could not save the form template. Check the Supabase migration and service-role configuration." }, { status: 503 });
  }
}

export async function DELETE(request: Request) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;
  const id = new URL(request.url).searchParams.get("id") || "";
  if (!/^custom_[a-zA-Z0-9_-]{5,80}$/.test(id)) return NextResponse.json({ error: "A valid custom form ID is required." }, { status: 400 });
  try {
    const { error } = await db().from("affidavit_form_templates")
      .update({ is_active: false, updated_at: new Date().toISOString() }).eq("id", id);
    if (error) throw error;
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Affidavit form template delete failed:", error);
    return NextResponse.json({ error: "Could not delete the form template." }, { status: 503 });
  }
}
