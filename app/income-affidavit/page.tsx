import { redirect } from "next/navigation";

// Old Income Affidavit staff tool removed; staff use Customer Forms
// (Income). The public customer QR page at /income-affidavit/customer
// is unchanged.
export default function Page() {
  redirect("/dashboard/customer-forms");
}
