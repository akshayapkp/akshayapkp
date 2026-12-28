"use client";

import StaffToolPage from "@/app/components/StaffToolPage";
import IncomeAffidavitTool from "@/app/dashboard/tools/IncomeAffidavitTool";

export default function Page() {
  return (
    <StaffToolPage title="Income Affidavit" backHref="/dashboard/customer-forms">
      {(onBack) => <IncomeAffidavitTool onClose={onBack} fullPage />}
    </StaffToolPage>
  );
}
