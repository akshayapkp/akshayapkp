"use client";

import StaffToolPage from "@/app/components/StaffToolPage";
import PhotoStudioTool from "@/app/dashboard/tools/PhotoStudioTool";

export default function Page() {
  return (
    <StaffToolPage title="Photo Studio">
      {(onBack) => <PhotoStudioTool standalone onClose={onBack} />}
    </StaffToolPage>
  );
}
