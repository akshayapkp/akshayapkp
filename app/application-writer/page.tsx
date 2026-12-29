"use client";

/* Staff shell (Back to Tools + Petty) around the iframe editor.
   The editor's own app bar keeps its actions (theme / new letter /
   saved letters) but its duplicate brand + Back button are hidden
   same-origin on load, so the shell header is the single
   back/title header. The A4 fit preview scales to the remaining
   height inside the iframe, unchanged. */

import StaffToolPage from "@/app/components/StaffToolPage";
import type { SyntheticEvent } from "react";

function hideDuplicateHeader(event: SyntheticEvent<HTMLIFrameElement>) {
  try {
    const doc = event.currentTarget.contentDocument;
    if (!doc) return;
    const style = doc.createElement("style");
    style.textContent =
      ".appbar .brand,#backTop{display:none!important}.appbar{justify-content:flex-end!important}";
    doc.head.appendChild(style);
  } catch {
    /* editor still works with its own header */
  }
}

export default function ApplicationWriterPage() {
  return (
    <StaffToolPage title="Application Writer" backHref="/dashboard/tools-hub" backLabel="Back to Tools">
      {() => (
        <iframe
          title="Application Writer"
          src="/application-writer/index.html"
          onLoad={hideDuplicateHeader}
          className="block h-full w-full border-0"
          referrerPolicy="same-origin"
        />
      )}
    </StaffToolPage>
  );
}
