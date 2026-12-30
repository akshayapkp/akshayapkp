"use client";

/* Admin: office GPS + shift settings, permanent attendance QR poster
   (print = poster only, A4/A5), and QR rotation. Lives in Settings
   (moved from Staff Performance, 2026-12-29 round 3; the old
   /dashboard/attendance-qr route redirects here). Admin-gated in the
   UI and every API behind it re-checks the admin session. */

import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { QRCodeSVG } from "qrcode.react";
import { confirmPopup } from "@/lib/components/AppPopup";

type Settings = {
  office_latitude: number | null;
  office_longitude: number | null;
  radius_meters: number;
  opening_time: string;
  closing_time: string;
  qr_validity_seconds: number;
};

function currentLocation(): Promise<{ latitude: number; longitude: number; accuracy: number }> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation)
      return reject(new Error("This browser does not provide GPS location. Open this page in Safari or Chrome."));
    const explain = (error: GeolocationPositionError) => {
      if (error.code === 1) return new Error("Location permission is blocked. Allow Location for this website in iPhone Settings > Safari > Location.");
      if (error.code === 2) return new Error("GPS location is unavailable. Turn on Location Services and try near a window or outdoors.");
      if (error.code === 3) return new Error("GPS is taking too long. Keep this page open and tap Capture again.");
      return new Error("Unable to get GPS location. Please try again.");
    };
    const finish = (p: GeolocationPosition) =>
      resolve({ latitude: p.coords.latitude, longitude: p.coords.longitude, accuracy: p.coords.accuracy });
    // Safari can take longer to obtain a high-accuracy fix. Try high accuracy
    // first, then allow a normal fix rather than leaving the button waiting.
    navigator.geolocation.getCurrentPosition(
      finish,
      (error) => {
        if (error.code === 1) return reject(explain(error));
        navigator.geolocation.getCurrentPosition(finish, (e) => reject(explain(e)), {
          enableHighAccuracy: false, timeout: 25000, maximumAge: 60000,
        });
      },
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 }
    );
  });
}

function timeLabel(hhmm: string) {
  const [h, m] = String(hhmm || "").split(":").map(Number);
  if (!Number.isFinite(h)) return hhmm;
  const suffix = h >= 12 ? "PM" : "AM";
  const hour = h % 12 === 0 ? 12 : h % 12;
  return `${hour}:${String(m || 0).padStart(2, "0")} ${suffix}`;
}

