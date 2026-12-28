"use client";

import StaffToolPage from "@/app/components/StaffToolPage";
import CashCounterTool from "@/app/dashboard/tools/CashCounterTool";

export default function Page() {
  return (
    <StaffToolPage title="Cash Counter">
      {(onBack) => <CashCounterTool onClose={onBack} />}
    </StaffToolPage>
  );
}
