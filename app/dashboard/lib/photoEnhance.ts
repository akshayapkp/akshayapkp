"use client";

/**
 * Photo Setter-style enhancements for the Passport Photo tool.
 * Everything runs in this browser — the customer photo is never sent to
 * any external AI/server. Pure cores (RGBA buffers, framing, warp) are
 * DOM-free so they can be unit-tested in Node; canvas wrappers are thin.
 */

export type Rgba = { data: Uint8ClampedArray<ArrayBuffer>; width: number; height: number };
export type FaceBoxLike = { x: number; y: number; width: number; height: number };

export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return { r: 255, g: 255, b: 255 };
  const n = parseInt(m[1], 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

const clamp255 = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v);
const luminance = (r: number, g: number, b: number) =>
  0.2126 * r + 0.7152 * g + 0.0722 * b;

/* ------------------------------------------------------------------ */
/* Face framing: centred, headroom, shoulders visible.                 */
/* Reference Photo Setter cropped too tight and right-shifted; these   */
/* rules deliberately frame wider.                                     */
/* ------------------------------------------------------------------ */
export function computeFaceFraming(
  face: FaceBoxLike,
  imgW: number,
  imgH: number,
  aspect: number // width / height of the output frame
): { x: number; y: number; w: number; h: number } {
  const faceCx = face.x + face.width / 2;
  const chin = face.y + face.height;
  const headTop = Math.max(0, face.y - face.height * 0.38); // hair above forehead box
  // Face height at most 48% of frame; headroom 8%; bottom at least
  // chin + 1.0 x face height so shoulders/dress are visible.
  let rectH = Math.max(
    face.height / 0.48,
    (chin + face.height - headTop) / 0.92
  );
  let rectW = rectH * aspect;
  // Fit inside the image; shrink keeping aspect if needed.
  if (rectW > imgW) { rectW = imgW; rectH = rectW / aspect; }
  if (rectH > imgH) { rectH = imgH; rectW = rectH * aspect; }
  let x = faceCx - rectW / 2; // face exactly centred horizontally
  let y = headTop - rectH * 0.08; // headroom
  x = Math.min(Math.max(0, x), Math.max(0, imgW - rectW));
  y = Math.min(Math.max(0, y), Math.max(0, imgH - rectH));
  return { x: Math.round(x), y: Math.round(y), w: Math.round(rectW), h: Math.round(rectH) };
}

/* ------------------------------------------------------------------ */
/* Cut-out strength / edge softness on the removal mask alpha.         */
/* strength 50 = unchanged; higher = tighter cut-out (less fringe),    */
/* lower = keeps more edge. Softness blurs the mask edge (canvas).     */
/* ------------------------------------------------------------------ */
export function adjustAlphaCurve(img: Rgba, strength: number): void {
  if (strength === 50) return;
  const t = (strength - 50) / 100; // -0.5..0.5
  const d = img.data;
  for (let i = 3; i < d.length; i += 4) {
    const a = d[i] / 255;
    let out: number;
    if (t > 0) out = (a - t * 0.6) / (1 - t * 0.6);
    else out = a / (1 + t * 0.6) + (-t * 0.3) * a;
    d[i] = clamp255(Math.round(Math.min(1, Math.max(0, out)) * 255));
  }
}

/* ------------------------------------------------------------------ */
/* Dress recolour (heuristic, in-browser).                             */
/* Uses the person mask (alpha from background removal) + face box to  */
/* find the dominant dress colour below the neck, then recolours only  */
/* pixels close to that colour, preserving shading. Skin-like and      */
/* near-black neutral (hair) pixels are protected. Dark dresses work  */
/* best; light/patterned dresses may recolour only partly.             */
/* ------------------------------------------------------------------ */
export type DressResult = {
  detected: boolean;
  dark: boolean;
  coverage: number; // fraction of person pixels recoloured
  message: string;
};

function isSkinLike(r: number, g: number, b: number): boolean {
  return r > 80 && r > g && g >= b && r - b > 28 && r - g < 90;
}
function isHairLike(r: number, g: number, b: number): boolean {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  return mx < 52 && mx - mn < 26; // near-black, low saturation
}

