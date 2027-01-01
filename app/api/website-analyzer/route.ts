import { NextResponse } from "next/server";
import { getResumeSession } from "@/lib/resume-auth";
import { hasFeatureAccess, mergePermissions } from "@/lib/feature-permissions";
import {
  analyzerDb,
  buildAnalyzerReport,
  markErrorFixed,
  readAnalyzerState,
  saveAnalyzerState,
} from "@/lib/website-analyzer-server";
import {
  sanitizeAnalyzerSettings,
  sanitizeDecisions,
  sanitizeRenewals,
} from "@/lib/website-analyzer-core";

/* Website Analyzer API (2027-01-01).
 * GET  admin, or a role admin ticked in Feature Permissions
 *      (default OFF for every non-admin role, like Visitors).
 * PUT  admin-only mutations: settings, dead-tool decisions,
 *      renewal dates, mark error fixed. Granted roles read-only. */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

async function sessionOrNull() {
  try {
    return await getResumeSession();
  } catch {
    return null;
  }
}

async function canRead(session: { username: string; role: string }): Promise<boolean> {
  if (String(session.role).toLowerCase() === "admin") return true;
  const db = analyzerDb();
  if (!db) return false;
  try {
    const { data } = await db
      .from("feature_permissions")
      .select("permissions")
      .eq("id", 1)
      .maybeSingle();
    return hasFeatureAccess(
      mergePermissions(data?.permissions),
      "Website Analyzer",
      session.role,
    );
  } catch {
    return false;
  }
}

export async function GET() {
  const session = await sessionOrNull();
  if (!session)
    return NextResponse.json({ error: "Please sign in again." }, { status: 401, headers: NO_STORE });
  if (!(await canRead(session)))
    return NextResponse.json(
      { error: "Website Analyzer admin-ന് മാത്രമാണ്. Feature Permissions-ൽ admin tick ചെയ്താൽ ഈ login-നും കാണാം." },
      { status: 403, headers: NO_STORE },
    );
  try {
    const report = await buildAnalyzerReport();
    return NextResponse.json(
      { ...report, isAdmin: String(session.role).toLowerCase() === "admin" },
      { headers: NO_STORE },
    );
  } catch (error) {
    console.error("[analyzer] report failed:", error);
    return NextResponse.json(
      { error: "Analyzer report load ചെയ്യാൻ കഴിഞ്ഞില്ല. Refresh ചെയ്ത് നോക്കൂ." },
      { status: 500, headers: NO_STORE },
    );
  }
}

export async function PUT(request: Request) {
  const session = await sessionOrNull();
  if (!session)
    return NextResponse.json({ error: "Please sign in again." }, { status: 401, headers: NO_STORE });
  if (String(session.role).toLowerCase() !== "admin")
    return NextResponse.json(
      { error: "Analyzer settings admin-ന് മാത്രം മാറ്റാം." },
      { status: 403, headers: NO_STORE },
    );
  try {
    const body = await request.json().catch(() => ({}));
    if (body?.action === "mark-fixed") {
      const ok = await markErrorFixed(String(body.fingerprint || ""));
      return NextResponse.json({ success: ok }, { headers: NO_STORE });
    }
    const current = await readAnalyzerState();
    const next = {
      settings: body?.settings
        ? sanitizeAnalyzerSettings({
            ...body.settings,
            // trackingSince is server-stamped, never client-set.
            trackingSince: current.settings.trackingSince,
          })
        : current.settings,
      decisions: body?.decisions ? sanitizeDecisions(body.decisions) : current.decisions,
      renewals: body?.renewals ? sanitizeRenewals(body.renewals) : current.renewals,
    };
    await saveAnalyzerState(next, session.username);
    return NextResponse.json({ success: true, state: next }, { headers: NO_STORE });
  } catch (error) {
    console.error("[analyzer] save failed:", error);
    return NextResponse.json(
      { error: "Save ആയില്ല. വീണ്ടും ശ്രമിക്കൂ." },
      { status: 500, headers: NO_STORE },
    );
  }
}
