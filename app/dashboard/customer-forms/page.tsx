import { redirect } from "next/navigation";

/* Customer Forms moved to the standalone full-page staff tool
   (no dashboard sidebar). Old links/bookmarks land there. */
export default function Page() {
  redirect("/customer-forms-staff");
}
