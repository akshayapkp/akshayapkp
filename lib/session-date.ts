/* Staff login day boundary, Asia/Kolkata: a login is valid only on the
   IST calendar day it was made. At/after 12 AM IST the session is over
   and staff must log in fresh. The server token enforces the same rule
   (lib/resume-auth.ts); these helpers drive the client-side cleanup. */

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000; // Asia/Kolkata is UTC+05:30, no DST.

export function getLocalDateKey(date = new Date()) {
  const ist = new Date(date.getTime() + IST_OFFSET_MS);
  const year = ist.getUTCFullYear();
  const month = String(ist.getUTCMonth() + 1).padStart(2, "0");
  const day = String(ist.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function getMillisecondsUntilNextMidnight(date = new Date()) {
  const ist = new Date(date.getTime() + IST_OFFSET_MS);
  const nextMidnight =
    Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate() + 1) - IST_OFFSET_MS;
  return Math.max(1_000, nextMidnight - date.getTime());
}

export function clearLoginSession() {
  localStorage.removeItem("loggedInUser");
  localStorage.removeItem("loginSessionDate");
  window.dispatchEvent(new StorageEvent("storage", { key: "loggedInUser", newValue: null }));
}

export function isSessionFromToday() {
  return localStorage.getItem("loginSessionDate") === getLocalDateKey();
}

/* True when a stored login belongs to a previous IST day. A missing
   date is not stale by itself — the server session decides then. */
export function isSessionFromPreviousDay() {
  const stored = localStorage.getItem("loginSessionDate");
  return Boolean(stored) && stored !== getLocalDateKey();
}

/* Kill the HttpOnly server session cookie. Without this the cookie
   stays valid and /login bounces straight back to the dashboard —
   the old "logout aavunnilla" bug. keepalive lets it finish while
   the page navigates away. */
export function postServerLogout() {
  return fetch("/api/auth/logout", { method: "POST", keepalive: true }).catch(() => {});
}

/* Full client-side session expiry: server cookie + local keys. */
export function expireLoginSession() {
  clearLoginSession();
  localStorage.removeItem("akshayaLastActivity");
  void postServerLogout();
}

const PROTECTED_STAFF_PREFIXES = [
  "/dashboard",
  "/aadhaar-enrollment",
  "/aadhaar-name-check",
  "/affidavit-writer",
  "/application-writer",
  "/calculator",
  "/cash-counter",
  "/converter",
  "/customer-forms-staff",
  "/customer-screen-share",
  "/document-auto-crop",
  "/lamination",
  "/ai-poster",
  "/pdf-signer",
  "/dp-creator",
  "/image-to-text",
  "/income-update",
  "/passport-size",
  "/pdf-editor",
  "/pdf-tool",
  "/portal-websites",
  "/photo-studio",
  "/resume-builder",
  "/service-document-generator",
  "/sslc-percentage",
  "/status-center",
  "/tools",
  "/translator",
];

export function isProtectedStaffPath(pathname: string) {
  return PROTECTED_STAFF_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(prefix + "/")
  );
}
