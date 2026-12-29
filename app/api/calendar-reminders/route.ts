import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getResumeSession } from "@/lib/resume-auth";
import {
  MAX_REMINDERS,
  REMINDER_TYPES,
  addCustomType,
  addReminder,
  removeReminder,
  sanitiseCustomTypes,
  sanitiseReminders,
  setReminderDone,
  updateReminder,
  validateReminder,
  type CalendarReminder,
  type CustomReminderType,
} from "@/lib/calendar-reminders";

/* Calendar reminders shared across centre PCs, stored in the existing
   akshaya_shared_records table (same pattern as Portal Websites master,
   no new table/SQL). Staff session required for read AND write —
   reminders carry customer names + application numbers, so they must
   never reach the homepage or any public API. Mutations are applied
   server-side to the stored list (add/update/delete/done) so two PCs
   editing at once do not clobber each other's whole list. */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const STORAGE_KEY = "calendar-reminders";
const RECORD_ID = "master";
const MAX_BYTES = 300_000;
const NO_STORE = { "Cache-Control": "private, no-store, max-age=0" };

async function staffContext() {
  let session;
  try {
    session = await getResumeSession();
  } catch (error) {
    console.error("[calendar-reminders] Session check failed:", error);
    return {
      response: NextResponse.json(
        { error: "Login session could not be verified. Please sign in again." },
        { status: 503, headers: NO_STORE },
      ),
    };
  }
  if (!session)
    return {
      response: NextResponse.json(
        { error: "Please sign in again." },
        { status: 401, headers: NO_STORE },
      ),
    };
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key)
    return {
      response: NextResponse.json(
        { error: "Settings database is not configured." },
        { status: 503, headers: NO_STORE },
      ),
    };
  return {
    db: createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }),
    session,
  };
}

// Untyped Supabase client (no generated DB types in this project).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = ReturnType<typeof createClient<any>>;

interface ReminderStore {
  reminders: CalendarReminder[];
  customTypes: CustomReminderType[];
}

async function loadStore(db: Db): Promise<ReminderStore> {
  const { data, error } = await db
    .from("akshaya_shared_records")
    .select("payload")
    .eq("storage_key", STORAGE_KEY)
    .eq("record_id", RECORD_ID)
    .maybeSingle();
  if (error) throw error;
  const payload = (data?.payload ?? {}) as { reminders?: unknown; customTypes?: unknown };
  return {
    reminders: sanitiseReminders(payload.reminders ?? payload),
    customTypes: sanitiseCustomTypes(payload.customTypes),
  };
}

async function saveStore(db: Db, store: ReminderStore, username: string) {
  const { error } = await db.from("akshaya_shared_records").upsert(
    {
      storage_key: STORAGE_KEY,
      record_id: RECORD_ID,
      payload: {
        reminders: store.reminders.slice(0, MAX_REMINDERS),
        customTypes: store.customTypes.slice(0, 200),
      },
      updated_at: new Date().toISOString(),
      updated_by: username,
    },
    { onConflict: "storage_key,record_id" },
  );
  if (error) throw error;
}

export async function GET() {
  const auth = await staffContext();
  if ("response" in auth) return auth.response;
  try {
    const store = await loadStore(auth.db);
    return NextResponse.json(store, { headers: NO_STORE });
  } catch (error) {
    console.error("[calendar-reminders] GET failed:", error);
    return NextResponse.json(
      { error: "Reminders load ചെയ്യാൻ പറ്റിയില്ല." },
      { status: 500, headers: NO_STORE },
    );
  }
}

/**
 * POST { action: "add"|"update", reminder } |
 *      { action: "delete"|"done", id, done? }
 * Returns the full updated list.
 */
