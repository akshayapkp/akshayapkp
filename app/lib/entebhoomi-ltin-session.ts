/* Server-side session store for Ente Bhoomi LTIN status captcha-relay.
   The government session cookies + CSRF token never reach the browser;
   staff only gets an opaque session id and the captcha image. */

export type EnteBhoomiSession = {
  cookies: string;
  csrf: string;
  createdAt: number;
};

const TTL_MS = 5 * 60 * 1000;
const store = new Map<string, EnteBhoomiSession>();

function prune() {
  const now = Date.now();
  for (const [id, session] of store) {
    if (now - session.createdAt > TTL_MS) store.delete(id);
  }
}

export function createEnteBhoomiSession(cookies: string, csrf: string): string {
  prune();
  const id = crypto.randomUUID();
  store.set(id, { cookies, csrf, createdAt: Date.now() });
  return id;
}

export function getEnteBhoomiSession(id: string): EnteBhoomiSession | null {
  prune();
  return store.get(id) ?? null;
}

export function deleteEnteBhoomiSession(id: string) {
  store.delete(id);
}
