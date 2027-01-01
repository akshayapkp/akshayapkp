import { NextResponse } from "next/server";
import { getResumeSession } from "@/lib/resume-auth";
import { generateTextAi } from "@/lib/ai-text-server";
import {
  AADHAAR_BLOCK_MESSAGE,
  SEED_TIPS,
  containsAadhaarNumber,
  decideTip,
  validateTipFields,
  visibleTips,
  type SopEntry,
  type StaffTip,
  type TipsDeskData,
} from "@/lib/tips-aadhaar-core";
import {
  readChecklist,
  readDeskData,
  runUidaiWatcher,
  saveChecklist,
  saveDeskData,
  tipsDb,
  type TipsDb,
} from "@/lib/tips-aadhaar-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/* Tips & Tricks + Aadhaar Desk (2027-01-01). Staff-only.
 * - GET: seeded tips + visible staff tips (approved for all, pending
 *   for submitter/admin), SOP entries, watcher alerts, own checklist.
 * - POST actions: submit-tip (any staff → pending), decide-tip /
 *   delete-tip / sop-save / sop-delete / alert-dismiss /
 *   watcher-check (admin), checklist (own login), ai-ask (real
 *   connected AI via Settings → Connections tool "tips-aadhaar-ai";
 *   honest Malayalam message when no key — never fake AI).
 * Aadhaar-like 12-digit numbers are blocked in tip text and AI box. */

const NO_STORE = { "Cache-Control": "no-store, max-age=0" };

function fail(error: string, status: number) {
  return NextResponse.json({ success: false, error }, { status, headers: NO_STORE });
}

const aiBuckets = new Map<string, number[]>();
function aiRateLimited(username: string) {
  const now = Date.now();
  const hits = (aiBuckets.get(username) || []).filter((t) => now - t < 10 * 60 * 1000);
  if (hits.length >= 40) return true;
  hits.push(now);
  aiBuckets.set(username, hits);
  return false;
}

async function staffContext() {
  let session;
  try {
    session = await getResumeSession();
  } catch (error) {
    console.error("[tips-aadhaar] Session check failed:", error);
    return { response: fail("Login session verify ചെയ്യാൻ കഴിഞ്ഞില്ല. വീണ്ടും sign in ചെയ്യൂ.", 503) };
  }
  if (!session) return { response: fail("വീണ്ടും sign in ചെയ്യൂ.", 401) };
  const db = tipsDb();
  if (!db) return { response: fail("Database configure ചെയ്തിട്ടില്ല. Admin-നെ അറിയിക്കൂ.", 503) };
  return { db, session, isAdmin: session.role === "admin" };
}

function deskView(data: TipsDeskData, username: string, isAdmin: boolean) {
  return {
    seedTips: SEED_TIPS,
    staffTips: visibleTips(data, username, isAdmin),
    pendingCount: data.staffTips.filter((t) => t.status === "pending").length,
    sopEntries: data.sopEntries,
    watcher: {
      lastCheckedAt: data.watcher.lastCheckedAt,
      pendingAlerts: data.watcher.pendingAlerts,
    },
    isAdmin,
    username,
  };
}

export async function GET() {
  const auth = await staffContext();
  if ("response" in auth) return auth.response;
  try {
    const [data, checklist] = await Promise.all([
      readDeskData(auth.db),
      readChecklist(auth.db, auth.session.username),
    ]);
    return NextResponse.json(
      { success: true, ...deskView(data, auth.session.username, auth.isAdmin), checklist },
      { headers: NO_STORE },
    );
  } catch (error) {
    console.error("[tips-aadhaar] GET failed:", error);
    return fail("Tips Desk data എടുക്കാൻ കഴിഞ്ഞില്ല. വീണ്ടും try ചെയ്യൂ.", 500);
  }
}

