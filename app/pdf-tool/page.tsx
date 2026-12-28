"use client";

import StaffToolPage from "@/app/components/StaffToolPage";
import PDFToolkitTool from "@/app/dashboard/tools/PDFTool";

export default function Page() {
  return (
    <StaffToolPage title="PDF Tool">
      {(onBack) => <PDFToolkitTool onClose={onBack} />}
    </StaffToolPage>
  );
}
