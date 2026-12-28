"use client";

import StaffToolPage from "@/app/components/StaffToolPage";
import ResumeBuilder from "@/app/dashboard/tools/ResumeBuilder";

export default function Page() {
  return (
    <StaffToolPage title="Resume Builder">
      {() => (
        <div className="h-full min-h-0 overflow-hidden">
          <ResumeBuilder />
        </div>
      )}
    </StaffToolPage>
  );
}
