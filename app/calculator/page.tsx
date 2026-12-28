"use client";

import StaffToolPage from "@/app/components/StaffToolPage";
import CalculatorTool from "@/app/dashboard/tools/calculatol";

export default function Page() {
  return (
    <StaffToolPage title="Calculator">
      {(onBack) => (
        <div className="flex h-full items-start justify-center overflow-y-auto bg-gradient-to-br from-amber-50 via-white to-orange-50 p-4 pt-8 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950 sm:pt-12">
          <div className="w-full max-w-[420px]">
            <CalculatorTool onClose={onBack} />
          </div>
        </div>
      )}
    </StaffToolPage>
  );
}
