/* Application Forms preview viewer — pure zoom/pan/page logic.
 * No browser APIs, no fetch: unit-testable with dummy numbers
 * (scripts/test-application-forms-viewer.mjs). The canvas rendering
 * lives in app/dashboard/application-forms/FormPdfViewer.tsx and the
 * PDF bytes come from the existing staff route /api/google-drive/print
 * (same URL as one-click print; no Drive key in the browser). */

export const ZOOM_MIN = 0.25; // 25%
export const ZOOM_MAX = 4; // 400%
export const ZOOM_STEP = 1.25; // each + / − click
export const VIEWER_PADDING = 32; // px around the page in the scroll area

export type ZoomMode = "fit-width" | "fit-page" | "custom";

export const clampZoom = (scale: number) =>
  Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Number.isFinite(scale) && scale > 0 ? scale : 1));

export const zoomIn = (scale: number) => clampZoom(scale * ZOOM_STEP);
export const zoomOut = (scale: number) => clampZoom(scale / ZOOM_STEP);
export const zoomPercent = (scale: number) => Math.round(clampZoom(scale) * 100);

/* Page size after a 0/90/180/270 rotation (PDF points at scale 1). */
export function rotatedPageSize(width: number, height: number, rotation: number) {
  const r = ((rotation % 360) + 360) % 360;
  return r === 90 || r === 270 ? { width: height, height: width } : { width, height };
}

/* Scale that makes the page exactly fill the container width. */
export function fitWidthScale(containerWidth: number, pageWidth: number, padding = VIEWER_PADDING) {
  if (containerWidth <= padding || pageWidth <= 0) return 1;
  return clampZoom((containerWidth - padding) / pageWidth);
}

/* Scale that makes the whole page visible inside the container. */
export function fitPageScale(
  containerWidth: number, containerHeight: number,
  pageWidth: number, pageHeight: number, padding = VIEWER_PADDING
) {
  if (containerWidth <= padding || containerHeight <= padding || pageWidth <= 0 || pageHeight <= 0) return 1;
  return clampZoom(Math.min(
    (containerWidth - padding) / pageWidth,
    (containerHeight - padding) / pageHeight
  ));
}

export const clampPage = (page: number, pageCount: number) =>
  Math.min(Math.max(1, pageCount || 1), Math.max(1, Math.round(page) || 1));

/* Drag-to-pan: new scroll position, never past either edge. */
export function panScroll(current: number, delta: number, scrollSize: number, clientSize: number) {
  const max = Math.max(0, scrollSize - clientSize);
  return Math.min(max, Math.max(0, current + delta));
}

/* Ctrl+wheel zoom keeps the point under the cursor roughly in place:
   scroll' = (scroll + pointer) * (new/old) − pointer, clamped to edges. */
export function zoomScrollAnchor(
  scroll: number, pointerOffset: number, oldScale: number, newScale: number,
  scrollSize: number, clientSize: number
) {
  if (oldScale <= 0) return scroll;
  const next = (scroll + pointerOffset) * (newScale / oldScale) - pointerOffset;
  return panScroll(next, 0, scrollSize * (newScale / oldScale), clientSize);
}
