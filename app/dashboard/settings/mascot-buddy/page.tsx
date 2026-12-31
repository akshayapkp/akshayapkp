"use client";

/* Admin Settings → Mascot Buddy (3D അക്ഷയ ചേച്ചി), 2026-12-30;
 * 3D-only library 2026-12-31 (old SVG characters removed, saved
 * selections migrate in the sanitizer).
 * Character mode (Mixed default / 3D Chechi only / fixed), per-area
 * Customer + Staff choice (incl. Mixed), centre open/close times,
 * master on/off, size, frequency, staff water interval.
 * Common settings save via /api/mascot-settings (admin-only PUT,
 * existing akshaya_shared_records table — no new SQL) and reach the
 * customer homepage + login page through its public GET.
 * The "my panel only" section writes the admin's own mascotBuddy
 * user-preference; staff set theirs from the mascot's ⚙️ panel. */

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, HeartHandshake, Save } from "lucide-react";
import {
  DEFAULT_MASCOT_SETTINGS,
  MASCOT_CHARACTERS,
  MASCOT_CHARACTER_IDS,
  sanitizeMascotPersonalPref,
  sanitizeMascotSettings,
  type MascotAreaChoice,
  type MascotCharacterId,
  type MascotCharacterMode,
  type MascotFrequency,
  type MascotPersonalPref,
  type MascotSettings,
  type MascotSize,
  type MascotWaterInterval,
} from "@/lib/mascot-buddy";
import { MascotMini } from "@/app/components/mascot/MascotCharacter";
import {
  loadUserPreferences,
  saveUserPreference,
} from "@/app/components/useUserPreferences";

const AREA_OPTIONS: Array<{ value: MascotAreaChoice; label: string }> = [
  { value: "chechi3d", label: "✨ 3D ചേച്ചി (drag ചെയ്ത് തിരിക്കാം)" },
  { value: "aadhaar3d", label: "✨ 3D ആധാർ കുട്ടി (drag ചെയ്ത് തിരിക്കാം)" },
  { value: "akku3d", label: "✨ 3D അക്കു (drag ചെയ്ത് തിരിക്കാം)" },
  { value: "police3d", label: "✨ 3D പോലീസ് സാർ (drag ചെയ്ത് തിരിക്കാം)" },
  { value: "doctor3d", label: "✨ 3D ഡോക്ടർ (drag ചെയ്ത് തിരിക്കാം)" },
  { value: "kseb3d", label: "✨ 3D KSEB സാർ (drag ചെയ്ത് തിരിക്കാം)" },
  { value: "farmer3d", label: "✨ 3D കർഷകൻ (drag ചെയ്ത് തിരിക്കാം)" },
  { value: "student3d", label: "✨ 3D വിദ്യാർത്ഥിനി (drag ചെയ്ത് തിരിക്കാം)" },
  { value: "postman3d", label: "✨ 3D പോസ്റ്റ്മാൻ (drag ചെയ്ത് തിരിക്കാം)" },
  { value: "firefighter3d", label: "✨ 3D ഫയർഫോഴ്സ് സാർ (drag ചെയ്ത് തിരിക്കാം)" },
  { value: "nurse3d", label: "✨ 3D നഴ്സ് ചേച്ചി (drag ചെയ്ത് തിരിക്കാം)" },
  { value: "naadan3d", label: "✨ 3D നാടൻ ചേട്ടൻ (drag ചെയ്ത് തിരിക്കാം)" },
  { value: "mixed", label: "🎭 Mixed (വിഷയം അനുസരിച്ച്)" },
];

const MODE_OPTIONS: Array<{ value: MascotCharacterMode; title: string; desc: string }> = [
  { value: "mixed", title: "🎭 Mixed (default)", desc: "Character മാറിക്കൊണ്ടിരിക്കും — customer notes വിഷയം അനുസരിച്ച്, staff rotation ആയി" },
  { value: "chechi3d", title: "✨ 3D ചേച്ചി മാത്രം", desc: "എല്ലായിടത്തും 3D ചേച്ചി തന്നെ, സ്ഥിരമായി" },
  { value: "fixed", title: "📌 സ്ഥിരം character", desc: "താഴെ ഓരോ area-യ്ക്കും തിരഞ്ഞെടുക്കുന്ന ആൾ സ്ഥിരമായി" },
];

function Toggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative h-7 w-12 flex-none rounded-full transition-colors ${
        checked ? "bg-violet-600" : "bg-slate-300 dark:bg-slate-600"
      }`}
    >
      <span
        className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all ${
          checked ? "left-[22px]" : "left-0.5"
        }`}
      />
    </button>
  );
}

