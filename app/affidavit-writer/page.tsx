"use client";

import { isSessionFromToday } from "@/lib/session-date";
import { useEffect, useState } from "react";

export default function AffidavitWriterPage() {
  const [src, setSrc] = useState("");

  useEffect(() => {
    try {
      const user = JSON.parse(localStorage.getItem("loggedInUser") || "{}");
      if (!user?.username || !isSessionFromToday()) {
        window.location.replace("/login");
        return;
      }
      const role = String(user.role || "staff").toLowerCase();
      setSrc(`/affidavit-writer/index.html?role=${encodeURIComponent(role)}`);
    } catch {
      window.location.replace("/login");
    }
  }, []);

  return (
    <main className="h-[100dvh] min-h-0 w-full overflow-hidden bg-slate-100">
      {src ? (
        <iframe
          title="Akshaya PKP Affidavit and Form Writer"
          src={src}
          className="block h-full w-full border-0"
          referrerPolicy="same-origin"
        />
      ) : (
        <div className="flex h-full items-center justify-center text-sm text-slate-500">
          Loading Affidavit Writer…
        </div>
      )}
    </main>
  );
}
