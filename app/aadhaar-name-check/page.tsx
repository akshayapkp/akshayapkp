"use client";

import StaffToolPage from "@/app/components/StaffToolPage";
import AadhaarNameChangePage from "@/app/dashboard/tools/aadhaar-name-change/page";

export default function Page() {
  return (
    <StaffToolPage title="Aadhaar Name Check" backHref="/dashboard/tools-hub" backLabel="Back to Tools">
      {() => (
        <div className="h-full overflow-y-auto">
          <AadhaarNameChangePage />
        </div>
      )}
    </StaffToolPage>
  );
}
