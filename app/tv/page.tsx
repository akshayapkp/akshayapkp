"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { buildTvSlides, tickerItems, transitionFor, TV_SERVICES, type TvNotice, type TvPoster, type TvSettings } from "@/lib/tv-slides";

type Playlist = {
  active: boolean; display_name?: string; settings?: TvSettings;
  advertisements?: TvPoster[]; notices?: TvNotice[]; notices_updated_at?: string;
};
const CACHE_KEY = "akshaya-tv-playlist-cache";

export default function PublicTVDisplayPage() {
  const [playlist, setPlaylist] = useState<Playlist | null>(null);

  // TV must fill the physical screen exactly: opt out of screen-fit scaling.
  useEffect(() => {
    document.documentElement.classList.add("screen-fit-off");
    return () => document.documentElement.classList.remove("screen-fit-off");
  }, []);
  const [index, setIndex] = useState(0);
  const [error, setError] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const [malayalamDate, setMalayalamDate] = useState("");
  const [reducedMotion, setReducedMotion] = useState(false);
  const slideKeyRef = useRef("");

  const refresh = useCallback(async () => {
    try {
      const response = await fetch("/api/tv-public-playlist", { cache: "no-store" });
      if (!response.ok) throw new Error("playlist");
      const next = (await response.json()) as Playlist;
      setPlaylist(next); setError(""); setLoaded(true);
      try { localStorage.setItem(CACHE_KEY, JSON.stringify(next)); } catch { /* TV storage may be unavailable */ }
    } catch {
      // Offline fallback: keep playing the last cached posters/notices.
      try {
        const cached = localStorage.getItem(CACHE_KEY);
        if (cached) { setPlaylist(JSON.parse(cached)); setLoaded(true); setError("ഇന്റർനെറ്റ് ഇല്ല — അവസാനം ലഭിച്ച posters കാണിക്കുന്നു."); return; }
      } catch { /* ignore */ }
      setError("ടിവി പ്ലേലിസ്റ്റ് ലഭ്യമാക്കാൻ കഴിഞ്ഞില്ല. ഇന്റർനെറ്റ് കണക്ഷൻ പരിശോധിക്കുക.");
      setLoaded(true);
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => {
    const seconds = Math.max(15, Number(playlist?.settings?.refresh_seconds || 45));
    const timer = window.setInterval(() => void refresh(), seconds * 1000);
    return () => window.clearInterval(timer);
  }, [playlist?.settings?.refresh_seconds, refresh]);
  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 1000);
    setReducedMotion(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    return () => window.clearInterval(t);
  }, []);
  useEffect(() => {
    (async () => {
      try {
        const mod = await import("kollavarsham");
        const kv = new mod.Kollavarsham({ system: "SuryaSiddhanta", latitude: 10.0, longitude: 76.3 });
        const ist = new Date(Date.now() + 5.5 * 3600_000);
        const r = kv.fromGregorianDate(new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate(), 6, 0)));
        if (r.mlMasaName && r.date) setMalayalamDate(`${r.mlMasaName} ${r.date}, ${r.year}`);
      } catch { /* date slide still shows Gregorian date */ }
    })();
  }, []);

  const settings: TvSettings = playlist?.settings || {};
  const slides = useMemo(
    () => buildTvSlides(playlist?.advertisements || [], playlist?.notices || [], settings, playlist?.notices_updated_at),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [playlist],
  );
  const safeIndex = slides.length ? index % slides.length : 0;
  const current = slides[safeIndex];

  // Advance by each slide's own duration; reset when playlist shape changes.
  useEffect(() => {
    const key = slides.map(s => s.id).join("|");
    if (key !== slideKeyRef.current) { slideKeyRef.current = key; setIndex(0); }
  }, [slides]);
  useEffect(() => {
    if (slides.length < 2 || !current) return;
    const timer = window.setTimeout(() => setIndex(v => (v + 1) % slides.length), current.duration * 1000);
    return () => window.clearTimeout(timer);
  }, [safeIndex, slides.length, current]);

  const enterFullscreen = async () => {
    try { if (!document.fullscreenElement) await document.documentElement.requestFullscreen(); } catch { /* Smart TV browser may not support fullscreen API. */ }
  };

  if (!loaded) return <main className="grid min-h-screen place-items-center bg-[#07111f] text-white"><p className="text-lg text-white/70">AKSHAYA POOKIPARAMB TV loading…</p></main>;
  if (!playlist?.active || !current) return (
    <main className="grid min-h-screen place-items-center bg-[#07111f] px-6 text-center text-white">
      <div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo.png" alt="" className="mx-auto mb-4 h-24 w-24 rounded-3xl object-contain" />
        <div className="text-3xl font-black">AKSHAYA POOKIPARAMB</div>
        <p className="mt-2 text-white/60">അക്ഷയ പൂക്കിപ്പറമ്പ് · TV display ഇപ്പോൾ ലഭ്യമല്ല.</p>
        {error && <p className="mt-3 text-sm text-amber-300">{error}</p>}
      </div>
    </main>
  );

  const clock = now.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" });
  const dateLabel = now.toLocaleDateString("ml-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" });
  const ticker = tickerItems(playlist.notices || [], settings.ticker_text);
  const transition = transitionFor(settings, safeIndex, reducedMotion);

  return (
    <main className="relative h-[100dvh] w-screen overflow-hidden bg-[#07111f] text-white" onDoubleClick={enterFullscreen}>
      <style jsx global>{`
        @keyframes tvSlideFade { from { opacity: .15; } to { opacity: 1; } }
        @keyframes tvSlideLeft { from { opacity: .35; transform: translateX(6%); } to { opacity: 1; transform: translateX(0); } }
        @keyframes tvSlideRight { from { opacity: .35; transform: translateX(-6%); } to { opacity: 1; transform: translateX(0); } }
        @keyframes tvSlideUp { from { opacity: .35; transform: translateY(6%); } to { opacity: 1; transform: translateY(0); } }
        @keyframes tvZoomIn { from { opacity: .2; transform: scale(.94); } to { opacity: 1; transform: scale(1); } }
        @keyframes tvTicker { from { transform: translateX(0); } to { transform: translateX(-50%); } }
        @keyframes tvProgress { from { width: 0%; } to { width: 100%; } }
        .tv-transition-fade { animation: tvSlideFade .8s ease-out both; }
        .tv-transition-slide-left { animation: tvSlideLeft .8s ease-out both; }
        .tv-transition-slide-right { animation: tvSlideRight .8s ease-out both; }
        .tv-transition-slide-up { animation: tvSlideUp .8s ease-out both; }
        .tv-transition-zoom, .tv-transition-soft-zoom { animation: tvZoomIn .9s ease-out both; }
        .tv-transition-blur { animation: tvSlideFade .8s ease-out both; }
        .tv-ticker-track { animation: tvTicker 60s linear infinite; }
        @media (prefers-reduced-motion: reduce) { .tv-ticker-track { animation: none; } }
      `}</style>

      {/* Ambient background */}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_left,#164e63,#07111f_55%,#2e1065)]" />
      {current.kind === "poster" && (
        <div className="absolute inset-0">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={current.poster.image_url} alt="" className="h-full w-full scale-110 object-cover opacity-60 blur-3xl" />
          <div className="absolute inset-0 bg-black/25" />
        </div>
      )}

      {/* Header */}
      <header className="absolute inset-x-0 top-0 z-20 flex items-center justify-between px-[3vw] py-[2vh]">
        <div className="flex items-center gap-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.png" alt="" className="h-[7vh] w-[7vh] rounded-2xl bg-white/95 object-contain p-1" />
          <div>
            <div className="text-[2.2vw] font-black leading-none tracking-wide">AKSHAYA POOKIPARAMB</div>
            <div className="mt-1 text-[1.2vw] text-white/70">അക്ഷയ പൂക്കിപ്പറമ്പ് · അവസരങ്ങളുടെ ജാലകം</div>
          </div>
        </div>
        <div className="text-right">
          <div className="text-[2.4vw] font-black leading-none tabular-nums">{clock}</div>
          <div className="mt-1 text-[1.1vw] text-white/70">{dateLabel}{malayalamDate ? ` · ${malayalamDate}` : ""}</div>
        </div>
      </header>

      {/* Slide */}
      <section key={current.id + safeIndex} className={`absolute inset-0 z-10 flex items-center justify-center px-[4vw] pb-[16vh] pt-[14vh] ${transition}`}>
        {current.kind === "poster" && (current.poster.subtitle?.trim() ? (
          <div className="flex h-full w-full items-center gap-[3vw]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={current.poster.image_url} alt={current.poster.title} className="max-h-full w-[52%] rounded-3xl object-contain shadow-2xl" draggable={false} />
            <div className="w-[45%] rounded-[2rem] border border-white/15 bg-white/10 p-[2.5vw] shadow-2xl backdrop-blur-xl">
              <span className="rounded-full bg-cyan-400 px-4 py-1.5 text-[1.1vw] font-black text-slate-950">കൊണ്ടുവരേണ്ട രേഖകൾ</span>
              <h2 className="mt-4 text-[2.8vw] font-black leading-snug">{current.poster.title}</h2>
              <ul className="mt-5 space-y-3">
                {current.poster.subtitle.split("\n").map(x => x.trim()).filter(Boolean).map((line, i) => (
                  <li key={i} className="flex items-start gap-3 text-[1.7vw] font-semibold leading-snug">
                    <span className="mt-1 grid h-[2vw] w-[2vw] shrink-0 place-items-center rounded-full bg-emerald-400 text-[1.1vw] font-black text-slate-950">✓</span>{line}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={current.poster.image_url} alt={current.poster.title} className="max-h-full max-w-full rounded-3xl object-contain shadow-2xl" draggable={false} />
        ))}
        {current.kind === "centre" && (
          <div className="text-center">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo.png" alt="" className="mx-auto h-[26vh] w-[26vh] rounded-[2rem] bg-white/95 object-contain p-3 shadow-2xl" />
            <h1 className="mt-6 text-[4.5vw] font-black leading-tight">അക്ഷയ പൂക്കിപ്പറമ്പ്</h1>
            <p className="mt-2 text-[1.8vw] text-white/75">AKSHAYA POOKIPARAMB · എല്ലാ സർക്കാർ സേവനങ്ങളും ഒരിടത്ത്</p>
          </div>
        )}
        {current.kind === "notice" && (
          <div className="w-full max-w-[80vw] rounded-[2rem] border border-white/15 bg-white/10 p-[3vw] shadow-2xl backdrop-blur-xl">
            <div className="flex flex-wrap items-center gap-3">
              <span className="rounded-full bg-cyan-400 px-4 py-1.5 text-[1.1vw] font-black text-slate-950">പുതിയ അറിയിപ്പ്</span>
              {current.isNew && <span className="animate-pulse rounded-full bg-rose-500 px-4 py-1.5 text-[1.1vw] font-black">NEW · പുതുത്</span>}
              {current.notice.tag && <span className="rounded-full bg-white/15 px-4 py-1.5 text-[1.1vw] font-bold">{current.notice.tag}</span>}
              {current.notice.lastDate && <span className="rounded-full bg-amber-400 px-4 py-1.5 text-[1.1vw] font-black text-slate-950">അവസാന തീയതി: {current.notice.lastDate}</span>}
            </div>
            <h2 className="mt-5 text-[3.4vw] font-black leading-snug">{current.notice.title}</h2>
            <p className="mt-4 text-[1.9vw] leading-relaxed text-white/85">{current.notice.description}</p>
            {current.notice.documents?.length ? (
              <div className="mt-6 rounded-3xl bg-black/25 p-5">
                <p className="text-[1.3vw] font-black text-cyan-200">കൊണ്ടുവരേണ്ട രേഖകൾ</p>
                <ul className="mt-3 grid grid-cols-2 gap-x-6 gap-y-2">
                  {current.notice.documents.map((d, i) => <li key={i} className="text-[1.4vw] font-semibold">✓ {d}</li>)}
                </ul>
              </div>
            ) : null}
            <p className="mt-6 text-[1.3vw] text-white/60">കൂടുതൽ വിവരങ്ങൾക്ക് കൗണ്ടറിൽ ചോദിക്കുക.</p>
          </div>
        )}
        {current.kind === "date" && (
          <div className="text-center">
            <div className="text-[7vw] font-black leading-none tabular-nums">{clock}</div>
            <div className="mt-4 text-[2.6vw] font-bold">{dateLabel}</div>
            {malayalamDate && <div className="mt-2 text-[2vw] text-cyan-200">മലയാളം തീയതി: {malayalamDate}</div>}
          </div>
        )}
        {current.kind === "services" && (
          <div className="w-full max-w-[85vw] text-center">
            <h2 className="text-[3.2vw] font-black">ഞങ്ങളുടെ സേവനങ്ങൾ</h2>
            <div className="mt-8 grid grid-cols-4 gap-4">
              {TV_SERVICES.map(s => (
                <div key={s} className="rounded-3xl border border-white/15 bg-white/10 px-4 py-[3vh] text-[1.6vw] font-bold backdrop-blur-xl">{s}</div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Progress + dots */}
      <div className="absolute inset-x-0 bottom-[14vh] z-20 flex flex-col items-center gap-2">
        <div className="flex gap-2">
          {slides.map((s, i) => (
            <span key={s.id} className={`h-2 rounded-full transition-all ${i === safeIndex ? "w-10 bg-cyan-300" : "w-2 bg-white/30"}`} />
          ))}
        </div>
        <div className="h-1 w-[40vw] overflow-hidden rounded-full bg-white/15">
          <div key={current.id + safeIndex} className="h-full bg-cyan-300" style={{ animation: reducedMotion ? undefined : `tvProgress ${current.duration}s linear both` }} />
        </div>
      </div>

      {/* Ticker */}
      <div className="absolute inset-x-0 bottom-[7vh] z-20 flex h-[5.5vh] items-center overflow-hidden bg-black/45 backdrop-blur">
        <span className="z-10 shrink-0 bg-rose-600 px-4 py-1 text-[1.2vw] font-black">അറിയിപ്പുകൾ</span>
        <div className="tv-ticker-track flex whitespace-nowrap text-[1.4vw] font-semibold">
          {[0, 1].map(copy => (
            <span key={copy} className="flex">
              {ticker.map((item, i) => <span key={i} className="mx-8">• {item}</span>)}
            </span>
          ))}
        </div>
      </div>
      {/* Permanent bottom bar — never changes between slides */}
      <footer className="absolute inset-x-0 bottom-0 z-30 flex h-[7vh] items-center justify-between bg-gradient-to-r from-cyan-700 via-indigo-800 to-violet-800 px-[3vw] shadow-2xl">
        <div className="flex items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.png" alt="" className="h-[5vh] w-[5vh] rounded-xl bg-white object-contain p-0.5" />
          <span className="text-[1.9vw] font-black tracking-wide">AKSHAYA POOKIPARAMB</span>
          <span className="text-[1.2vw] text-white/75">അക്ഷയ പൂക്കിപ്പറമ്പ്</span>
        </div>
        <div className="flex items-center gap-[2.5vw] text-[1.6vw] font-black tabular-nums">
          <span>📞 {settings.contact_mobile || "9447906582"}</span>
          <span className="rounded-full bg-emerald-500 px-4 py-1">WhatsApp: {settings.contact_whatsapp || "9037296582"}</span>
        </div>
      </footer>

      <button onClick={enterFullscreen} className="absolute right-4 top-[12vh] z-30 rounded-full bg-black/40 px-3 py-2 text-[11px] text-white/60 opacity-0 transition hover:opacity-100 focus:opacity-100">Full screen</button>
      {error && <div className="absolute left-4 top-[12vh] z-30 rounded-xl bg-black/60 px-3 py-2 text-xs text-amber-200">{error}</div>}
    </main>
  );
}