export function recolourDress(
  img: Rgba,
  maskAlpha: Uint8ClampedArray | null, // same w*h, or null = use img alpha
  face: FaceBoxLike | null,
  targetHex: string,
  strength: number, // 0..100
  shadowDetail: number // 0..100
): DressResult {
  const { data, width: W, height: H } = img;
  const alphaAt = (i: number, p: number) =>
    maskAlpha ? maskAlpha[p] : data[i + 3];

  // Person bounding box from mask.
  let top = H, bottom = -1, left = W, right = -1, personPx = 0;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const p = y * W + x;
      if (alphaAt(p * 4, p) > 160) {
        personPx++;
        if (y < top) top = y;
        if (y > bottom) bottom = y;
        if (x < left) left = x;
        if (x > right) right = x;
      }
    }
  }
  if (personPx < 200 || bottom < 0) {
    return { detected: false, dark: false, coverage: 0, message: "No dress was found. Remove the background first, then try again." };
  }

  // Dress search starts below the neck.
  const neckY = face
    ? Math.min(H - 1, Math.round(face.y + face.height * 1.12))
    : Math.round(top + (bottom - top) * 0.42);

  // Dominant colour cluster among candidate dress pixels (hue buckets).
  type Bucket = { n: number; r: number; g: number; b: number };
  const buckets = new Map<number, Bucket>();
  let candidates = 0;
  for (let y = neckY; y < H; y++) {
    for (let x = left; x <= right; x++) {
      const p = y * W + x, i = p * 4;
      if (alphaAt(i, p) <= 200) continue;
      const r = data[i], g = data[i + 1], b = data[i + 2];
      if (isSkinLike(r, g, b) || isHairLike(r, g, b)) continue;
      candidates++;
      const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
      let hue = 0;
      if (mx !== mn) {
        if (mx === r) hue = ((g - b) / (mx - mn)) % 6;
        else if (mx === g) hue = (b - r) / (mx - mn) + 2;
        else hue = (r - g) / (mx - mn) + 4;
        hue *= 60; if (hue < 0) hue += 360;
      }
      const sat = mx === 0 ? 0 : (mx - mn) / mx;
      const key = sat < 0.12 ? -1 : Math.floor(hue / 30); // greys together
      const bk = buckets.get(key) ?? { n: 0, r: 0, g: 0, b: 0 };
      bk.n++; bk.r += r; bk.g += g; bk.b += b;
      buckets.set(key, bk);
    }
  }
  let best: Bucket | null = null;
  for (const bk of buckets.values()) if (!best || bk.n > best.n) best = bk;
  if (!best || candidates < 150 || best.n < candidates * 0.25) {
    return { detected: false, dark: false, coverage: 0, message: "No clear dress colour was found. Dark, plain dresses work best." };
  }
  const dress = { r: best.r / best.n, g: best.g / best.n, b: best.b / best.n };
  const dressLum = Math.max(12, luminance(dress.r, dress.g, dress.b));
  const hueOf = (r: number, g: number, b: number) => {
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    if (mx === mn) return -1;
    let h = mx === r ? ((g - b) / (mx - mn)) % 6 : mx === g ? (b - r) / (mx - mn) + 2 : (r - g) / (mx - mn) + 4;
    h *= 60; return h < 0 ? h + 360 : h;
  };
  const dressHue = hueOf(dress.r, dress.g, dress.b);
  const dark = dressLum < 110;
  const target = hexToRgb(targetHex);
  const s = strength / 100;
  const shadowK = shadowDetail / 100;
  let changed = 0;

  // Pass 1: candidate weight per pixel. Nothing is recoloured yet —
  // hair strands over the dress and dress showing through hair gaps
  // form small isolated islands that must be cleaned up first,
  // otherwise they show as coloured speckles inside the hair.
  const weight = new Float32Array(W * H);
  // Dress chroma direction (colour minus luminance) for direction tests.
  const dc = [dress.r - dressLum, dress.g - dressLum, dress.b - dressLum];
  const dcMag = Math.hypot(dc[0], dc[1], dc[2]);
  for (let y = neckY; y < H; y++) {
    for (let x = left; x <= right; x++) {
      const p = y * W + x, i = p * 4;
      if (alphaAt(i, p) <= 40) continue; // include semi-transparent dress edge
      const r = data[i], g = data[i + 1], b = data[i + 2];
      if (isSkinLike(r, g, b) || isHairLike(r, g, b)) continue;
      const lum = Math.max(8, luminance(r, g, b));
      const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
      const sat = mx === 0 ? 0 : (mx - mn) / mx;
      // Dark, low-saturation pixels are hair, even when a blue-ish
      // highlight makes them resemble a navy dress.
      if (lum < 75 && sat < 0.3) continue;
      // Hair over the dress: dark pixels whose warm/cool direction is
      // opposite to the dress colour are hair strands, not dress.
      if (lum < 105 && ((dress.b > dress.r + 12 && r >= b - 5) || (dress.r > dress.b + 12 && b >= r - 5))) continue;
      // Chroma must point the same way as the dress colour and be
      // strong enough for this brightness (mixed hair/dress edge
      // pixels are desaturated and fail here).
      if (dcMag > 18) {
        const pc = [r - lum, g - lum, b - lum];
        const pcMag = Math.hypot(pc[0], pc[1], pc[2]);
        const cos = pcMag > 0
          ? (pc[0] * dc[0] + pc[1] * dc[1] + pc[2] * dc[2]) / (pcMag * dcMag)
          : 0;
        if (cos < 0.5) continue;
        // Dress in shadow (under hair/chin) is desaturated — keep this
        // floor low; island cleanup below handles hair speckles.
        if (pcMag < 0.18 * dcMag * Math.min(1.6, lum / dressLum)) continue;
      }
      // Closeness to the dress colour in a luminance-normalised space so
      // folds/shadows of the same dress still match.
      const scale = dressLum / lum;
      const dr = r * scale - dress.r, dg = g * scale - dress.g, db = b * scale - dress.b;
      const dist = Math.sqrt(dr * dr + dg * dg + db * db);
      let w = Math.max(0, 1 - dist / 150);
      // Shadow folds of the same dress: same hue, darker — still dress.
      if (w < 0.55 && dressHue >= 0) {
        const h = hueOf(r, g, b);
        if (h >= 0 && sat > 0.25) {
          const dh = Math.min(Math.abs(h - dressHue), 360 - Math.abs(h - dressHue));
          if (dh < 30) w = Math.max(w, 0.8);
        }
      }
      if (w > 0.02) weight[p] = w;
    }
  }

  // Pass 2: morphological opening + connected components. Erosion
  // breaks thin bridges (neckline creep, strands) and wipes small
  // islands; only large dress masses survive. A limited regrowth
  // inside the candidate mask then restores the true dress edges
  // without reaching the removed islands.
  const candidate = new Uint8Array(W * H);
  for (let p = 0; p < W * H; p++) if (weight[p] >= 0.35) candidate[p] = 1;
  const radius = Math.min(4, Math.max(2, Math.round(Math.min(W, H) * 0.007)));
  const erode = (src: Uint8Array): Uint8Array => {
    const out = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        if (!src[y * W + x]) continue;
        let ok = 1;
        for (let dy = -radius; dy <= radius && ok; dy++) {
          for (let dx = -radius; dx <= radius; dx++) {
            const nx = x + dx, ny = y + dy;
            if (nx < 0 || ny < 0 || nx >= W || ny >= H || !src[ny * W + nx]) { ok = 0; break; }
          }
        }
        out[y * W + x] = ok;
      }
    }
    return out;
  };
  const dilate = (src: Uint8Array, within: Uint8Array | null): Uint8Array => {
    const out = new Uint8Array(src);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const p = y * W + x;
        if (src[p] || (within && !within[p])) continue;
        if (
          (x > 0 && src[p - 1]) || (x < W - 1 && src[p + 1]) ||
          (y > 0 && src[p - W]) || (y < H - 1 && src[p + W])
        ) out[p] = 1;
      }
    }
    return out;
  };
  let core = erode(candidate);
  // Keep only large components (main dress mass, shoulder mass).
  {
    const seen = new Uint8Array(W * H);
    const keep = new Uint8Array(W * H);
    const minArea = Math.max(350, personPx * 0.007);
    let largest: number[] = [];
    for (let start = 0; start < W * H; start++) {
      if (!core[start] || seen[start]) continue;
      const comp: number[] = [];
      const stack = [start];
      seen[start] = 1;
      while (stack.length) {
        const p = stack.pop() as number;
        comp.push(p);
        const x = p % W, y = (p / W) | 0;
        const nb = [x > 0 ? p - 1 : -1, x < W - 1 ? p + 1 : -1, y > 0 ? p - W : -1, y < H - 1 ? p + W : -1];
        for (const q of nb) {
          if (q >= 0 && core[q] && !seen[q]) { seen[q] = 1; stack.push(q); }
        }
      }
      if (comp.length > largest.length) largest = comp;
      if (comp.length >= minArea) for (const p of comp) keep[p] = 1;
    }
    // Dress mostly covered by hair: keep the single largest mass.
    if (!keep.some((v) => v === 1) && largest.length >= Math.max(150, personPx * 0.002)) {
      for (const p of largest) keep[p] = 1;
    }
    core = keep;
  }
  // Regrow to the candidate edges, but only a few pixels from the core.
  let dressMask = core;
  const growable = new Uint8Array(W * H);
  for (let p = 0; p < W * H; p++) if (weight[p] >= 0.12) growable[p] = 1;
  for (let step = 0; step < radius + 8; step++) dressMask = dilate(dressMask, growable);
  // Dress shadow patches can be cut off from the main mass by a fold
  // line and fail the component size test, leaving navy holes in the
  // recoloured dress. Regrow further, but only through strong dress
  // candidates — speckle islands behind hair strands are separated
  // by non-candidate hair pixels and stay unreachable.
  const strong = new Uint8Array(W * H);
  for (let p = 0; p < W * H; p++) if (weight[p] >= 0.45) strong[p] = 1;
  const longSteps = Math.min(60, Math.max(20, Math.round(Math.min(W, H) * 0.12)));
  for (let step = 0; step < longSteps; step++) dressMask = dilate(dressMask, strong);

  // Dark fold shadows inside the dress are near-black and desaturated
  // — colour-identical to hair, so they fail every colour test and
  // would remain as navy/black holes. They differ from hair locks in
  // context: they are surrounded by dress. Fill dark, non-warm pixels
  // whose neighbourhood is mostly dress mask; hair-lock interiors
  // have low dress density and stay protected.
  for (let iter = 0; iter < 3; iter++) {
    const rWin = Math.min(18, Math.max(8, Math.round(Math.min(W, H) * 0.035)));
    // Integral image of the current dress mask for window density.
    const integral = new Float64Array((W + 1) * (H + 1));
    for (let y = 0; y < H; y++) {
      let rowSum = 0;
      for (let x = 0; x < W; x++) {
        rowSum += dressMask[y * W + x];
        integral[(y + 1) * (W + 1) + x + 1] = integral[y * (W + 1) + x + 1] + rowSum;
      }
    }
    const boxDensity = (x0: number, y0: number, x1: number, y1: number): number => {
      x0 = Math.max(0, x0); y0 = Math.max(0, y0);
      x1 = Math.min(W, x1); y1 = Math.min(H, y1);
      if (x1 <= x0 || y1 <= y0) return 0;
      const sum =
        integral[y1 * (W + 1) + x1] - integral[y0 * (W + 1) + x1] -
        integral[y1 * (W + 1) + x0] + integral[y0 * (W + 1) + x0];
      return sum / ((x1 - x0) * (y1 - y0));
    };
    // A fold shadow has dress on opposite sides of it; a hair-lock
    // edge has dress on one side only. Require opposite-side dress.
    const surroundedByDress = (x: number, y: number): boolean => {
      const leftD = boxDensity(x - 2 * rWin, y - rWin, x - rWin, y + rWin);
      const rightD = boxDensity(x + rWin, y - rWin, x + 2 * rWin, y + rWin);
      const upD = boxDensity(x - rWin, y - 2 * rWin, x + rWin, y - rWin);
      const downD = boxDensity(x - rWin, y + rWin, x + rWin, y + 2 * rWin);
      const sides = [leftD, rightD, upD, downD].filter((d) => d > 0.15).length;
      return (leftD > 0.15 && rightD > 0.15) || (upD > 0.15 && downD > 0.15) || sides >= 3;
    };
    let added = 0;
    const next = new Uint8Array(dressMask);
    for (let y = neckY; y < H; y++) {
      for (let x = left; x <= right; x++) {
        const p = y * W + x, i = p * 4;
        if (dressMask[p] || alphaAt(i, p) <= 160) continue;
        const r = data[i], g = data[i + 1], b = data[i + 2];
        if (isSkinLike(r, g, b) || r - b > 25) continue; // skin / warm hair
        if (luminance(r, g, b) > 105) continue; // fold shadows are dark
        if (boxDensity(x - rWin, y - rWin, x + rWin, y + rWin) > 0.2 && surroundedByDress(x, y)) {
          next[p] = 1;
          if (weight[p] < 0.7) weight[p] = 0.7;
          added++;
        }
      }
    }
    dressMask = next;
    if (!added) break;
  }

  // Pass 3: apply the recolour inside the cleaned dress mask only.
  for (let y = neckY; y < H; y++) {
    for (let x = left; x <= right; x++) {
      const p = y * W + x, i = p * 4;
      if (!dressMask[p]) continue;
      const r = data[i], g = data[i + 1], b = data[i + 2];
      const lum = Math.max(8, luminance(r, g, b));
      const ratio = Math.min(1.55, Math.max(0.3, lum / dressLum));
      const factor = 1 + (ratio - 1) * shadowK * 0.75;
      const blend = s * Math.min(1, Math.max(weight[p], 0.55) * 1.6);
      data[i] = clamp255(r + (target.r * factor - r) * blend);
      data[i + 1] = clamp255(g + (target.g * factor - g) * blend);
      data[i + 2] = clamp255(b + (target.b * factor - b) * blend);
      if (blend > 0.25) changed++;
    }
  }

  // Pass 4: grey fringe fill. Semi-transparent cut-out edge pixels
  // touching the dress (desaturated, not skin, not warm hair) take
  // the dress colour so no grey halo remains at the shoulder edge.
  let nearDress = dressMask;
  for (let step = 0; step < 6; step++) nearDress = dilate(nearDress, null);
  for (let y = neckY; y < H; y++) {
    for (let x = left; x <= right; x++) {
      const p = y * W + x, i = p * 4;
      if (dressMask[p] || !nearDress[p]) continue;
      const a = alphaAt(i, p);
      if (a <= 30 || a >= 248) continue; // only the soft cut-out edge
      const r = data[i], g = data[i + 1], b = data[i + 2];
      if (isSkinLike(r, g, b) || r - b > 30) continue; // protect skin/warm hair
      const lum = Math.max(8, luminance(r, g, b));
      const ratio = Math.min(1.55, Math.max(0.3, lum / dressLum));
      const factor = 1 + (ratio - 1) * shadowK * 0.75;
      const blend = s * 0.8;
      data[i] = clamp255(r + (target.r * factor - r) * blend);
      data[i + 1] = clamp255(g + (target.g * factor - g) * blend);
      data[i + 2] = clamp255(b + (target.b * factor - b) * blend);
    }
  }
  const coverage = personPx ? changed / personPx : 0;
  return {
    detected: changed > 100,
    dark,
    coverage,
    message: changed > 100
      ? `Dress detected: ${dark ? "dark (dark colours work best)" : "light — check the result, dark dresses work best"}.`
      : "No clear dress colour was found. Dark, plain dresses work best.",
  };
}

