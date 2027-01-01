import { NextResponse } from "next/server";
import {
  getSmsWallet,
  loadSmsLog,
  loadSmsState,
  requireSmsStaff,
  saveStaffSmsSettings,
  sendSms,
  smsMonthSummary,
} from "@/lib/sms-server";
import type { SmsTemplateType } from "@/lib/sms-core";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { headers: { "Cache-Control": "no-store" } };
const TYPES: SmsTemplateType[] = ["work_ready", "announcement", "credit_reminder", "travel_update", "custom"];

/** SMS page data: settings (no key; masked hint admin-only), log, usage. */
export async function GET() {
  const staff = await requireSmsStaff();
  if (!staff)
    return NextResponse.json(
      { error: "SMS Notifications ഉപയോഗിക്കാൻ permission ഇല്ല. Admin-നോട് Feature Permissions-ൽ ON ആക്കാൻ പറയൂ." },
      { status: 403, ...NO_STORE },
    );
  const [state, log, month] = await Promise.all([
    loadSmsState(),
    loadSmsLog(50),
    smsMonthSummary(),
  ]);
  return NextResponse.json(
    {
      settings: state.settings,
      hasApiKey: state.hasApiKey,
      maskedHint: staff.isAdmin ? state.maskedHint : null,
      storageReady: state.storageReady,
      logReady: log.ready,
      log: log.rows,
      usedPartsThisMonth: month.parts,
      monthCost: month.cost,
      isAdmin: staff.isAdmin,
    },
    NO_STORE,
  );
}

/** Staff actions + send. Actions:
 *  - wallet: live Fast2SMS balance (staff too — recharge when
 *    admin is not in office; sends nothing, key never leaves server)
 *  - save-staff-settings: low-balance threshold only; master/DLT/
 *    templates/rate/cap in the body are ignored server-side
 *  - (no action) send / admin mock-send after UI confirm.
 *  Key save/remove/test + full settings stay in /api/sms/admin. */
export async function POST(request: Request) {
  const staff = await requireSmsStaff();
  if (!staff)
    return NextResponse.json(
      { error: "SMS Notifications ഉപയോഗിക്കാൻ permission ഇല്ല." },
      { status: 403, ...NO_STORE },
    );
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Request ശരിയല്ല." }, { status: 400, ...NO_STORE });
  }
  if (body.action === "wallet") {
    const wallet = await getSmsWallet();
    if (!wallet.ok)
      return NextResponse.json({ error: wallet.message }, { status: 400, ...NO_STORE });
    return NextResponse.json({ ok: true, wallet: wallet.wallet }, NO_STORE);
  }
  if (body.action === "save-staff-settings") {
    const result = await saveStaffSmsSettings(body.settings, staff.name);
    if (!result.ok)
      return NextResponse.json({ error: result.message }, { status: result.status, ...NO_STORE });
    return NextResponse.json(result, NO_STORE);
  }
  const type = TYPES.includes(body.type as SmsTemplateType)
    ? (body.type as SmsTemplateType)
    : null;
  if (!type)
    return NextResponse.json({ error: "Message type ശരിയല്ല." }, { status: 400, ...NO_STORE });
  const recipients = Array.isArray(body.recipients)
    ? body.recipients.slice(0, 2000).map((row) => {
        const r = (row && typeof row === "object" ? row : {}) as Record<string, unknown>;
        return { name: String(r.name || ""), mobile: String(r.mobile || "") };
      })
    : [];
  const varsRaw =
    body.vars && typeof body.vars === "object" && !Array.isArray(body.vars)
      ? (body.vars as Record<string, unknown>)
      : {};
  const vars: Record<string, string> = {};
  for (const key of ["name", "service", "amount", "message"]) {
    if (varsRaw[key] !== undefined) vars[key] = String(varsRaw[key]).slice(0, 500);
  }
  const result = await sendSms(
    { type, recipients, vars, mock: body.mock === true },
    staff,
  );
  if (!result.ok)
    return NextResponse.json({ error: result.message }, { status: result.status, ...NO_STORE });
  return NextResponse.json(result, NO_STORE);
}
