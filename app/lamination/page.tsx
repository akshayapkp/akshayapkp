"use client";

import StaffToolPage from "@/app/components/StaffToolPage";
import LaminationTool from "./LaminationTool";

export default function Page() {
  return (
    <StaffToolPage title="Lamination & PVC" backHref="/dashboard/tools-hub" backLabel="Back to Tools">
      {() => <LaminationTool />}
    </StaffToolPage>
  );
}
