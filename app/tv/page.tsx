"use client";

import { useCallback, useEffect, useState } from "react";

type Advertisement = { id: string; title: string; subtitle?: string; image_url: string; duration_seconds?: number };
type Playlist = { active: boolean; display_name?: string; settings?: { transition?: string; refresh_seconds?: number }; advertisements?: Advertisement[] };

export default function PublicTVDisplayPage() {
  const [playlist, setPlaylist] = useState<Playlist | null>(null);
  const [index, setIndex] = useState(0);
  const [error, setError] = useState("");
  const [loaded, setLoaded] = useState(false);

  const refresh = useCallback(async () => {
    const response = await fetch("/api/tv-public-playlist", { cache: "no-store" });
    if (!response.ok) {
      setError("ടിവി പ്ലേലിസ്റ്റ് ലഭ്യമാക്കാൻ കഴിഞ്ഞില്ല. ഇന്റർനെറ്റ് കണക്ഷൻ പരിശോധിക്കുക.");
      return;
    }
    const next = await response.json() as Playlist;
    setPlaylist(next);
    setError("");
    setLoaded(true);
    setIndex(current => Math.min(current, Math.max(0, (next?.advertisements?.length || 1) - 1)));
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => {
    const seconds = Math.max(15, Number(playlist?.settings?.refresh_seconds || 45));
    const timer = window.setInterval(() => void refresh(), seconds * 1000);
    return () => window.clearInterval(timer);
  }, [playlist?.settings?.refresh_seconds, refresh]);

  const ads = playlist?.advertisements || [];
  const current = ads[index];
  const duration = Math.max(3, Math.min(600, Number(current?.duration_seconds || 10)));

  useEffect(() => {
    if (ads.length < 2) return;
    const timer = window.setTimeout(() => setIndex(value => (value + 1) % ads.length), duration * 1000);
    return () => window.clearTimeout(timer);
  }, [index, ads.length, duration]);

  const enterFullscreen = async () => {
    try { if (!document.fullscreenElement) await document.documentElement.requestFullscreen(); } catch { /* Smart TV browser may not support fullscreen API. */ }
  };

  if (!loaded) return <main className="grid min-h-screen place-items-center bg-[#07111f] text-white"><p className="text-sm text-white/70">Akshaya Pookiparamb TV Display loading…</p></main>;
  if (!playlist?.active) return <main className="grid min-h-screen place-items-center bg-[#07111f] px-6 text-center text-white"><div><div className="text-2xl font-black">Akshaya Pookiparamb</div><p className="mt-2 text-sm text-white/60">TV display ഇപ്പോൾ ലഭ്യമല്ല.</p>{error && <p className="mt-3 text-xs text-amber-300">{error}</p>}</div></main>;
  if (!current) return <main className="grid min-h-screen place-items-center bg-[#07111f] px-6 text-center text-white"><div><div className="text-2xl font-black">Akshaya Pookiparamb</div><p className="mt-2 text-sm text-white/60">ഇപ്പോൾ പ്രദർശിപ്പിക്കാൻ active posters ഇല്ല.</p>{error && <p className="mt-3 text-xs text-amber-300">{error}</p>}</div></main>;

  return (
    <main className="relative h-[100dvh] w-screen overflow-hidden bg-black text-white" onDoubleClick={enterFullscreen}>
      <style jsx global>{`
        @keyframes tvSlideFade { from { opacity: .15; } to { opacity: 1; } }
        @keyframes tvSlideLeft { from { opacity: .35; transform: translateX(100%); } to { opacity: 1; transform: translateX(0); } }
        @keyframes tvSlideRight { from { opacity: .35; transform: translateX(-100%); } to { opacity: 1; transform: translateX(0); } }
        @keyframes tvSlideUp { from { opacity: .35; transform: translateY(100%); } to { opacity: 1; transform: translateY(0); } }
        @keyframes tvZoomIn { from { opacity: .2; transform: scale(.72); } to { opacity: 1; transform: scale(1); } }
        .tv-transition-fade { animation: tvSlideFade .7s ease-out both; }
        .tv-transition-slide-left { animation: tvSlideLeft .8s ease-out both; }
        .tv-transition-slide-right { animation: tvSlideRight .8s ease-out both; }
        .tv-transition-slide-up { animation: tvSlideUp .8s ease-out both; }
        .tv-transition-zoom { animation: tvZoomIn .8s ease-out both; }
      `}</style>
      <div className="absolute inset-0"><img src={current.image_url} alt="" className="h-full w-full scale-110 object-cover opacity-70 blur-3xl"/><div className="absolute inset-0 bg-black/25"/></div>
      <div className="absolute inset-0 flex items-center justify-center p-0"><img key={current.id} src={current.image_url} alt={current.title} className={"relative z-10 max-h-full max-w-full object-contain " + (playlist?.settings?.transition && playlist.settings.transition !== "none" ? "tv-transition-" + playlist.settings.transition : "")} style={{ width: "100%", height: "100%" }} draggable={false}/></div>
      <button onClick={enterFullscreen} className="absolute bottom-4 right-4 z-20 rounded-full bg-black/40 px-3 py-2 text-[11px] text-white/60 opacity-0 transition hover:opacity-100 focus:opacity-100">Full screen</button>
      {error && <div className="absolute left-4 top-4 rounded-xl bg-black/60 px-3 py-2 text-xs text-amber-200">{error}</div>}
    </main>
  );
}
