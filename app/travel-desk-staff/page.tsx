"use client";

import StaffToolPage from "@/app/components/StaffToolPage";
import TravelDeskTool from "./TravelDeskTool";

export default function Page() {
  return (
    <StaffToolPage title="Travel Desk — ടിക്കറ്റ് ബുക്കിംഗ്" backHref="/dashboard/tools-hub" backLabel="Back to Tools">
      {() => <TravelDeskTool />}
    </StaffToolPage>
  );
}
