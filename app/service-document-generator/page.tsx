"use client";

import StaffToolPage from "@/app/components/StaffToolPage";
import ServiceDocumentGeneratorTool from "@/app/dashboard/tools/ServiceDocumentGeneratorTool";

export default function Page() {
  return (
    <StaffToolPage title="Service Document Generator">
      {(onBack) => <ServiceDocumentGeneratorTool standalone onClose={onBack} />}
    </StaffToolPage>
  );
}
