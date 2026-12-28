/* Server-side session store for PEARL (Registration) EC status
   captcha-relay. The government session cookies + tok never reach the
   browser; staff only gets an opaque session id and the captcha image,
   types the captcha, and we submit in the same government session —
   exactly the flow the official page itself uses. */

export type EcSession = {
  cookies: string;
  tok: string;
  createdAt: number;
};

const TTL_MS = 5 * 60 * 1000;
const store = new Map<string, EcSession>();

function prune() {
  const now = Date.now();
  for (const [id, session] of store) {
    if (now - session.createdAt > TTL_MS) store.delete(id);
  }
}

export function createEcSession(cookies: string, tok: string): string {
  prune();
  const id = crypto.randomUUID();
  store.set(id, { cookies, tok, createdAt: Date.now() });
  return id;
}

export function getEcSession(id: string): EcSession | null {
  prune();
  return store.get(id) ?? null;
}

export function updateEcSession(id: string, cookies: string, tok?: string) {
  const session = store.get(id);
  if (!session) return;
  session.cookies = cookies;
  if (tok) session.tok = tok;
}

export function deleteEcSession(id: string) {
  store.delete(id);
}
