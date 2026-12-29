"use client";

/* Staff Attendance scan page (opened from the printed office QR).
   Mobile-first: pick your name card, tap LOGIN/LOGOUT, phone GPS is checked
   on the server against the centre geofence. Malayalam + English. */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { avatarHue, greetingForHour, initialsOf, istNowParts } from "@/lib/attendance-core";

type StaffOption = { id: string; staffId: string; name: string };
type Attendance = {
  staffName: string; date: string; loginTime: string; logoutTime: string;
  lateMinutes: number; earlyLogoutMinutes: number; loginStatus: string; logoutStatus: string;
};
type ApiResult = {
  success?: boolean; alreadyDone?: boolean; attendance?: Attendance;
  error?: string; code?: string; distanceMeters?: number; accuracyMeters?: number;
};
type Phase = "loading" | "invalid" | "ready" | "locating" | "success" | "blocked";
type Blocked = { kind: "outside" | "low_accuracy" | "gps_denied" | "gps" | "error"; message: string; distanceMeters?: number };

const SAVED_STAFF_KEY = "akshaya_pkp_attendance_staff_id";
const SAVED_STAFF_COOKIE = "akshaya_att_staff";

function readSavedStaff(): string {
  try {
    const local = localStorage.getItem(SAVED_STAFF_KEY) || "";
    if (local) return local;
  } catch { /* private mode */ }
  const m = new RegExp("(?:^|;\\s*)" + SAVED_STAFF_COOKIE + "=([^;]+)").exec(document.cookie);
  return m ? decodeURIComponent(m[1]) : "";
}
function saveStaffLock(id: string) {
  try { localStorage.setItem(SAVED_STAFF_KEY, id); } catch { /* ignore */ }
  document.cookie = SAVED_STAFF_COOKIE + "=" + encodeURIComponent(id) +
    "; Path=/; Max-Age=" + 60 * 60 * 24 * 365 + "; SameSite=Lax";
}
function clearStaffLock() {
  try { localStorage.removeItem(SAVED_STAFF_KEY); } catch { /* ignore */ }
  document.cookie = SAVED_STAFF_COOKIE + "=; Path=/; Max-Age=0; SameSite=Lax";
}
const CONFETTI = Array.from({ length: 26 }, (_, i) => ({
  left: (i * 37) % 100,
  delay: (i % 9) * 0.09,
  hue: [262, 174, 42, 330, 199][i % 5],
  size: 6 + (i % 4) * 2,
  drift: ((i * 53) % 70) - 35,
}));

function displayDate(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit", month: "long", year: "numeric", timeZone: "Asia/Kolkata",
  }).format(new Date(Date.UTC(year, month - 1, day, 6)));
}

function getPosition(): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(Object.assign(new Error("unsupported"), { geoCode: 0 }));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      resolve,
      (err) => reject(Object.assign(new Error(err.message || "geo"), { geoCode: err.code })),
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 }
    );
  });
}

