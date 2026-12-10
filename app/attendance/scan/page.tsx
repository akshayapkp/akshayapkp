"use client";

import { useEffect, useMemo, useState } from "react";

type StaffOption = { id: string; staffId: string; name: string };
type AttendanceResult = {
  success: boolean;
  alreadyMarked?: boolean;
  attendance?: { staffName: string; date: string; loginTime: string };
  error?: string;
};

const SAVED_STAFF_KEY = "akshaya_pkp_attendance_staff_id";

function displayDate(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  if (!year || !month || !day) return value;
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit", month: "long", year: "numeric", timeZone: "Asia/Kolkata",
  }).format(new Date(Date.UTC(year, month - 1, day, 6)));
}

export default function AttendanceScanPage() {
  const [staff, setStaff] = useState<StaffOption[]>([]);
  const [selectedStaffId, setSelectedStaffId] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<AttendanceResult | null>(null);
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    let active = true;
    fetch("/api/attendance/staff", { cache: "no-store" })
      .then(async (response) => {
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || "Staff list could not be loaded.");
        if (!active) return;
        const options: StaffOption[] = Array.isArray(payload.staff) ? payload.staff : [];
        setStaff(options);
        const savedId = localStorage.getItem(SAVED_STAFF_KEY) || "";
        setSelectedStaffId(options.some((item) => item.id === savedId) ? savedId : "");
      })
      .catch((error) => {
        if (active) setLoadError(error instanceof Error ? error.message : "Staff list could not be loaded.");
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const selectedStaff = useMemo(
    () => staff.find((item) => item.id === selectedStaffId) || null,
    [staff, selectedStaffId]
  );

  const markAttendance = async () => {
    if (!selectedStaff) return;
    setSaving(true);
    setResult(null);
    setLoadError("");
    try {
      const response = await fetch("/api/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ staffId: selectedStaff.id }),
      });
      const payload: AttendanceResult = await response.json();
      if (!response.ok || !payload.success) throw new Error(payload.error || "Attendance could not be marked.");
      localStorage.setItem(SAVED_STAFF_KEY, selectedStaff.id);
      if (payload.attendance) {
        const logs = JSON.parse(localStorage.getItem("staff_attendance_logs") || "[]");
        const attendance = {
          ...payload.attendance,
          role: "staff",
          source: "qr",
        };
        const key = selectedStaff.name.trim().toLowerCase() + "|" + payload.attendance.date;
        const next = (Array.isArray(logs) ? logs : []).filter((item: any) => {
          const itemDate = String(item.date || item.timestamp || "").slice(0, 10);
          return String(item.staffName || "").trim().toLowerCase() + "|" + itemDate !== key;
        });
        next.push(attendance);
        localStorage.setItem("staff_attendance_logs", JSON.stringify(next));
      }
      setResult(payload);
    } catch (error) {
      setResult({ success: false, error: error instanceof Error ? error.message : "Something went wrong." });
    } finally {
      setSaving(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-gradient-to-br from-slate-950 via-indigo-950 to-teal-950 p-4">
      <section className="w-full max-w-md overflow-hidden rounded-[28px] border border-white/20 bg-white shadow-2xl">
        <div className="bg-gradient-to-r from-indigo-700 via-teal-600 to-amber-500 px-6 py-7 text-center text-white">
          <p className="text-[11px] font-extrabold uppercase tracking-[0.2em] text-white/80">Akshaya Centre Pookiparamba</p>
          <h1 className="mt-2 text-2xl font-black tracking-tight">Akshaya PKP</h1>
          <p className="mt-1 text-sm font-semibold text-white/90">Staff Attendance</p>
        </div>

        <div className="p-6 sm:p-7">
          {result?.success ? (
            <div className="py-4 text-center" aria-live="polite">
              <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 text-3xl font-black text-emerald-600">✓</div>
              <h2 className="mt-4 text-xl font-black text-emerald-700">
                {result.alreadyMarked ? "Attendance Already Marked" : "Attendance Successfully Marked"}
              </h2>
              <p className="mt-5 text-4xl font-black tracking-tight text-slate-900">{result.attendance?.loginTime || "--:--"}</p>
              <p className="mt-3 text-sm font-bold text-slate-700">{result.attendance?.staffName || selectedStaff?.name}</p>
              <p className="mt-1 text-xs text-slate-500">{result.attendance?.date ? displayDate(result.attendance.date) : ""}</p>
            </div>
          ) : (
            <>
              <label htmlFor="attendance-staff" className="mb-2 block text-sm font-extrabold text-slate-800">Select Your Name</label>
              <select
                id="attendance-staff"
                value={selectedStaffId}
                onChange={(event) => {
                  setSelectedStaffId(event.target.value);
                  localStorage.setItem(SAVED_STAFF_KEY, event.target.value);
                  setResult(null);
                }}
                disabled={loading || saving || staff.length === 0}
                className="h-14 w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 text-base font-semibold text-slate-800 outline-none transition focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100 disabled:opacity-60"
              >
                <option value="">{loading ? "Loading staff…" : "Select Your Name"}</option>
                {staff.map((item) => (
                  <option key={item.id} value={item.id}>{item.name}{item.staffId ? ` • ${item.staffId}` : ""}</option>
                ))}
              </select>

              {loadError && <p className="mt-3 rounded-xl bg-rose-50 p-3 text-sm font-semibold text-rose-700">{loadError}</p>}
              {!loading && !loadError && staff.length === 0 && <p className="mt-3 text-sm text-slate-500">No staff names are available. Please contact the administrator.</p>}

              <button
                type="button"
                onClick={markAttendance}
                disabled={!selectedStaff || saving || loading}
                className="mt-5 h-14 w-full rounded-2xl bg-gradient-to-r from-indigo-600 via-teal-600 to-amber-500 px-5 text-base font-black text-white shadow-lg transition hover:brightness-105 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {saving ? "Marking Attendance…" : "Mark Attendance"}
              </button>
              {result?.error && <p className="mt-3 rounded-xl bg-rose-50 p-3 text-sm font-semibold text-rose-700" role="alert">{result.error}</p>}
            </>
          )}
        </div>
      </section>
    </main>
  );
}
