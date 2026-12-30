import { NextResponse } from "next/server";
import { getResumeSession } from "@/lib/resume-auth";
import {
  canWriteScope,
  isPrefKey,
  resolvePreference,
  sanitizePreference,
  PREF_KEYS,
  type PrefBag,
  type PrefScope,
} from "@/lib/user-preferences";
import { prefsDb, readOwnAndCommon, writePreference } from "@/lib/user-preferences-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/* Per-login preferences (Irfan, 2026-12-30 — Area 10).
   Staff customization changes ONLY their own login/panel; admin may
   also write the common default everyone without a personal override
   sees. Identity comes from the signed server session only — any
   username in the request body is ignored. */

const NO_STORE = { "Cache-Control": "no-store, max-age=0" };

function fail(error: string, status: number) {
  return NextResponse.json({ success: false, error }, { status, headers: NO_STORE });
}

async function staffContext() {
  let session;
  try {
    session = await getResumeSession();
  } catch (error) {
    console.error("[user-preferences] Session check failed:", error);
    return { response: fail("Login session verify ചെയ്യാൻ കഴിഞ്ഞില്ല. വീണ്ടും sign in ചെയ്യൂ.", 503) };
  }
  if (!session) return { response: fail("വീണ്ടും sign in ചെയ്യൂ.", 401) };
  const db = prefsDb();
  if (!db) return { response: fail("Database configure ചെയ്തിട്ടില്ല.", 503) };
  return { db, session };
}

function effectiveBag(own: PrefBag, common: PrefBag): PrefBag {
  const out: PrefBag = {};
  for (const key of PREF_KEYS) {
    const value = resolvePreference(key, own, common);
    if (value !== undefined) out[key] = value;
  }
  return out;
}

export async function GET() {
  const auth = await staffContext();
  if ("response" in auth) return auth.response;
  try {
    const { own, common } = await readOwnAndCommon(auth.db, auth.session.username);
    return NextResponse.json(
      {
        success: true,
        username: auth.session.username,
        role: auth.session.role,
        own,
        common,
        effective: effectiveBag(own, common),
      },
      { headers: NO_STORE }
    );
  } catch (error) {
    console.error("[user-preferences] GET failed:", error);
    return fail("Preferences എടുക്കാൻ കഴിഞ്ഞില്ല. വീണ്ടും try ചെയ്യൂ.", 500);
  }
}

/**
 * PUT { key, value, scope? }
 * scope "own" (default): this login only — every role.
 * scope "common": admin only, scoped keys only — the default for
 * everyone without a personal override.
 * value null clears the key (back to common/default).
 */
export async function PUT(request: Request) {
  const auth = await staffContext();
  if ("response" in auth) return auth.response;
  try {
    const body = await request.json().catch(() => null);
    const key = body?.key;
    if (!isPrefKey(key)) return fail("Unknown preference.", 400);
    const scope: PrefScope = body?.scope === "common" ? "common" : "own";
    if (!canWriteScope(auth.session.role, key, scope)) {
      return fail(
        scope === "common"
          ? "എല്ലാവർക്കും വേണ്ടി മാറ്റാൻ admin login വേണം. നിങ്ങളുടെ panel-ന് മാത്രമായി save ചെയ്യാം."
          : "ഈ preference save ചെയ്യാൻ കഴിയില്ല.",
        403
      );
    }
    let value: unknown = null;
    if (body?.value !== null && body?.value !== undefined) {
      value = sanitizePreference(key, body.value);
      if (value === null) return fail("Preference value ശരിയല്ല.", 400);
    }
    const saved = await writePreference(auth.db, auth.session.username, scope, key, value);
    const { own, common } = await readOwnAndCommon(auth.db, auth.session.username);
    return NextResponse.json(
      {
        success: true,
        key,
        scope,
        saved,
        own,
        common,
        effective: effectiveBag(own, common),
      },
      { headers: NO_STORE }
    );
  } catch (error) {
    console.error("[user-preferences] PUT failed:", error);
    return fail("Preference save ചെയ്യാൻ കഴിഞ്ഞില്ല. വീണ്ടും try ചെയ്യൂ.", 500);
  }
}
