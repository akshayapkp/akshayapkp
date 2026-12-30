"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toPng } from "html-to-image";
import { ArrowLeft, Download, ImagePlus, RotateCcw, Sparkles } from "lucide-react";
import { showPopup } from "@/lib/components/AppPopup";

const themes = [
  { name: "Royal Blue", background: "linear-gradient(135deg,#071a3a,#155eef 58%,#06b6d4)", accent: "#facc15" },
  { name: "Emerald", background: "linear-gradient(135deg,#052e2b,#047857 58%,#34d399)", accent: "#fef08a" },
  { name: "Violet", background: "linear-gradient(135deg,#241044,#6d28d9 58%,#c084fc)", accent: "#fde68a" },
  { name: "Warm", background: "linear-gradient(135deg,#431407,#c2410c 58%,#fb923c)", accent: "#fef3c7" },
  { name: "Rose", background: "linear-gradient(135deg,#4c0519,#be123c 58%,#fb7185)", accent: "#fef9c3" },
  { name: "Teal Night", background: "linear-gradient(135deg,#042f2e,#0f766e 55%,#22d3ee)", accent: "#fde68a" },
  { name: "Indigo Gold", background: "linear-gradient(135deg,#1e1b4b,#4338ca 55%,#818cf8)", accent: "#fbbf24" },
  { name: "Forest", background: "linear-gradient(135deg,#052e16,#15803d 55%,#86efac)", accent: "#fef08a" },
];

