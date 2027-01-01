// Asia/Kolkata date helpers (pure, server- and browser-safe).
// Notices/jobs/news dates must always be judged on the Kerala calendar
// day, never on the server's or the visitor's local timezone, and never
// frozen at build/SSR time (stale-cache bug, 2027-01-01: Dec 31 items
// still showed "ഇന്ന് അവസാനിക്കും" on Jan 1 morning).

export function todayInKerala(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/** Milliseconds from `now` until the next Asia/Kolkata midnight (+1s
 *  buffer so the new day has definitely started when the timer fires). */
export function msUntilNextKeralaMidnight(now: Date = new Date()): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const get = (type: string) =>
    Number(parts.find((p) => p.type === type)?.value ?? 0);
  const elapsedMs =
    ((get("hour") * 60 + get("minute")) * 60 + get("second")) * 1000 +
    now.getMilliseconds();
  return 86_400_000 - elapsedMs + 1000;
}

/** True when an ISO last-date (YYYY-MM-DD) is before Kerala today. */
export function isExpiredOn(lastDate: string | undefined, today: string): boolean {
  return !!lastDate && lastDate < today;
}
