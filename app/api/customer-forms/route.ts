import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { getResumeSession } from "@/lib/resume-auth";
import {
  FORMS, INCOME_FIELDS, capDigits, isFormType, isStepVisible, validateStep, type FormType,
} from "@/app/customer-forms/forms";
import {
  sanitizeCustomValues, validateVisualForm, type VisualForm,
} from "@/lib/custom-form-builder";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Customer Forms one-time links + submissions.
 * Production: Supabase tables customer_form_links / customer_form_submissions
 * (see supabase/migrations/202612280001_customer_forms.sql), service-role
 * only, RLS on with no client policies — same pattern as income-affidavit.
 * Local demo (no Supabase env, or CUSTOMER_FORMS_LOCAL_STORE=1): JSON file
 * in the OS temp dir so dummy testing never touches production.
 */
const EXPIRY_HOURS = 24;
/** Customer-submitted data auto-deletes 24h after submission (owner
 *  rule, all forms). Purge runs opportunistically on staff inbox reads
 *  and on every new submission — no cron dependency. */
const SUBMISSION_RETENTION_MS = 24 * 3600_000;
const submissionCutoff = () => new Date(Date.now() - SUBMISSION_RETENTION_MS).toISOString();

/** "custom-form" = a visual Form Builder form (snapshot in `template`). */
type AnyFormType = FormType | "custom-form";
interface LinkRow {
  id: string; token_hash: string; form_type: AnyFormType;
  created_at: string; expires_at: string; used_at: string | null; created_by: string;
  custom_form_id?: string | null;
  /** Visual form snapshot taken when the link was generated. */
  template?: VisualForm | null;
}
interface SubmissionRow {
  id: string; reference: string; form_type: AnyFormType; data: any;
  customer_name: string; mobile: string; status: string; created_at: string;
}

const hashToken = (t: string) => createHash("sha256").update(t).digest("hex");
const useLocalStore = () =>
  process.env.CUSTOMER_FORMS_LOCAL_STORE === "1" ||
  (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY);

function db() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/* ---------- local demo store ---------- */
const LOCAL_FILE = path.join(os.tmpdir(), "akshaya-customer-forms-demo.json");
async function localRead(): Promise<{ links: LinkRow[]; submissions: SubmissionRow[] }> {
  try { return JSON.parse(await fs.readFile(LOCAL_FILE, "utf8")); }
  catch { return { links: [], submissions: [] }; }
}
async function localWrite(s: { links: LinkRow[]; submissions: SubmissionRow[] }) {
  await fs.writeFile(LOCAL_FILE, JSON.stringify(s), "utf8");
}

