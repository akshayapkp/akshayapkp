"use client";

import StaffToolPage from "@/app/components/StaffToolPage";
import PdfTools from "./PdfTools";

export default function Page() {
  return (
    <StaffToolPage title="PDF Tools" backHref="/dashboard/tools-hub" backLabel="Back to Tools">
      {() => <PdfTools />}
    </StaffToolPage>
  );
}