export async function POST(request: Request) {
  const auth = await staffContext();
  if ("response" in auth) return auth.response;
  try {
    const text = await request.text();
    if (text.length > MAX_BYTES)
      return NextResponse.json({ error: "Data വളരെ വലുതാണ്." }, { status: 413, headers: NO_STORE });
    let body: Record<string, unknown>;
    try {
      body = JSON.parse(text) as Record<string, unknown>;
    } catch {
      return NextResponse.json({ error: "Data ശരിയല്ല." }, { status: 400, headers: NO_STORE });
    }
    const action = body?.action;
    const store = await loadStore(auth.db);
    const current = store.reminders;
    let customTypes = store.customTypes;
    let next: CalendarReminder[];

    if (action === "add" || action === "update") {
      const validated = validateReminder(body.reminder);
      if (!validated.ok)
        return NextResponse.json({ error: validated.error }, { status: 400, headers: NO_STORE });
      // Staff-typed new type: save it shared so every PC sees it after.
      if (typeof body.customType === "string" && body.customType.trim()) {
        const added = addCustomType(customTypes, body.customType);
        customTypes = added.customTypes;
        validated.reminder.type = added.id;
        if (REMINDER_TYPES.some((t) => t.id === added.id)) {
          delete validated.reminder.typeLabel;
        } else {
          validated.reminder.typeLabel = added.label;
        }
      }
      const now = new Date().toISOString();
      const reminder: CalendarReminder = {
        ...validated.reminder,
        createdBy: validated.reminder.createdBy || auth.session.username,
        createdAt: validated.reminder.createdAt || now,
        updatedAt: now,
      };
      if (action === "add") {
        if (current.length >= MAX_REMINDERS)
          return NextResponse.json(
            { error: "Reminders നിറഞ്ഞു. പഴയവ delete ചെയ്യൂ." },
            { status: 400, headers: NO_STORE },
          );
        next = addReminder(current, reminder);
      } else {
        if (!current.some((r) => r.id === reminder.id))
          return NextResponse.json(
            { error: "ഈ reminder കണ്ടെത്താനായില്ല." },
            { status: 404, headers: NO_STORE },
          );
        next = updateReminder(current, reminder);
      }
    } else if (action === "add-type") {
      const label = typeof body.label === "string" ? body.label : "";
      if (!label.trim())
        return NextResponse.json({ error: "പുതിയ തരം എഴുതൂ." }, { status: 400, headers: NO_STORE });
      customTypes = addCustomType(customTypes, label).customTypes;
      next = current;
    } else if (action === "delete" || action === "done") {
      const id = typeof body.id === "string" ? body.id.slice(0, 64) : "";
      if (!id)
        return NextResponse.json({ error: "Reminder ശരിയല്ല." }, { status: 400, headers: NO_STORE });
      next =
        action === "delete"
          ? removeReminder(current, id)
          : setReminderDone(current, id, body.done === true);
    } else {
      return NextResponse.json({ error: "Action ശരിയല്ല." }, { status: 400, headers: NO_STORE });
    }

    await saveStore(auth.db, { reminders: next, customTypes }, auth.session.username);
    return NextResponse.json({ reminders: next, customTypes }, { headers: NO_STORE });
  } catch (error) {
    console.error("[calendar-reminders] POST failed:", error);
    return NextResponse.json(
      { error: "Reminder save ചെയ്യാൻ പറ്റിയില്ല." },
      { status: 500, headers: NO_STORE },
    );
  }
}

/**
 * PUT { reminders } — whole-list resync, used only to push a local
 * fallback list after a sync failure. Still fully sanitised server-side.
 */
export async function PUT(request: Request) {
  const auth = await staffContext();
  if ("response" in auth) return auth.response;
  try {
    const text = await request.text();
    if (text.length > MAX_BYTES)
      return NextResponse.json({ error: "Data വളരെ വലുതാണ്." }, { status: 413, headers: NO_STORE });
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      return NextResponse.json({ error: "Data ശരിയല്ല." }, { status: 400, headers: NO_STORE });
    }
    const reminders = sanitiseReminders(body);
    const customTypes = sanitiseCustomTypes(
      (body as { customTypes?: unknown } | null)?.customTypes,
    );
    await saveStore(auth.db, { reminders, customTypes }, auth.session.username);
    return NextResponse.json({ reminders, customTypes }, { headers: NO_STORE });
  } catch (error) {
    console.error("[calendar-reminders] PUT failed:", error);
    return NextResponse.json(
      { error: "Reminder save ചെയ്യാൻ പറ്റിയില്ല." },
      { status: 500, headers: NO_STORE },
    );
  }
}
