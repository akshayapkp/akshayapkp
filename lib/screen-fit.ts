/**
 * Screen-fit density scale (see "SCREEN FIT" block in app/globals.css).
 *
 * On centre-sized screens the whole site is scaled down with CSS `zoom`
 * on <html> so 100% browser zoom fits correctly. html2canvas measures
 * the zoomed element, so without compensation its output resolution
 * would shrink by the same factor; multiplying the capture scale by
 * 1/zoom restores the exact original output size (verified by probe:
 * A4 host 1588x2246 at zoom 1 and at zoom 0.8 with scale 2.5).
 * html-to-image needs no compensation (it uses scrollWidth/explicit
 * dimensions and is zoom-immune, also verified). Print/PDF layout is
 * unaffected either way (screen-only scaling).
 */
export function screenFitZoom(): number {
  if (typeof document === "undefined") return 1;
  try {
    const root = document.documentElement;
    const zoom = parseFloat(getComputedStyle(root).zoom);
    if (Number.isFinite(zoom) && zoom > 0) return zoom;
    const fit = parseFloat(
      getComputedStyle(root).getPropertyValue("--screen-fit"),
    );
    if (Number.isFinite(fit) && fit > 0) return fit;
  } catch {
    /* fall through */
  }
  return 1;
}

/** Capture scale that cancels the screen-fit zoom (e.g. 2 -> 2.5 at 0.8). */
export function captureScale(base: number): number {
  return base / screenFitZoom();
}
