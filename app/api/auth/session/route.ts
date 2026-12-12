import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { verifyResumeSessionToken, resumeSessionCookie } from "@/lib/resume-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const jar = await cookies();
  const session = verifyResumeSessionToken(jar.get(resumeSessionCookie.name)?.value);
  if (!session) return NextResponse.json({ authenticated: false }, { status: 401, headers: { "Cache-Control": "no-store" } });
  return NextResponse.json({
    authenticated: true,
    username: session.username,
    role: session.role,
  }, { headers: { "Cache-Control": "no-store" } });
}
