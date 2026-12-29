"use client";

import StaffToolPage from "@/app/components/StaffToolPage";
import PdfSignerTool from "./PdfSignerTool";

export default function Page() {
  return (
    <StaffToolPage title="PDF Signer" backHref="/dashboard/tools-hub" backLabel="Back to Tools">
      {() => <PdfSignerTool />}
    </StaffToolPage>
  );
}
