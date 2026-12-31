"use client";

/* Visitors Count tracker: mounted once in the root layout. Counts
 * only public allowlisted pages (homepage, Smart Contacts, customer
 * forms/tools…); dashboard and staff tools return null from
 * pageGroupForPath and are never counted. A 60-second heartbeat
 * keeps "now on site" honest. Fire-and-forget: failures are silent
 * and never affect the page. */

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { pageGroupForPath } from "@/lib/visitors-core";

function ping(path: string) {
  fetch("/api/visitors", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ path }),
    keepalive: true,
  }).catch(() => {});
}

export default function VisitorTracker() {
  const pathname = usePathname();

  useEffect(() => {
    if (!pathname || !pageGroupForPath(pathname)) return;
    ping(pathname);
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") ping(pathname);
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [pathname]);

  return null;
}
