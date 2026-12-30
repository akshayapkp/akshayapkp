"use client";

import StaffToolPage from "@/app/components/StaffToolPage";
import ScreenShareTool from "./ScreenShareTool";

export default function Page() {
  return (
    <StaffToolPage title="Customer Screen Share" backHref="/dashboard/tools-hub" backLabel="Back to Tools">
      {() => <ScreenShareTool />}
    </StaffToolPage>
  );
}
