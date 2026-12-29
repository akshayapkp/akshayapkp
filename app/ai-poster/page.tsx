"use client";

import StaffToolPage from "@/app/components/StaffToolPage";
import AiPosterTool from "./AiPosterTool";

export default function Page() {
  return (
    <StaffToolPage title="AI Poster" backHref="/dashboard/tools-hub" backLabel="Back to Tools">
      {() => <AiPosterTool />}
    </StaffToolPage>
  );
}
