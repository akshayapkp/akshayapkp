"use client";

/* Aadhaar Enrollment replaces the old Aadhaar Gazette iframe tool.
   Live routes (/tools/aadhaar-gazette, /dashboard/tools/aadhaar-gazette,
   /tools/[tool] aadhaar-gazette) and the dashboard modal still import
   this file, so it stays as a thin wrapper rendering the Enrollment
   tool with the same onClose/standalone props. */

import AadhaarEnrollmentTool from "./AadhaarEnrollmentTool";

export default function AadhaarGazetteTool({
  onClose,
  standalone = false,
}: {
  onClose?: () => void;
  standalone?: boolean;
}) {
  if (standalone) {
    return (
      <div className="h-full min-h-0 w-full overflow-hidden [&>div]:h-full">
        <AadhaarEnrollmentTool onBack={onClose} />
      </div>
    );
  }
  return (
    <div className="fixed inset-0 z-[10001] flex items-center justify-center bg-slate-950/70 p-2 backdrop-blur-sm sm:p-4">
      <div className="h-[96vh] w-full max-w-[1120px] overflow-hidden rounded-2xl bg-slate-100 shadow-2xl [&>div]:h-full">
        <AadhaarEnrollmentTool onBack={onClose} />
      </div>
    </div>
  );
}
