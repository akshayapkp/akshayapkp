import { redirect } from "next/navigation";

/* Attendance QR settings moved into Settings (2026-12-29 round 3).
   Old links/bookmarks land on the new Settings page. */
export default function AttendanceQrRedirect() {
  redirect("/dashboard/settings/attendance-qr");
}
