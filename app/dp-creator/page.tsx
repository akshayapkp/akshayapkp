"use client";

import StaffToolPage from "@/app/components/StaffToolPage";
import DpCreatorTool from "./DpCreatorTool";

export default function Page() {
  return (
    <StaffToolPage title="DP Creator" backHref="/dashboard/tools-hub" backLabel="Back to Tools">
      {() => <DpCreatorTool />}
    </StaffToolPage>
  );
}
