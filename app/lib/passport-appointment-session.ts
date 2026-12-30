/* Server-side session store for Passport Seva appointment
   availability captcha-relay. The government session cookies +
   captcha sessionId never reach the browser; staff only gets an
   opaque session id and the captcha image, types the captcha, and
   we submit in the same government session — exactly the flow the
   official Check Appointment Availability page itself uses
   (verified 2026-12-30: cookies from getCaptchaImage are required
   on the submit call, otherwise the captcha is rejected). */

export type PassportSession = {
  cookies: string;
  upstreamSessionId: string;
  createdAt: number;
};

const TTL_MS = 5 * 60 * 1000;
const store = new Map<string, PassportSession>();

function prune() {
  const now = Date.now();
  for (const [id, session] of store) {
    if (now - session.createdAt > TTL_MS) store.delete(id);
  }
}

export function createPassportSession(
  cookies: string,
  upstreamSessionId: string
): string {
  prune();
  const id = crypto.randomUUID();
  store.set(id, { cookies, upstreamSessionId, createdAt: Date.now() });
  return id;
}

export function getPassportSession(id: string): PassportSession | null {
  prune();
  return store.get(id) ?? null;
}

export function deletePassportSession(id: string) {
  store.delete(id);
}
