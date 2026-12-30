/* Server-side session store for PEARL (Registration) EC status
   captcha-relay. The government session cookies + tok never reach the
   browser; staff only gets an opaque session id and the captcha image,
   types the captcha, and we submit in the same government session —
   exactly the flow the official page itself uses.

   After a ready result the session is kept (15 min) only so the
   original signed EC PDF can be relayed through our server in the
   same PEARL session. The transaction number itself is never stored:
   only its SHA-256 hash, checked against the number staff re-send
   with the download request. The captcha stays single-use — a
   download-ready session cannot run another status search. */

import { createHash } from "node:crypto";

export type EcSession = {
  cookies: string;
  tok: string;
  createdAt: number;
  /** Captcha already spent on a status search. */
  used: boolean;
  /** Set when PEARL says the signed PDF is ready to download. */
  download: {
    transHash: string;
    capturedPath: string | null;
    expiresAt: number;
  } | null;
};

const CAPTCHA_TTL_MS = 5 * 60 * 1000;
const DOWNLOAD_TTL_MS = 15 * 60 * 1000;
const store = new Map<string, EcSession>();

function prune() {
  const now = Date.now();
  for (const [id, session] of store) {
    const captchaAlive = now - session.createdAt <= CAPTCHA_TTL_MS;
    const downloadAlive =
      session.download !== null && now <= session.download.expiresAt;
    if (!captchaAlive && !downloadAlive) store.delete(id);
  }
}

export function hashTransactionId(transactionId: string): string {
  return createHash("sha256")
    .update(transactionId.trim().toUpperCase())
    .digest("hex");
}

export function createEcSession(cookies: string, tok: string): string {
  prune();
  const id = crypto.randomUUID();
  store.set(id, {
    cookies,
    tok,
    createdAt: Date.now(),
    used: false,
    download: null,
  });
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

export function markEcSessionUsed(id: string) {
  const session = store.get(id);
  if (session) session.used = true;
}

export function markEcSessionForDownload(
  id: string,
  transactionId: string,
  capturedPath: string | null
) {
  const session = store.get(id);
  if (!session) return;
  session.used = true;
  session.download = {
    transHash: hashTransactionId(transactionId),
    capturedPath,
    expiresAt: Date.now() + DOWNLOAD_TTL_MS,
  };
}

export function deleteEcSession(id: string) {
  store.delete(id);
}
