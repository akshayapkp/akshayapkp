"use client";

import StaffToolPage from "@/app/components/StaffToolPage";
import LandAreaConverterTool from "@/app/dashboard/tools/ConverterTool";

export default function Page() {
  return (
    <StaffToolPage title="Converter Tool">
      {(onBack) => <LandAreaConverterTool onClose={onBack} />}
    </StaffToolPage>
  );
}