/* ------------------------------------------------------------------ */
/* Colour & light                                                      */
/* ------------------------------------------------------------------ */
export type ColourLight = {
  brightness: number; contrast: number; shadows: number;
  colourStrength: number; warmth: number;
};
export const COLOUR_LIGHT_DEFAULT: ColourLight = {
  brightness: 0, contrast: 0, shadows: 0, colourStrength: 0, warmth: 0,
};

export function analyseAutoAdjust(img: Rgba, maskAlpha: Uint8ClampedArray | null): ColourLight {
  const { data, width: W, height: H } = img;
  let n = 0, sum = 0, sumSq = 0, dark = 0;
  for (let p = 0; p < W * H; p++) {
    const i = p * 4;
    const a = maskAlpha ? maskAlpha[p] : data[i + 3];
    if (a <= 160) continue;
    const lum = luminance(data[i], data[i + 1], data[i + 2]) / 255;
    n++; sum += lum; sumSq += lum * lum;
    if (lum < 0.28) dark++;
  }
  if (!n) return { ...COLOUR_LIGHT_DEFAULT };
  const mean = sum / n;
  const std = Math.sqrt(Math.max(0, sumSq / n - mean * mean));
  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(v)));
  return {
    // Never darken much: passport photos should get brighter/clearer.
    brightness: clamp((0.5 - mean) * 85, -6, 42),
    contrast: clamp((0.23 - std) * 70, -4, 20),
    shadows: clamp((dark / n) * 70, 0, 42),
    colourStrength: 6,
    warmth: 4,
  };
}

