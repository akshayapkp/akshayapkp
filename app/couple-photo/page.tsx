"use client";

import StaffToolPage from "@/app/components/StaffToolPage";
import CouplePhotoTool from "./CouplePhotoTool";

export default function Page() {
  return (
    <StaffToolPage title="Couple Photo" backHref="/dashboard/tools-hub" backLabel="Back to Tools">
      {() => <CouplePhotoTool />}
    </StaffToolPage>
  );
}
