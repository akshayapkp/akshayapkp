"use client";

/* Settings > Application Forms — Master Settings ONLY.
   Upload / connect Google Drive / delete forms. The full forms
   library (search, preview, print) stays on the dashboard
   Application Forms page — it is not repeated here. */

import { ApplicationFormsLibrary } from "@/app/dashboard/application-forms/ApplicationFormsLibrary";

export default function ApplicationFormsMasterSettingsPage() {
  return <ApplicationFormsLibrary masterOnly />;
}