/* ---------- storage abstraction ---------- */
const store = {
  async createLink(row: LinkRow) {
    if (useLocalStore()) { const s = await localRead(); s.links.push(row); await localWrite(s); return; }
    const { custom_form_id, template, ...base } = row;
    const payload = row.form_type === "custom-form"
      ? { ...base, custom_form_id: custom_form_id ?? null, template: template ?? null }
      : base;
    const { error } = await db().from("customer_form_links").insert(payload);
    if (error) throw error;
  },
  async getLink(tokenHash: string): Promise<LinkRow | null> {
    if (useLocalStore()) return (await localRead()).links.find(l => l.token_hash === tokenHash) ?? null;
    const { data, error } = await db().from("customer_form_links").select("*").eq("token_hash", tokenHash).maybeSingle();
    if (error) throw error;
    return data;
  },
  /** Atomically mark used; returns link only if this call claimed it. */
  async claimLink(tokenHash: string): Promise<LinkRow | null> {
    const now = new Date().toISOString();
    if (useLocalStore()) {
      const s = await localRead();
      const link = s.links.find(l => l.token_hash === tokenHash);
      if (!link || link.used_at || link.expires_at <= now) return null;
      link.used_at = now; await localWrite(s); return link;
    }
    const { data, error } = await db().from("customer_form_links")
      .update({ used_at: now })
      .eq("token_hash", tokenHash).is("used_at", null).gt("expires_at", now)
      .select("*").maybeSingle();
    if (error) throw error;
    return data;
  },
  async unclaimLink(id: string) {
    if (useLocalStore()) {
      const s = await localRead();
      const link = s.links.find(l => l.id === id);
      if (link) { link.used_at = null; await localWrite(s); }
      return;
    }
    await db().from("customer_form_links").update({ used_at: null }).eq("id", id);
  },
  async insertSubmission(row: SubmissionRow) {
    if (useLocalStore()) { const s = await localRead(); s.submissions.unshift(row); await localWrite(s); return; }
    const { error } = await db().from("customer_form_submissions").insert(row);
    if (error) throw error;
  },
  async listSubmissions(): Promise<SubmissionRow[]> {
    const cutoff = submissionCutoff();
    if (useLocalStore()) {
      return (await localRead()).submissions.filter(x => x.created_at > cutoff);
    }
    const { data, error } = await db().from("customer_form_submissions")
      .select("*").gt("created_at", cutoff)
      .order("created_at", { ascending: false }).limit(500);
    if (error) throw error;
    return data ?? [];
  },
  async updateStatus(id: string, status: string) {
    if (useLocalStore()) {
      const s = await localRead();
      const row = s.submissions.find(x => x.id === id);
      if (row) { row.status = status; await localWrite(s); }
      return;
    }
    const { error } = await db().from("customer_form_submissions").update({ status }).eq("id", id);
    if (error) throw error;
  },
  async deleteSubmission(id: string) {
    if (useLocalStore()) {
      const s = await localRead();
      s.submissions = s.submissions.filter(x => x.id !== id);
      await localWrite(s); return;
    }
    const { error } = await db().from("customer_form_submissions").delete().eq("id", id);
    if (error) throw error;
  },
  /** Delete submissions older than 24h. Best-effort: list/read paths
   *  also filter expired rows out, so expired data is never returned
   *  even if a purge delete fails. */
  async purgeExpiredSubmissions() {
    const cutoff = submissionCutoff();
    try {
      if (useLocalStore()) {
        const s = await localRead();
        const kept = s.submissions.filter(x => x.created_at > cutoff);
        if (kept.length !== s.submissions.length) {
          s.submissions = kept;
          await localWrite(s);
        }
        return;
      }
      await db().from("customer_form_submissions").delete().lt("created_at", cutoff);
    } catch (e) {
      console.error("Customer Forms 24h purge failed:", e);
    }
  },
};

function setupError(error: any) {
  console.error("Customer Forms storage failed:", error);
  const msg = String(error?.message || "");
  const missing = /customer_form_(links|submissions)/.test(msg);
  const customMissing = /custom_form_id|template|form_type/.test(msg) &&
    /column|check|constraint/.test(msg);
  return NextResponse.json({
    error: customMissing
      ? "Custom form links need one database update. Run supabase/migrations/202612300002_custom_form_builder.sql in Supabase SQL Editor, then try again."
      : missing
        ? "Customer Forms database table is not set up yet. Run supabase/migrations/202612280001_customer_forms.sql in Supabase SQL Editor."
        : "Customer Forms storage is temporarily unavailable.",
  }, { status: 503 });
}

function linkState(link: LinkRow | null): "valid" | "used" | "expired" | "invalid" {
  if (!link) return "invalid";
  if (link.used_at) return "used";
  if (link.expires_at <= new Date().toISOString()) return "expired";
  return "valid";
}

