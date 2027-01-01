"use client";

import StaffToolPage from "@/app/components/StaffToolPage";
import TipsAadhaarTool from "./TipsAadhaarTool";

export default function Page() {
  return (
    <StaffToolPage
      title="Tips & Tricks + Aadhaar Desk"
      backHref="/dashboard/tools-hub"
      backLabel="Back to Tools"
    >
      {() => <TipsAadhaarTool />}
    </StaffToolPage>
  );
}