export function applyColourLight(
  img: Rgba,
  settings: ColourLight,
  maskAlpha: Uint8ClampedArray | null
): void {
  const { brightness, contrast, shadows, colourStrength, warmth } = settings;
  if (!brightness && !contrast && !shadows && !colourStrength && !warmth) return;
  const { data, width: W, height: H } = img;
  const c = contrast * 1.6;
  const contrastFactor = (259 * (c + 255)) / (255 * (259 - c));
  const satFactor = 1 + colourStrength / 100;
  for (let p = 0; p < W * H; p++) {
    const i = p * 4;
    if (data[i + 3] < 8) continue;
    if (maskAlpha && maskAlpha[p] <= 128) continue; // keep background colour pure
    let r = data[i], g = data[i + 1], b = data[i + 2];
    const lum = luminance(r, g, b);
    const shadowLift = shadows * Math.pow(1 - lum / 255, 2) * 0.95;
    r += brightness * 0.9 + shadowLift;
    g += brightness * 0.9 + shadowLift;
    b += brightness * 0.9 + shadowLift;
    r = contrastFactor * (r - 128) + 128;
    g = contrastFactor * (g - 128) + 128;
    b = contrastFactor * (b - 128) + 128;
    const grey = luminance(r, g, b);
    r = grey + (r - grey) * satFactor;
    g = grey + (g - grey) * satFactor;
    b = grey + (b - grey) * satFactor;
    r += warmth * 0.55;
    b -= warmth * 0.55;
    data[i] = clamp255(r); data[i + 1] = clamp255(g); data[i + 2] = clamp255(b);
  }
}

