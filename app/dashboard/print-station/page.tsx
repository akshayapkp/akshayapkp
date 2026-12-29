import { redirect } from "next/navigation";

/* Print Station is a full-page staff tool (no dashboard sidebar),
   like /pdf-editor and /document-auto-crop. Old links land here. */
export default function PrintStationRedirect() {
  redirect("/print-station-admin");
}
