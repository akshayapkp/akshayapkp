"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { QRCodeSVG } from "qrcode.react";

type Settings = { office_latitude: number | null; office_longitude: number | null; radius_meters: number; opening_time: string; closing_time: string; qr_validity_seconds: number };
function currentLocation(): Promise<{ latitude: number; longitude: number; accuracy: number }> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error("This browser does not provide GPS location. Open this page in Safari or Chrome."));
    const explain = (error: GeolocationPositionError) => {
      if (error.code === 1) return new Error("Location permission is blocked. Allow Location for this website in iPhone Settings > Safari > Location.");
      if (error.code === 2) return new Error("GPS location is unavailable. Turn on Location Services and try near a window or outdoors.");
      if (error.code === 3) return new Error("GPS is taking too long. Keep this page open and tap Capture again.");
      return new Error("Unable to get GPS location. Please try again.");
    };
    const finish = (p: GeolocationPosition) => resolve({
      latitude: p.coords.latitude,
      longitude: p.coords.longitude,
      accuracy: p.coords.accuracy,
    });
    // Safari can take longer to obtain a high-accuracy fix. Try high accuracy first,
    // then allow a normal location fix rather than leaving the button waiting forever.
    navigator.geolocation.getCurrentPosition(
      finish,
      error => {
        if (error.code === 1) return reject(explain(error));
        navigator.geolocation.getCurrentPosition(
          finish,
          fallbackError => reject(explain(fallbackError)),
          { enableHighAccuracy: false, timeout: 25000, maximumAge: 60000 }
        );
      },
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 }
    );
  });
}
export default function AttendanceQrPage() {
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [settings, setSettings] = useState<Settings>({ office_latitude: null, office_longitude: null, radius_meters: 50, opening_time: "10:00", closing_time: "17:30", qr_validity_seconds: 60 });
  const [qrUrl, setQrUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [locationStatus, setLocationStatus] = useState("");
  const [locationLabel, setLocationLabel] = useState("Office location not set");

  useEffect(() => {
    try { const user = JSON.parse(localStorage.getItem("loggedInUser") || "null"); setAllowed(user?.role?.toLowerCase() === "admin"); }
    catch { setAllowed(false); }
    fetch("/api/attendance/settings", { cache: "no-store" }).then(async r => { const p = await r.json(); if (!r.ok) throw new Error(p.error || "Settings unavailable."); setSettings(p.settings); if (p.settings.office_latitude != null) setLocationLabel(Number(p.settings.office_latitude).toFixed(6) + ", " + Number(p.settings.office_longitude).toFixed(6)); }).catch(e => setNotice(e.message));
  }, []);

  const issueQr = useCallback(async () => {
    try {
      const response = await fetch("/api/attendance/qr-token", { method: "POST" });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Could not refresh QR.");
      setQrUrl(window.location.origin + "/attendance/scan?token=" + encodeURIComponent(payload.token));
      setNotice("QR refreshed. This code expires in " + payload.validForSeconds + " seconds.");
    } catch (e) { setNotice(e instanceof Error ? e.message : "Unable to create QR."); }
  }, []);

  useEffect(() => {
    if (!allowed || settings.office_latitude == null) return;
    issueQr();
    const timer = window.setInterval(issueQr, Math.max(30000, Number(settings.qr_validity_seconds || 60) * 1000 - 5000));
    return () => window.clearInterval(timer);
  }, [allowed, settings.office_latitude, settings.qr_validity_seconds, issueQr]);

  const saveSettings = async (latitude: number, longitude: number) => {
    setLocationStatus("GPS captured. Saving office coordinates to the database…");
    try {
      const response = await fetch("/api/attendance/settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ latitude, longitude, radiusMeters: settings.radius_meters, openingTime: settings.opening_time, closingTime: settings.closing_time, qrValiditySeconds: settings.qr_validity_seconds }) });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || "Database save failed (HTTP " + response.status + ").");
      setSettings(payload.settings);
      setLocationLabel(latitude.toFixed(6) + ", " + longitude.toFixed(6));
      setNotice("Office location saved successfully.");
      setLocationStatus("GPS accuracy: coordinates received and saved.");
    } catch (e) {
      const message = e instanceof Error ? e.message : "Unable to save settings.";
      setNotice(message);
      setLocationStatus("GPS was captured, but saving failed: " + message);
    } finally { setBusy(false); }
  };
  const captureOffice = async () => {
    setBusy(true); setNotice("");
    setLocationStatus("Getting GPS location… Please keep this page open.");
    try {
      const p = await currentLocation();
      setLocationStatus("GPS received (accuracy about " + Math.round(p.accuracy) + " metres).");
      await saveSettings(p.latitude, p.longitude);
    } catch (e) {
      const message = e instanceof Error ? e.message : "Unable to capture location.";
      setNotice(message);
      setLocationStatus(message);
      setBusy(false);
    }
  };
  const saveChanges = async () => {
    if (settings.office_latitude == null || settings.office_longitude == null) { setNotice("First capture the office GPS location."); return; }
    await saveSettings(settings.office_latitude, settings.office_longitude);
  };

  if (allowed === null) return <div className="p-8 text-sm text-slate-500">Loading…</div>;
  if (!allowed) return <div className="p-8 text-sm font-semibold text-rose-600">Admin access required.</div>;
  return (
    <main className="mx-auto w-full min-w-0 max-w-4xl space-y-5 overflow-x-hidden p-3 sm:space-y-6 sm:p-8">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
        <div><p className="text-xs font-bold uppercase tracking-widest text-indigo-600">Staff Management</p><h1 className="mt-1 text-2xl font-black text-slate-900">Office QR Attendance</h1><p className="mt-1 text-sm text-slate-500">Rotating QR + office GPS verification.</p></div>
        <Link href="/dashboard/staff-performance" className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-bold text-slate-700">Back</Link>
      </div>
      <section className="grid w-full min-w-0 grid-cols-1 gap-4 overflow-hidden rounded-3xl border border-slate-200 bg-white p-3 shadow-sm sm:gap-5 sm:p-5 md:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-4">
          <h2 className="text-lg font-black text-slate-900">Office & Shift Settings</h2>
          <div className="rounded-2xl bg-slate-50 p-4"><p className="text-xs font-bold uppercase text-slate-500">Saved office GPS</p><p className="mt-1 break-all text-sm font-semibold text-slate-800">{locationLabel}</p><button onClick={captureOffice} disabled={busy} className="mt-3 w-full rounded-xl bg-indigo-600 px-4 py-3 text-center text-sm font-bold leading-6 text-white disabled:opacity-50">{busy ? "Getting GPS / Saving Location…" : "Capture This Device's Office Location"}</button>{locationStatus && <p role="status" className="mt-3 rounded-xl border border-indigo-100 bg-indigo-50 p-3 text-sm font-semibold leading-6 text-indigo-900">{locationStatus}</p>}<p className="mt-2 text-xs text-slate-500">ഷോപ്പിനുള്ളിൽ നിന്ന് Admin ഫോണിലോ കമ്പ്യൂട്ടറിലോ ഈ ബട്ടൺ അമർത്തുക. Browser location permission അനുവദിക്കുക.</p></div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-sm font-bold text-slate-700">Opening time<input type="time" value={settings.opening_time} onChange={e => setSettings(s => ({ ...s, opening_time: e.target.value }))} className="mt-1 w-full rounded-xl border p-3"/></label>
            <label className="text-sm font-bold text-slate-700">Closing time<input type="time" value={settings.closing_time} onChange={e => setSettings(s => ({ ...s, closing_time: e.target.value }))} className="mt-1 w-full rounded-xl border p-3"/></label>
            <label className="text-sm font-bold text-slate-700">Office radius<select value={settings.radius_meters} onChange={e => setSettings(s => ({ ...s, radius_meters: Number(e.target.value) }))} className="mt-1 w-full rounded-xl border p-3"><option value={30}>30 metres</option><option value={50}>50 metres</option><option value={75}>75 metres</option><option value={100}>100 metres</option><option value={150}>150 metres</option><option value={200}>200 metres</option></select></label>
            <label className="text-sm font-bold text-slate-700">QR refresh<select value={settings.qr_validity_seconds} onChange={e => setSettings(s => ({ ...s, qr_validity_seconds: Number(e.target.value) }))} className="mt-1 w-full rounded-xl border p-3"><option value={30}>30 seconds</option><option value={60}>60 seconds</option><option value={90}>90 seconds</option><option value={120}>2 minutes</option><option value={180}>3 minutes</option><option value={300}>5 minutes</option></select></label>
          </div>
          <button onClick={saveChanges} disabled={busy || settings.office_latitude == null} className="rounded-xl bg-slate-900 px-5 py-3 text-sm font-black text-white disabled:opacity-50">Save Settings</button>
        </div>
        <div className="flex min-w-0 flex-col items-center justify-center rounded-2xl bg-slate-50 p-3 text-center sm:p-4">
          <p className="text-sm font-black text-slate-800">Current Office QR</p>
          <div className="mt-3 flex w-full max-w-[280px] items-center justify-center rounded-xl bg-white p-2">{qrUrl ? <QRCodeSVG value={qrUrl} size={240} level="H" includeMargin className="h-auto w-full max-w-[240px]"/> : <div className="flex aspect-square w-full items-center justify-center text-sm text-slate-400">Set office location to start</div>}</div>
          <p className="mt-3 text-xs text-slate-500">QR refreshes automatically. Expired screenshots cannot be used.</p>
          <button onClick={issueQr} disabled={!settings.office_latitude} className="mt-3 rounded-xl border bg-white px-4 py-2 text-sm font-bold text-slate-700 disabled:opacity-40">Refresh QR Now</button>
          <button onClick={() => window.print()} disabled={!qrUrl} className="mt-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-black text-white print:hidden disabled:opacity-40">Print QR Display</button>
        </div>
      </section>
      {notice && <p role="status" className="rounded-xl bg-indigo-50 p-3 text-sm font-semibold text-indigo-800">{notice}</p>}
      <p className="text-xs leading-5 text-slate-500">Important: GPS radius is a practical check, not foolproof anti-spoofing. Keep the QR screen inside the office. The QR URL is short-lived and attendance is validated on the server.</p>
      <style jsx global>{`@media print { body * { visibility: hidden !important; } main, main * { visibility: visible !important; } main { position: absolute; inset: 0; max-width: none; } a, button, input, select { display: none !important; } }`}</style>
    </main>
  );
}
