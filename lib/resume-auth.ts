import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

/* Staff session: valid only for the Asia/Kolkata calendar day it was
   issued on. The token carries that day (`day`) and expires at the next
   IST midnight, so a session can never survive past 12 AM IST — the
   next day always needs a fresh login, even if nobody clicked Logout.
   Tokens issued before this change have no `day` claim and are rejected,
   forcing one fresh login after deploy. */

export type ResumeSession = { username: string; role: string; exp: number; day: string };

const COOKIE_NAME = "akshaya_resume_session";
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000; // Asia/Kolkata is UTC+05:30, no DST.

export function getIstDayKey(date = new Date()) {
  const ist = new Date(date.getTime() + IST_OFFSET_MS);
  const year = ist.getUTCFullYear();
  const month = String(ist.getUTCMonth() + 1).padStart(2, "0");
  const day = String(ist.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function getNextIstMidnight(date = new Date()) {
  const ist = new Date(date.getTime() + IST_OFFSET_MS);
  return new Date(
    Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate() + 1) - IST_OFFSET_MS
  );
}

export function getSecondsUntilNextIstMidnight(date = new Date()) {
  return Math.max(1, Math.ceil((getNextIstMidnight(date).getTime() - date.getTime()) / 1000));
}

function secret() {
  const value = process.env.RESUME_SESSION_SECRET;
  if (!value || value.length < 32) throw new Error("RESUME_SESSION_SECRET must be set to a random value of at least 32 characters.");
  return value;
}

function sign(payload: string) {
  return createHmac("sha256", secret()).update(payload).digest("base64url");
}

export function createResumeSessionToken(username: string, role: string) {
  const now = new Date();
  const payload = Buffer.from(JSON.stringify({
    username,
    role,
    day: getIstDayKey(now),
    exp: Math.floor(getNextIstMidnight(now).getTime() / 1000),
  })).toString("base64url");
  return payload + "." + sign(payload);
}

export function verifyResumeSessionToken(token: string | undefined): ResumeSession | null {
  if (!token) return null;
  const [payload, signature] = token.split(".");
  if (!payload || !signature) return null;
  try {
    const expected = Buffer.from(sign(payload));
    const actual = Buffer.from(signature);
    if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;
    const session = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as ResumeSession;
    if (!session.username || !session.role || !session.exp) return null;
    // Day boundary: only today's (IST) token is valid. Missing day =
    // old-format token from before this change -> fresh login required.
    if (session.day !== getIstDayKey()) return null;
    if (session.exp <= Math.floor(Date.now() / 1000)) return null;
    return session;
  } catch {
    return null;
  }
}

export async function getResumeSession(): Promise<ResumeSession | null> {
  const jar = await cookies();
  return verifyResumeSessionToken(jar.get(COOKIE_NAME)?.value);
}

/* Cookie options with a dynamic maxAge that ends at the next IST
   midnight, matching the token expiry. */
export function resumeSessionCookieOptions() {
  return {
    maxAge: getSecondsUntilNextIstMidnight(),
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
  };
}

export const resumeSessionCookie = {
  name: COOKIE_NAME,
  get maxAge() {
    return getSecondsUntilNextIstMidnight();
  },
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/",
};
