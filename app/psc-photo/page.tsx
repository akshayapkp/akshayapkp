"use client";

import StaffToolPage from "@/app/components/StaffToolPage";
import PSCPhotoTool from "@/app/dashboard/tools/PSCPhotoTool";

export default function Page() {
  return (
    <StaffToolPage title="PSC Photo" backHref="/dashboard/tools-hub" backLabel="Back to Tools">
      {(onBack) => <PSCPhotoTool standalone onClose={onBack} />}
    </StaffToolPage>
  );
}
