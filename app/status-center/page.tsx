"use client";

import StaffToolPage from "@/app/components/StaffToolPage";
import StatusCenterTool from "@/app/dashboard/tools/StatusCenterTool";

export default function Page() {
  return (
    <StaffToolPage title="Status Center" backHref="/dashboard/tools-hub" backLabel="Back to Tools">
      {() => <StatusCenterTool />}
    </StaffToolPage>
  );
}
