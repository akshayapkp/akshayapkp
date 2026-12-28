"use client";

import StaffToolPage from "@/app/components/StaffToolPage";
import PassportSize from "@/app/dashboard/tools/PassportSize";

export default function Page() {
  return (
    <StaffToolPage title="Passport Size">
      {(onBack) => <PassportSize standalone onClose={onBack} />}
    </StaffToolPage>
  );
}
