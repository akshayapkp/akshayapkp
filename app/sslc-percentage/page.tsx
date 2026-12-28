"use client";

import StaffToolPage from "@/app/components/StaffToolPage";
import SSLCCalculatorTool from "@/app/dashboard/tools/SSLCCalculatorTool";

export default function Page() {
  return (
    <StaffToolPage title="SSLC Percentage">
      {(onBack) => <SSLCCalculatorTool standalone onClose={onBack} />}
    </StaffToolPage>
  );
}
