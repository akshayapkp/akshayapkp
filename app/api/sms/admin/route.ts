import { NextResponse } from "next/server";
import {
  getSmsWallet,
  removeFast2SmsKey,
  requireSmsAdmin,
  saveFast2SmsKey,
  saveSmsSettings,
  testFast2SmsKey,
} from "@/lib/sms-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { headers: { "Cache-Control": "no-store" } };

/** Admin-only SMS settings + Fast2SMS key actions.
 *  Actions: save-settings | save-key | remove-key | test-key | wallet.
 *  Test checks wallet balance only — it never sends an SMS.
 *  Staff wallet/threshold live in /api/sms; staff hitting this
 *  route (key/master/DLT/cap/rate) are rejected here server-side. */
export async function POST(request: Request) {
  const admin = await requireSmsAdmin();
  if (!admin)
    return NextResponse.json(
      {
        error:
          "ഇത് admin-ന് മാത്രമേ മാറ്റാൻ പറ്റൂ (API key, master switch, DLT details, monthly cap, നിരക്ക്). Staff-ന് SMS അയക്കാനും wallet balance നോക്കാനും Recharge (UPI) helper ഉപയോഗിക്കാനും low-balance warning തുക മാറ്റാനും പറ്റും — SMS Notifications page-ൽ നിന്ന് ചെയ്യൂ.",
      },
      { status: 403, ...NO_STORE },
    );
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Request ശരിയല്ല." }, { status: 400, ...NO_STORE });
  }
  const action = String(body.action || "");
  if (action === "wallet") {
    const wallet = await getSmsWallet();
    if (!wallet.ok)
      return NextResponse.json({ error: wallet.message }, { status: 400, ...NO_STORE });
    return NextResponse.json({ ok: true, wallet: wallet.wallet }, NO_STORE);
  }
  const result =
    action === "save-settings"
      ? await saveSmsSettings(body.settings, admin.name)
      : action === "save-key"
        ? await saveFast2SmsKey(body.apiKey, admin.name)
        : action === "remove-key"
          ? await removeFast2SmsKey(admin.name)
          : action === "test-key"
            ? await testFast2SmsKey()
            : null;
  if (!result)
    return NextResponse.json({ error: "Action ശരിയല്ല." }, { status: 400, ...NO_STORE });
  if (!result.ok)
    return NextResponse.json({ error: result.message }, { status: result.status, ...NO_STORE });
  return NextResponse.json(result, NO_STORE);
}