export default function TVPosterStudioPage() {
  const router = useRouter();
  const canvasRef = useRef<HTMLDivElement>(null);
  const [title, setTitle] = useState("അക്ഷയ കേന്ദ്രം പൂക്കിപ്പറമ്പ");
  const [subtitle, setSubtitle] = useState("നിങ്ങളുടെ എല്ലാ സർക്കാർ സേവനങ്ങളും ഇനി എളുപ്പത്തിൽ");
  const [badge, setBadge] = useState("AKSHAYA POOKIPARAMB");
  const [footer, setFooter] = useState("AKSHAYA POOKIPARAMB | നിങ്ങളുടെ സേവനത്തിന് ഞങ്ങൾ ഒപ്പമുണ്ട്");
  const [themeIndex, setThemeIndex] = useState(0);
  const [backgroundImage, setBackgroundImage] = useState("");
  const [logo, setLogo] = useState("");
  const [busy, setBusy] = useState(false);
  const [align, setAlign] = useState<"left"|"center">("left");
  const [headingScale, setHeadingScale] = useState(100);
  const [overlay, setOverlay] = useState(55);
  const [showGuide, setShowGuide] = useState(true);
  const theme = themes[themeIndex];

  function readImage(file?: File, setter?: (value: string) => void) {
    if (!file || !setter) return;
    if (!file.type.startsWith("image/") || file.size > 8 * 1024 * 1024) {
      showPopup("8 MB-ൽ താഴെയുള്ള image file തിരഞ്ഞെടുക്കുക.", "warning");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setter(String(reader.result || ""));
    reader.readAsDataURL(file);
  }

  async function exportPoster() {
    if (!canvasRef.current) return;
    setBusy(true);
    try {
      const dataUrl = await toPng(canvasRef.current, {
        pixelRatio: 2, cacheBust: true, backgroundColor: "#071a3a",
        width: 960, height: 540,
      });
      const anchor = document.createElement("a");
      anchor.href = dataUrl;
      anchor.download = "Akshaya-Pookiparamb-TV-Poster.png";
      anchor.click();
    } catch (error) {
      console.error(error);
      showPopup("Poster export ചെയ്യാൻ കഴിഞ്ഞില്ല. വീണ്ടും ശ്രമിക്കുക.", "error");
    } finally { setBusy(false); }
  }

  function resetDesign() {
    setTitle("അക്ഷയ കേന്ദ്രം പൂക്കിപ്പറമ്പ");
    setSubtitle("നിങ്ങളുടെ എല്ലാ സർക്കാർ സേവനങ്ങളും ഇനി എളുപ്പത്തിൽ");
    setBadge("AKSHAYA POOKIPARAMB");
    setFooter("AKSHAYA POOKIPARAMB | നിങ്ങളുടെ സേവനത്തിന് ഞങ്ങൾ ഒപ്പമുണ്ട്");
    setThemeIndex(0); setBackgroundImage(""); setLogo(""); setAlign("left"); setHeadingScale(100); setOverlay(55);
  }

  return (
    <main className="staff-fill bg-slate-950 p-3 text-white sm:p-6">
      <div className="staff-fill-main mx-auto flex w-full max-w-[1500px] flex-col">
        <div className="mb-5 flex items-center justify-between gap-3">
          <button onClick={() => router.push("/dashboard/settings/tv-management")} className="inline-flex items-center gap-2 text-sm font-bold text-slate-300 hover:text-white"><ArrowLeft size={17}/> TV Management</button>
          <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-[10px] font-black uppercase tracking-[.18em] text-cyan-200"><Sparkles size={12} className="mr-1 inline"/> Poster Studio</span>
        </div>
        <div className="mb-6"><h1 className="text-3xl font-black tracking-tight sm:text-4xl">TV Poster Studio</h1><p className="mt-2 text-sm text-slate-400">1920 × 1080 landscape poster design. Malayalam and English text supported.</p></div>
        <div className="grid flex-1 gap-6 xl:grid-cols-[380px_1fr]">
          <section className="space-y-5 rounded-3xl border border-white/10 bg-white/[.06] p-5 shadow-2xl">
            <div><label className="mb-2 block text-xs font-black uppercase tracking-wider text-slate-400">Main heading</label><textarea value={title} onChange={e=>setTitle(e.target.value)} rows={2} className="w-full rounded-xl border border-white/10 bg-slate-900 px-3 py-3 text-sm font-bold text-white outline-none focus:border-cyan-400"/></div>
            <div><label className="mb-2 block text-xs font-black uppercase tracking-wider text-slate-400">Supporting text</label><textarea value={subtitle} onChange={e=>setSubtitle(e.target.value)} rows={3} className="w-full rounded-xl border border-white/10 bg-slate-900 px-3 py-3 text-sm text-white outline-none focus:border-cyan-400"/></div>
            <div><label className="mb-2 block text-xs font-black uppercase tracking-wider text-slate-400">Small label</label><input value={badge} onChange={e=>setBadge(e.target.value)} className="w-full rounded-xl border border-white/10 bg-slate-900 px-3 py-3 text-sm text-white outline-none focus:border-cyan-400"/></div>
            <div><label className="mb-2 block text-xs font-black uppercase tracking-wider text-slate-400">Footer / Contact</label><input value={footer} onChange={e=>setFooter(e.target.value)} className="w-full rounded-xl border border-white/10 bg-slate-900 px-3 py-3 text-sm text-white outline-none focus:border-cyan-400"/></div>
            <div><label className="mb-2 block text-xs font-black uppercase tracking-wider text-slate-400">Design theme</label><div className="grid grid-cols-4 gap-2">{themes.map((item,index)=><button key={item.name} onClick={()=>setThemeIndex(index)} title={item.name} className={"h-12 rounded-xl border-2 "+(themeIndex===index?"border-white":"border-white/10")} style={{background:item.background}}/>)}</div></div>
            <div className="grid grid-cols-2 gap-3">
              <div><label className="mb-2 block text-xs font-black uppercase tracking-wider text-slate-400">Text alignment</label>
                <div className="flex overflow-hidden rounded-xl border border-white/10 text-xs font-black">
                  {(["left","center"] as const).map(a=><button key={a} onClick={()=>setAlign(a)} className={`flex-1 px-3 py-2.5 capitalize ${align===a?"bg-cyan-500 text-slate-950":"bg-slate-900 text-slate-300"}`}>{a}</button>)}
                </div></div>
              <label className="flex cursor-pointer items-end gap-2 pb-1 text-xs font-bold text-slate-300"><input type="checkbox" checked={showGuide} onChange={e=>setShowGuide(e.target.checked)} className="h-4 w-4"/> TV safe-area guide</label>
            </div>
            <div><label className="mb-2 flex justify-between text-xs font-black uppercase tracking-wider text-slate-400"><span>Heading size</span><span>{headingScale}%</span></label>
              <input type="range" min={70} max={130} value={headingScale} onChange={e=>setHeadingScale(Number(e.target.value))} className="w-full accent-cyan-400"/></div>
            <div><label className="mb-2 flex justify-between text-xs font-black uppercase tracking-wider text-slate-400"><span>Background dark shade</span><span>{overlay}%</span></label>
              <input type="range" min={0} max={85} value={overlay} onChange={e=>setOverlay(Number(e.target.value))} className="w-full accent-cyan-400"/></div>
            <div><label className="mb-2 block text-xs font-black uppercase tracking-wider text-slate-400">Quick footer</label>
              <div className="flex flex-wrap gap-2">
                {["📞 9447906582 · WhatsApp 9037296582","AKSHAYA POOKIPARAMB · അക്ഷയ പൂക്കിപ്പറമ്പ്","കൂടുതൽ വിവരങ്ങൾക്ക് കൗണ്ടറിൽ ചോദിക്കുക"].map(f=>
                  <button key={f} onClick={()=>setFooter(f)} className="rounded-full border border-white/15 bg-slate-900 px-3 py-1.5 text-[11px] font-bold text-slate-200 transition hover:border-cyan-400 hover:text-cyan-200">{f}</button>)}
              </div></div>
            <div className="grid grid-cols-2 gap-3">
              <label className="cursor-pointer rounded-xl border border-dashed border-white/20 bg-slate-900 p-3 text-center text-xs font-bold text-slate-300"><ImagePlus size={18} className="mx-auto mb-2"/> Background image<input type="file" accept="image/*" className="hidden" onChange={e=>readImage(e.target.files?.[0],setBackgroundImage)}/></label>
              <label className="cursor-pointer rounded-xl border border-dashed border-white/20 bg-slate-900 p-3 text-center text-xs font-bold text-slate-300"><ImagePlus size={18} className="mx-auto mb-2"/> Logo upload<input type="file" accept="image/*" className="hidden" onChange={e=>readImage(e.target.files?.[0],setLogo)}/></label>
            </div>
            <div className="flex gap-2"><button onClick={resetDesign} className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-white/10 px-3 py-3 text-xs font-bold text-slate-300"><RotateCcw size={14}/> Reset</button><button disabled={busy} onClick={()=>void exportPoster()} className="inline-flex flex-[1.5] items-center justify-center gap-2 rounded-xl bg-cyan-500 px-3 py-3 text-xs font-black text-slate-950 disabled:opacity-50"><Download size={15}/>{busy?"Exporting…":"Export PNG"}</button></div>
            <p className="text-[11px] leading-5 text-slate-500">Export ചെയ്ത PNG ഫയൽ TV Management-ലെ Upload Advertisement വിഭാഗത്തിൽ upload ചെയ്യാം. Original source image-നെ മാറ്റില്ല.</p>
          </section>
          <section className="min-w-0 rounded-3xl border border-white/10 bg-white/[.04] p-3 sm:p-5">
            <div className="mb-3 flex items-center justify-between"><span className="text-xs font-bold text-slate-400">LIVE PREVIEW · 16:9</span><span className="text-[10px] text-slate-500">1920 × 1080 output</span></div>
            <div className="flex min-h-[320px] items-center justify-center rounded-2xl bg-black/40 p-2 sm:p-5">
              <div className="relative w-full max-w-[960px]"><div ref={canvasRef} className="relative aspect-video w-full overflow-hidden rounded-lg bg-slate-900 shadow-2xl" style={{background:theme.background}}>
                {backgroundImage && <img src={backgroundImage} alt="" className="absolute inset-0 h-full w-full object-cover opacity-30"/>}
                <div className="absolute -right-[8%] -top-[18%] h-[55%] aspect-square rounded-full border-[28px] opacity-25" style={{borderColor:theme.accent}}/>
                <div className="absolute -bottom-[22%] -left-[6%] h-[48%] aspect-square rounded-full opacity-20" style={{background:theme.accent}}/>
                <div className="absolute inset-0" style={{background:`linear-gradient(90deg, rgba(0,0,0,${overlay/100}) 0%, rgba(0,0,0,${overlay/220}) 55%, transparent 100%)`}}/>
                <div className="absolute inset-0 flex flex-col justify-between p-[6%]">
                  <div className="flex items-start justify-between gap-5"><div className="rounded-full border border-white/30 bg-black/20 px-[2.2%] py-[1.1%] text-[clamp(8px,1.2vw,14px)] font-black tracking-[.22em] text-white">{badge || "AKSHAYA POOKIPARAMB"}</div>{logo && <img src={logo} alt="Logo" className="h-[12%] max-w-[18%] object-contain"/>}</div>
                  <div className={align==="center" ? "mx-auto max-w-[88%] text-center" : "max-w-[78%]"}><div className={`mb-[2.5%] h-[5px] w-[13%] rounded-full ${align==="center"?"mx-auto":""}`} style={{background:theme.accent}}/><h2 className="whitespace-pre-wrap break-words font-black leading-[1.12] tracking-tight text-white drop-shadow-xl" style={{fontSize:`clamp(${Math.round(24*headingScale/100)}px,${(5.1*headingScale/100).toFixed(2)}vw,${Math.round(64*headingScale/100)}px)`}}>{title}</h2><p className={`mt-[2.5%] max-w-[90%] whitespace-pre-wrap break-words text-[clamp(12px,2vw,25px)] font-semibold leading-relaxed text-white/90 ${align==="center"?"mx-auto":""}`}>{subtitle}</p></div>
                  <div className="flex items-end justify-between gap-4 border-t border-white/30 pt-[2%]"><span className="max-w-[85%] text-[clamp(8px,1.15vw,14px)] font-bold tracking-wide text-white/85">{footer}</span><span className="text-[clamp(9px,1.2vw,15px)] font-black" style={{color:theme.accent}}>POOKIPARAMB</span></div>
                </div>
              </div>
              {showGuide && <div aria-hidden="true" className="pointer-events-none absolute inset-[4%] rounded border-2 border-dashed border-white/50"><span className="absolute left-2 top-1 rounded bg-black/60 px-2 py-0.5 text-[10px] font-black text-white">TV safe area — text ഇതിനകത്ത് വെക്കുക (export-ൽ വരില്ല)</span></div>}
              </div>
            </div>
            <div className="mt-4 rounded-2xl border border-white/10 bg-slate-900/70 p-4 text-xs leading-5 text-slate-400">Tip: വലിയ heading, ചെറിയ supporting text, വ്യക്തമായ service message എന്നിവ ഉപയോഗിക്കുക. TV-യിൽ ദൂരത്തുനിന്നും വായിക്കാൻ കഴിയുന്ന രീതിയിൽ poster തയ്യാറാക്കുക.</div>
          </section>
        </div>
      </div>
    </main>
  );
}
