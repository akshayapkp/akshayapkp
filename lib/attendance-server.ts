/* Server-only helpers shared by the attendance API routes.
   Never import this from a client component: it uses the service-role key. */
import { createHash, timingSafeEqual } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { effectiveLateMinutes, istNowParts } from "@/lib/attendance-core";

export function attendanceDb(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export function todayInKerala(): string {
  return istNowParts().dateKey;
}

export function minutesNowInKerala(): number {
  return istNowParts().minutes;
}

export function formatIstTime(value: string | null): string {
  if (!value) return "--";
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(new Date(value));
}

export function presentAttendance(row: any) {
  return {
    id: row.id,
    staffName: row.staff_name,
    role: row.staff_role,
    date: row.attendance_date,
    timestamp: row.login_at,
    loginTime: formatIstTime(row.login_at),
    logoutTime: formatIstTime(row.logout_at),
    lateMinutes: effectiveLateMinutes(row),
    earlyLogoutMinutes: Number(row.early_logout_minutes || 0),
    loginStatus: effectiveLateMinutes(row) > 0 ? "late" : (row.login_status || "on_time"),
    logoutStatus: row.logout_status || (row.logout_at ? "on_time" : "pending"),
    source: row.source,
  };
}

/**
 * The printed office QR carries the permanent token; only its SHA-256 hash
 * is compared here (constant-time). Every public attendance endpoint
 * (staff list, today's status, mark) requires this token, so the QR link
 * cannot be probed or reused from a guessed URL without the real code.
 * Rotating the token (admin) changes the hash and the old QR stops working.
 */
export async function isValidQrToken(
  db: SupabaseClient,
  token: string
): Promise<boolean> {
  if (!token || token.length < 20 || token.length > 200) return false;
  const { data } = await db
    .from("staff_attendance_settings")
    .select("permanent_qr_token_hash")
    .eq("id", true)
    .single();
  const stored = String(data?.permanent_qr_token_hash || "");
  if (!stored) return false;
  const hash = createHash("sha256").update(token).digest("hex");
  const a = Buffer.from(hash, "utf8");
  const b = Buffer.from(stored, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

export const INVALID_QR_ERROR =
  "ഈ QR Code ശരിയല്ല. ഓഫീസിൽ സ്ഥാപിച്ചിരിക്കുന്ന Attendance QR Code സ്കാൻ ചെയ്യുക. (Invalid QR — please scan the office Attendance QR.)";

/* ---- Device staff lock -------------------------------------------------
   After a phone first marks attendance, the server sets an httpOnly cookie
   binding that browser to that staff member (HMAC keyed by the stored QR
   token hash, so no new secret is needed and rotating the QR invalidates
   old device bindings). Clearing localStorage alone therefore does not
   free the phone to pick another name; changing staff needs the admin PIN
   (see /api/attendance/device-change), which clears this cookie. Limits:
   a different phone/browser can still make its own first selection, and
   GPS + QR token are always required to mark. */
import { createHmac } from "node:crypto";

export const DEVICE_COOKIE = "akshaya_att_device";

async function qrTokenHash(db: SupabaseClient): Promise<string> {
  const { data } = await db
    .from("staff_attendance_settings")
    .select("permanent_qr_token_hash")
    .eq("id", true)
    .single();
  return String(data?.permanent_qr_token_hash || "");
}

function deviceSignature(staffId: string, key: string): string {
  return createHmac("sha256", key).update("att-device:" + staffId).digest("hex");
}

export async function makeDeviceCookieValue(
  db: SupabaseClient,
  staffId: string
): Promise<string | null> {
  const key = await qrTokenHash(db);
  if (!key) return null;
  return encodeURIComponent(staffId) + "." + deviceSignature(staffId, key);
}

/** Staff id this browser is locked to, or null when not locked/invalid. */
export async function deviceLockedStaffId(
  db: SupabaseClient,
  request: Request
): Promise<string | null> {
  const cookie = request.headers.get("cookie") || "";
  const match = new RegExp("(?:^|;\\s*)" + DEVICE_COOKIE + "=([^;]+)").exec(cookie);
  if (!match) return null;
  const value = decodeURIComponent(match[1]);
  const dot = value.lastIndexOf(".");
  if (dot < 1) return null;
  const staffId = decodeURIComponent(value.slice(0, dot));
  const signature = value.slice(dot + 1);
  const key = await qrTokenHash(db);
  if (!key) return null;
  const expected = deviceSignature(staffId, key);
  const a = Buffer.from(signature, "utf8");
  const b = Buffer.from(expected, "utf8");
  return a.length === b.length && timingSafeEqual(a, b) ? staffId : null;
}

export function deviceCookieHeader(value: string): string {
  return `${DEVICE_COOKIE}=${value}; Path=/; Max-Age=${60 * 60 * 24 * 365}; HttpOnly; SameSite=Lax; Secure`;
}

export function clearDeviceCookieHeader(): string {
  return `${DEVICE_COOKIE}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax; Secure`;
}

export function hashDevicePin(pin: string): string {
  return createHash("sha256").update("att-device-pin:" + pin).digest("hex");
}
