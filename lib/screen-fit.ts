/**
 * Screen-fit density scale (see "SCREEN FIT" block in app/globals.css).
 *
 * On centre-sized screens the whole site is scaled down with CSS `zoom`
 * on <html> so 100% browser zoom fits correctly.
 *
 * DOM-capture exports must NOT use html2canvas: under the screen-fit
 * zoom its text metrics break (Malayalam words overlap/merge, lines and
 * tables compress vertically, typed values are cut by dotted lines —
 * Irfan's Customer Forms PDFs, 2026-12-30, reproduced locally at zoom
 * 0.8/0.85; even at zoom 1 html2canvas rendered flex fill-in values
 * squashed in headless Chrome). html-to-image renders through the
 * browser's own layout (SVG foreignObject), so Malayalam shaping,
 * spacing and borders are exact and zoom-immune — verified at 1366px
 * (zoom 0.8), 1536px (0.85), phone 390px and 1920px (zoom 1).
 * Use captureElementCanvas() for every DOM -> image/PDF export.
 * Print/PDF layout is unaffected either way (screen-only scaling).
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

/**
 * Legacy html2canvas scale compensation. No capture path should need
 * this any more (see captureElementCanvas); kept only so older imports
 * do not break.
 */
export function captureScale(base: number): number {
  return base / screenFitZoom();
}

/**
 * Capture a DOM element to a canvas at `scale`x its layout size,
 * exactly as the browser lays it out — Malayalam shaping/spacing
 * correct at any screen-fit zoom, with no visible zoom change.
 * Layout size (offsetWidth/Height) is zoom-independent, so an A4 host
 * of 794x1123 always captures at 794*scale x 1123*scale.
 */
export async function captureElementCanvas(
  el: HTMLElement,
  opts: { scale?: number; backgroundColor?: string } = {},
): Promise<HTMLCanvasElement> {
  const { toCanvas } = await import("html-to-image");
  const width = el.offsetWidth || el.scrollWidth;
  const height = el.offsetHeight || el.scrollHeight;
  return toCanvas(el, {
    pixelRatio: opts.scale ?? 2,
    backgroundColor: opts.backgroundColor ?? "#ffffff",
    width,
    height,
    style: { margin: "0", transform: "none", opacity: "1" },
  });
}
