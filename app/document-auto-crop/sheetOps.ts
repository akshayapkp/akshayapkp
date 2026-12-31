/* Pure sheet/placement operations for Document Auto Crop.
   Kept separate from the React tool so corner-resize geometry,
   delete-page and move-between-sheets logic are unit-testable
   with dummy data (scripts/test-document-auto-crop-sheets.mjs). */

export type PlacementLike = {
  docId: string;
  sheet: number;
  x: number;
  y: number;
  w: number;
  h: number;
  rot: number;
};

export type Corner = "nw" | "ne" | "sw" | "se";
export type Dims = { w: number; h: number };

export const MIN_PLACEMENT_MM = 10;

/** Resize a placement by dragging one of its four corners.
 *  mmX/mmY = pointer travel in sheet mm. The opposite corner stays
 *  anchored. keepShape (Shift) preserves the aspect ratio. */
export function resizeFromCorner<T extends PlacementLike>(
  orig: T,
  corner: Corner,
  mmX: number,
  mmY: number,
  keepShape: boolean
): T {
  const east = corner.includes("e");
  const south = corner.includes("s");
  let w = Math.max(MIN_PLACEMENT_MM, orig.w + (east ? mmX : -mmX));
  let h = Math.max(MIN_PLACEMENT_MM, orig.h + (south ? mmY : -mmY));
  if (keepShape) {
    const aspect = orig.w / orig.h;
    h = Math.max(MIN_PLACEMENT_MM, w / aspect);
    w = h * aspect;
  }
  return {
    ...orig,
    w,
    h,
    x: east ? orig.x : orig.x + orig.w - w,
    y: south ? orig.y : orig.y + orig.h - h,
  };
}

/** Keep a placement fully inside a sheet: scale down only if it
 *  cannot fit at all, then clamp the position inside. Size,
 *  rotation and crop are otherwise untouched. */
export function clampPlacementToSheet<T extends PlacementLike>(p: T, dims: Dims): T {
  // A 90°/270° rotation swaps the on-sheet footprint.
  const swapped = Math.abs(((p.rot % 180) + 180) % 180) === 90;
  const effW = swapped ? p.h : p.w;
  const effH = swapped ? p.w : p.h;
  const scale = Math.min(1, dims.w / effW, dims.h / effH);
  const w = p.w * scale;
  const h = p.h * scale;
  const boxW = effW * scale;
  const boxH = effH * scale;
  // Rotated box is centred on the placement; offset of box vs x/y.
  const dx = (w - boxW) / 2;
  const dy = (h - boxH) / 2;
  return {
    ...p,
    w,
    h,
    x: Math.min(Math.max(-dx, p.x), Math.max(-dx, dims.w - boxW - dx)),
    y: Math.min(Math.max(-dy, p.y), Math.max(-dy, dims.h - boxH - dy)),
  };
}

/** Move one placement to another sheet, keeping size/rotation/crop. */
export function movePlacementToSheet<T extends PlacementLike>(
  list: T[],
  docId: string,
  targetSheet: number,
  targetDims: Dims
): T[] {
  return list.map((f) =>
    f.docId === docId
      ? clampPlacementToSheet({ ...f, sheet: targetSheet }, targetDims)
      : f
  );
}

/** Copy one placement onto another sheet under a new doc id. */
export function copyPlacementToSheet<T extends PlacementLike>(
  list: T[],
  docId: string,
  newDocId: string,
  targetSheet: number,
  targetDims: Dims
): T[] {
  const orig = list.find((f) => f.docId === docId);
  if (!orig) return list;
  const copy = clampPlacementToSheet(
    { ...orig, docId: newDocId, sheet: targetSheet, x: orig.x + 8, y: orig.y + 8 },
    targetDims
  );
  return [...list, copy];
}

/** Compact sheet indices after a sheet becomes empty: remaining
 *  sheets keep their order and orientation, indices become 0..n-1.
 *  An all-empty result keeps one sheet so the canvas never vanishes. */
export function normalizeSheets<T extends PlacementLike, O>(
  list: T[],
  orientations: O[]
): { placements: T[]; orientations: O[] } {
  const used = [...new Set(list.map((f) => f.sheet))].sort((a, b) => a - b);
  if (!used.length) {
    return { placements: list, orientations: orientations.slice(0, 1) };
  }
  const remap = new Map(used.map((old, i) => [old, i]));
  return {
    placements: list.map((f) => ({ ...f, sheet: remap.get(f.sheet) as number })),
    orientations: used.map((old) => orientations[old]).filter((o) => o !== undefined),
  };
}

/** Delete a whole sheet: its placements (and their doc ids) are
 *  removed, later sheets shift down, orientations follow. */
export function deleteSheet<T extends PlacementLike, O>(
  list: T[],
  orientations: O[],
  sheetIdx: number
): { placements: T[]; orientations: O[]; removedDocIds: string[] } {
  const removedDocIds = list.filter((f) => f.sheet === sheetIdx).map((f) => f.docId);
  const kept = list.filter((f) => f.sheet !== sheetIdx);
  const keptOrient = orientations.filter((_, i) => i !== sheetIdx);
  // Shift later sheet indices down before normalizing so orientation
  // lookup in normalizeSheets lines up with keptOrient.
  const shifted = kept.map((f) =>
    f.sheet > sheetIdx ? { ...f, sheet: f.sheet - 1 } : f
  );
  const norm = normalizeSheets(shifted, keptOrient);
  return { ...norm, removedDocIds };
}
