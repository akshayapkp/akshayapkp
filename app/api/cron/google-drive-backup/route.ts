import { NextRequest, NextResponse } from "next/server";
import { createResumeSessionToken, resumeSessionCookie } from "@/lib/resume-auth";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Vercel Cron invokes this endpoint. The generated short-lived signed admin
// session is used only for the existing server-side backup handler.
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized cron request." }, { status: 401 });
  }
  try {
    const origin = new URL(request.url).origin;
    const token = createResumeSessionToken("scheduled-backup", "admin");
    const response = await fetch(new URL("/api/admin/google-drive/backup", origin), {
      method: "POST",
      headers: { cookie: `${resumeSessionCookie.name}=${token}` },
      cache: "no-store",
    });
    const result = await response.json();
    return NextResponse.json(result, { status: response.status });
  } catch (error) {
    console.error("Scheduled Google Drive backup failed", error);
    return NextResponse.json({ error: "Scheduled backup failed." }, { status: 500 });
  }
}