export default function AttendanceScanPage() {
  const [phase, setPhase] = useState<Phase>("loading");
  const [staff, setStaff] = useState<StaffOption[]>([]);
  const [selectedStaffId, setSelectedStaffId] = useState("");
  const [locked, setLocked] = useState(false);
  const [showChange, setShowChange] = useState(false);
  const [changePin, setChangePin] = useState("");
  const [changeError, setChangeError] = useState("");
  const [changing, setChanging] = useState(false);
  const [attendance, setAttendance] = useState<Attendance | null>(null);
  const [statusLoading, setStatusLoading] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [blocked, setBlocked] = useState<Blocked | null>(null);
  const [completedAction, setCompletedAction] = useState<"login" | "logout" | null>(null);
  const [alreadyDone, setAlreadyDone] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const tokenRef = useRef("");
  const blockedRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (phase === "blocked") blockedRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [phase]);

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const token = new URLSearchParams(window.location.search).get("token") || "";
    tokenRef.current = token;
    if (!token) { setPhase("invalid"); return; }
    fetch("/api/attendance/staff?token=" + encodeURIComponent(token), { cache: "no-store" })
      .then(async (r) => {
        const p = await r.json().catch(() => ({}));
        if (r.status === 403 || p.code === "invalid_token") { setPhase("invalid"); return null; }
        if (!r.ok) throw new Error(p.error || "Staff list could not be loaded.");
        return p;
      })
      .then((p) => {
        if (!p) return;
        const options: StaffOption[] = Array.isArray(p.staff) ? p.staff : [];
        setStaff(options);
        // Server device cookie wins; then this phone's saved selection.
        const saved = String(p.deviceStaffId || "") || readSavedStaff();
        if (options.some((x) => x.id === saved)) {
          setSelectedStaffId(saved);
          setLocked(true);
          saveStaffLock(saved);
        } else {
          setSelectedStaffId("");
          setLocked(false);
        }
        setPhase("ready");
      })
      .catch((e) => {
        setLoadError(e instanceof Error ? e.message : "Unable to load staff.");
        setPhase("ready");
      });
  }, []);

  const loadStatus = useCallback(async (staffId: string) => {
    if (!staffId) { setAttendance(null); return; }
    setStatusLoading(true);
    try {
      const r = await fetch(
        "/api/attendance/scan?staffId=" + encodeURIComponent(staffId) +
          "&token=" + encodeURIComponent(tokenRef.current),
        { cache: "no-store" }
      );
      const p = await r.json().catch(() => ({}));
      if (r.status === 403 || p.code === "invalid_token") { setPhase("invalid"); return; }
      if (!r.ok) throw new Error(p.error || "Unable to load today's status.");
      setAttendance(p.attendance || null);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : "Unable to load today's status.");
    } finally {
      setStatusLoading(false);
    }
  }, []);

  useEffect(() => { void loadStatus(selectedStaffId); }, [selectedStaffId, loadStatus]);

  const selectedStaff = useMemo(
    () => staff.find((x) => x.id === selectedStaffId) || null,
    [staff, selectedStaffId]
  );
  const hasLogin = Boolean(attendance?.loginTime && attendance.loginTime !== "--");
  const hasLogout = Boolean(attendance?.logoutTime && attendance.logoutTime !== "--");
  const nextAction: "login" | "logout" | "done" = !hasLogin ? "login" : !hasLogout ? "logout" : "done";

  const ist = istNowParts(now);
  const greeting = greetingForHour(ist.hour);
  const clock = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: true,
  }).format(now);
  const todayLabel = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata", weekday: "long", day: "numeric", month: "long",
  }).format(now);

  const selectStaff = (id: string) => {
    if (locked) return;
    setSelectedStaffId(id);
    setBlocked(null);
    setLoadError("");
  };

  const confirmLock = () => {
    if (!selectedStaffId) return;
    saveStaffLock(selectedStaffId);
    setLocked(true);
    setBlocked(null);
  };

  const changeStaff = async () => {
    setChanging(true);
    setChangeError("");
    try {
      const r = await fetch("/api/attendance/device-change", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: tokenRef.current, pin: changePin }),
      });
      const payload = await r.json().catch(() => ({}));
      if (!r.ok || !payload.success) {
        setChangeError(payload.error || "PIN പരിശോധിക്കാൻ കഴിഞ്ഞില്ല. (Could not verify PIN.)");
        return;
      }
      clearStaffLock();
      setLocked(false);
      setSelectedStaffId("");
      setAttendance(null);
      setShowChange(false);
      setChangePin("");
      setBlocked(null);
    } catch {
      setChangeError("നെറ്റ്‌വർക്ക് പ്രശ്നം. വീണ്ടും ശ്രമിക്കുക. (Network problem — retry.)");
    } finally {
      setChanging(false);
    }
  };

  const mark = async () => {
    if (!selectedStaff || nextAction === "done") return;
    const action = nextAction;
    setPhase("locating");
    setBlocked(null);
    try {
      const position = await getPosition();
      const response = await fetch("/api/attendance/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          staffId: selectedStaff.id,
          token: tokenRef.current,
          action,
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          accuracy: position.coords.accuracy,
        }),
      });
      const payload: ApiResult = await response.json().catch(() => ({}));
      if (payload.code === "invalid_token") { setPhase("invalid"); return; }
      if (!response.ok || !payload.success) {
        const kind = payload.code === "outside" ? "outside"
          : payload.code === "low_accuracy" ? "low_accuracy"
          : payload.code === "gps" ? "gps" : "error";
        setBlocked({
          kind,
          message: payload.error || "Attendance could not be saved. Please try again.",
          distanceMeters: payload.distanceMeters,
        });
        setPhase("blocked");
        return;
      }
      if (payload.attendance) {
        setAttendance(payload.attendance);
        try {
          const logs = JSON.parse(localStorage.getItem("staff_attendance_logs") || "[]");
          const key = selectedStaff.name.trim().toLowerCase() + "|" + payload.attendance.date;
          const next = (Array.isArray(logs) ? logs : []).filter(
            (item: any) =>
              String(item.staffName || "").trim().toLowerCase() + "|" +
                String(item.date || item.timestamp || "").slice(0, 10) !== key
          );
          next.push({ ...payload.attendance, id: key, date: payload.attendance.date, source: "qr" });
          localStorage.setItem("staff_attendance_logs", JSON.stringify(next));
        } catch { /* local mirror is best-effort; server record is authoritative */ }
      }
      setCompletedAction(action);
      setAlreadyDone(Boolean(payload.alreadyDone));
      setPhase("success");
    } catch (e: any) {
      if (e?.geoCode === 1) {
        setBlocked({
          kind: "gps_denied",
          message: "Location permission നൽകിയിട്ടില്ല. ബ്രൗസർ സെറ്റിംഗ്സിൽ ഈ സൈറ്റിന് Location അനുവദിച്ച് വീണ്ടും ശ്രമിക്കുക. (Location permission is off — allow Location for this site in browser settings, then retry.)",
        });
      } else {
        setBlocked({
          kind: "gps",
          message: "GPS ലൊക്കേഷൻ ലഭിച്ചില്ല. പ്രവേശന കവാടത്തിനോ ജനലിനോ അടുത്ത് നിന്ന് വീണ്ടും ശ്രമിക്കുക. (Could not get GPS — move near the entrance/window and retry.)",
        });
      }
      setPhase("blocked");
    }
  };

  const resetToReady = () => {
    setCompletedAction(null);
    setAlreadyDone(false);
    setBlocked(null);
    setPhase("ready");
    void loadStatus(selectedStaffId);
  };

  const successBadge = (() => {
    if (!attendance || !completedAction) return null;
    if (completedAction === "login")
      return attendance.lateMinutes > 0
        ? { text: `${attendance.lateMinutes} മിനിറ്റ് വൈകി · Late ${attendance.lateMinutes} min`, tone: "amber" }
        : { text: "സമയത്ത് എത്തി · On time", tone: "green" };
    return attendance.earlyLogoutMinutes > 0
      ? { text: `${attendance.earlyLogoutMinutes} മിനിറ്റ് നേരത്തെ · Early ${attendance.earlyLogoutMinutes} min`, tone: "amber" }
      : { text: "സമയത്ത് പൂർത്തിയാക്കി · On time", tone: "green" };
  })();

  return (
    <main className="att-scan relative flex min-h-dvh items-start justify-center overflow-hidden bg-[#171233] px-4 py-6 sm:items-center">
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <div className="att-blob att-blob-a" />
        <div className="att-blob att-blob-b" />
        <div className="att-blob att-blob-c" />
      </div>

      <section className="att-card relative w-full max-w-md overflow-hidden rounded-[30px] bg-white shadow-[0_30px_80px_rgba(0,0,0,0.45)]">
        {/* Header */}
        <header className="relative bg-gradient-to-br from-[#3b1d8f] via-[#5b21b6] to-[#0f766e] px-6 pb-5 pt-5 text-center text-white">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-3xl bg-white p-2 shadow-lg">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo.png" alt="AKSHAYA POOKIPARAMB logo" className="max-h-full max-w-full object-contain" />
          </div>
          <h1 className="mt-3 text-[22px] font-black leading-tight tracking-tight">AKSHAYA POOKIPARAMB</h1>
          <p className="text-sm font-bold text-white/85">സ്റ്റാഫ് അറ്റൻഡൻസ് · Staff Attendance</p>
          <div className="mt-3 flex items-center justify-center gap-2 text-[13px] font-semibold text-white/90">
            <span className="rounded-full bg-white/15 px-3 py-1">{greeting.malayalam} · {greeting.english}</span>
            <span className="rounded-full bg-black/25 px-3 py-1 tabular-nums" aria-label="Current time">{clock}</span>
          </div>
          <p className="mt-2 text-xs font-medium text-white/70">{todayLabel} · ഓഫീസ് 10:00 AM – 5:30 PM</p>
        </header>

        <div className="px-5 py-6 sm:px-7">
          {phase === "loading" && (
            <div className="py-10 text-center" role="status">
              <div className="att-spinner mx-auto" />
              <p className="mt-4 text-sm font-bold text-slate-600">ലോഡ് ചെയ്യുന്നു… Loading…</p>
            </div>
          )}

          {phase === "invalid" && (
            <div className="py-6 text-center" role="alert">
              <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-rose-50 text-4xl">🚫</div>
              <h2 className="mt-4 text-lg font-black text-slate-900">QR Code ശരിയല്ല</h2>
              <p className="mt-2 text-sm leading-6 text-slate-600">
                ഓഫീസിൽ സ്ഥാപിച്ചിരിക്കുന്ന Attendance QR Code സ്കാൻ ചെയ്യുക.
                <br />This QR is not valid. Please scan the Attendance QR placed inside the centre.
              </p>
              <p className="mt-3 rounded-2xl bg-amber-50 p-3 text-xs font-semibold leading-5 text-amber-800">
                പഴയ QR ആണെങ്കിൽ പുതിയ പോസ്റ്റർ സ്കാൻ ചെയ്യുക. If this is an old printout, scan the newest poster.
              </p>
            </div>
          )}

          {(phase === "ready" || phase === "blocked") && (
            <>
              <h2 className="text-base font-black text-slate-900">
                {locked
                  ? <>സ്വാഗതം <span className="font-bold text-slate-400">· Welcome</span></>
                  : <>നിങ്ങളുടെ പേര് തിരഞ്ഞെടുക്കുക <span className="font-bold text-slate-400">· Select your name</span></>}
              </h2>
              {!locked && (
                <p className="mt-1 text-xs font-semibold leading-5 text-slate-500">
                  ഒറ്റത്തവണ മാത്രം: നിങ്ങളുടെ പേര് തിരഞ്ഞെടുത്താൽ ഈ ഫോണിൽ ഇനി നിങ്ങളുടെ പേര് മാത്രമേ കാണിക്കൂ.
                  One-time: after you pick your name, this phone will show only your name.
                </p>
              )}
              {loadError && (
                <p className="mt-3 rounded-2xl bg-rose-50 p-3 text-sm font-semibold text-rose-700" role="alert">{loadError}</p>
              )}
              {staff.length === 0 && !loadError ? (
                <p className="mt-4 rounded-2xl bg-slate-50 p-4 text-center text-sm font-semibold text-slate-500">
                  സ്റ്റാഫ് പട്ടിക ലഭ്യമല്ല. അഡ്മിനെ അറിയിക്കുക. (Staff list unavailable.)
                </p>
              ) : (
                <div className={"mt-4 grid gap-3 " + (locked ? "grid-cols-1" : "grid-cols-2")} role="listbox" aria-label="Select your name">
                  {(locked ? staff.filter((x) => x.id === selectedStaffId) : staff).map((person) => {
                    const selected = person.id === selectedStaffId;
                    const hue = avatarHue(person.name);
                    return (
                      <button
                        key={person.id}
                        type="button"
                        role="option"
                        aria-selected={selected}
                        onClick={() => selectStaff(person.id)}
                        className={
                          "relative flex flex-col items-center gap-1.5 rounded-3xl border-2 px-3 py-3 text-center transition-all duration-200 active:scale-[0.97] " +
                          (selected
                            ? "border-violet-600 bg-violet-50 shadow-[0_10px_24px_rgba(109,40,217,0.18)]"
                            : "border-slate-200 bg-white hover:border-violet-300 hover:bg-violet-50/50")
                        }
                      >
                        {selected && (
                          <span className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full bg-violet-600 text-xs font-black text-white">✓</span>
                        )}
                        <span
                          aria-hidden
                          className="flex h-12 w-12 items-center justify-center rounded-full text-base font-black text-white shadow-inner"
                          style={{ background: `linear-gradient(135deg, hsl(${hue} 72% 52%), hsl(${(hue + 45) % 360} 72% 42%))` }}
                        >
                          {initialsOf(person.name)}
                        </span>
                        <span className="w-full truncate text-[15px] font-extrabold text-slate-900">{person.name}</span>
                        {person.staffId && <span className="text-[11px] font-bold uppercase tracking-wide text-slate-400">{person.staffId}</span>}
                      </button>
                    );
                  })}
                </div>
              )}

              {selectedStaff && (
                <div className="mt-5 rounded-3xl border border-slate-200 bg-slate-50 p-4" aria-live="polite">
                  <p className="text-xs font-black uppercase tracking-widest text-slate-400">
                    ഇന്നത്തെ നില · Today — {selectedStaff.name}
                  </p>
                  {statusLoading ? (
                    <p className="mt-2 text-sm font-semibold text-slate-500">പരിശോധിക്കുന്നു… Checking…</p>
                  ) : hasLogin ? (
                    <div className="mt-3 space-y-2 text-sm">
                      <p className="flex items-center justify-between font-bold text-slate-800">
                        <span>🟢 Login</span><span className="tabular-nums">{attendance!.loginTime}</span>
                      </p>
                      <p className={attendance!.lateMinutes > 0 ? "font-semibold text-amber-700" : "font-semibold text-emerald-700"}>
                        {attendance!.lateMinutes > 0
                          ? `${attendance!.lateMinutes} മിനിറ്റ് വൈകി · Late ${attendance!.lateMinutes} min`
                          : "സമയത്ത് എത്തി · On time"}
                      </p>
                      {hasLogout ? (
                        <>
                          <p className="flex items-center justify-between font-bold text-slate-800">
                            <span>🔴 Logout</span><span className="tabular-nums">{attendance!.logoutTime}</span>
                          </p>
                          <p className={attendance!.earlyLogoutMinutes > 0 ? "font-semibold text-amber-700" : "font-semibold text-emerald-700"}>
                            {attendance!.earlyLogoutMinutes > 0
                              ? `${attendance!.earlyLogoutMinutes} മിനിറ്റ് നേരത്തെ · Early ${attendance!.earlyLogoutMinutes} min`
                              : "സമയത്ത് പൂർത്തിയാക്കി · On time"}
                          </p>
                        </>
                      ) : (
                        <p className="font-semibold text-slate-500">Logout ബാക്കിയുണ്ട് · Logout pending</p>
                      )}
                    </div>
                  ) : (
                    <p className="mt-2 text-sm font-semibold text-slate-600">
                      ഇന്ന് Login ചെയ്തിട്ടില്ല · Not logged in yet today
                    </p>
                  )}
                </div>
              )}

              {blocked && (
                <div ref={blockedRef} className="mt-5 rounded-3xl border border-rose-200 bg-rose-50 p-5 text-center" role="alert">
                  <div className="text-4xl">{blocked.kind === "outside" ? "📍" : blocked.kind === "gps_denied" ? "🧭" : "⚠️"}</div>
                  {blocked.kind === "outside" && blocked.distanceMeters != null && (
                    <p className="mt-2 text-2xl font-black text-rose-700">
                      ~{blocked.distanceMeters} മീറ്റർ അകലെ
                      <span className="block text-sm font-bold text-rose-500">about {blocked.distanceMeters} m from the centre</span>
                    </p>
                  )}
                  <p className="mt-2 text-sm font-semibold leading-6 text-rose-800">{blocked.message}</p>
                  {(blocked.kind === "outside" || blocked.kind === "low_accuracy" || blocked.kind === "gps") && (
                    <p className="mt-2 text-xs font-semibold leading-5 text-rose-600">
                      പ്രവേശന കവാടത്തിനോ ജനലിനോ അടുത്ത് നിന്ന് വീണ്ടും ശ്രമിക്കുക.
                      Move near the entrance or a window, wait a few seconds, then retry.
                    </p>
                  )}
                </div>
              )}

              {selectedStaff && !locked ? (
                <button
                  type="button"
                  onClick={confirmLock}
                  className="mt-5 h-16 w-full rounded-3xl bg-gradient-to-r from-violet-700 via-fuchsia-600 to-teal-500 text-base font-black text-white shadow-xl shadow-violet-600/30 transition-all active:scale-[0.98]"
                >
                  ✓ ഇത് ഞാൻ തന്നെ — ഈ ഫോണിൽ lock ചെയ്യുക
                  <span className="block text-xs font-bold text-white/85">This is me — lock this phone to {selectedStaff.name}</span>
                </button>
              ) : selectedStaff && nextAction === "done" ? (
                <div className="mt-5 rounded-3xl bg-emerald-50 p-5 text-center" role="status">
                  <p className="text-3xl">✅</p>
                  <p className="mt-2 font-black text-emerald-900">ഇന്നത്തെ അറ്റൻഡൻസ് പൂർത്തിയായി</p>
                  <p className="text-sm font-semibold text-emerald-700">
                    Today&apos;s attendance is complete. നന്ദി, {selectedStaff.name}!
                  </p>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={mark}
                  disabled={!selectedStaff || statusLoading}
                  className={
                    "mt-5 h-16 w-full rounded-3xl text-lg font-black tracking-wide text-white shadow-xl transition-all active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40 " +
                    (nextAction === "logout"
                      ? "bg-gradient-to-r from-rose-600 via-orange-500 to-amber-500 shadow-orange-500/30"
                      : "bg-gradient-to-r from-violet-700 via-fuchsia-600 to-teal-500 shadow-violet-600/30")
                  }
                >
                  {!selectedStaff
                    ? "ആദ്യം പേര് തിരഞ്ഞെടുക്കുക · Select name"
                    : blocked
                      ? `വീണ്ടും ശ്രമിക്കുക · Retry ${nextAction === "logout" ? "LOGOUT" : "LOGIN"}`
                      : nextAction === "logout"
                        ? "LOGOUT മാർക്ക് ചെയ്യുക"
                        : "LOGIN മാർക്ക് ചെയ്യുക"}
                </button>
              )}
              <p className="mt-3 text-center text-[11px] font-medium leading-4 text-slate-400">
                സെന്ററിനുള്ളിൽ നിന്ന് മാത്രം മാർക്ക് ചെയ്യാം · Works only inside the centre (GPS checked)
              </p>
              {locked && !showChange && (
                <p className="mt-2 text-center">
                  <button type="button" onClick={() => { setShowChange(true); setChangeError(""); }}
                    className="text-xs font-bold text-slate-400 underline underline-offset-2">
                    ഞാൻ അല്ല / Change staff (Admin PIN വേണം)
                  </button>
                </p>
              )}
              {locked && showChange && (
                <div className="mt-4 rounded-3xl border border-amber-200 bg-amber-50 p-4">
                  <p className="text-sm font-black text-amber-900">Staff മാറ്റാൻ Admin PIN</p>
                  <p className="mt-1 text-xs font-semibold leading-5 text-amber-800">
                    ഈ ഫോൺ {selectedStaff?.name}-നായി lock ചെയ്തിരിക്കുന്നു. മറ്റൊരാളുടെ പേര് വെക്കാൻ Admin PIN നൽകുക.
                    This phone is locked to {selectedStaff?.name}. Enter the admin PIN to change.
                  </p>
                  <input
                    type="password" inputMode="numeric" autoComplete="off"
                    value={changePin}
                    onChange={(e) => setChangePin(e.target.value.replace(/\D/g, "").slice(0, 6))}
                    placeholder="Admin PIN"
                    aria-label="Admin PIN"
                    className="mt-3 h-12 w-full rounded-2xl border border-amber-300 bg-white px-4 text-center text-lg font-black tracking-[0.4em] text-slate-900 outline-none focus:border-amber-500"
                  />
                  {changeError && <p className="mt-2 text-xs font-bold leading-5 text-rose-700" role="alert">{changeError}</p>}
                  <div className="mt-3 flex gap-2">
                    <button type="button" onClick={changeStaff} disabled={changing || changePin.length < 4}
                      className="h-11 flex-1 rounded-2xl bg-amber-600 text-sm font-black text-white disabled:opacity-40">
                      {changing ? "പരിശോധിക്കുന്നു…" : "PIN ഉറപ്പാക്കി മാറ്റുക · Change"}
                    </button>
                    <button type="button" onClick={() => { setShowChange(false); setChangePin(""); setChangeError(""); }}
                      className="h-11 rounded-2xl border border-slate-300 bg-white px-4 text-sm font-black text-slate-600">
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </>
          )}

          {phase === "locating" && (
            <div className="py-8 text-center" role="status" aria-live="polite">
              <div className="att-radar mx-auto">
                <span className="att-radar-ring" />
                <span className="att-radar-ring att-radar-ring-2" />
                <span className="att-radar-ring att-radar-ring-3" />
                <span className="att-radar-dot">📍</span>
              </div>
              <h2 className="mt-6 text-lg font-black text-slate-900">ലൊക്കേഷൻ പരിശോധിക്കുന്നു…</h2>
              <p className="mt-1 text-sm font-semibold text-slate-500">
                Checking you are inside the centre — {selectedStaff?.name}
              </p>
              <p className="mt-3 text-xs font-medium text-slate-400">ഒരു നിമിഷം കാത്തിരിക്കുക · Please wait a moment</p>
            </div>
          )}

          {phase === "success" && attendance && (
            <div className="relative py-4 text-center" role="status">
              <div aria-hidden className="att-confetti">
                {CONFETTI.map((piece, i) => (
                  <span
                    key={i}
                    style={{
                      left: piece.left + "%",
                      width: piece.size,
                      height: piece.size * 0.55,
                      background: `hsl(${piece.hue} 85% 55%)`,
                      animationDelay: piece.delay + "s",
                      ["--drift" as any]: piece.drift + "px",
                    }}
                  />
                ))}
              </div>
              <svg className="att-check mx-auto" viewBox="0 0 96 96" width="104" height="104" aria-hidden>
                <circle className="att-check-circle" cx="48" cy="48" r="43" fill="none" stroke="#059669" strokeWidth="6" strokeLinecap="round" />
                <path className="att-check-mark" d="M30 50 L44 64 L68 36" fill="none" stroke="#059669" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              <h2 className="mt-4 text-xl font-black text-slate-900">
                {alreadyDone
                  ? "ഇതിനകം മാർക്ക് ചെയ്തിട്ടുണ്ട്"
                  : completedAction === "logout"
                    ? "Logout രേഖപ്പെടുത്തി!"
                    : "Login രേഖപ്പെടുത്തി!"}
              </h2>
              <p className="mt-1 text-sm font-bold text-slate-500">
                {alreadyDone ? "Already marked" : completedAction === "logout" ? "Logout recorded" : "Login recorded"}
                {" · "}{selectedStaff?.name}
              </p>
              <p className="mt-4 text-4xl font-black tabular-nums tracking-tight text-slate-900">
                {completedAction === "logout" ? attendance.logoutTime : attendance.loginTime}
              </p>
              {successBadge && (
                <span className={
                  "mt-3 inline-block rounded-full px-4 py-1.5 text-sm font-black " +
                  (successBadge.tone === "green" ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800")
                }>
                  {successBadge.text}
                </span>
              )}
              <p className="mt-3 text-xs font-semibold text-slate-400">{displayDate(attendance.date)}</p>
              <p className="mt-4 text-sm font-semibold leading-6 text-slate-600">
                {completedAction === "logout"
                  ? "ഇന്നത്തെ അറ്റൻഡൻസ് പൂർത്തിയായി. നന്ദി! 🙏 Today's attendance is complete."
                  : "ജോലി കഴിഞ്ഞാൽ Logout-നായി വീണ്ടും ഈ QR സ്കാൻ ചെയ്യുക. Scan this QR again at closing time for Logout."}
              </p>
              <button
                type="button"
                onClick={resetToReady}
                className="mt-5 h-12 w-full rounded-2xl border-2 border-violet-200 bg-violet-50 text-sm font-black text-violet-800 transition active:scale-[0.98]"
              >
                ശരി · Done
              </button>
            </div>
          )}
        </div>
      </section>

      <style jsx global>{`
        .att-card { animation: att-rise .55s cubic-bezier(.2,.9,.25,1.15) both; }
        @keyframes att-rise { from { opacity: 0; transform: translateY(26px) scale(.98); } to { opacity: 1; transform: none; } }
        .att-blob { position: absolute; border-radius: 9999px; filter: blur(60px); opacity: .55; }
        .att-blob-a { width: 340px; height: 340px; left: -110px; top: -90px; background: #7c3aed; animation: att-drift 14s ease-in-out infinite alternate; }
        .att-blob-b { width: 300px; height: 300px; right: -100px; top: 22%; background: #0d9488; animation: att-drift 18s ease-in-out infinite alternate-reverse; }
        .att-blob-c { width: 260px; height: 260px; left: 18%; bottom: -120px; background: #db2777; opacity: .35; animation: att-drift 16s ease-in-out infinite alternate; }
        @keyframes att-drift { from { transform: translate(0,0) scale(1); } to { transform: translate(46px,34px) scale(1.14); } }
        .att-spinner { width: 46px; height: 46px; border-radius: 9999px; border: 5px solid #ede9fe; border-top-color: #7c3aed; animation: att-spin .8s linear infinite; }
        @keyframes att-spin { to { transform: rotate(360deg); } }
        .att-radar { position: relative; width: 132px; height: 132px; }
        .att-radar-ring { position: absolute; inset: 0; border-radius: 9999px; border: 3px solid rgba(124,58,237,.55); animation: att-pulse 1.8s ease-out infinite; }
        .att-radar-ring-2 { animation-delay: .55s; }
        .att-radar-ring-3 { animation-delay: 1.1s; }
        @keyframes att-pulse { 0% { transform: scale(.28); opacity: .95; } 100% { transform: scale(1); opacity: 0; } }
        .att-radar-dot { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; font-size: 44px; animation: att-bob 1.1s ease-in-out infinite alternate; }
        @keyframes att-bob { from { transform: translateY(-4px); } to { transform: translateY(5px); } }
        .att-check-circle { stroke-dasharray: 271; stroke-dashoffset: 271; transform: rotate(-90deg); transform-origin: center; animation: att-draw .7s ease-out forwards; }
        .att-check-mark { stroke-dasharray: 60; stroke-dashoffset: 60; animation: att-draw .45s .55s ease-out forwards; }
        @keyframes att-draw { to { stroke-dashoffset: 0; } }
        .att-confetti { position: absolute; inset: -6px 0 auto 0; height: 190px; overflow: hidden; pointer-events: none; }
        .att-confetti span { position: absolute; top: -12px; border-radius: 2px; opacity: 0; animation: att-fall 1.7s ease-in forwards; }
        @keyframes att-fall { 0% { opacity: 0; transform: translate(0,-8px) rotate(0deg); } 12% { opacity: 1; } 100% { opacity: 0; transform: translate(var(--drift, 0px), 185px) rotate(560deg); } }
        @media (prefers-reduced-motion: reduce) {
          .att-card, .att-blob, .att-radar-ring, .att-radar-dot, .att-confetti span { animation: none !important; }
          .att-confetti { display: none; }
          .att-check-circle, .att-check-mark { animation: none !important; stroke-dashoffset: 0 !important; }
          .att-spinner { animation-duration: 2.4s; }
        }
      `}</style>
    </main>
  );
}
