"use client";

import StaffToolPage from "@/app/components/StaffToolPage";
import JpgTool from "./JpgTool";

export default function Page() {
  return (
    <StaffToolPage title="JPG Tool" backHref="/dashboard/tools-hub" backLabel="Back to Tools">
      {() => <JpgTool />}
    </StaffToolPage>
  );
}
