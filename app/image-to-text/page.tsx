"use client";

import StaffToolPage from "@/app/components/StaffToolPage";
import ImageToTextTool from "@/app/dashboard/tools/ImageToText";

export default function Page() {
  return (
    <StaffToolPage title="Image To Text" backHref="/dashboard/tools-hub" backLabel="Back to Tools">
      {(onBack) => <ImageToTextTool standalone onClose={onBack} />}
    </StaffToolPage>
  );
}