/* ------------------------------------------------------------------ */
/* Upscale & sharpen (classical: high-quality resample + unsharp mask; */
/* NOT an AI model — labelled honestly in the UI/report).              */
/* ------------------------------------------------------------------ */
export function unsharpMask(img: Rgba, amount = 0.4): void {
  const { data, width: W, height: H } = img;
  const src = new Uint8ClampedArray(data);
  for (let y = 1; y < H - 1; y++) {
    for (let x = 1; x < W - 1; x++) {
      const i = (y * W + x) * 4;
      if (src[i + 3] < 200) continue;
      for (let ch = 0; ch < 3; ch++) {
        const centre = src[i + ch];
        const blur =
          (src[i - 4 + ch] + src[i + 4 + ch] + src[i - W * 4 + ch] + src[i + W * 4 + ch]) / 4;
        data[i + ch] = clamp255(centre + (centre - blur) * amount);
      }
    }
  }
}

/* ------------------------------------------------------------------ */
/* Perspective straighten: homography warp (pure core).                */
/* corners: TL, TR, BR, BL in source pixel coordinates.                */
/* ------------------------------------------------------------------ */
export type Point = { x: number; y: number };

function solveHomography(src: Point[], dst: Point[]): number[] | null {
  // 8x8 linear system, Gaussian elimination with partial pivoting.
  const A: number[][] = [];
  for (let k = 0; k < 4; k++) {
    const { x, y } = src[k];
    const { x: u, y: v } = dst[k];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u]);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y, v]);
  }
  for (let col = 0; col < 8; col++) {
    let pivot = col;
    for (let row = col + 1; row < 8; row++)
      if (Math.abs(A[row][col]) > Math.abs(A[pivot][col])) pivot = row;
    if (Math.abs(A[pivot][col]) < 1e-10) return null;
    [A[col], A[pivot]] = [A[pivot], A[col]];
    const div = A[col][col];
    for (let j = col; j < 9; j++) A[col][j] /= div;
    for (let row = 0; row < 8; row++) {
      if (row === col) continue;
      const factor = A[row][col];
      for (let j = col; j < 9; j++) A[row][j] -= factor * A[col][j];
    }
  }
  return A.map((row) => row[8]);
}

