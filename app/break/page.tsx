"use client";

import StaffToolPage from "@/app/components/StaffToolPage";
import Break from "./Break";

export default function Page() {
  return (
    <StaffToolPage title="Break" backHref="/dashboard/tools-hub" backLabel="Back to Tools">
      {() => <Break />}
    </StaffToolPage>
  );
}
