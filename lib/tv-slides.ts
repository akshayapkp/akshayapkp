// Pure slide-building logic for the TV display (unit-testable, no React).
export type TvPoster = { id: string; title: string; subtitle?: string; image_url: string; duration_seconds?: number; pinned?: boolean };
export type TvNotice = { title: string; description: string; lastDate?: string; tag?: string; documents?: string[] };
export type TvSettings = {
  transition?: string; refresh_seconds?: number; default_duration_seconds?: number;
  notices_enabled?: boolean; ticker_text?: string; show_date_slide?: boolean;
  show_services_slide?: boolean; show_centre_slide?: boolean;
  notice_duration_seconds?: number; new_badge_hours?: number; transition_variety?: boolean;
  contact_mobile?: string; contact_whatsapp?: string;
};
export type TvSlide =
  | { kind: "centre"; id: string; duration: number }
  | { kind: "poster"; id: string; duration: number; poster: TvPoster }
  | { kind: "notice"; id: string; duration: number; notice: TvNotice; isNew: boolean }
  | { kind: "date"; id: string; duration: number }
  | { kind: "services"; id: string; duration: number };

export const TV_SERVICES = [
  "ആധാർ സേവനങ്ങൾ", "PAN കാർഡ്", "റേഷൻ കാർഡ്", "സർട്ടിഫിക്കറ്റുകൾ",
  "PSC / പരീക്ഷാ അപേക്ഷകൾ", "സ്കോളർഷിപ്പ്", "പാസ്‌പോർട്ട് ഫോട്ടോ", "പ്രിന്റ് & ഫോട്ടോകോപ്പി",
];

export function isNoticeNew(updatedAt: string | undefined, now: number, hours = 48): boolean {
  if (!updatedAt) return false;
  const t = Date.parse(updatedAt);
  return Number.isFinite(t) && now - t >= 0 && now - t <= hours * 3600_000;
}

/** Interleave: centre → posters with a notice card after every 2 posters → date → services. Pinned posters first. */
export function buildTvSlides(
  posters: TvPoster[], notices: TvNotice[], settings: TvSettings,
  noticesUpdatedAt?: string, now = Date.now(),
): TvSlide[] {
  const slides: TvSlide[] = [];
  const sorted = [...posters].sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)));
  const noticeDur = Math.max(5, Math.min(60, Number(settings.notice_duration_seconds) || 12));
  const liveNotices = settings.notices_enabled === false ? [] : notices.slice(0, 8);
  if (settings.show_centre_slide !== false) slides.push({ kind: "centre", id: "centre", duration: 8 });
  let ni = 0;
  sorted.forEach((poster, i) => {
    slides.push({ kind: "poster", id: "poster-" + poster.id, duration: Math.max(3, Math.min(600, Number(poster.duration_seconds) || settings.default_duration_seconds || 8)), poster });
    if (liveNotices.length && (i % 2 === 1 || i === sorted.length - 1) && ni < liveNotices.length) {
      const notice = liveNotices[ni++];
      slides.push({ kind: "notice", id: "notice-" + ni, duration: noticeDur, notice, isNew: isNoticeNew(noticesUpdatedAt, now, settings.new_badge_hours ?? 48) });
    }
  });
  while (ni < liveNotices.length) {
    const notice = liveNotices[ni++];
    slides.push({ kind: "notice", id: "notice-" + ni, duration: noticeDur, notice, isNew: isNoticeNew(noticesUpdatedAt, now, settings.new_badge_hours ?? 48) });
  }
  if (settings.show_date_slide !== false) slides.push({ kind: "date", id: "date", duration: 10 });
  if (settings.show_services_slide !== false) slides.push({ kind: "services", id: "services", duration: 10 });
  return slides;
}

export function tickerItems(notices: TvNotice[], custom?: string): string[] {
  const items = notices.slice(0, 10).map(n => n.title + (n.lastDate ? ` · അവസാന തീയതി: ${n.lastDate}` : ""));
  if (custom?.trim()) items.unshift(custom.trim());
  return items.length ? items : ["അക്ഷയ പൂക്കിപ്പറമ്പിലേക്ക് സ്വാഗതം"];
}

const TRANSITIONS = ["fade", "slide-left", "zoom", "slide-up", "soft-zoom", "slide-right"];
export function transitionFor(settings: TvSettings, slideIndex: number, reducedMotion: boolean): string {
  if (reducedMotion || settings.transition === "none") return "";
  if (settings.transition_variety) return "tv-transition-" + TRANSITIONS[slideIndex % TRANSITIONS.length];
  return "tv-transition-" + (settings.transition || "fade");
}
