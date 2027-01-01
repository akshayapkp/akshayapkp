/* Shared, pure attendance logic (no I/O) so the geofence, late/early and
   greeting rules can be unit-tested without a database or a phone.
   Used by the scan API (server decision) and the scan page (display). */

export type GeofenceCode = "inside" | "outside" | "low_accuracy";

export interface GeofenceDecision {
  allowed: boolean;
  code: GeofenceCode;
  /** Metres from the office centre, rounded for display. */
  distanceMeters: number;
  /** GPS accuracy radius reported by the phone, rounded for display. */
  accuracyMeters: number;
  radiusMeters: number;
  /** Accuracy allowance subtracted before comparing with the radius. */
  allowanceMeters: number;
  /** distance - allowance (never below 0); compared against the radius. */
  effectiveDistanceMeters: number;
}

/** A fix worse than this is too vague to prove presence at the centre. */
export const MAX_GPS_ACCURACY_METERS = 60;
/** Cap on how much of the accuracy radius we forgive (strict: centre is
 *  only ~300 sq ft, so allowance is kept as small as workable). */
export const MAX_ACCURACY_ALLOWANCE_METERS = 25;
/** Default geofence radius: smallest workable for indoor phone GPS. */
export const DEFAULT_RADIUS_METERS = 25;
export const MIN_RADIUS_METERS = 10;
export const MAX_RADIUS_METERS = 100;

export function haversineMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const rad = (n: number) => (n * Math.PI) / 180;
  const dLat = rad(lat2 - lat1);
  const dLng = rad(lng2 - lng1);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

/**
 * Centre-only decision, strictest workable for a ~300 sq ft centre:
 * accept when distance - min(accuracy, 25) <= radius (default 25 m).
 * Indoor phone GPS still errs 10-30 m, so a small 25 m allowance is kept —
 * with zero allowance staff standing inside would often be rejected.
 * A fix with accuracy worse than 60 m is rejected as too vague. Anyone
 * 80-100 m away is blocked even with good accuracy, and home/far always.
 */
export function geofenceDecision(input: {
  distanceMeters: number;
  accuracyMeters: number;
  radiusMeters: number;
}): GeofenceDecision {
  const distance = Math.max(0, input.distanceMeters);
  const accuracy = Math.max(0, input.accuracyMeters);
  const radius = Math.max(0, input.radiusMeters);
  const allowance = Math.min(accuracy, MAX_ACCURACY_ALLOWANCE_METERS);
  const effective = Math.max(0, distance - allowance);
  let code: GeofenceCode;
  if (effective > radius) code = "outside";
  else if (accuracy > MAX_GPS_ACCURACY_METERS) code = "low_accuracy";
  else code = "inside";
  return {
    allowed: code === "inside",
    code,
    distanceMeters: Math.round(distance),
    accuracyMeters: Math.round(accuracy),
    radiusMeters: radius,
    allowanceMeters: Math.round(allowance),
    effectiveDistanceMeters: Math.round(effective),
  };
}

/** "10:00" / "17:30:00" -> minutes since midnight (null when invalid). */
export function parseTimeToMinutes(value: string | null | undefined): number | null {
  const match = /^([01][0-9]|2[0-3]):([0-5][0-9])/.exec(String(value ?? "").trim());
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

export function lateMinutes(nowMinutes: number, openingMinutes: number): number {
  return Math.max(0, nowMinutes - openingMinutes);
}

/** Default office opening (10:00 IST) when no setting is stored. */
export const DEFAULT_OPENING_MINUTES = 10 * 60;

/**
 * Late minutes to display/report for a stored attendance row. Stored
 * value wins when positive (QR + dashboard both record it from the
 * configured opening time). Old dashboard rows were inserted with
 * late_minutes = 0 whatever the punch time, so for non-QR rows a zero
 * is re-derived from the punch time in IST past 10:00. QR rows keep
 * their stored zero (their opening time may differ from 10:00).
 */
export function effectiveLateMinutes(row: {
  late_minutes?: unknown;
  lateMinutes?: unknown;
  source?: unknown;
  login_at?: unknown;
  timestamp?: unknown;
}): number {
  const stored = Number(row?.late_minutes ?? row?.lateMinutes ?? 0);
  if (Number.isFinite(stored) && stored > 0) return Math.round(stored);
  if (String(row?.source || "").trim().toLowerCase() === "qr") return 0;
  const raw = row?.login_at ?? row?.timestamp;
  if (!raw) return 0;
  const text = String(raw).trim();
  // A naive timestamp (no timezone) is centre wall-clock time already.
  const naive = /^\d{4}-\d{2}-\d{2}[T ](\d{1,2}):(\d{2})/.exec(text);
  if (naive && !/(z|[+-]\d{2}:?\d{2})$/i.test(text)) {
    return lateMinutes(
      Number(naive[1]) * 60 + Number(naive[2]), DEFAULT_OPENING_MINUTES);
  }
  const when = new Date(text);
  if (Number.isNaN(when.getTime())) return 0;
  return lateMinutes(istNowParts(when).minutes, DEFAULT_OPENING_MINUTES);
}

export function earlyLogoutMinutes(nowMinutes: number, closingMinutes: number): number {
  return Math.max(0, closingMinutes - nowMinutes);
}

export interface Greeting {
  malayalam: string;
  english: string;
}

/** Time-of-day greeting for an IST hour (0-23). */
export function greetingForHour(hour: number): Greeting {
  if (hour >= 5 && hour < 12) return { malayalam: "സുപ്രഭാതം", english: "Good morning" };
  if (hour >= 12 && hour < 17) return { malayalam: "ശുഭ മധ്യാഹ്നം", english: "Good afternoon" };
  if (hour >= 17 && hour < 21) return { malayalam: "ശുഭ സന്ധ്യ", english: "Good evening" };
  return { malayalam: "ശുഭരാത്രി", english: "Good night" };
}

/** Current IST hour/minute/date parts, independent of the device timezone. */
export function istNowParts(date: Date = new Date()): {
  hour: number;
  minute: number;
  minutes: number;
  dateKey: string;
} {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  const hour = Number(values.hour) % 24;
  const minute = Number(values.minute);
  return {
    hour,
    minute,
    minutes: hour * 60 + minute,
    dateKey: `${values.year}-${values.month}-${values.day}`,
  };
}

export function initialsOf(name: string): string {
  const words = String(name || "").trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[words.length - 1][0]).toUpperCase();
}

/** Stable pleasant hue (0-359) per staff name, for avatar colours. */
export function avatarHue(name: string): number {
  let hash = 0;
  for (const ch of String(name || "")) hash = (hash * 31 + ch.charCodeAt(0)) % 360;
  return hash;
}