const selectClass =
  "w-full rounded-xl border-2 border-violet-200 bg-white px-3 py-2.5 font-bold text-slate-800 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100";
const labelClass = "block text-sm font-extrabold text-slate-600 dark:text-slate-300";

export default function MascotBuddySettingsPage() {
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [settings, setSettings] = useState<MascotSettings>(DEFAULT_MASCOT_SETTINGS);
  const [saved, setSaved] = useState<MascotSettings>(DEFAULT_MASCOT_SETTINGS);
  const [personal, setPersonal] = useState<MascotPersonalPref>({});
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    try {
      const user = JSON.parse(localStorage.getItem("loggedInUser") || "null");
      setAllowed(String(user?.role || "").toLowerCase() === "admin");
    } catch {
      setAllowed(false);
    }
    fetch("/api/mascot-settings", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.settings) {
          const clean = sanitizeMascotSettings(data.settings);
          setSettings(clean);
          setSaved(clean);
        }
      })
      .catch(() => {});
    loadUserPreferences().then((prefs) => {
      setPersonal(sanitizeMascotPersonalPref(prefs.own?.mascotBuddy) ?? {});
    });
  }, []);

  const dirty = JSON.stringify(settings) !== JSON.stringify(saved);
  const patch = (p: Partial<MascotSettings>) => setSettings((s) => ({ ...s, ...p }));

  const save = async () => {
    setBusy(true);
    setNotice("");
    setError("");
    try {
      const res = await fetch("/api/mascot-settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ settings }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        setError(data?.error || "Save ചെയ്യാൻ പറ്റിയില്ല. വീണ്ടും ശ്രമിക്കൂ.");
        return;
      }
      const clean = sanitizeMascotSettings(data.settings);
      setSettings(clean);
      setSaved(clean);
      try {
        localStorage.setItem("akshaya-mascot-settings", JSON.stringify(clean));
      } catch { /* ignore */ }
      setNotice("✅ Save ചെയ്തു! Customer homepage-ലും staff panel-ലും പുതിയ settings വരും.");
    } catch {
      setError("Save ചെയ്യാൻ പറ്റിയില്ല. Internet / login പരിശോധിക്കൂ.");
    } finally {
      setBusy(false);
    }
  };

  const savePersonal = async (next: MascotPersonalPref) => {
    const merged = { ...personal, ...next };
    setPersonal(merged);
    await saveUserPreference("mascotBuddy", merged, "own");
  };

  if (allowed === null) {
    return <main className="p-6 font-bold text-slate-500">Loading…</main>;
  }
  if (!allowed) {
    return (
      <main className="mx-auto max-w-lg p-6">
        <div className="rounded-3xl border border-rose-200 bg-white p-8 text-center shadow dark:border-rose-900 dark:bg-slate-900">
          <h1 className="text-xl font-black">Admin only</h1>
          <p className="mt-2 text-sm font-medium text-slate-500">
            Mascot Buddy settings admin-ന് മാത്രം മാറ്റാം. നിങ്ങളുടെ panel-ലെ ചേച്ചിയെ
            അവളുടെ ⚙️ button-ൽ നിന്ന് മാറ്റാം.
          </p>
          <Link href="/dashboard/settings" className="mt-5 inline-block rounded-full bg-violet-600 px-5 py-2.5 font-extrabold text-white">
            Settings-ലേക്ക് മടങ്ങൂ
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto w-full max-w-5xl p-4 sm:p-6">
      <Link
        href="/dashboard/settings"
        className="inline-flex items-center gap-2 rounded-full border border-violet-200 bg-white px-4 py-2 text-sm font-extrabold text-violet-700 shadow-sm dark:border-slate-600 dark:bg-slate-800 dark:text-violet-300"
      >
        <ArrowLeft size={16} /> Settings
      </Link>

      <header className="mt-4 flex items-start gap-4 rounded-[28px] bg-gradient-to-br from-violet-600 via-fuchsia-600 to-rose-500 p-6 text-white shadow-xl">
        <span className="grid h-14 w-14 flex-none place-items-center rounded-2xl bg-white/20">
          <HeartHandshake size={30} />
        </span>
        <div>
          <h1 className="text-2xl font-black sm:text-3xl">Mascot Buddy — 3D അക്ഷയ ചേച്ചി ✨</h1>
          <p className="mt-1 max-w-2xl text-sm font-semibold text-white/90">
            Website-ൽ എവിടെയും നടന്നു വന്ന് സഹായിക്കുന്ന ചേച്ചി. ഏത് side-ൽ നിന്ന് വരുമെന്ന്
            ആർക്കും predict ചെയ്യാൻ പറ്റില്ല — എല്ലാം random! 🎲 Customer-ന് service notes-ഉം
            game-ഉം, staff-ന് വെള്ളം / ഭക്ഷണം / ചായ ഓർമ്മകളും.
          </p>
        </div>
      </header>

      {notice ? (
        <p className="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 font-bold text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">
          {notice}
        </p>
      ) : null}
      {error ? (
        <p className="mt-4 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 font-bold text-rose-800 dark:border-rose-800 dark:bg-rose-950 dark:text-rose-200">
          {error}
        </p>
      ) : null}

      {/* Character mode */}
      <section className="mt-6 rounded-[28px] border border-violet-100 bg-white p-5 shadow-sm dark:border-slate-700 dark:bg-slate-900 sm:p-6">
        <h2 className="text-lg font-black">👥 Character mode</h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          {MODE_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => patch({ characterMode: opt.value })}
              className={`rounded-2xl border-2 p-4 text-left transition ${
                settings.characterMode === opt.value
                  ? "border-violet-600 bg-violet-50 dark:bg-violet-950"
                  : "border-slate-200 bg-white hover:border-violet-300 dark:border-slate-600 dark:bg-slate-800"
              }`}
            >
              <b className="block text-[15px]">{opt.title}</b>
              <span className="mt-1 block text-[13px] font-medium leading-snug text-slate-500 dark:text-slate-400">
                {opt.desc}
              </span>
            </button>
          ))}
        </div>

        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {MASCOT_CHARACTER_IDS.map((id: MascotCharacterId) => {
            const c = MASCOT_CHARACTERS[id];
            const selected =
              settings.characterMode === "fixed" &&
              settings.customerCharacter === id &&
              settings.staffCharacter === id;
            return (
              <button
                key={id}
                type="button"
                title="ഇത് സ്ഥിരം character ആക്കൂ (customer + staff)"
                onClick={() =>
                  patch({ characterMode: "fixed", customerCharacter: id, staffCharacter: id })
                }
                className={`rounded-2xl border-2 p-3 text-center transition hover:-translate-y-0.5 ${
                  selected
                    ? "border-violet-600 bg-violet-50 shadow dark:bg-violet-950"
                    : "border-slate-200 bg-white hover:border-violet-300 dark:border-slate-600 dark:bg-slate-800"
                }`}
              >
                <span className="mx-auto block h-[86px] w-[74px]">
                  <MascotMini character={id} />
                </span>
                <b className="mt-1 block text-sm leading-tight">{c.label}</b>
                <span className="mt-0.5 block text-[11.5px] font-medium leading-tight text-slate-500 dark:text-slate-400">
                  {c.desc}
                </span>
              </button>
            );
          })}
        </div>

        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <label className={labelClass}>
            🏠 Customer page character
            <select
              className={`${selectClass} mt-1.5`}
              value={settings.customerCharacter}
              onChange={(e) => {
                patch({
                  customerCharacter: e.target.value as MascotAreaChoice,
                  characterMode: settings.characterMode === "chechi3d" ? "fixed" : settings.characterMode,
                });
              }}
            >
              {AREA_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
          </label>
          <label className={labelClass}>
            💼 Staff character (login + dashboard)
            <select
              className={`${selectClass} mt-1.5`}
              value={settings.staffCharacter}
              onChange={(e) => {
                patch({
                  staffCharacter: e.target.value as MascotAreaChoice,
                  characterMode: settings.characterMode === "chechi3d" ? "fixed" : settings.characterMode,
                });
              }}
            >
              {AREA_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
          </label>
        </div>
        <p className="mt-3 text-[13px] font-medium leading-relaxed text-slate-500 dark:text-slate-400">
          Mixed-ൽ: ആധാർ note → <b>3D ആധാർ കുട്ടി</b> · പോലീസ് ക്ലിയറൻസ് → <b>3D പോലീസ് സാർ</b> ·
          ആരോഗ്യ ഇൻഷുറൻസ് → <b>3D ഡോക്ടർ</b> · KSEB bill → <b>3D KSEB സാർ</b> ·
          കർഷക സഹായം → <b>3D കർഷകൻ</b> · scholarship → <b>3D വിദ്യാർത്ഥിനി</b> · passport/തപാൽ → <b>3D പോസ്റ്റ്മാൻ</b> · fire സുരക്ഷ → <b>3D ഫയർഫോഴ്സ് സാർ</b> · ഇൻഷുറൻസ് → <b>3D നഴ്സ് ചേച്ചി</b> · നാടൻ fun → <b>3D നാടൻ ചേട്ടൻ</b> · ബാക്കി എല്ലാം → <b>തിരഞ്ഞെടുത്ത main character</b>.
          Staff character Mixed ആണെങ്കിൽ ഓർമ്മകൾ പറയുമ്പോൾ ഓരോ തവണയും വേറെ character വരും; സ്ഥിരം character തിരഞ്ഞെടുത്താൽ അവർ തന്നെ പറയും. ഓരോ staff-നും visitor-നും mascot-ന്റെ ⚙️ panel-ൽ സ്വന്തം character തിരഞ്ഞെടുക്കാം (അവർക്ക് മാത്രം).
        </p>
      </section>

      {/* Centre timing + behaviour */}
      <section className="mt-5 rounded-[28px] border border-violet-100 bg-white p-5 shadow-sm dark:border-slate-700 dark:bg-slate-900 sm:p-6">
        <h2 className="text-lg font-black">🕙 Centre സമയവും സ്വഭാവവും</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <label className={labelClass}>
            തുറക്കുന്ന സമയം (login late check)
            <input
              type="time"
              className={`${selectClass} mt-1.5`}
              value={settings.openTime}
              onChange={(e) => patch({ openTime: e.target.value || "10:00" })}
            />
          </label>
          <label className={labelClass}>
            അടയ്ക്കുന്ന സമയം (logout check)
            <input
              type="time"
              className={`${selectClass} mt-1.5`}
              value={settings.closeTime}
              onChange={(e) => patch({ closeTime: e.target.value || "17:30" })}
            />
          </label>
          <div className="flex items-end justify-between gap-3 pb-1">
            <span className={labelClass}>ചേച്ചി എല്ലായിടത്തും വരണോ?</span>
            <Toggle
              checked={settings.enabled}
              onChange={(v) => patch({ enabled: v })}
              label="Mascot on/off (everyone)"
            />
          </div>
          <div className="flex items-end justify-between gap-3 pb-1">
            <span className={labelClass}>🧠 Smart comments (staff)</span>
            <Toggle
              checked={settings.smartComments}
              onChange={(v) => patch({ smartComments: v })}
              label="Smart comments on/off (everyone)"
            />
          </div>
          <label className={labelClass}>
            വലിപ്പം
            <select
              className={`${selectClass} mt-1.5`}
              value={settings.size}
              onChange={(e) => patch({ size: e.target.value as MascotSize })}
            >
              <option value="small">ചെറുത്</option>
              <option value="normal">സാധാരണം</option>
              <option value="large">വലുത്</option>
            </select>
          </label>
          <label className={labelClass}>
            വരവ് (എത്ര തവണ നടന്നു വരും)
            <select
              className={`${selectClass} mt-1.5`}
              value={settings.frequency}
              onChange={(e) => patch({ frequency: e.target.value as MascotFrequency })}
            >
              <option value="low">കുറവ്</option>
              <option value="normal">സാധാരണം</option>
              <option value="high">കൂടുതൽ</option>
            </select>
          </label>
          <label className={labelClass}>
            💧 Staff വെള്ളം ഓർമ്മ
            <select
              className={`${selectClass} mt-1.5`}
              value={settings.waterInterval}
              onChange={(e) => patch({ waterInterval: Number(e.target.value) as MascotWaterInterval })}
            >
              <option value={30}>30 മിനിറ്റ്</option>
              <option value={60}>1 മണിക്കൂർ</option>
              <option value={0}>Off</option>
            </select>
          </label>
        </div>
        <p className="mt-3 text-[13px] font-medium leading-relaxed text-slate-500 dark:text-slate-400">
          Smart comments: staff login ചെയ്യുമ്പോൾ അവരുടെ സ്വന്തം pending credit-ഉം പുതിയ
          notification-ഉം, വൈകുന്നേരം 5 മണിക്ക് അന്നത്തെ service charge-ഉം bonus-ഉം (5%)
          ചേച്ചി പറയും. Admin-ന് എല്ലാ staff-ഉം കൂടിയുള്ള summary. Customer homepage-ൽ
          ഇത് ഒരിക്കലും വരില്ല. AI വാക്കുകൾ മാറ്റണമെങ്കിൽ Settings → Connections-ൽ
          &ldquo;Mascot Buddy smart comments&rdquo;-ന് key കൊടുക്കാം; ഇല്ലെങ്കിൽ
          ready-made Malayalam വാചകം തന്നെ പറയും, സംഖ്യകൾ ഒരിക്കലും AI ഉണ്ടാക്കില്ല.
          Staff login വൈകിയാൽ ചേച്ചി ശാസിക്കും, കൃത്യസമയത്താണെങ്കിൽ അഭിനന്ദിക്കും.
          നേരത്തെ logout ചെയ്താൽ &ldquo;നേരത്തെ പോകുകയാണോ?&rdquo; എന്ന് ചോദിക്കും.
          ഓരോ staff-നും അവരുടെ panel-ൽ മാത്രം on/off, വലിപ്പം, വെള്ളം ഓർമ്മ എന്നിവ
          ചേച്ചിയുടെ ⚙️ button-ൽ നിന്ന് മാറ്റാം; role അനുസരിച്ച് staff panel-ൽ ചേച്ചി
          വേണോ എന്നത് Feature Permissions-ലെ &ldquo;Mascot Buddy&rdquo; switch തീരുമാനിക്കും.
          Customer homepage-ലെ ചേച്ചി എപ്പോഴും public ആണ്.
        </p>
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={save}
            disabled={busy || !dirty}
            className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-violet-600 to-fuchsia-600 px-6 py-3 font-extrabold text-white shadow-lg transition enabled:hover:-translate-y-0.5 disabled:opacity-50"
          >
            <Save size={18} /> {busy ? "Save ചെയ്യുന്നു…" : "Settings save ചെയ്യൂ"}
          </button>
          {dirty ? (
            <span className="flex items-center gap-2 text-sm font-bold text-amber-600">
              <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-amber-500" />
              Save ചെയ്യാത്ത മാറ്റങ്ങൾ ഉണ്ട്
            </span>
          ) : (
            <span className="text-sm font-bold text-emerald-600">എല്ലാം save ചെയ്തിട്ടുണ്ട് ✓</span>
          )}
        </div>
      </section>

      {/* Admin own panel */}
      <section className="mt-5 rounded-[28px] border border-dashed border-violet-300 bg-violet-50/60 p-5 dark:border-slate-600 dark:bg-slate-900 sm:p-6">
        <h2 className="text-lg font-black">👤 എന്റെ panel-ന് മാത്രം (admin own)</h2>
        <p className="mt-1 text-[13px] font-medium text-slate-500 dark:text-slate-400">
          ഇവിടത്തെ മാറ്റങ്ങൾ നിങ്ങളുടെ login-ന് മാത്രം; മറ്റുള്ളവർക്ക് മുകളിലെ common settings തന്നെ.
        </p>
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="flex items-center justify-between gap-3">
            <span className={labelClass}>എന്റെ panel-ൽ ചേച്ചി</span>
            <Toggle
              checked={personal.enabled !== false}
              onChange={(v) => void savePersonal({ enabled: v })}
              label="Mascot on my panel"
            />
          </div>
          <div className="flex items-center justify-between gap-3">
            <span className={labelClass}>🧠 എന്റെ smart comments</span>
            <Toggle
              checked={personal.smartComments !== false}
              onChange={(v) => void savePersonal({ smartComments: v })}
              label="Smart comments on my panel"
            />
          </div>
          <label className={labelClass}>
            വലിപ്പം
            <select
              className={`${selectClass} mt-1.5`}
              value={personal.size ?? settings.size}
              onChange={(e) => void savePersonal({ size: e.target.value as MascotSize })}
            >
              <option value="small">ചെറുത്</option>
              <option value="normal">സാധാരണം</option>
              <option value="large">വലുത്</option>
            </select>
          </label>
          <label className={labelClass}>
            വരവ്
            <select
              className={`${selectClass} mt-1.5`}
              value={personal.frequency ?? settings.frequency}
              onChange={(e) => void savePersonal({ frequency: e.target.value as MascotFrequency })}
            >
              <option value="low">കുറവ്</option>
              <option value="normal">സാധാരണം</option>
              <option value="high">കൂടുതൽ</option>
            </select>
          </label>
          <label className={labelClass}>
            💧 വെള്ളം ഓർമ്മ
            <select
              className={`${selectClass} mt-1.5`}
              value={personal.waterInterval ?? settings.waterInterval}
              onChange={(e) =>
                void savePersonal({ waterInterval: Number(e.target.value) as MascotWaterInterval })
              }
            >
              <option value={30}>30 മിനിറ്റ്</option>
              <option value={60}>1 മണിക്കൂർ</option>
              <option value={0}>Off</option>
            </select>
          </label>
        </div>
      </section>
    </main>
  );
}
