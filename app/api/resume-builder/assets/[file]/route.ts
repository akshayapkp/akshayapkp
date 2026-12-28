import { readFile } from "node:fs/promises";
import path from "node:path";
import { getResumeSession } from "@/lib/resume-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CONTENT_TYPES: Record<string, string> = {
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
};

// Staff-only static assets for the Resume Builder (see ../app/route.ts).
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ file: string }> },
) {
  const session = await getResumeSession();
  if (!session) return new Response("Sign in required.", { status: 401 });
  const { file } = await params;
  // Basename only, no path traversal.
  if (!/^[A-Za-z0-9._-]+$/.test(file) || file.includes("..")) {
    return new Response("Not found.", { status: 404 });
  }
  const ext = path.extname(file).toLowerCase();
  const contentType = CONTENT_TYPES[ext];
  if (!contentType) return new Response("Not found.", { status: 404 });
  try {
    const body = await readFile(
      path.join(process.cwd(), "private", "resume-builder", "assets", file),
    );
    return new Response(new Uint8Array(body), {
      headers: { "Content-Type": contentType, "Cache-Control": "private, max-age=300" },
    });
  } catch {
    return new Response("Not found.", { status: 404 });
  }
}
