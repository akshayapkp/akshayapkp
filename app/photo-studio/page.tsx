"use client";

import StaffToolPage from "@/app/components/StaffToolPage";
import PhotoStudioTool from "@/app/dashboard/tools/PhotoStudioTool";

export default function Page() {
  return (
    <StaffToolPage title="Photo Studio" backHref="/dashboard/tools-hub" backLabel="Back to Tools">
      {(onBack) => <PhotoStudioTool standalone onClose={onBack} />}
    </StaffToolPage>
  );
}
