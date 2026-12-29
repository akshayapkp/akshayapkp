"use client";

import StaffToolPage from "@/app/components/StaffToolPage";
import LandAreaConverterTool from "@/app/dashboard/tools/ConverterTool";

export default function Page() {
  return (
    <StaffToolPage title="Converter Tool" backHref="/dashboard/tools-hub" backLabel="Back to Tools">
      {(onBack) => <LandAreaConverterTool standalone onClose={onBack} />}
    </StaffToolPage>
  );
}
