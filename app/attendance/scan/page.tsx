"use client";

import { useEffect, useMemo, useState } from "react";

type StaffOption = { id: string; staffId: string; name: string };
type Attendance = {
  staffName: string; date: string; loginTime: string; logoutTime: string;
  lateMinutes: number; earlyLogoutMinutes: number; loginStatus: string; logoutStatus: string;
};
type ApiResult = { success?: boolean; alreadyDone?: boolean; attendance?: Attendance; error?: string };
const SAVED_STAFF_KEY = "akshaya_pkp_attendance_staff_id";
function displayDate(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  return new Intl.DateTimeFormat("en-IN", { day: "2-digit", month: "long", year: "numeric", timeZone: "Asia/Kolkata" }).format(new Date(Date.UTC(year, month - 1, day, 6)));
}
function getPosition(): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error("This phone does not support location access."));
    navigator.geolocation.getCurrentPosition(resolve, () => reject(new Error("Location permission is required. Please allow location access and try again.")), { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
  });
}
export default function AttendanceScanPage() {
  const [staff, setStaff] = useState<StaffOption[]>([]);
  const [selectedStaffId, setSelectedStaffId] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [attendance, setAttendance] = useState<Attendance | null>(null);
  const [loadError, setLoadError] = useState("");
  const [message, setMessage] = useState("");
  const [token, setToken] = useState("");
  const [actionCompletedThisScan, setActionCompletedThisScan] = useState(false);

  useEffect(() => {
    setToken(new URLSearchParams(window.location.search).get("token") || "");
    fetch("/api/attendance/staff", { cache: "no-store" })
      .then(async r => { const p = await r.json(); if (!r.ok) throw new Error(p.error || "Staff list could not be loaded."); return p; })
      .then(p => {
        const options: StaffOption[] = Array.isArray(p.staff) ? p.staff : [];
        setStaff(options);
        const saved = localStorage.getItem(SAVED_STAFF_KEY) || "";
        setSelectedStaffId(options.some(x => x.id === saved) ? saved : "");
      })
      .catch(e => setLoadError(e instanceof Error ? e.message : "Unable to load staff."))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!selectedStaffId) { setAttendance(null); return; }
    fetch("/api/attendance/scan?staffId=" + encodeURIComponent(selectedStaffId), { cache: "no-store" })
      .then(async r => { const p = await r.json(); if (!r.ok) throw new Error(p.error || "Unable to load today's status."); setAttendance(p.attendance || null); })
      .catch(e => setLoadError(e instanceof Error ? e.message : "Unable to load today's status."));
  }, [selectedStaffId]);

  const selectedStaff = useMemo(() => staff.find(x => x.id === selectedStaffId) || null, [staff, selectedStaffId]);
  const action = attendance?.loginTime ? "logout" : "login";
  const mark = async () => {
    if (!selectedStaff || !token) { setMessage("ഓഫീസിൽ സ്ഥാപിച്ചിരിക്കുന്ന Attendance QR Code സ്കാൻ ചെയ്യുക."); return; }
    setSaving(true); setMessage("");
    try {
      const position = await getPosition();
      const response = await fetch("/api/attendance/scan", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ staffId: selectedStaff.id, token, action, latitude: position.coords.latitude, longitude: position.coords.longitude, accuracy: position.coords.accuracy }),
      });
      const payload: ApiResult = await response.json();
      if (!response.ok || !payload.success) throw new Error(payload.error || "Attendance could not be saved.");
      if (payload.attendance) {
        setAttendance(payload.attendance);
        const logs = JSON.parse(localStorage.getItem("staff_attendance_logs") || "[]");
        const key = selectedStaff.name.trim().toLowerCase() + "|" + payload.attendance.date;
        const next = (Array.isArray(logs) ? logs : []).filter((item: any) => String(item.staffName || "").trim().toLowerCase() + "|" + String(item.date || item.timestamp || "").slice(0,10) !== key);
        next.push({ ...payload.attendance, id: key, date: payload.attendance.date, source: "qr" });
        localStorage.setItem("staff_attendance_logs", JSON.stringify(next));
      }
      setActionCompletedThisScan(true);
      setMessage(action === "login" ? "Login successfully recorded. Please scan the office QR again for Logout." : "Logout successfully recorded. Attendance completed.");
    } catch (e) { setMessage(e instanceof Error ? e.message : "Something went wrong."); }
    finally { setSaving(false); }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-gradient-to-br from-slate-950 via-indigo-950 to-teal-950 p-4">
      <section className="w-full max-w-md overflow-hidden rounded-[28px] border border-white/20 bg-white shadow-2xl">
        <div className="bg-gradient-to-r from-indigo-700 via-teal-600 to-amber-500 px-6 py-7 text-center text-white">
          <p className="text-[11px] font-extrabold uppercase tracking-[0.2em] text-white/80">Akshaya Centre Pookiparamba</p>
          <h1 className="mt-2 text-2xl font-black tracking-tight">Akshaya Pookiparamb</h1>
          <p className="mt-1 text-sm font-semibold text-white/90">Staff Attendance</p>
          <p className="mt-3 text-xs text-white/80">Office: 10:00 AM – 05:30 PM</p>
        </div>
        <div className="p-6 sm:p-7">
          <label htmlFor="attendance-staff" className="mb-2 block text-sm font-extrabold text-slate-800">Select Your Name</label>
          <select id="attendance-staff" value={selectedStaffId} onChange={e => { setSelectedStaffId(e.target.value); localStorage.setItem(SAVED_STAFF_KEY, e.target.value); setMessage(""); }} disabled={loading || saving || staff.length === 0} className="h-14 w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 text-base font-semibold text-slate-800 outline-none focus:border-indigo-500 disabled:opacity-60">
            <option value="">{loading ? "Loading staff…" : "Select Your Name"}</option>
            {staff.map(x => <option key={x.id} value={x.id}>{x.name}{x.staffId ? " • " + x.staffId : ""}</option>)}
          </select>
          {loadError && <p className="mt-3 rounded-xl bg-rose-50 p-3 text-sm font-semibold text-rose-700">{loadError}</p>}
          {selectedStaff && attendance && <div className="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
            <p className="font-extrabold">LOGIN COMPLETED · {attendance.loginTime}</p>
            <p className="mt-1">{attendance.lateMinutes > 0 ? attendance.lateMinutes + " minutes late" : "On time"}</p>
            {attendance.logoutTime !== "--" && <><p className="mt-2 font-extrabold">LOGOUT · {attendance.logoutTime}</p><p>{attendance.earlyLogoutMinutes > 0 ? attendance.earlyLogoutMinutes + " minutes early" : "On time"}</p></>}
          </div>}
          {!actionCompletedThisScan && <button type="button" onClick={mark} disabled={!selectedStaff || saving || loading || !token || Boolean(attendance?.logoutTime && attendance.logoutTime !== "--")} className="mt-5 h-14 w-full rounded-2xl bg-gradient-to-r from-indigo-600 via-teal-600 to-amber-500 px-5 text-base font-black text-white shadow-lg disabled:cursor-not-allowed disabled:opacity-50">
            {saving ? "Checking location…" : action === "login" ? "LOGIN" : "LOGOUT"}
          </button>}
          {actionCompletedThisScan && <div role="status" className="mt-5 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-center text-sm font-bold text-emerald-800">
            {action === "logout" ? "Attendance completed. Thank you!" : "Login recorded. Please scan the office QR code again to Logout."}
          </div>}
          {!token && <p className="mt-3 rounded-xl bg-amber-50 p-3 text-sm font-semibold text-amber-800">QR Code ലഭ്യമല്ല. ഓഫീസിൽ സ്ഥാപിച്ചിരിക്കുന്ന സ്ഥിരം QR Code സ്കാൻ ചെയ്യുക.</p>}
          {message && <p role="status" className="mt-3 rounded-xl bg-slate-100 p-3 text-sm font-semibold text-slate-700">{message}</p>}
          {attendance && <p className="mt-3 text-center text-xs text-slate-500">{selectedStaff?.name} • {displayDate(attendance.date)}</p>}
        </div>
      </section>
    </main>
  );
}