export function warpPerspective(
  src: Rgba,
  corners: Point[],
  outW: number,
  outH: number
): Rgba | null {
  const dst: Point[] = [
    { x: 0, y: 0 }, { x: outW - 1, y: 0 },
    { x: outW - 1, y: outH - 1 }, { x: 0, y: outH - 1 },
  ];
  const h = solveHomography(dst, corners); // output -> source
  if (!h) return null;
  const out = new Uint8ClampedArray(outW * outH * 4);
  const { data, width: W, height: H } = src;
  for (let y = 0; y < outH; y++) {
    for (let x = 0; x < outW; x++) {
      const denom = h[6] * x + h[7] * y + 1;
      const sx = (h[0] * x + h[1] * y + h[2]) / denom;
      const sy = (h[3] * x + h[4] * y + h[5]) / denom;
      const oi = (y * outW + x) * 4;
      if (sx < 0 || sy < 0 || sx > W - 1 || sy > H - 1) continue;
      const x0 = Math.floor(sx), y0 = Math.floor(sy);
      const x1 = Math.min(W - 1, x0 + 1), y1 = Math.min(H - 1, y0 + 1);
      const fx = sx - x0, fy = sy - y0;
      for (let ch = 0; ch < 4; ch++) {
        const top = data[(y0 * W + x0) * 4 + ch] * (1 - fx) + data[(y0 * W + x1) * 4 + ch] * fx;
        const bot = data[(y1 * W + x0) * 4 + ch] * (1 - fx) + data[(y1 * W + x1) * 4 + ch] * fx;
        out[oi + ch] = top * (1 - fy) + bot * fy;
      }
    }
  }
  return { data: out, width: outW, height: outH };
}