const newId = (prefix: string) =>
  `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

async function mutate(
  db: TipsDb,
  username: string,
  change: (data: TipsDeskData) => TipsDeskData | { error: string; status: number },
) {
  const data = await readDeskData(db);
  const next = change(data);
  if ("error" in next) return next;
  await saveDeskData(db, username, data, next);
  return next;
}

export async function POST(request: Request) {
  const auth = await staffContext();
  if ("response" in auth) return auth.response;
  const { db, session, isAdmin } = auth;
  const username = session.username;
  try {
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    const action = String(body?.action ?? "");

    if (action === "ai-ask") {
      const question = String(body?.question ?? "").trim().slice(0, 1000);
      if (!question) return fail("ചോദ്യം type ചെയ്യൂ.", 400);
      if (containsAadhaarNumber(question)) return fail(AADHAAR_BLOCK_MESSAGE, 400);
      if (aiRateLimited(username))
        return fail("AI ചോദ്യങ്ങൾ കൂടുതലായി. കുറച്ച് കഴിഞ്ഞ് ചോദിക്കൂ.", 429);
      const prompt = [
        "നീ AKSHAYA POOKIPARAMB centre-ലെ staff-നെ സഹായിക്കുന്ന technical helper ആണ്.",
        "Computer, printer, internet, website error, Aadhaar UCL/RD service പ്രശ്നങ്ങൾക്ക് കാരണവും step-by-step പരിഹാരവും മലയാളത്തിൽ തരൂ.",
        "ചെയ്യരുതാത്ത കാര്യങ്ങൾ (don'ts) പ്രത്യേകം പറയൂ. Official driver മാത്രം install ചെയ്യാൻ പറയൂ; registry edit admin മാത്രം.",
        "Aadhaar number, OTP, password ഒരിക്കലും ചോദിക്കരുത്. Fee/നിയമം ഉറപ്പില്ലെങ്കിൽ 'rate chart / latest UIDAI SOP ഉറപ്പിക്കൂ' എന്ന് പറയൂ, കണക്ക് കണ്ടുപിടിച്ച് പറയരുത്.",
        "ഉത്തരം ചുരുക്കി, numbered steps ആയി തരൂ.",
        "",
        `Staff ചോദ്യം: ${question}`,
      ].join("\n");
      const result = await generateTextAi("tips-aadhaar-ai", prompt, {
        temperature: 0.3,
        maxOutputTokens: 1200,
        timeoutMs: 40000,
      });
      if (!result.ok) {
        if (result.notConfigured)
          return fail(
            "AI connect ചെയ്തിട്ടില്ല. Admin Settings → Connections-ൽ Tips & Tricks AI-ക്ക് key തിരഞ്ഞെടുക്കണം. അതുവരെ മുകളിലെ Tips search ഉപയോഗിക്കൂ.",
            503,
          );
        console.error("[tips-aadhaar] AI failure", {
          status: result.status,
          provider: result.provider,
          message: result.providerMessage || "No provider detail",
        });
        return fail(
          result.status === 429
            ? "AI ഉപയോഗപരിധി തീർന്നു. കുറച്ച് കഴിഞ്ഞ് വീണ്ടും ശ്രമിക്കൂ, അല്ലെങ്കിൽ admin-നോട് Connections-ൽ വേറെ key തിരഞ്ഞെടുക്കാൻ പറയൂ."
            : "AI ഉത്തരം കിട്ടിയില്ല. Internet / AI key പ്രശ്നമാകാം — വീണ്ടും ശ്രമിക്കൂ, എന്നിട്ടും ഇല്ലെങ്കിൽ admin-നെ അറിയിക്കൂ.",
          502,
        );
      }
      return NextResponse.json(
        { success: true, answer: result.text.trim() },
        { headers: NO_STORE },
      );
    }

    if (action === "checklist") {
      const checklist = await saveChecklist(db, username, body?.checklist as never);
      return NextResponse.json({ success: true, checklist }, { headers: NO_STORE });
    }

    if (action === "submit-tip") {
      const fields = validateTipFields(body ?? {});
      if (!fields.ok) return fail(fields.error, 400);
      const tip: StaffTip = {
        ...fields.tip,
        id: newId("tip"),
        status: isAdmin ? "approved" : "pending",
        submittedBy: username,
        submittedAt: new Date().toISOString(),
        decidedBy: isAdmin ? username : "",
        decidedAt: isAdmin ? new Date().toISOString() : "",
      };
      const result = await mutate(db, username, (data) =>
        data.staffTips.length >= 300
          ? { error: "Tips list നിറഞ്ഞു. Admin പഴയ tips delete ചെയ്യണം.", status: 400 }
          : { ...data, staffTips: [tip, ...data.staffTips] },
      );
      if ("error" in result) return fail(result.error, result.status);
      return NextResponse.json(
        {
          success: true,
          message: isAdmin
            ? "✅ Tip ചേർത്തു — എല്ലാ staff-നും കാണാം."
            : "✅ Tip admin approval-ന് അയച്ചു. Approve ചെയ്താൽ എല്ലാ staff-നും കാണാം.",
          ...deskView(result, username, isAdmin),
        },
        { headers: NO_STORE },
      );
    }

    /* Everything below is admin-only. */
    if (!isAdmin) return fail("ഇത് admin-ന് മാത്രമുള്ളതാണ്.", 403);

    if (action === "watcher-check") {
      const run = await runUidaiWatcher(db, username);
      const data = await readDeskData(db);
      return NextResponse.json(
        {
          success: true,
          run,
          message:
            run.pagesOk === 0
              ? "UIDAI page തുറക്കാൻ കഴിഞ്ഞില്ല. Internet check ചെയ്ത് വീണ്ടും ശ്രമിക്കൂ."
              : run.baseline
                ? `✅ ആദ്യ check കഴിഞ്ഞു — ${run.foundTitles} circular titles record ചെയ്തു. ഇനി പുതിയത് വന്നാൽ alert വരും.`
                : run.newAlerts > 0
                  ? `📢 ${run.newAlerts} പുതിയ UIDAI circular/SOP കണ്ടു — താഴെ alert നോക്കി confirm ചെയ്യൂ.`
                  : "✅ പുതിയ SOP/circular ഒന്നുമില്ല.",
          ...deskView(data, username, isAdmin),
        },
        { headers: NO_STORE },
      );
    }

    if (action === "decide-tip" || action === "delete-tip") {
      const id = String(body?.id ?? "").trim();
      const decision = body?.decision === "rejected" ? "rejected" : "approved";
      const result = await mutate(db, username, (data) => {
        const tip = data.staffTips.find((t) => t.id === id);
        if (!tip) return { error: "ഈ tip കണ്ടെത്തിയില്ല. Page refresh ചെയ്യൂ.", status: 404 };
        if (action === "delete-tip")
          return { ...data, staffTips: data.staffTips.filter((t) => t.id !== id) };
        const decided = decideTip(tip, decision, username, isAdmin, new Date().toISOString());
        if (!decided)
          return { error: "ഈ tip ഇതിനകം തീരുമാനിച്ചതാണ്.", status: 400 };
        return {
          ...data,
          staffTips: data.staffTips.map((t) => (t.id === id ? decided : t)),
        };
      });
      if ("error" in result) return fail(result.error, result.status);
      return NextResponse.json(
        { success: true, ...deskView(result, username, isAdmin) },
        { headers: NO_STORE },
      );
    }

    if (action === "sop-save") {
      const raw = (body?.entry ?? {}) as Record<string, unknown>;
      const title = String(raw.title ?? "").trim().slice(0, 200);
      if (!title) return fail("SOP title എഴുതൂ.", 400);
      const link = String(raw.link ?? "").trim().slice(0, 500);
      if (link && !/^https:\/\//i.test(link))
        return fail("Official link https:// ആയിരിക്കണം.", 400);
      const entry: SopEntry = {
        id: String(raw.id ?? "").trim() || newId("sop"),
        title,
        date: /^\d{4}-\d{2}-\d{2}$/.test(String(raw.date ?? "")) ? String(raw.date) : "",
        detail: String(raw.detail ?? "").trim().slice(0, 1200),
        source: String(raw.source ?? "").trim().slice(0, 300),
        link,
        isNew: raw.isNew === true,
      };
      const alertId = String(body?.alertId ?? "").trim();
      const result = await mutate(db, username, (data) => {
        const exists = data.sopEntries.some((s) => s.id === entry.id);
        const sopEntries = exists
          ? data.sopEntries.map((s) => (s.id === entry.id ? entry : s))
          : [entry, ...data.sopEntries].slice(0, 60);
        return {
          ...data,
          sopEntries,
          watcher: {
            ...data.watcher,
            pendingAlerts: alertId
              ? data.watcher.pendingAlerts.filter((a) => a.id !== alertId)
              : data.watcher.pendingAlerts,
          },
        };
      });
      if ("error" in result) return fail(result.error, result.status);
      return NextResponse.json(
        { success: true, message: "✅ SOP entry save ആയി.", ...deskView(result, username, isAdmin) },
        { headers: NO_STORE },
      );
    }

    if (action === "sop-delete" || action === "alert-dismiss") {
      const id = String(body?.id ?? "").trim();
      const result = await mutate(db, username, (data) =>
        action === "sop-delete"
          ? { ...data, sopEntries: data.sopEntries.filter((s) => s.id !== id) }
          : {
              ...data,
              watcher: {
                ...data.watcher,
                pendingAlerts: data.watcher.pendingAlerts.filter((a) => a.id !== id),
              },
            },
      );
      if ("error" in result) return fail(result.error, result.status);
      return NextResponse.json(
        { success: true, ...deskView(result, username, isAdmin) },
        { headers: NO_STORE },
      );
    }

    return fail("അറിയാത്ത action.", 400);
  } catch (error) {
    console.error("[tips-aadhaar] POST failed:", error);
    return fail("Save ചെയ്യാൻ കഴിഞ്ഞില്ല. വീണ്ടും try ചെയ്യൂ.", 500);
  }
}
