"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { QRCodeSVG } from "qrcode.react";
import { ArrowLeft, Copy, ExternalLink, ImagePlus, MonitorPlay, Plus, RefreshCw, ShieldCheck, Trash2, Tv2, UploadCloud, Pause, Play, Palette, Save } from "lucide-react";

type Display = { id: string; display_name: string; is_active: boolean; last_seen_at?: string | null };
type Ad = { id: string; display_id: string; title: string; public_url: string; duration_seconds: number; status: string; validity_type: string; expires_at?: string | null; expiry_action: string; created_at: string };
type DisplaySettings = { display_id: string; settings: { transition?: string; default_duration_seconds?: number; refresh_seconds?: number; grace_period_days?: number } };
type Overview = { displays: Display[]; advertisements: Ad[]; displaySettings?: DisplaySettings[] };

const inputClass = "w-full rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-sm font-semibold text-slate-800 outline-none transition focus:border-cyan-400 focus:ring-4 focus:ring-cyan-100";
const buttonClass = "inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-3 text-sm font-bold text-white transition hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-50";

export default function TVManagementSettingsPage() {
  const router = useRouter();
  const [overview, setOverview] = useState<Overview>({ displays: [], advertisements: [], displaySettings: [] });
  const [displaySettings, setDisplaySettings] = useState({ transition: "fade", default_duration_seconds: 10, refresh_seconds: 45, grace_period_days: 3 });
  const [displayId, setDisplayId] = useState("");
  const [displayName, setDisplayName] = useState("Akshaya PKP Office TV");
  const [displayUrl, setDisplayUrl] = useState("");
  const [displayToken, setDisplayToken] = useState("");
  const [title, setTitle] = useState("");
  const [duration, setDuration] = useState("10");
  const [validity, setValidity] = useState("unlimited");
  const [days, setDays] = useState("30");
  const [expiryDate, setExpiryDate] = useState("");
  const [expiryAction, setExpiryAction] = useState("delete");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [adminChecked, setAdminChecked] = useState(false);

  const activeDisplay = useMemo(() => overview.displays.find(item => item.id === displayId) || overview.displays[0], [overview.displays, displayId]);
  const load = async () => {
    const response = await fetch("/api/tv-admin?action=overview", { cache: "no-store" });
    const result = await response.json();
    if (!response.ok) throw new Error(result.message || "TV settings load failed.");
    setOverview(result);
    const selectedId = displayId || result.displays?.[0]?.id;
    const storedSettings = result.displaySettings?.find((item: DisplaySettings) => item.display_id === selectedId)?.settings;
    if (storedSettings) setDisplaySettings({ transition: storedSettings.transition || "fade", default_duration_seconds: storedSettings.default_duration_seconds || 10, refresh_seconds: storedSettings.refresh_seconds || 45, grace_period_days: storedSettings.grace_period_days ?? 3 });
    if (!displayId && result.displays?.[0]) setDisplayId(result.displays[0].id);
  };

  useEffect(() => {
    if (!displayId) return;
    const stored = overview.displaySettings?.find(item => item.display_id === displayId)?.settings;
    if (!stored) return;
    setDisplaySettings({
      transition: stored.transition || "fade",
      default_duration_seconds: stored.default_duration_seconds || 10,
      refresh_seconds: stored.refresh_seconds || 45,
      grace_period_days: stored.grace_period_days ?? 3,
    });
    setDuration(String(stored.default_duration_seconds || 10));
  }, [displayId, overview.displaySettings]);

  useEffect(() => {
    const user = JSON.parse(localStorage.getItem("loggedInUser") || "{}");
    if (String(user.role || "").toLowerCase() !== "admin") { router.replace("/dashboard"); return; }
    setAdminChecked(true);
    void load().catch(error => setMessage(error.message));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router]);

  async function createDisplay() {
    setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/tv-admin", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "create-display", displayName }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "TV display create failed.");
      setDisplayToken(result.token);
      setDisplayUrl(result.url);
      setDisplayId(result.display.id);
      await load();
      setMessage("TV display തയ്യാറായി. ഈ QR code TV-യിൽ ഒരിക്കൽ scan ചെയ്യുക.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not create TV display."); }
    finally { setBusy(false); }
  }

  async function uploadPoster(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!activeDisplay || !file || !title.trim()) { setMessage("TV, poster title, image എന്നിവ നൽകുക."); return; }
    setBusy(true); setMessage("Poster upload ചെയ്യുന്നു…");
    try {
      const form = new FormData();
      form.set("action", "upload-ad");
      form.set("displayId", activeDisplay.id);
      form.set("title", title.trim());
      form.set("durationSeconds", duration);
      form.set("validityType", validity);
      form.set("days", days);
      form.set("expiryDate", expiryDate);
      form.set("expiryAction", expiryAction);
      form.set("file", file);
      const response = await fetch("/api/tv-admin", { method: "POST", body: form });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "Poster upload failed.");
      setTitle(""); setFile(null);
      const picker = document.getElementById("tv-poster-file") as HTMLInputElement | null;
      if (picker) picker.value = "";
      await load();
      setMessage("Poster upload ചെയ്തു. TV അടുത്ത sync-ൽ പുതിയ poster കാണിക്കും.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Poster upload failed."); }
    finally { setBusy(false); }
  }

  async function rotateDisplayToken() {
    if (!activeDisplay) return;
    if (!window.confirm("പഴയ TV link ഇനി പ്രവർത്തിക്കില്ല. പുതിയ QR/link സൃഷ്ടിക്കണോ?")) return;
    setBusy(true);
    try {
      const response = await fetch("/api/tv-admin", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "rotate-token", displayId: activeDisplay.id }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "Could not rotate TV link.");
      setDisplayToken(result.token); setDisplayUrl(result.url);
      setMessage("പുതിയ TV link തയ്യാറായി. TV-യിൽ പഴയ link മാറ്റി പുതിയ link തുറക്കുക.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not rotate TV link."); }
    finally { setBusy(false); }
  }

  async function setDisplayActive(isActive: boolean) {
    if (!activeDisplay) return;
    setBusy(true);
    try {
      const response = await fetch("/api/tv-admin", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "set-display-active", displayId: activeDisplay.id, isActive }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "TV status update failed.");
      await load();
    } catch (error) { setMessage(error instanceof Error ? error.message : "TV status update failed."); }
    finally { setBusy(false); }
  }
  async function saveDisplaySettings() {
    if (!activeDisplay) return;
    setBusy(true);
    try {
      const response = await fetch("/api/tv-admin", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "update-settings", displayId: activeDisplay.id, settings: displaySettings }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "Settings save failed.");
      setMessage("TV settings save ചെയ്തു.");
      await load();
    } catch (error) { setMessage(error instanceof Error ? error.message : "Settings save failed."); }
    finally { setBusy(false); }
  }

  async function updatePoster(id: string, status: string) {
    setBusy(true);
    try {
      const response = await fetch("/api/tv-admin", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "update-ad", id, status }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "Poster update failed.");
      await load();
    } catch (error) { setMessage(error instanceof Error ? error.message : "Poster update failed."); }
    finally { setBusy(false); }
  }
  async function restorePoster(id: string) {
    setBusy(true);
    try {
      const response = await fetch("/api/tv-admin", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "restore-ad", id }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "Poster restore failed.");
      await load(); setMessage("Poster restore ചെയ്തു. ഇത് Unlimited ആയി വീണ്ടും active ആക്കി.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Poster restore failed."); }
    finally { setBusy(false); }
  }
  async function removePoster(id: string) {
    if (!window.confirm("ഈ poster Storage-ൽ നിന്നും സ്ഥിരമായി delete ചെയ്യണോ?")) return;
    setBusy(true);
    try {
      const response = await fetch("/api/tv-admin", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "Delete failed.");
      await load(); setMessage("Poster delete ചെയ്തു.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Delete failed."); }
    finally { setBusy(false); }
  }

  if (!adminChecked) return <main className="min-h-screen bg-slate-50" />;

  return (
    <main className="min-h-screen bg-[radial-gradient(ellipse_at_top_left,_#e0f2fe,_#f8fafc_45%,_#eef2ff)] p-4 sm:p-6 lg:p-8">
      <div className="mx-auto max-w-[1500px]">
        <button onClick={() => router.push("/dashboard/settings")} className="mb-5 inline-flex items-center gap-2 text-sm font-bold text-slate-500 hover:text-slate-900"><ArrowLeft size={16}/> Settings</button>
        <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
          <div><div className="inline-flex items-center gap-2 rounded-full border border-cyan-200 bg-white/80 px-3 py-1.5 text-[10px] font-black uppercase tracking-[.16em] text-cyan-800"><Tv2 size={13}/> TV Management</div><h1 className="mt-3 text-3xl font-black tracking-tight text-slate-900 sm:text-4xl">Office TV Advertisement</h1><p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">Upload posters, set individual display duration and validity, and run a full-screen slideshow on your Smart TV.</p></div>
          <div className="flex flex-wrap gap-2"><button onClick={() => router.push("/dashboard/settings/tv-management/poster-studio")} className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-3 text-sm font-bold text-white shadow-sm"><Palette size={16}/> Poster Studio</button><button onClick={() => void load().catch(e=>setMessage(e.message))} className="inline-flex items-center gap-2 rounded-xl border border-white bg-white/80 px-4 py-3 text-sm font-bold text-slate-700 shadow-sm"><RefreshCw size={16}/> Refresh</button></div>
        </div>

        <section className="mb-6 grid gap-4 md:grid-cols-3">
          {[[overview.displays.length,"TV Displays","Monitor connected displays"],[overview.advertisements.filter(a=>a.status==="active").length,"Active Posters","Currently in slideshow"],[overview.advertisements.filter(a=>a.expires_at && new Date(a.expires_at).getTime()<Date.now()+7*86400000 && a.status==="active").length,"Expiring Soon","Within the next 7 days"]].map(([value,label,sub])=><div key={String(label)} className="rounded-3xl border border-white/80 bg-white/75 p-5 shadow-[0_12px_40px_rgba(15,23,42,.06)] backdrop-blur-xl"><div className="text-3xl font-black text-slate-900">{value}</div><div className="mt-1 text-sm font-extrabold text-slate-700">{label}</div><div className="mt-1 text-xs text-slate-500">{sub}</div></div>)}
        </section>

        <div className="grid gap-6 xl:grid-cols-[.9fr_1.1fr]">
          <section className="rounded-3xl border border-white bg-white/85 p-5 shadow-xl shadow-slate-200/50 backdrop-blur-xl sm:p-7">
            <div className="flex items-center gap-3"><div className="rounded-2xl bg-indigo-50 p-3 text-indigo-700"><MonitorPlay size={22}/></div><div><h2 className="text-lg font-black text-slate-900">TV Display Pairing</h2><p className="text-xs text-slate-500">Create a private link for your office TV</p></div></div>
            <div className="mt-5 flex gap-2"><input className={inputClass} value={displayName} onChange={e=>setDisplayName(e.target.value)} placeholder="Display name"/><button onClick={()=>void createDisplay()} disabled={busy} className={buttonClass}><Plus size={16}/> Create</button></div>
            {activeDisplay && <div className="mt-5 rounded-2xl border border-emerald-100 bg-emerald-50/70 p-4"><div className="flex items-center gap-2 text-sm font-black text-emerald-800"><ShieldCheck size={17}/> {activeDisplay.display_name}</div><p className="mt-1 text-xs text-emerald-700">Status: {activeDisplay.is_active ? "Active" : "Disabled"} · Last connected: {activeDisplay.last_seen_at ? new Date(activeDisplay.last_seen_at).toLocaleString("en-IN") : "Not connected yet"}</p><div className="mt-3 flex flex-wrap gap-2"><button disabled={busy} onClick={()=>void setDisplayActive(!activeDisplay.is_active)} className="rounded-lg border border-emerald-200 bg-white px-3 py-2 text-[11px] font-bold text-emerald-800">{activeDisplay.is_active ? "Disable TV" : "Enable TV"}</button><button disabled={busy} onClick={()=>void rotateDisplayToken()} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-[11px] font-bold text-slate-700">Generate new QR / Link</button></div></div>}
            {displayToken && displayUrl && <div className="mt-5 rounded-2xl border border-slate-200 bg-white p-4 text-center"><div className="mx-auto w-fit rounded-xl bg-white p-3"><QRCodeSVG value={displayUrl} size={180} level="H" includeMargin/></div><p className="mt-3 text-xs font-bold text-slate-600">TV browser-ൽ QR scan ചെയ്യുക അല്ലെങ്കിൽ link തുറക്കുക</p><div className="mt-3 break-all rounded-xl bg-slate-50 p-3 text-left text-xs text-slate-600">{displayUrl}</div><button onClick={()=>void navigator.clipboard.writeText(displayUrl)} className="mt-3 inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white"><Copy size={14}/> Copy TV Link</button><p className="mt-2 text-[10px] text-amber-700">ഈ pairing token രഹസ്യമായി സൂക്ഷിക്കുക. നഷ്ടപ്പെട്ടാൽ പുതിയ token generate ചെയ്യുക.</p></div>}
            <div className="mt-5"><label className="mb-2 block text-xs font-black uppercase tracking-wider text-slate-500">Select TV display</label><select className={inputClass} value={activeDisplay?.id || ""} onChange={e=>setDisplayId(e.target.value)}><option value="">No display created</option>{overview.displays.map(d=><option key={d.id} value={d.id}>{d.display_name}</option>)}</select></div>
            {activeDisplay && <div className="mt-5 border-t border-slate-100 pt-5">
              <h3 className="text-sm font-black text-slate-800">TV Display Settings</h3>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <label className="text-xs font-bold text-slate-500">Default slide duration<select className={inputClass+" mt-2"} value={displaySettings.default_duration_seconds} onChange={e=>setDisplaySettings(s=>({...s,default_duration_seconds:Number(e.target.value)}))}>{[5,8,10,12,15,20,30,45,60].map(v=><option key={v} value={v}>{v} seconds</option>)}</select></label>
                <label className="text-xs font-bold text-slate-500">Auto sync interval<select className={inputClass+" mt-2"} value={displaySettings.refresh_seconds} onChange={e=>setDisplaySettings(s=>({...s,refresh_seconds:Number(e.target.value)}))}>{[15,30,45,60,90,120,180,300].map(v=><option key={v} value={v}>{v} seconds</option>)}</select></label>
                <label className="text-xs font-bold text-slate-500">Delete recovery period<select className={inputClass+" mt-2"} value={displaySettings.grace_period_days} onChange={e=>setDisplaySettings(s=>({...s,grace_period_days:Number(e.target.value)}))}>{[0,1,2,3,5,7,14,30].map(v=><option key={v} value={v}>{v} days</option>)}</select></label>
                <label className="text-xs font-bold text-slate-500">Transition<select className={inputClass+" mt-2"} value={displaySettings.transition} onChange={e=>setDisplaySettings(s=>({...s,transition:e.target.value}))}><option value="fade">Smooth fade</option><option value="none">No transition</option></select></label>
              </div>
              <button disabled={busy} onClick={()=>void saveDisplaySettings()} className="mt-3 inline-flex items-center gap-2 rounded-xl bg-cyan-600 px-4 py-2.5 text-xs font-black text-white"><Save size={14}/> Save TV Settings</button>
            </div>}
            <div className="mt-4 flex items-start gap-3 rounded-2xl bg-sky-50 p-4 text-xs leading-5 text-sky-800"><ExternalLink size={16} className="mt-0.5 shrink-0"/> TV-യിൽ link ഒരിക്കൽ തുറന്ന് full-screen ആക്കിയാൽ മതി. Poster മാറ്റങ്ങൾ തിരഞ്ഞെടുത്ത sync interval-ൽ സ്വയം sync ചെയ്യും.</div>
          </section>

          <section className="rounded-3xl border border-white bg-white/85 p-5 shadow-xl shadow-slate-200/50 backdrop-blur-xl sm:p-7">
            <div className="flex items-center gap-3"><div className="rounded-2xl bg-cyan-50 p-3 text-cyan-700"><UploadCloud size={22}/></div><div><h2 className="text-lg font-black text-slate-900">Upload Advertisement</h2><p className="text-xs text-slate-500">Landscape, portrait or any image size supported</p></div></div>
            <form onSubmit={uploadPoster} className="mt-5 space-y-4">
              <input className={inputClass} value={title} onChange={e=>setTitle(e.target.value)} placeholder="Poster title (e.g. Scholarship Application)" required/>
              <div className="grid gap-3 sm:grid-cols-2"><label className="block"><span className="mb-2 block text-xs font-bold text-slate-500">Display duration</span><select className={inputClass} value={duration} onChange={e=>setDuration(e.target.value)}>{[5,8,10,12,15,20,30,45,60].map(v=><option key={v} value={v}>{v} seconds</option>)}</select></label><label className="block"><span className="mb-2 block text-xs font-bold text-slate-500">Poster validity</span><select className={inputClass} value={validity} onChange={e=>setValidity(e.target.value)}><option value="unlimited">Unlimited</option><option value="days">Custom number of days</option><option value="date">Until a specific date</option></select></label></div>
              {validity==="days" && <label className="block"><span className="mb-2 block text-xs font-bold text-slate-500">Valid for how many days?</span><input type="number" min="1" max="3650" className={inputClass} value={days} onChange={e=>setDays(e.target.value)}/><p className="mt-1 text-[11px] text-slate-400">20, 30, 60, 90 days or any custom duration.</p></label>}
              {validity==="date" && <label className="block"><span className="mb-2 block text-xs font-bold text-slate-500">Expiry date (India time)</span><input type="date" min={new Date().toISOString().slice(0,10)} className={inputClass} value={expiryDate} onChange={e=>setExpiryDate(e.target.value)}/></label>}
              {validity!=="unlimited" && <label className="block"><span className="mb-2 block text-xs font-bold text-slate-500">After expiry</span><select className={inputClass} value={expiryAction} onChange={e=>setExpiryAction(e.target.value)}><option value="delete">Remove from TV and auto-delete after 3-day recovery period</option><option value="hide">Remove from TV only (keep file)</option><option value="archive">Archive poster (keep file)</option></select></label>}
              <label className="flex cursor-pointer items-center gap-3 rounded-2xl border-2 border-dashed border-cyan-200 bg-cyan-50/40 p-5"><ImagePlus size={20} className="text-cyan-700"/><span className="min-w-0 flex-1"><b className="block text-sm text-slate-800">{file?.name || "Choose poster image"}</b><small className="text-xs text-slate-500">JPG, PNG, WebP · maximum 12 MB</small></span><input id="tv-poster-file" type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={e=>setFile(e.target.files?.[0] || null)}/></label>
              <button type="submit" disabled={busy || !activeDisplay} className={buttonClass}><UploadCloud size={16}/> Upload Poster</button>
            </form>
          </section>
        </div>

        <section className="mt-6 rounded-3xl border border-white bg-white/85 p-5 shadow-xl shadow-slate-200/50 backdrop-blur-xl sm:p-7">
          <div className="flex items-center justify-between gap-3"><div><h2 className="text-lg font-black text-slate-900">Poster Library</h2><p className="text-xs text-slate-500">Each poster has its own duration and validity.</p></div><span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-600">{overview.advertisements.length} posters</span></div>
          <div className="mt-5 space-y-3">
            {overview.advertisements.filter(ad=>!activeDisplay || ad.display_id===activeDisplay.id).map(ad=><div key={ad.id} className="flex flex-col gap-3 rounded-2xl border border-slate-100 p-3 sm:flex-row sm:items-center"><img src={ad.public_url} alt={ad.title} className="h-20 w-32 rounded-xl bg-slate-100 object-contain"/><div className="min-w-0 flex-1"><b className="block truncate text-sm text-slate-800">{ad.title}</b><div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-500"><span>{ad.duration_seconds}s per slide</span><span>{ad.validity_type==="unlimited" ? "Unlimited" : ad.expires_at ? "Expires "+new Date(ad.expires_at).toLocaleDateString("en-IN") : "Validity set"}</span><span className="capitalize">{ad.status.replace("_"," ")}</span></div></div><div className="flex items-center gap-1">{ad.status==="active" ? <button disabled={busy} onClick={()=>void updatePoster(ad.id,"paused")} className="rounded-xl p-2 text-amber-600 hover:bg-amber-50" title="Pause poster"><Pause size={16}/></button> : ad.status==="pending_delete" ? <button disabled={busy} onClick={()=>void restorePoster(ad.id)} className="rounded-xl p-2 text-emerald-600 hover:bg-emerald-50" title="Restore during grace period"><Play size={16}/></button> : !["deleted","pending_delete"].includes(ad.status) ? <button disabled={busy} onClick={()=>void updatePoster(ad.id,"active")} className="rounded-xl p-2 text-emerald-600 hover:bg-emerald-50" title="Resume poster"><Play size={16}/></button> : null}<button disabled={busy} onClick={()=>void removePoster(ad.id)} className="rounded-xl p-2 text-rose-600 hover:bg-rose-50" title="Delete poster"><Trash2 size={17}/></button></div></div>)}
            {!overview.advertisements.length && <div className="rounded-2xl border border-dashed border-slate-200 p-8 text-center text-sm text-slate-400">ഇതുവരെ poster upload ചെയ്തിട്ടില്ല.</div>}
          </div>
        </section>
        {message && <div className="fixed bottom-5 left-1/2 z-50 max-w-[calc(100vw-2rem)] -translate-x-1/2 rounded-2xl bg-slate-900 px-5 py-3 text-sm font-semibold text-white shadow-2xl">{message}</div>}
      </div>
    </main>
  );
}
