"use client";

import { Suspense } from "react";
import StaffToolPage from "@/app/components/StaffToolPage";
import SmsTool from "./SmsTool";

export default function Page() {
  return (
    <StaffToolPage title="SMS Notifications" backHref="/dashboard/tools-hub" backLabel="Back to Tools">
      {() => (
        <Suspense fallback={null}>
          <SmsTool />
        </Suspense>
      )}
    </StaffToolPage>
  );
}
