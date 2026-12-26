import { readFile } from "node:fs/promises";
import path from "node:path";
import { getResumeSession } from "@/lib/resume-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Staff-only Resume Builder page. The builder files live in
// private/resume-builder (not public/) and are served only to a
// signed-in staff session, so the tool is no longer openly usable
// at a public URL.
export async function GET() {
  const session = await getResumeSession();
  if (!session) {
    return new Response(
      "<!DOCTYPE html><html lang=\"en\"><head><meta charset=\"utf-8\"><title>Sign in required</title></head>" +
        "<body style=\"font-family:system-ui,sans-serif;padding:2rem;color:#1e293b\">" +
        "<h1>Sign in required</h1><p>The Resume Builder is for AKSHAYA POOKIPARAMB staff only. " +
        "Please sign in through the dashboard, then open the Resume Builder again.</p>" +
        "<p><a href=\"/dashboard\">Go to Dashboard</a></p></body></html>",
      { status: 401, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } },
    );
  }
  const file = path.join(process.cwd(), "private", "resume-builder", "index.html");
  const html = await readFile(file, "utf8");
  return new Response(html, {
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
  });
}