export function perspectiveOutputSize(corners: Point[], maxPx = 1600): { w: number; h: number } {
  const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
  let w = Math.round((dist(corners[0], corners[1]) + dist(corners[3], corners[2])) / 2);
  let h = Math.round((dist(corners[0], corners[3]) + dist(corners[1], corners[2])) / 2);
  const scale = Math.min(1, maxPx / Math.max(w, h, 1));
  w = Math.max(10, Math.round(w * scale));
  h = Math.max(10, Math.round(h * scale));
  return { w, h };
}

/* ------------------------------------------------------------------ */
/* Canvas wrappers                                                     */
/* ------------------------------------------------------------------ */
export function loadImageEl(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not open the photo."));
    img.src = src;
  });
}

export function imageToCanvas(img: HTMLImageElement, maxPx = 1400): HTMLCanvasElement {
  const scale = Math.min(1, maxPx / Math.max(img.naturalWidth, img.naturalHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  }
  return canvas;
}

export function canvasToRgba(canvas: HTMLCanvasElement): Rgba {
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Canvas is not available.");
  const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  return { data: imageData.data, width: canvas.width, height: canvas.height };
}

export function rgbaToCanvas(img: Rgba): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = img.width;
  canvas.height = img.height;
  const ctx = canvas.getContext("2d");
  if (ctx) ctx.putImageData(new ImageData(img.data, img.width, img.height), 0, 0);
  return canvas;
}

/** Alpha mask of a cutout canvas, resized to w x h. */
export function maskAlphaOf(cutout: HTMLCanvasElement, w: number, h: number): Uint8ClampedArray {
  const canvas = document.createElement("canvas");
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return new Uint8ClampedArray(w * h).fill(255);
  ctx.drawImage(cutout, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h).data;
  const alpha = new Uint8ClampedArray(w * h);
  for (let p = 0; p < w * h; p++) alpha[p] = data[p * 4 + 3];
  return alpha;
}

/** Blur only the alpha edge of a cutout canvas (edge softness 0..10). */
export function softenCutoutEdges(canvas: HTMLCanvasElement, softness: number): HTMLCanvasElement {
  if (softness <= 0) return canvas;
  const mask = document.createElement("canvas");
  mask.width = canvas.width; mask.height = canvas.height;
  const mctx = mask.getContext("2d");
  if (!mctx) return canvas;
  mctx.filter = `blur(${softness}px)`;
  mctx.drawImage(canvas, 0, 0);
  const out = document.createElement("canvas");
  out.width = canvas.width; out.height = canvas.height;
  const ctx = out.getContext("2d");
  if (!ctx) return canvas;
  ctx.drawImage(canvas, 0, 0);
  ctx.globalCompositeOperation = "destination-in";
  ctx.drawImage(mask, 0, 0);
  return out;
}

/** 2x upscale in steps (better resampling) + unsharp mask. */
export function upscaleCanvas(canvas: HTMLCanvasElement, factor = 2): HTMLCanvasElement {
  let current = canvas;
  let remaining = factor;
  while (remaining > 1.01) {
    const step = Math.min(1.5, remaining);
    const next = document.createElement("canvas");
    next.width = Math.round(current.width * step);
    next.height = Math.round(current.height * step);
    const ctx = next.getContext("2d");
    if (!ctx) break;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(current, 0, 0, next.width, next.height);
    current = next;
    remaining /= step;
  }
  const rgba = canvasToRgba(current);
  unsharpMask(rgba, 0.4);
  return rgbaToCanvas(rgba);
}
