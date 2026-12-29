"use client";

import StaffToolPage from "@/app/components/StaffToolPage";
import CustomerFormsStaff from "./CustomerFormsStaff";

export default function Page() {
  return (
    <StaffToolPage title="Customer Forms" backHref="/dashboard/tools-hub" backLabel="Back to Tools">
      {() => <CustomerFormsStaff />}
    </StaffToolPage>
  );
}
