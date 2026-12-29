"use client";

import StaffToolPage from "@/app/components/StaffToolPage";
import TranslatorTool from "@/app/dashboard/tools/TranslatorTool";

export default function Page() {
  return (
    <StaffToolPage title="Translator" backHref="/dashboard/tools-hub" backLabel="Back to Tools">
      {(onBack) => <TranslatorTool standalone onClose={onBack} />}
    </StaffToolPage>
  );
}
