"use client";

import StaffToolPage from "@/app/components/StaffToolPage";
import PortalWebsitesTool from "./PortalWebsitesTool";

export default function Page() {
  return (
    <StaffToolPage title="Portal Websites" backHref="/dashboard/tools-hub" backLabel="Back to Tools">
      {() => <PortalWebsitesTool />}
    </StaffToolPage>
  );
}