function sanitizeData(formType: FormType, raw: any) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const out: any = {};
  for (const step of FORMS[formType].steps) {
    if (step.type === "review") continue;
    let v = raw[step.key];
    if (!isStepVisible(step, raw)) {
      out[step.key] = ""; // conditional step not asked: never store stale value
    } else if (step.type === "counts") {
      out[step.key] = Object.fromEntries(["govt", "private", "business", "other"]
        .map(k => [k, String(v?.[k] ?? "").replace(/[^0-9]/g, "").slice(0, 3)]));
    } else if (step.type === "income") {
      out[step.key] = Object.fromEntries(INCOME_FIELDS
        .map(([k]) => [k, String(v?.[k] ?? "").replace(/[^0-9]/g, "").slice(0, 9)]));
    } else if (step.type === "family" || step.type === "members") {
      // Blank/missing rows are fine (no mandatory fields); partial rows kept.
      if (v === undefined || v === null) v = [];
      if (!Array.isArray(v) || v.length > (step.type === "members" ? 5 : 20)) return null;
      out[step.key] = v.map((m: any) => ({
        serialNo: String(m?.serialNo ?? "").replace(/[^0-9]/g, "").slice(0, 3),
        name: String(m?.name ?? "").slice(0, 120),
        age: String(m?.age ?? "").slice(0, 3),
        relation: String(m?.relation ?? "").slice(0, 60),
        occupation: String(m?.occupation ?? "").slice(0, 120),
      }));
    } else if (step.type === "signature") {
      const s = String(v ?? "");
      if (s && (!s.startsWith("data:image/png;base64,") || s.length > 400_000)) return null;
      out[step.key] = s;
    } else {
      // Hard digit caps (mobile 10 / ration 10 / Aadhaar 12), digits only;
      // partial or blank is accepted — no mandatory fields.
      out[step.key] = capDigits(step, String(v ?? "")).slice(0, 500);
    }
    const err = validateStep(step, out[step.key], raw);
    if (err) return { error: `${step.labelEn}: ${err}` };
  }
  return out;
}

/* ---------- public: validate link ---------- */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const token = url.searchParams.get("t");
  if (token) {
    try {
      const link = await store.getLink(hashToken(token));
      const state = linkState(link);
      const tpl = link?.form_type === "custom-form" ? link.template : null;
      return NextResponse.json({
        state,
        formType: link?.form_type ?? null,
        expiresAt: link?.expires_at ?? null,
        // Field definitions only — background page images stay server-side;
        // the customer wizard never needs them and cannot see other data.
        customForm: tpl
          ? { id: tpl.id, title: tpl.title, sub: tpl.sub, fields: tpl.fields }
          : null,
      });
    } catch (e) { return setupError(e); }
  }
  // staff: list submissions
  const session = await getResumeSession();
  if (!session) return NextResponse.json({ error: "Staff login required." }, { status: 401 });
  try {
    await store.purgeExpiredSubmissions();
    return NextResponse.json({ success: true, data: await store.listSubmissions() });
  } catch (e) { return setupError(e); }
}

