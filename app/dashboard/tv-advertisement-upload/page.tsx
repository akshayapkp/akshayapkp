"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, ImagePlus, UploadCloud, CheckCircle2, RefreshCw } from "lucide-react";

type Display = { id: string; display_name: string; is_active: boolean };
type Ad = { id: string; title: string; public_url: string; created_at: string; status: string };

const field = "w-full rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-sm font-semibold text-slate-800 outline-none focus:border-cyan-400 focus:ring-4 focus:ring-cyan-100";

export default function TVAdvertisementUploadPage() {
  const router = useRouter();
  const [displays, setDisplays] = useState<Display[]>([]);
  const [ads, setAds] = useState<Ad[]>([]);
  const [displayId, setDisplayId] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [duration, setDuration] = useState("10");
  const [validity, setValidity] = useState("unlimited");
  const [days, setDays] = useState("30");
  const [expiryDate, setExpiryDate] = useState("");
  const [expiryAction, setExpiryAction] = useState("delete");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [ready, setReady] = useState(false);

  async function load() {
    const response = await fetch("/api/tv-admin", { cache: "no-store", credentials: "same-origin" });
    const result = await response.json();
    if (!response.ok) throw new Error(result.message || "TV upload permission ഇല്ല അല്ലെങ്കിൽ login വീണ്ടും ചെയ്യണം.");
    const active = (result.displays || []).filter((item: Display) => item.is_active);
    setDisplays(active);
    setDisplayId(current => active.some((item: Display) => item.id === current) ? current : active[0]?.id || "");
    setAds((result.advertisements || []).filter((item: Ad) => item.status === "active").slice(0, 6));
    setReady(true);
  }

  useEffect(() => {
    const user = JSON.parse(localStorage.getItem("loggedInUser") || "{}");
    const role = String(user.role || "").toLowerCase();
    if (role === "admin") {
      router.replace("/dashboard/settings/tv-management");
      return;
    }
    void load().catch(error => { setMessage(error instanceof Error ? error.message : "TV upload unavailable."); setReady(true); });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router]);

  async function upload(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file || !displayId) { setMessage("Poster ചിത്രം തിരഞ്ഞെടുക്കുക."); return; }
    if (validity === "days" && (!Number.isInteger(Number(days)) || Number(days) < 1 || Number(days) > 3650)) { setMessage("കാലാവധി 1 മുതൽ 3650 ദിവസം വരെ നൽകുക."); return; }
    if (validity === "date" && !expiryDate) { setMessage("Expiry date തിരഞ്ഞെടുക്കുക."); return; }
    setBusy(true); setMessage("Poster upload ചെയ്യുന്നു…");
    try {
      const form = new FormData();
      form.set("action", "upload-ad");
      form.set("displayId", displayId);
      form.set("title", title.trim() || file.name.replace(/\.[^.]+$/, ""));
      form.set("durationSeconds", duration);
      form.set("validityType", validity);
      form.set("days", days);
      form.set("expiryDate", expiryDate);
      form.set("expiryAction", expiryAction);
      form.set("file", file);
      const response = await fetch("/api/tv-admin", { method: "POST", body: form, credentials: "same-origin" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "Poster upload failed.");
      setFile(null); setTitle("");
      const picker = document.getElementById("staff-tv-poster") as HTMLInputElement | null;
      if (picker) picker.value = "";
      await load();
      setMessage("Poster വിജയകരമായി Upload ചെയ്തു. TV-യിൽ സ്വയം കാണിക്കും.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Poster upload failed."); }
    finally { setBusy(false); }
  }

  if (!ready) return <main className="min-h-screen bg-slate-50" />;

  return (
    <main className="min-h-screen bg-[radial-gradient(ellipse_at_top_left,_#e0f2fe,_#f8fafc_48%,_#eef2ff)] p-4 sm:p-6">
      <div className="mx-auto max-w-3xl">
        <button onClick={() => router.push("/dashboard")} className="mb-5 inline-flex items-center gap-2 text-sm font-bold text-slate-500"><ArrowLeft size={16}/> Dashboard</button>
        <section className="rounded-3xl border border-white bg-white/90 p-5 shadow-xl sm:p-7">
          <div className="flex items-center gap-3">
            <div className="rounded-2xl bg-cyan-50 p-3 text-cyan-700"><UploadCloud size={23}/></div>
            <div><h1 className="text-2xl font-black text-slate-900">TV Poster Upload</h1><p className="mt-1 text-sm text-slate-500">Akshaya Pookiparamb Office TV-യിലേക്ക് പുതിയ പരസ്യം ചേർക്കുക.</p></div>
          </div>
          {displays.length === 0 ? <div className="mt-6 rounded-2xl bg-amber-50 p-4 text-sm text-amber-800">ഇപ്പോൾ Active TV Display ഇല്ല. Admin-നെ ബന്ധപ്പെടുക.</div> : (
            <form onSubmit={upload} className="mt-6 space-y-4">
              {displays.length > 1 && <label className="block text-xs font-bold text-slate-500">TV Display<select className={field+" mt-2"} value={displayId} onChange={e=>setDisplayId(e.target.value)}>{displays.map(d=><option key={d.id} value={d.id}>{d.display_name}</option>)}</select></label>}
              <label className="block text-xs font-bold text-slate-500">Poster Name (file name auto-filled)
                <input className={field+" mt-2"} value={title} onChange={e=>setTitle(e.target.value)} placeholder="ചിത്രം തിരഞ്ഞെടുക്കുമ്പോൾ പേര് സ്വയം വരും"/>
              </label>
              <label className="flex cursor-pointer items-center gap-3 rounded-2xl border-2 border-dashed border-cyan-200 bg-cyan-50/40 p-5">
                <ImagePlus size={22} className="text-cyan-700"/>
                <span className="min-w-0 flex-1"><b className="block break-all text-sm text-slate-800">{file?.name || "Poster ചിത്രം തിരഞ്ഞെടുക്കുക"}</b><small className="text-xs text-slate-500">JPG, PNG, WebP · പരമാവധി 12 MB</small></span>
                <input id="staff-tv-poster" type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={e=>{const selected=e.target.files?.[0]||null;setFile(selected);if(selected)setTitle(selected.name.replace(/\.[^.]+$/, ""));}}/>
              </label>
              <label className="block text-xs font-bold text-slate-500">TV-യിൽ കാണിക്കുന്ന സമയം<select className={field+" mt-2"} value={duration} onChange={e=>setDuration(e.target.value)}>{[5,8,10,12,15,20,30,45,60].map(v=><option key={v} value={v}>{v} seconds</option>)}</select></label>
              <label className="block text-xs font-bold text-slate-500">Poster കാലാവധി<select className={field+" mt-2"} value={validity} onChange={e=>setValidity(e.target.value)}><option value="unlimited">Unlimited — കാലാവധി ഇല്ല</option><option value="days">Custom days — ദിവസങ്ങൾ തിരഞ്ഞെടുക്കുക</option><option value="date">Specific date — അവസാന തീയതി തിരഞ്ഞെടുക്കുക</option></select></label>
              {validity === "days" && <label className="block text-xs font-bold text-slate-500">എത്ര ദിവസം കാണിക്കണം?<input type="number" min="1" max="3650" className={field+" mt-2"} value={days} onChange={e=>setDays(e.target.value)} /><span className="mt-1 block text-[11px] font-normal text-slate-400">1 മുതൽ 3650 ദിവസം വരെ നൽകാം.</span></label>}
              {validity === "date" && <label className="block text-xs font-bold text-slate-500">അവസാന തീയതി (India time)<input type="date" min={new Date().toLocaleDateString("en-CA")} className={field+" mt-2"} value={expiryDate} onChange={e=>setExpiryDate(e.target.value)} /></label>}
              {validity !== "unlimited" && <label className="block text-xs font-bold text-slate-500">കാലാവധി കഴിഞ്ഞാൽ എന്ത് ചെയ്യണം?<select className={field+" mt-2"} value={expiryAction} onChange={e=>setExpiryAction(e.target.value)}><option value="delete">TV-യിൽ നിന്ന് മാറ്റി 3 ദിവസത്തിന് ശേഷം Storage-ൽ നിന്നും Auto Delete</option><option value="hide">TV-യിൽ നിന്ന് മാത്രം മാറ്റുക (ഫയൽ സൂക്ഷിക്കുക)</option><option value="archive">Archive ചെയ്യുക (ഫയൽ സൂക്ഷിക്കുക)</option></select></label>}
              <button type="submit" disabled={busy || !file || !displayId} className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-cyan-600 px-5 py-3.5 text-sm font-black text-white shadow-lg shadow-cyan-600/15 disabled:opacity-50"><UploadCloud size={17}/>{busy ? "Uploading…" : "Upload Poster"}</button>
            </form>
          )}
        </section>
        <section className="mt-5 rounded-3xl border border-white bg-white/85 p-5 shadow-lg">
          <div className="flex items-center justify-between"><div><h2 className="font-black text-slate-900">Recently Active Posters</h2><p className="text-xs text-slate-500">TV-യിൽ ഇപ്പോൾ കാണിക്കാവുന്ന പോസ്റ്ററുകൾ</p></div><button onClick={()=>void load().catch(e=>setMessage(e.message))} className="rounded-lg border border-slate-200 p-2 text-slate-600"><RefreshCw size={16}/></button></div>
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">{ads.map(ad=><div key={ad.id} className="overflow-hidden rounded-xl border border-slate-100"><img src={ad.public_url} alt={ad.title} className="h-24 w-full bg-slate-50 object-contain"/><p className="truncate px-2 py-2 text-xs font-bold text-slate-700">{ad.title}</p></div>)}</div>
        </section>
        {message && <div className="fixed bottom-5 left-1/2 z-50 flex max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-2 rounded-2xl bg-slate-900 px-5 py-3 text-sm font-semibold text-white shadow-2xl"><CheckCircle2 size={16}/>{message}</div>}
      </div>
    </main>
  );
}
