"use client";

import StaffToolPage from "@/app/components/StaffToolPage";
import NameSlipTool from "./NameSlipTool";

export default function Page() {
  return (
    <StaffToolPage title="Name Slip" backHref="/dashboard/tools-hub" backLabel="Back to Tools">
      {() => <NameSlipTool />}
    </StaffToolPage>
  );
}
