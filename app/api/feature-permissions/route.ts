import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getResumeSession } from "@/lib/resume-auth";
import { mergePermissions } from "@/lib/feature-permissions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type PermissionItem = {
  id: string;
  featureName: string;
  accountantAccess: boolean;
  staffAccess: boolean;
  onlineStaffAccess: boolean;
};

async function adminDatabase() {
  const session = await getResumeSession();
  if (!session) {
    return { response: NextResponse.json({ error: "Please sign in again." }, { status: 401 }) };
  }
  if (String(session.role).toLowerCase() !== "admin") {
    return { response: NextResponse.json({ error: "Admin access required." }, { status: 403 }) };
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    return { response: NextResponse.json({ error: "Feature permissions database is not configured." }, { status: 503 }) };
  }

  return {
    db: createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    }),
  };
}

function isValidPermissions(value: unknown): value is PermissionItem[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > 100) return false;
  return value.every((item) =>
    item &&
    typeof item === "object" &&
    typeof item.id === "string" &&
    item.id.length <= 40 &&
    typeof item.featureName === "string" &&
    item.featureName.trim().length > 0 &&
    item.featureName.length <= 120 &&
    typeof item.accountantAccess === "boolean" &&
    typeof item.staffAccess === "boolean" &&
    typeof item.onlineStaffAccess === "boolean"
  );
}

export async function GET() {
  const auth = await adminDatabase();
  if ("response" in auth) return auth.response;

  const { data, error } = await auth.db
    .from("feature_permissions")
    .select("permissions, updated_at")
    .eq("id", 1)
    .maybeSingle();

  if (error) {
    console.error("[feature-permissions] GET failed:", error);
    return NextResponse.json({ error: "Could not load permissions from the central database." }, { status: 500 });
  }

  return NextResponse.json(
    { permissions: data?.permissions ?? null, updatedAt: data?.updated_at ?? null },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function PUT(request: Request) {
  const auth = await adminDatabase();
  if ("response" in auth) return auth.response;

  try {
    const body = await request.json();
    if (!isValidPermissions(body?.permissions)) {
      return NextResponse.json({ error: "Invalid feature permissions data." }, { status: 400 });
    }

    const { error } = await auth.db
      .from("feature_permissions")
      .upsert(
        {
          id: 1,
          // Always store the full catalog: missing/new keys take
          // their default (previous) visibility, saved values win.
          permissions: mergePermissions(body.permissions),
          updated_at: new Date().toISOString(),
        },
        { onConflict: "id" }
      );

    if (error) {
      console.error("[feature-permissions] PUT failed:", error);
      return NextResponse.json({ error: "Could not save permissions to the central database." }, { status: 500 });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[feature-permissions] Invalid PUT request:", error);
    return NextResponse.json({ error: "Invalid permissions request." }, { status: 400 });
  }
}
