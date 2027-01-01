"use client";

/* Website Analyzer tracker: mounted once in the root layout.
 * Counts staff tool opens (path -> registry feature, server-side)
 * and reports client errors. Public/customer pages map to no
 * feature and are ignored server-side; the beacon also requires a
 * staff session, so customers are never tracked here.
 * Client dedupe: same tool within 10 minutes counts once (server
 * dedupes too). Fire-and-forget — failures are silent. */

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { permissionForPath } from "@/lib/feature-permissions";

const DEDUPE_MS = 10 * 60 * 1000;

function beacon(body: Record<string, unknown>) {
  fetch("/api/website-analyzer/track", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    keepalive: true,
  }).catch(() => {});
}

export function reportAnalyzerError(path: string, message: string) {
  beacon({ type: "error", path, message: String(message || "").slice(0, 500) });
}

export default function AnalyzerTracker() {
  const pathname = usePathname();

  useEffect(() => {
    if (!pathname) return;
    const feature = permissionForPath(pathname);
    if (feature) {
      try {
        const key = `analyzer-seen:${feature}`;
        const last = Number(sessionStorage.getItem(key) || 0);
        if (Date.now() - last >= DEDUPE_MS) {
          sessionStorage.setItem(key, String(Date.now()));
          beacon({ type: "usage", path: pathname });
        }
      } catch {
        beacon({ type: "usage", path: pathname });
      }
    }
  }, [pathname]);

  useEffect(() => {
    const onError = (event: ErrorEvent) => {
      reportAnalyzerError(window.location.pathname, event.message || "Window error");
    };
    const onRejection = (event: PromiseRejectionEvent) => {
      const reason = event.reason;
      reportAnalyzerError(
        window.location.pathname,
        reason instanceof Error ? reason.message : String(reason || "Unhandled rejection"),
      );
    };
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, []);

  return null;
}
