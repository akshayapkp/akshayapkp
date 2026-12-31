"use client";

/* Staff shell (Back to Tools + Petty) around the iframe editor.
   shell=1 tells the editor to hide its own top bar so there is a
   single header; opened directly it still shows its own. */

import StaffToolPage from "@/app/components/StaffToolPage";
import { useEffect, useState } from "react";

export default function AffidavitWriterPage() {
  const [src, setSrc] = useState("");

  useEffect(() => {
    let role = "staff";
    try {
      const user = JSON.parse(localStorage.getItem("loggedInUser") || "{}");
      role = String(user.role || "staff").toLowerCase();
    } catch {
      /* StaffToolPage handles the login gate */
    }
    const builder = new URLSearchParams(window.location.search).get("builder") === "1";
    setSrc(`/affidavit-writer/index.html?shell=1&role=${encodeURIComponent(role)}${builder ? "&builder=1" : ""}`);
  }, []);

  return (
    <StaffToolPage title="Affidavit & Form Writer" backHref="/dashboard/tools-hub" backLabel="Back to Tools">
      {() =>
        src ? (
          <iframe
            title="Affidavit and Form Writer"
            src={src}
            className="block h-full w-full border-0"
            referrerPolicy="same-origin"
          />
        ) : (
          <div className="flex h-full items-center justify-center text-sm text-slate-500">
            Loading Affidavit Writer…
          </div>
        )
      }
    </StaffToolPage>
  );
}