export default function AttendanceQrPage() {
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [settings, setSettings] = useState<Settings>({
    office_latitude: null, office_longitude: null, radius_meters: 25,
    opening_time: "10:00", closing_time: "17:30", qr_validity_seconds: 60,
  });
  const [qrUrl, setQrUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [rotating, setRotating] = useState(false);
  const [notice, setNotice] = useState("");
  const [locationStatus, setLocationStatus] = useState("");
  const [locationLabel, setLocationLabel] = useState("Office location not set");
  const [printRoot, setPrintRoot] = useState<HTMLElement | null>(null);
  const [devicePin, setDevicePin] = useState("");
  const [pinBusy, setPinBusy] = useState(false);

  /* Print portal at body level: printing shows ONLY the poster, untouched
     by dashboard sidebar/layout transforms. Hidden on screen. */
  useEffect(() => {
    const el = document.createElement("div");
    el.className = "att-print-root";
    document.body.appendChild(el);
    setPrintRoot(el);
    return () => { el.remove(); };
  }, []);

  useEffect(() => {
    try {
      const user = JSON.parse(localStorage.getItem("loggedInUser") || "null");
      setAllowed(user?.role?.toLowerCase() === "admin");
    } catch { setAllowed(false); }
    fetch("/api/attendance/settings", { cache: "no-store" })
      .then(async (r) => {
        const p = await r.json();
        if (!r.ok) throw new Error(p.error || "Settings unavailable.");
        setSettings(p.settings);
        if (p.settings.office_latitude != null)
          setLocationLabel(Number(p.settings.office_latitude).toFixed(6) + ", " + Number(p.settings.office_longitude).toFixed(6));
      })
      .catch((e) => setNotice(e.message));
  }, []);

  const loadQr = useCallback(async (rotate = false) => {
    const response = await fetch("/api/attendance/qr-token", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ rotate }),
    });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || "Could not load QR.");
    setQrUrl(window.location.origin + "/attendance/scan?token=" + encodeURIComponent(payload.token));
    return payload;
  }, []);

  useEffect(() => {
    if (allowed && settings.office_latitude != null) {
      loadQr()
        .then(() => setNotice("Permanent office QR Code ready. Print the poster and place it at the centre."))
        .catch((e) => setNotice(e instanceof Error ? e.message : "Unable to create QR."));
    }
  }, [allowed, settings.office_latitude, loadQr]);

  const rotateQr = async () => {
    const ok = await confirmPopup(
      "പുതിയ QR Code ഉണ്ടാക്കണോ?\n\n" +
      "പഴയ QR പോസ്റ്റർ (ഫോട്ടോ എടുത്തതും) ഇനി പ്രവർത്തിക്കില്ല. പുതിയ പോസ്റ്റർ പ്രിന്റ് ചെയ്ത് സെന്ററിൽ വെക്കണം.\n\n" +
      "Rotate QR? The old printed QR will stop working immediately — you must print and place the new poster."
    , { danger: false });
    if (!ok) return;
    setRotating(true);
    try {
      await loadQr(true);
      setNotice("✅ New QR created — old QR no longer works. Print the new poster and replace the old one at the centre.");
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Unable to rotate QR.");
    } finally { setRotating(false); }
  };

  const saveSettings = async (latitude: number, longitude: number) => {
    setLocationStatus("GPS captured. Saving office coordinates to the database…");
    try {
      const response = await fetch("/api/attendance/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          latitude, longitude,
          radiusMeters: settings.radius_meters,
          openingTime: settings.opening_time,
          closingTime: settings.closing_time,
          qrValiditySeconds: settings.qr_validity_seconds,
        }),
      });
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
    if (settings.office_latitude == null || settings.office_longitude == null) {
      setNotice("First capture the office GPS location.");
      return;
    }
    setBusy(true);
    await saveSettings(settings.office_latitude, settings.office_longitude);
  };

  if (allowed === null) return <div className="staff-fill items-center justify-center p-8 text-sm text-slate-500">Loading…</div>;
  if (!allowed) return <div className="staff-fill items-center justify-center p-8 text-center text-sm font-semibold text-rose-600">Admin access required.</div>;

  const renderPoster = (id: string) => (
          <div id={id} className="overflow-hidden rounded-[28px] bg-white shadow-xl ring-1 ring-slate-200">
            <div className="bg-gradient-to-br from-[#3b1d8f] via-[#5b21b6] to-[#0f766e] px-6 pb-5 pt-7 text-center text-white">
              <div className="mx-auto flex h-24 w-24 items-center justify-center rounded-[26px] bg-white p-2 shadow-lg">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/logo.png" alt="AKSHAYA POOKIPARAMB logo" className="max-h-full max-w-full object-contain" />
              </div>
              <h2 className="mt-3 text-[26px] font-black leading-tight tracking-tight">AKSHAYA POOKIPARAMB</h2>
              <p className="text-base font-bold text-white/90">സ്റ്റാഫ് അറ്റൻഡൻസ് · Staff Attendance</p>
              <p className="mt-1 text-sm font-semibold text-white/75">
                ഓഫീസ് സമയം · {timeLabel(settings.opening_time)} – {timeLabel(settings.closing_time)}
              </p>
            </div>
            <div className="px-6 py-6 text-center">
              <div className="mx-auto flex w-full max-w-[320px] items-center justify-center rounded-3xl border-4 border-violet-100 bg-white p-3">
                {qrUrl ? (
                  <QRCodeSVG value={qrUrl} size={300} level="H" includeMargin className="h-auto w-full" />
                ) : (
                  <div className="flex aspect-square w-full items-center justify-center p-6 text-sm font-semibold text-slate-400">
                    Set office location to start
                  </div>
                )}
              </div>
              <ol className="mx-auto mt-6 max-w-[340px] space-y-2.5 text-left text-[15px] font-bold leading-6 text-slate-800">
                <li>1️⃣ ഈ QR Code ഫോണിൽ സ്കാൻ ചെയ്യുക</li>
                <li>2️⃣ നിങ്ങളുടെ പേര് തിരഞ്ഞെടുക്കുക</li>
                <li>3️⃣ LOGIN / LOGOUT ബട്ടൺ അമർത്തുക</li>
              </ol>
              <p className="mt-2 text-sm font-semibold text-slate-500">Scan → Select your name → Mark Login / Logout</p>
              <p className="mt-5 rounded-2xl bg-violet-50 px-4 py-3 text-sm font-black leading-6 text-violet-900">
                📍 സെന്ററിനുള്ളിൽ നിന്ന് മാത്രം മാർക്ക് ചെയ്യാം
                <span className="block text-xs font-bold text-violet-600">Attendance works only inside the centre (GPS checked)</span>
              </p>
            </div>
          </div>
  );


  return (
    <main className="staff-fill mx-auto w-full min-w-0 max-w-6xl space-y-5 overflow-x-hidden p-3 sm:space-y-6 sm:p-8">
      <div className="att-admin-ui flex min-w-0 flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-violet-600">Settings · Staff &amp; Access</p>
          <h1 className="mt-1 text-2xl font-black text-slate-900">Attendance QR Settings</h1>
          <p className="mt-1 text-sm text-slate-500">
            Permanent QR poster + centre-only GPS verification (radius {settings.radius_meters} m).
          </p>
        </div>
        <Link href="/dashboard/settings" className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-bold text-slate-700">
          ← All Settings
        </Link>
      </div>

      <div className="staff-fill-main grid w-full min-w-0 grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_420px]">
        {/* Settings */}
        <section className="att-admin-ui min-w-0 space-y-4 rounded-3xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
          <h2 className="text-lg font-black text-slate-900">Office &amp; Shift Settings</h2>
          <div className="rounded-2xl bg-slate-50 p-4">
            <p className="text-xs font-bold uppercase text-slate-500">Saved office GPS</p>
            <p className="mt-1 break-all text-sm font-semibold text-slate-800">{locationLabel}</p>
            <button onClick={captureOffice} disabled={busy}
              className="mt-3 w-full rounded-xl bg-violet-600 px-4 py-3 text-center text-sm font-bold leading-6 text-white disabled:opacity-50">
              {busy ? "Getting GPS / Saving Location…" : "📍 Capture This Device's Office Location"}
            </button>
            {locationStatus && (
              <p role="status" className="mt-3 rounded-xl border border-violet-100 bg-violet-50 p-3 text-sm font-semibold leading-6 text-violet-900">
                {locationStatus}
              </p>
            )}
            <p className="mt-2 text-xs leading-5 text-slate-500">
              സെന്ററിനുള്ളിൽ നിന്ന് Admin ഫോണിലോ കമ്പ്യൂട്ടറിലോ ഈ ബട്ടൺ അമർത്തുക. Browser location permission അനുവദിക്കുക.
              Capture from inside the centre — staff can then mark only within the radius below.
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="text-sm font-bold text-slate-700">
              Opening time
              <input type="time" value={settings.opening_time}
                onChange={(e) => setSettings((s) => ({ ...s, opening_time: e.target.value }))}
                className="mt-1 w-full rounded-xl border p-3" />
            </label>
            <label className="text-sm font-bold text-slate-700">
              Closing time
              <input type="time" value={settings.closing_time}
                onChange={(e) => setSettings((s) => ({ ...s, closing_time: e.target.value }))}
                className="mt-1 w-full rounded-xl border p-3" />
            </label>
            <label className="text-sm font-bold text-slate-700">
              Office radius
              <select value={settings.radius_meters}
                onChange={(e) => setSettings((s) => ({ ...s, radius_meters: Number(e.target.value) }))}
                className="mt-1 w-full rounded-xl border p-3">
                {[10, 15, 20, 25, 30, 50, 75, 100].map((r) => (
                  <option key={r} value={r}>{r} metres</option>
                ))}
              </select>
            </label>
          </div>
          {settings.radius_meters > 25 && (
            <p className="rounded-2xl bg-amber-50 p-3 text-xs font-bold leading-5 text-amber-800" role="alert">
              ⚠️ Radius {settings.radius_meters} m വലുതാണ് — സെന്ററിന് പുറത്ത് നിന്നും mark ചെയ്യാൻ സാധ്യത കൂടും.
              25 m ആണ് ഈ സെന്ററിന് ശുപാർശ. Large radius lets staff mark from outside; 25 m is recommended.
            </p>
          )}
          <button onClick={saveChanges} disabled={busy || settings.office_latitude == null}
            className="rounded-xl bg-slate-900 px-5 py-3 text-sm font-black text-white disabled:opacity-50">
            Save Settings
          </button>

          <div className="rounded-2xl border border-violet-200 bg-violet-50 p-4">
            <h3 className="text-sm font-black text-violet-900">📱 Staff phone lock — Admin PIN</h3>
            <p className="mt-1 text-xs leading-5 text-violet-800">
              ഓരോ staff ഫോണും അവരുടെ പേരിൽ lock ആകും. പേര് മാറ്റാൻ ഈ PIN വേണം.
              Each staff phone locks to their own name; changing it needs this PIN. Set a 4–6 digit PIN only admin knows.
            </p>
            <div className="mt-3 flex gap-2">
              <input type="password" inputMode="numeric" autoComplete="new-password"
                value={devicePin} aria-label="Admin device PIN" placeholder="4–6 digit PIN"
                onChange={(e) => setDevicePin(e.target.value.replace(/\D/g, "").slice(0, 6))}
                className="h-11 min-w-0 flex-1 rounded-xl border border-violet-300 bg-white px-3 text-center font-black tracking-[0.3em]" />
              <button disabled={pinBusy || devicePin.length < 4}
                onClick={async () => {
                  setPinBusy(true);
                  try {
                    const r = await fetch("/api/attendance/device-pin", {
                      method: "POST", headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ pin: devicePin }),
                    });
                    const payload = await r.json().catch(() => ({}));
                    if (!r.ok) throw new Error(payload.error || "PIN save failed.");
                    setDevicePin("");
                    setNotice("Admin PIN set ആയി. Staff phone-ലെ പേര് മാറ്റാൻ ഈ PIN വേണം. (Admin PIN saved.)");
                  } catch (e: any) { setNotice(e.message || "PIN save failed."); }
                  finally { setPinBusy(false); }
                }}
                className="h-11 rounded-xl bg-violet-700 px-4 text-sm font-black text-white disabled:opacity-40">
                {pinBusy ? "Saving…" : "Set PIN"}
              </button>
            </div>
          </div>

          <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4">
            <h3 className="text-sm font-black text-amber-900">🔄 Rotate QR (പുതിയ QR)</h3>
            <p className="mt-1 text-xs leading-5 text-amber-800">
              QR ഫോട്ടോ പുറത്ത് പോയെന്ന് സംശയമുണ്ടെങ്കിൽ പുതിയ QR ഉണ്ടാക്കുക — പഴയ പോസ്റ്റർ ഉടൻ പ്രവർത്തിക്കാതാകും,
              പുതിയത് പ്രിന്റ് ചെയ്ത് വെക്കണം. If a photo of the QR may have leaked, rotate it: the old poster
              stops working at once and the new one must be printed.
            </p>
            <button onClick={rotateQr} disabled={rotating || !qrUrl}
              className="mt-3 rounded-xl bg-amber-600 px-4 py-2.5 text-sm font-black text-white disabled:opacity-40">
              {rotating ? "Creating new QR…" : "Rotate QR — പുതിയ QR ഉണ്ടാക്കുക"}
            </button>
          </div>

          <div className="rounded-2xl bg-teal-50 p-4 text-xs leading-5 text-teal-900">
            <p className="font-black">🧪 Test note</p>
            <p className="mt-1">
              പോസ്റ്റർ പ്രിന്റ് ചെയ്ത ശേഷം സ്വന്തം ഫോണിൽ സ്കാൻ ചെയ്ത് Login/Logout പരീക്ഷിക്കുക.
              സെന്ററിന് പുറത്ത് നിന്ന് ശ്രമിച്ചാൽ ദൂരം കാണിച്ച് ബ്ലോക്ക് ചെയ്യണം.
              After printing, test with your own phone inside the centre, then once from outside —
              outside must be blocked with the distance shown.
            </p>
          </div>
        </section>

        {/* Poster preview + actions */}
        <section className="min-w-0 space-y-3">
          {renderPoster("attendance-poster")}

          <div className="att-admin-ui flex gap-3">
            <button onClick={() => window.print()} disabled={!qrUrl}
              className="h-12 flex-1 rounded-2xl bg-gradient-to-r from-violet-700 to-teal-600 text-sm font-black text-white shadow-lg disabled:opacity-40">
              🖨️ Print Poster (A4 / A5)
            </button>
            <button
              onClick={() => loadQr().then(() => setNotice("Current permanent QR loaded.")).catch((e) => setNotice(e.message))}
              disabled={!settings.office_latitude}
              className="h-12 rounded-2xl border border-slate-200 bg-white px-4 text-sm font-bold text-slate-700 disabled:opacity-40">
              Reload QR
            </button>
          </div>
          <p className="att-admin-ui text-center text-xs leading-5 text-slate-500">
            Print ചെയ്യുമ്പോൾ പോസ്റ്റർ മാത്രം വരും. A5 വേണമെങ്കിൽ print dialog-ൽ paper size A5 തിരഞ്ഞെടുക്കുക.
          </p>
        </section>
      </div>

      {notice && (
        <p role="status" className="att-admin-ui rounded-2xl bg-violet-50 p-4 text-sm font-semibold text-violet-900">{notice}</p>
      )}
      <p className="att-admin-ui text-xs leading-5 text-slate-500">
        Important: GPS radius is a practical check, not foolproof anti-spoofing. Keep the poster inside the
        centre. Every attendance action is checked on the server against the one saved office GPS location,
        and the QR token can be rotated above if a photo of it ever leaks.
      </p>

      {printRoot && createPortal(renderPoster("attendance-poster-print"), printRoot)}

      <style jsx global>{`
        .att-print-root { display: none; }
        @media print {
          @page { size: A4 portrait; margin: 10mm; }
          body > *:not(.att-print-root) { display: none !important; }
          .att-print-root { display: block !important; }
          #attendance-poster-print {
            width: 100% !important; max-width: 170mm !important; margin: 0 auto !important;
            box-shadow: none !important;
            -webkit-print-color-adjust: exact; print-color-adjust: exact;
          }
        }
      `}</style>
    </main>
  );
}