export async function POST(request: Request) {
  let body: any;
  try { body = await request.json(); } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  if (body?.action === "generate") {
    const session = await getResumeSession();
    if (!session) return NextResponse.json({ error: "Staff login required." }, { status: 401 });
    const formType = String(body.formType || "");
    if (formType === "custom-form") {
      const checked = validateVisualForm(body.customForm);
      if ("error" in checked) return NextResponse.json({ error: checked.error }, { status: 400 });
      const token = randomBytes(16).toString("hex");
      const now = new Date();
      const row: LinkRow = {
        id: randomUUID(), token_hash: hashToken(token), form_type: "custom-form",
        created_at: now.toISOString(),
        expires_at: new Date(now.getTime() + EXPIRY_HOURS * 3600_000).toISOString(),
        used_at: null, created_by: session.username,
        custom_form_id: checked.form.id, template: checked.form,
      };
      try { await store.createLink(row); } catch (e) { return setupError(e); }
      return NextResponse.json({
        success: true, formType, token,
        path: `/customer-forms/custom-form?lang=ml&t=${token}`,
        expiresAt: row.expires_at, expiryHours: EXPIRY_HOURS,
      }, { status: 201 });
    }
    if (!isFormType(formType)) return NextResponse.json({ error: "Unknown form." }, { status: 400 });
    const token = randomBytes(16).toString("hex"); // 32 hex chars
    const now = new Date();
    const row: LinkRow = {
      id: randomUUID(), token_hash: hashToken(token), form_type: formType,
      created_at: now.toISOString(),
      expires_at: new Date(now.getTime() + EXPIRY_HOURS * 3600_000).toISOString(),
      used_at: null, created_by: session.username,
    };
    try { await store.createLink(row); } catch (e) { return setupError(e); }
    return NextResponse.json({
      success: true, formType, token,
      path: `/customer-forms/${formType}?lang=ml&t=${token}`,
      expiresAt: row.expires_at, expiryHours: EXPIRY_HOURS,
    }, { status: 201 });
  }

  if (body?.action === "submit") {
    const token = String(body.token || "");
    if (!/^[a-f0-9]{32}$/.test(token)) {
      return NextResponse.json({ error: "Invalid link.", state: "invalid" }, { status: 400 });
    }
    try {
      const existing = await store.getLink(hashToken(token));
      const state = linkState(existing);
      if (state !== "valid" || !existing) {
        return NextResponse.json({ error: "Link expired or already used.", state }, { status: 410 });
      }
      let data: any;
      if (existing.form_type === "custom-form") {
        if (!existing.template) {
          return NextResponse.json({ error: "This form is no longer available.", state: "invalid" }, { status: 410 });
        }
        const values = sanitizeCustomValues(existing.template.fields, body.data?.values ?? body.data);
        // Snapshot travels with the submission so staff print/PDF always
        // lands values at the exact positions the customer filled.
        data = { values, _customTemplate: existing.template };
      } else {
        data = sanitizeData(existing.form_type, body.data);
        if (!data || (data as any).error) {
          return NextResponse.json({ error: (data as any)?.error || "Invalid form data." }, { status: 400 });
        }
      }
      const claimed = await store.claimLink(hashToken(token));
      if (!claimed) {
        return NextResponse.json({ error: "Link expired or already used.", state: "used" }, { status: 410 });
      }
      const now = new Date();
      const reference = `CF-${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}-${randomBytes(3).toString("hex").toUpperCase()}`;
      let customerName = String(data.name || "");
      let mobile = String(data.mobile || "");
      if (existing.form_type === "custom-form" && existing.template) {
        const fields = existing.template.fields;
        const nameField = fields.find(f => /name/i.test(f.labelEn)) ||
          fields.find(f => f.type === "text");
        const mobileField = fields.find(f => /mobile|phone/i.test(f.labelEn));
        customerName = nameField ? String(data.values[nameField.id] || "") : "";
        mobile = mobileField ? String(data.values[mobileField.id] || "") : "";
      }
      const row: SubmissionRow = {
        id: randomUUID(), reference, form_type: existing.form_type, data,
        customer_name: customerName.slice(0, 160),
        mobile: mobile.slice(0, 30),
        status: "new", created_at: now.toISOString(),
      };
      try {
        await store.insertSubmission(row);
        await store.purgeExpiredSubmissions();
      } catch (e) {
        await store.unclaimLink(claimed.id).catch(() => undefined);
        throw e;
      }
      return NextResponse.json({ success: true, reference, formType: existing.form_type }, { status: 201 });
    } catch (e) { return setupError(e); }
  }

  return NextResponse.json({ error: "Unknown action." }, { status: 400 });
}

export async function PATCH(request: Request) {
  const session = await getResumeSession();
  if (!session) return NextResponse.json({ error: "Staff login required." }, { status: 401 });
  const body = await request.json().catch(() => ({}));
  const id = String(body?.id || "");
  const status = String(body?.status || "");
  if (!id || !["new", "downloaded", "printed"].includes(status)) {
    return NextResponse.json({ error: "Invalid status update." }, { status: 400 });
  }
  try { await store.updateStatus(id, status); } catch (e) { return setupError(e); }
  return NextResponse.json({ success: true });
}

export async function DELETE(request: Request) {
  const session = await getResumeSession();
  if (!session) return NextResponse.json({ error: "Staff login required." }, { status: 401 });
  const id = new URL(request.url).searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Submission ID is required." }, { status: 400 });
  try { await store.deleteSubmission(id); } catch (e) { return setupError(e); }
  return NextResponse.json({ success: true });
}
