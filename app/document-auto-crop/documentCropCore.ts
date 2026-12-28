/* Document Auto Crop — pure core (no DOM), unit-testable in Node.
   Auto corner detection: colour-gradient edge map -> strong-edge points ->
   convex hull -> polygon approximation to 4 corners, tried at several
   thresholds and scored by edge support along the quad perimeter.
   Everything runs in the browser; documents are never uploaded. */

export type Pt = { x: number; y: number };

export type Preset = {
  id: string;
  labelMl: string;
  labelEn: string;
  wMm: number;
  hMm: number;
  fullPage?: boolean;
  /** Booklet spread (two facing pages scanned as one landscape image):
   *  printed as rows on a LANDSCAPE A4 sheet, aspect preserved. */
  spread?: boolean;
};

export const PRESETS: Preset[] = [
  { id: "id", labelMl: "ID കാർഡ് (Aadhaar/PAN/Voter/DL)", labelEn: "ID Card", wMm: 85.6, hMm: 54 },
  { id: "ration", labelMl: "റേഷൻ കാർഡ് (ഏകദേശം)", labelEn: "Ration Card", wMm: 178, hMm: 76 },
  // Indian passport single page is 88x125mm PORTRAIT; an open spread
  // (photo page + facing page) is ~176x125mm LANDSCAPE, ratio ~1.41.
  { id: "passport-page", labelMl: "പാസ്‌പോർട്ട് ഒറ്റ പേജ്", labelEn: "Passport Single Page", wMm: 88, hMm: 125 },
  { id: "passport-spread", labelMl: "പാസ്‌പോർട്ട് Front/Back Spread (രണ്ടു പേജ് ഒരുമിച്ച്, Landscape)", labelEn: "Passport Spread", wMm: 176, hMm: 125, spread: true },
  { id: "ration-booklet-spread", labelMl: "റേഷൻ കാർഡ് Booklet Spread (ആദ്യ+രണ്ടാം പേജ്, ഏകദേശം, Landscape)", labelEn: "Ration Booklet Spread", wMm: 210, hMm: 148, spread: true },
  { id: "cheque", labelMl: "ചെക്ക്", labelEn: "Cheque", wMm: 203, hMm: 92 },
  { id: "a4", labelMl: "A4 മുഴുവൻ പേജ്", labelEn: "A4 Full Page", wMm: 210, hMm: 297, fullPage: true },
  { id: "a5", labelMl: "A5 പേജ്", labelEn: "A5", wMm: 148, hMm: 210 },
  { id: "legal", labelMl: "Legal പേജ്", labelEn: "Legal", wMm: 216, hMm: 356 },
  { id: "custom", labelMl: "Custom size (mm)", labelEn: "Custom", wMm: 100, hMm: 70 },
];

export const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);

/** Order 4 points as TL, TR, BR, BL. */
export function orderCorners(pts: Pt[]): Pt[] {
  const bySum = [...pts].sort((a, b) => a.x + a.y - (b.x + b.y));
  const tl = bySum[0];
  const br = bySum[3];
  const rest = bySum.slice(1, 3);
  const tr = rest[0].x - rest[0].y > rest[1].x - rest[1].y ? rest[0] : rest[1];
  const bl = tr === rest[0] ? rest[1] : rest[0];
  return [tl, tr, br, bl];
}

export function quadArea(q: Pt[]): number {
  let s = 0;
  for (let i = 0; i < 4; i++) {
    const a = q[i], b = q[(i + 1) % 4];
    s += a.x * b.y - b.x * a.y;
  }
  return Math.abs(s / 2);
}

/** Width/height ratio of the (ordered) quad, from average edge lengths. */
export function quadAspect(q: Pt[]): number {
  const w = (dist(q[0], q[1]) + dist(q[3], q[2])) / 2;
  const h = (dist(q[0], q[3]) + dist(q[1], q[2])) / 2;
  return h > 0 ? w / h : 1;
}

function convexHull(points: Pt[]): Pt[] {
  const pts = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  const uniq: Pt[] = [];
  for (const p of pts) {
    const last = uniq[uniq.length - 1];
    if (!last || last.x !== p.x || last.y !== p.y) uniq.push(p);
  }
  if (uniq.length <= 1) return uniq;
  const cross = (o: Pt, a: Pt, b: Pt) =>
    (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const lower: Pt[] = [];
  for (const p of uniq) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0)
      lower.pop();
    lower.push(p);
  }
  const upper: Pt[] = [];
  for (let i = uniq.length - 1; i >= 0; i--) {
    const p = uniq[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0)
      upper.pop();
    upper.push(p);
  }
  return lower.slice(0, -1).concat(upper.slice(0, -1));
}

function simplifyChain(chain: Pt[], eps: number): Pt[] {
  if (chain.length <= 2) return chain;
  const a = chain[0], b = chain[chain.length - 1];
  const abx = b.x - a.x, aby = b.y - a.y;
  const len = Math.hypot(abx, aby) || 1;
  let dmax = 0, idx = 0;
  for (let i = 1; i < chain.length - 1; i++) {
    const d = Math.abs(abx * (chain[i].y - a.y) - aby * (chain[i].x - a.x)) / len;
    if (d > dmax) { dmax = d; idx = i; }
  }
  if (dmax > eps) {
    return simplifyChain(chain.slice(0, idx + 1), eps)
      .slice(0, -1)
      .concat(simplifyChain(chain.slice(idx), eps));
  }
  return [a, b];
}

/** Approximate a closed convex ring with eps; returns simplified ring. */
function approxRing(ring: Pt[], eps: number): Pt[] {
  if (ring.length <= 4) return ring;
  const cx = ring.reduce((s, p) => s + p.x, 0) / ring.length;
  const cy = ring.reduce((s, p) => s + p.y, 0) / ring.length;
  let i0 = 0, best = -1;
  ring.forEach((p, i) => {
    const d = Math.hypot(p.x - cx, p.y - cy);
    if (d > best) { best = d; i0 = i; }
  });
  const rot = ring.slice(i0).concat(ring.slice(0, i0));
  let i1 = 0; best = -1;
  rot.forEach((p, i) => {
    const d = dist(p, rot[0]);
    if (d > best) { best = d; i1 = i; }
  });
  const chain1 = rot.slice(0, i1 + 1);
  const chain2 = rot.slice(i1).concat([rot[0]]);
  return simplifyChain(chain1, eps).slice(0, -1).concat(simplifyChain(chain2, eps).slice(0, -1));
}

export type Detection = { corners: Pt[]; confidence: number; aspect: number };

/**
 * Detect document corners in an RGBA buffer (any size; internally the
 * caller should pass a downscaled copy ~640px wide for speed).
 * Returns corners in the buffer's own pixel coordinates, TL TR BR BL,
 * or null when no believable document quad exists (plain photo etc.).
 */
export function detectDocumentCorners(
  data: Uint8ClampedArray, width: number, height: number
): Detection | null {
  const W = width, H = height;
  if (W < 40 || H < 40) return null;

  // Colour gradient magnitude (max over channels), lightly blurred first
  // via a 3x3 box blur on each channel sampled on the fly is expensive;
  // instead blur the magnitude map once.
  const mag = new Float32Array(W * H);
  for (let y = 1; y < H - 1; y++) {
    for (let x = 1; x < W - 1; x++) {
      const i = (y * W + x) * 4;
      let m = 0;
      for (let ch = 0; ch < 3; ch++) {
        const gx = data[i + 4 + ch] - data[i - 4 + ch];
        const gy = data[i + W * 4 + ch] - data[i - W * 4 + ch];
        const g = Math.hypot(gx, gy);
        if (g > m) m = g;
      }
      mag[y * W + x] = m;
    }
  }
  const blurred = new Float32Array(W * H);
  for (let y = 1; y < H - 1; y++) {
    for (let x = 1; x < W - 1; x++) {
      let s = 0;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) s += mag[(y + dy) * W + (x + dx)];
      blurred[y * W + x] = s / 9;
    }
  }

  const edgeSupport = (q: Pt[], thr: number): number => {
    let hit = 0, total = 0;
    for (let e = 0; e < 4; e++) {
      const a = q[e], b = q[(e + 1) % 4];
      const steps = Math.max(8, Math.floor(dist(a, b) / 3));
      for (let s = 0; s <= steps; s++) {
        const x = Math.round(a.x + ((b.x - a.x) * s) / steps);
        const y = Math.round(a.y + ((b.y - a.y) * s) / steps);
        let found = false;
        for (let dy = -2; dy <= 2 && !found; dy++)
          for (let dx = -2; dx <= 2; dx++) {
            const xx = x + dx, yy = y + dy;
            if (xx >= 0 && yy >= 0 && xx < W && yy < H && blurred[yy * W + xx] > thr) {
              found = true; break;
            }
          }
        total++; if (found) hit++;
      }
    }
    return total ? hit / total : 0;
  };

  let best: Detection | null = null;
  let bestScore = 0;
  for (const thr of [28, 45, 70, 110]) {
    const pts: Pt[] = [];
    for (let y = 2; y < H - 2; y += 2)
      for (let x = 2; x < W - 2; x += 2)
        if (blurred[y * W + x] > thr) pts.push({ x, y });
    if (pts.length < 120) continue;
    const hull = convexHull(pts);
    if (hull.length < 4) continue;
    for (const epsF of [0.008, 0.014, 0.02, 0.03, 0.045, 0.065]) {
      const approx = approxRing(hull, epsF * Math.max(W, H));
      if (approx.length !== 4) continue;
      const q = orderCorners(approx);
      const areaFrac = quadArea(q) / (W * H);
      if (areaFrac < 0.08 || areaFrac > 0.97) continue;
      const aspect = quadAspect(q);
      if (aspect < 0.28 || aspect > 3.6) continue;
      // Reject slivers: every side reasonably long.
      const sides = [dist(q[0], q[1]), dist(q[1], q[2]), dist(q[2], q[3]), dist(q[3], q[0])];
      if (Math.min(...sides) < 0.12 * Math.max(W, H)) continue;
      const support = edgeSupport(q, Math.min(thr, 45));
      // Prefer strong perimeter support and a substantial document area.
      const score = support * 0.75 + Math.min(areaFrac, 0.7) * 0.35;
      if (support >= 0.55 && score > bestScore) {
        bestScore = score;
        best = { corners: q, confidence: support, aspect };
      }
    }
  }
  return best;
}

/** Suggest a preset from detected aspect ratio. Never forces: UI shows a
 *  chip staff can accept or override. */
/** Landscape booklet-spread ratio: passport spread 176/125=1.41,
 *  ration booklet spread ~1.42. NOTE ambiguity: A4 landscape is also
 *  1.414 — context resolves it (two front/back spreads = booklet,
 *  single landscape page = suggestion chip only, staff can override). */
export const isSpreadAspect = (aspect: number) => aspect >= 1.34 && aspect <= 1.47;

export function suggestPreset(aspect: number): { presetId: string; labelMl: string } {
  const near = (target: number, tol: number) => Math.abs(aspect - target) / target <= tol;
  if (isSpreadAspect(aspect))
    return { presetId: "passport-spread", labelMl: "ഇത് Passport/Ration booklet spread (രണ്ടു പേജ് ഒരുമിച്ച്) പോലെ തോന്നുന്നു" };
  if (near(85.6 / 54, 0.06))
    return { presetId: "id", labelMl: "ഇത് ID കാർഡ് (Aadhaar/PAN/Voter/DL) പോലെ തോന്നുന്നു" };
  if (aspect >= 2.05 && aspect <= 2.65)
    return { presetId: "ration", labelMl: "ഇത് റേഷൻ കാർഡ് / വീതിയുള്ള document പോലെ തോന്നുന്നു" };
  if (near(210 / 297, 0.09) || near(297 / 210, 0.09))
    return { presetId: "a4", labelMl: "ഇത് A4 മുഴുവൻ പേജ് പോലെ തോന്നുന്നു" };
  if (aspect < 0.9)
    return { presetId: "a4", labelMl: "ഇത് ഒരു മുഴുവൻ പേജ് document പോലെ തോന്നുന്നു" };
  return { presetId: "custom", labelMl: "Document size ഉറപ്പില്ല — Custom size നോക്കൂ" };
}

/** Fit `aspect` inside a box WITHOUT distortion (letterbox). This is the
 *  anti-squash guarantee: output ratio always equals detected ratio. */
export function fitInsideBox(boxW: number, boxH: number, aspect: number) {
  let w = boxW, h = boxW / aspect;
  if (h > boxH) { h = boxH; w = boxH * aspect; }
  return { w, h, x: (boxW - w) / 2, y: (boxH - h) / 2 };
}

/** Ratio mismatch between preset box and detected document, 0..1. */
export function ratioMismatch(preset: Preset, aspect: number): number {
  const boxAspect = preset.wMm / preset.hMm;
  // A portrait page photographed landscape (or vice versa) still matches.
  const direct = Math.abs(boxAspect - aspect) / Math.max(boxAspect, aspect);
  const flipped = Math.abs(1 / boxAspect - aspect) / Math.max(1 / boxAspect, aspect);
  return Math.min(direct, flipped);
}

/* ------------------------------------------------------------------ */
/* Automatic colour adjustment (default ON in the fully-automatic     */
/* flow). Classical, in-browser, tuned for WhatsApp document photos   */
/* printed at a centre:                                               */
/*  1. White balance from the paper itself (bright, low-saturation    */
/*     pixels) — removes yellow/blue colour cast.                     */
/*  2. Uneven-light / shadow lift from a large-scale illumination     */
/*     map (bright-percentile grid + max filter, so coloured headers  */
/*     and photo boxes borrow the nearby paper level instead of       */
/*     being washed out; saturated pixels get a reduced lift).        */
/*  3. Levels (black/white point from percentiles) with a soft        */
/*     highlight knee — paper goes clean white-ish, text crisp        */
/*     black, highlights not blown.                                   */
/*  4. Gentle saturation (card colours natural, skin protected).      */
/*  5. Mild thresholded unsharp mask for print clarity, no halos.     */
/* ------------------------------------------------------------------ */

export type ColourStrength = "light" | "normal" | "strong";

export type AutoColourStats = {
  meanLumBefore: number;
  meanLumAfter: number;
  paperBefore: { r: number; g: number; b: number };
  paperAfter: { r: number; g: number; b: number };
  wbGains: { r: number; g: number; b: number };
};

const COLOUR_PARAMS: Record<ColourStrength, {
  wbBlend: number; illumPow: number; maxGain: number;
  levelsBlend: number; saturation: number; sharpen: number;
}> = {
  light:  { wbBlend: 0.55, illumPow: 0.5,  maxGain: 1.35, levelsBlend: 0.6,  saturation: 1.04, sharpen: 0.15 },
  normal: { wbBlend: 0.92, illumPow: 0.88, maxGain: 1.8, levelsBlend: 0.9, saturation: 1.09, sharpen: 0.3 },
  strong: { wbBlend: 1.0,  illumPow: 0.95, maxGain: 1.95, levelsBlend: 1.0,  saturation: 1.15, sharpen: 0.45 },
};

const lumOf = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const clampN = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

function percentileFromHist(hist: Uint32Array, total: number, q: number): number {
  const target = total * q;
  let acc = 0;
  for (let i = 0; i < 256; i++) {
    acc += hist[i];
    if (acc >= target) return i;
  }
  return 255;
}

/** Mean RGB of bright, low-saturation ("paper") pixels + overall stats. */
function paperStats(data: Uint8ClampedArray) {
  const hist = new Uint32Array(256);
  let total = 0, lumSum = 0;
  for (let i = 0; i < data.length; i += 16) { // sample every 4th pixel
    if (data[i + 3] < 200) continue;
    const lum = lumOf(data[i], data[i + 1], data[i + 2]);
    hist[Math.min(255, Math.round(lum))]++;
    total++; lumSum += lum;
  }
  if (!total) return { meanLum: 0, paper: { r: 255, g: 255, b: 255 }, hist, total };
  const p85 = percentileFromHist(hist, total, 0.85);
  const thresh = Math.max(110, p85 - 18);
  let n = 0, sr = 0, sg = 0, sb = 0;
  for (let i = 0; i < data.length; i += 16) {
    if (data[i + 3] < 200) continue;
    const r = data[i], g = data[i + 1], b = data[i + 2];
    const lum = lumOf(r, g, b);
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    const sat = mx > 0 ? (mx - mn) / mx : 0;
    if (lum >= thresh && sat < 0.45) { n++; sr += r; sg += g; sb += b; }
  }
  const paper = n >= 20
    ? { r: sr / n, g: sg / n, b: sb / n }
    : { r: p85, g: p85, b: p85 };
  return { meanLum: lumSum / total, paper, hist, total };
}

/** Large-scale illumination (paper level) map, bilinearly sampled. */
function illuminationMap(data: Uint8ClampedArray, W: number, H: number) {
  const cell = Math.max(24, Math.round(Math.min(W, H) / 14));
  const gw = Math.max(2, Math.ceil(W / cell));
  const gh = Math.max(2, Math.ceil(H / cell));
  // Per-cell luminance histogram (32 bins) -> 88th percentile = paper level.
  const hists = new Uint32Array(gw * gh * 32);
  const counts = new Uint32Array(gw * gh);
  for (let y = 0; y < H; y += 2) {
    const gy = Math.min(gh - 1, Math.floor(y / cell));
    for (let x = 0; x < W; x += 2) {
      const i = (y * W + x) * 4;
      if (data[i + 3] < 200) continue;
      const gx = Math.min(gw - 1, Math.floor(x / cell));
      const c = gy * gw + gx;
      const bin = Math.min(31, Math.floor(lumOf(data[i], data[i + 1], data[i + 2]) / 8));
      hists[c * 32 + bin]++;
      counts[c]++;
    }
  }
  let grid = new Float32Array(gw * gh);
  for (let c = 0; c < gw * gh; c++) {
    if (!counts[c]) { grid[c] = 242; continue; }
    const target = counts[c] * 0.88;
    let acc = 0, bin = 31;
    for (let b = 0; b < 32; b++) {
      acc += hists[c * 32 + b];
      if (acc >= target) { bin = b; break; }
    }
    grid[c] = bin * 8 + 4;
  }
  // Max filter (radius 3): headers/photo borrow nearby paper level.
  const maxed = new Float32Array(gw * gh);
  for (let y = 0; y < gh; y++)
    for (let x = 0; x < gw; x++) {
      let m = 0;
      for (let dy = -3; dy <= 3; dy++)
        for (let dx = -3; dx <= 3; dx++) {
          const xx = x + dx, yy = y + dy;
          if (xx >= 0 && yy >= 0 && xx < gw && yy < gh)
            m = Math.max(m, grid[yy * gw + xx]);
        }
      maxed[y * gw + x] = m;
    }
  grid = maxed;
  // Two box-blur passes for a smooth gradient (no block edges).
  for (let pass = 0; pass < 2; pass++) {
    const blurred = new Float32Array(gw * gh);
    for (let y = 0; y < gh; y++)
      for (let x = 0; x < gw; x++) {
        let s = 0, n = 0;
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            const xx = x + dx, yy = y + dy;
            if (xx >= 0 && yy >= 0 && xx < gw && yy < gh) {
              s += grid[yy * gw + xx]; n++;
            }
          }
        blurred[y * gw + x] = s / n;
      }
    grid = blurred;
  }
  return (x: number, y: number): number => {
    const fx = clampN(x / cell - 0.5, 0, gw - 1.001);
    const fy = clampN(y / cell - 0.5, 0, gh - 1.001);
    const x0 = Math.floor(fx), y0 = Math.floor(fy);
    const x1 = Math.min(gw - 1, x0 + 1), y1 = Math.min(gh - 1, y0 + 1);
    const tx = fx - x0, ty = fy - y0;
    const top = grid[y0 * gw + x0] * (1 - tx) + grid[y0 * gw + x1] * tx;
    const bot = grid[y1 * gw + x0] * (1 - tx) + grid[y1 * gw + x1] * tx;
    return top * (1 - ty) + bot * ty;
  };
}

/**
 * Automatic colour adjustment on a warped document, in place.
 * Returns before/after stats (also used by tests / demo report).
 */
export function autoColourRgba(
  data: Uint8ClampedArray, W: number, H: number,
  strength: ColourStrength = "normal"
): AutoColourStats {
  const p = COLOUR_PARAMS[strength];
  const before = paperStats(data);

  // 1) White balance from paper colour.
  const paperAvg = (before.paper.r + before.paper.g + before.paper.b) / 3 || 255;
  const gain = (ch: number) =>
    1 + (clampN(paperAvg / Math.max(20, ch), 0.78, 1.42) - 1) * p.wbBlend;
  const wb = { r: gain(before.paper.r), g: gain(before.paper.g), b: gain(before.paper.b) };

  // 2) Illumination / shadow lift + white balance in one pass.
  const illumAt = illuminationMap(data, W, H);
  const TARGET_PAPER = 244;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      if (data[i + 3] < 200) continue;
      const bg = Math.max(40, illumAt(x, y));
      let g = clampN(Math.pow(TARGET_PAPER / bg, p.illumPow), 0.95, p.maxGain);
      // Saturated areas (card headers, stamps) get a gentler lift.
      const r0 = data[i], g0 = data[i + 1], b0 = data[i + 2];
      const sat = (Math.max(r0, g0, b0) - Math.min(r0, g0, b0)) / 255;
      g = 1 + (g - 1) * (1 - 0.45 * Math.min(1, sat * 1.6));
      data[i] = clampN(r0 * wb.r * g, 0, 255);
      data[i + 1] = clampN(g0 * wb.g * g, 0, 255);
      data[i + 2] = clampN(b0 * wb.b * g, 0, 255);
    }
  }

  // 3) Levels via LUT: black point -> crisp text, soft-knee white point.
  const mid = paperStats(data);
  const black = Math.min(percentileFromHist(mid.hist, mid.total, 0.02), 42);
  const white = clampN(percentileFromHist(mid.hist, mid.total, 0.985), 205, 252);
  const gamma = mid.meanLum < 150 ? 0.93 : mid.meanLum < 185 ? 0.97 : 1.0;
  const lut = new Uint8ClampedArray(256);
  for (let v = 0; v < 256; v++) {
    let t = clampN((v - black) / Math.max(40, white - black), 0, 1);
    t = Math.pow(t, gamma);
    if (t > 0.94) t = 0.94 + (t - 0.94) * 0.7; // soft knee, no blown paper
    lut[v] = clampN(v + (t * 255 - v) * p.levelsBlend, 0, 255);
  }

  // 4) Levels + gentle saturation, skin protected.
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 200) continue;
    let r = lut[data[i]], g = lut[data[i + 1]], b = lut[data[i + 2]];
    const grey = lumOf(r, g, b);
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    const satPix = mx > 0 ? (mx - mn) / mx : 0;
    const skinLike = r > 90 && r > g && g > b && r - b > 15 && r - b < 95;
    let satFactor = 1 + (p.saturation - 1)
      * (skinLike ? 0.3 : 1)
      * (1 - Math.max(0, satPix - 0.55) * 1.2);
    satFactor = Math.max(1, satFactor);
    r = grey + (r - grey) * satFactor;
    g = grey + (g - grey) * satFactor;
    b = grey + (b - grey) * satFactor;
    data[i] = clampN(r, 0, 255);
    data[i + 1] = clampN(g, 0, 255);
    data[i + 2] = clampN(b, 0, 255);
  }

  // 5) Mild thresholded unsharp mask (print clarity, no halos/noise).
  if (p.sharpen > 0 && W > 2 && H > 2) {
    const src = new Uint8ClampedArray(data);
    for (let y = 1; y < H - 1; y++) {
      for (let x = 1; x < W - 1; x++) {
        const i = (y * W + x) * 4;
        if (src[i + 3] < 200) continue;
        for (let ch = 0; ch < 3; ch++) {
          const centre = src[i + ch];
          const blur = (src[i - 4 + ch] + src[i + 4 + ch]
            + src[i - W * 4 + ch] + src[i + W * 4 + ch]) / 4;
          const diff = centre - blur;
          if (Math.abs(diff) > 6)
            data[i + ch] = clampN(centre + diff * p.sharpen, 0, 255);
        }
      }
    }
  }

  const after = paperStats(data);
  return {
    meanLumBefore: before.meanLum,
    meanLumAfter: after.meanLum,
    paperBefore: before.paper,
    paperAfter: after.paper,
    wbGains: wb,
  };
}

/** Enhance modes applied to the warped document RGBA in place.
 *  "auto" here is the legacy simple lift; the tool's Auto Colour uses
 *  autoColourRgba above. Xerox B/W remains a fallback option. */
export function enhanceRgba(
  data: Uint8ClampedArray, mode: "none" | "auto" | "xerox"
): void {
  if (mode === "none") return;
  for (let i = 0; i < data.length; i += 4) {
    let r = data[i], g = data[i + 1], b = data[i + 2];
    if (mode === "xerox") {
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const v = lum > 165 ? 255 : Math.max(0, (lum / 165) * 200);
      r = g = b = v;
    } else {
      // auto: lift shadows (gamma), gentle contrast + brightness.
      const f = (v: number) => {
        let x = 255 * Math.pow(v / 255, 0.82);
        x = (x - 128) * 1.12 + 134;
        return Math.max(0, Math.min(255, x));
      };
      r = f(r); g = f(g); b = f(b);
    }
    data[i] = r; data[i + 1] = g; data[i + 2] = b;
  }
}

/* ------------------------------------------------------------------ */
/* Photoshop Levels eyedroppers (Ctrl+L -> three droppers on the     */
/* right). Manual refinement inside Adjust; the fully-automatic flow  */
/* never needs them.                                                  */
/*   1st dropper = Black Point: click the darkest area (e.g. text)    */
/*     -> that colour becomes pure black (0,0,0), everything darker   */
/*     clips, contrast stretches.                                     */
/*   2nd dropper = Gray Point: click an area that should be neutral   */
/*     grey -> its colour cast is neutralised (R=G=B) at the same     */
/*     brightness, midtones shift per channel (gamma).                */
/*   3rd dropper = White Point: click an area that should be white    */
/*     (e.g. paper) -> that colour becomes (255,255,255): each        */
/*     channel is scaled by 255/sample, so a yellow cast (low blue)   */
/*     gets a big blue gain and the cast disappears while the whole   */
/*     image brightens. Pixels brighter than the sample clip.         */
/* Points compose: black+white per-channel stretch first, then gray   */
/* neutralisation. Recomputed from the pre-eyedropper image each      */
/* time, so re-clicking / resetting is exact. A soft knee near white  */
/* and a gain cap keep a mis-click on a dark area from blowing the    */
/* whole document out (Photoshop clips harder).                       */
/* ------------------------------------------------------------------ */

export type Rgb = { r: number; g: number; b: number };
export type LevelsPoints = {
  black?: Rgb | null;
  gray?: Rgb | null;
  white?: Rgb | null;
};

export const hasLevelsPoints = (p?: LevelsPoints | null): boolean =>
  !!(p && (p.black || p.gray || p.white));

/** Average RGB over a (2*radius+1)^2 patch — Photoshop's sample size.
 *  Averaging avoids one noisy/JPEG-artifact pixel skewing the point. */
export function sampleAverageRgba(
  data: Uint8ClampedArray, W: number, H: number,
  cx: number, cy: number, radius = 5
): Rgb {
  let n = 0, sr = 0, sg = 0, sb = 0;
  const x0 = Math.max(0, Math.round(cx) - radius);
  const x1 = Math.min(W - 1, Math.round(cx) + radius);
  const y0 = Math.max(0, Math.round(cy) - radius);
  const y1 = Math.min(H - 1, Math.round(cy) + radius);
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const i = (y * W + x) * 4;
      if (data[i + 3] < 200) continue;
      sr += data[i]; sg += data[i + 1]; sb += data[i + 2]; n++;
    }
  if (!n) return { r: 255, g: 255, b: 255 };
  return { r: sr / n, g: sg / n, b: sb / n };
}

const LEVELS_MAX_GAIN = 3.5; // white-point gain cap (mis-click guard)

/** Per-channel LUTs for the given points. Exported for tests/UI preview
 *  of what a sampled colour will become. */
export function levelsLuts(points: LevelsPoints): {
  r: Uint8ClampedArray; g: Uint8ClampedArray; b: Uint8ClampedArray;
} {
  const chans = ["r", "g", "b"] as const;
  // Effective black/white per channel, sanity-clamped so black < white
  // with a usable range even if staff clicks odd spots.
  const black: Rgb = { r: 0, g: 0, b: 0 };
  const white: Rgb = { r: 255, g: 255, b: 255 };
  for (const ch of chans) {
    if (points.black) black[ch] = clampN(points.black[ch], 0, 160);
    if (points.white) {
      // Gain cap: effective white no lower than 255/MAX_GAIN.
      white[ch] = clampN(points.white[ch], 255 / LEVELS_MAX_GAIN, 255);
    }
    if (white[ch] - black[ch] < 60) {
      // Degenerate pair: keep the clicked white, pull black down.
      black[ch] = Math.max(0, white[ch] - 60);
    }
  }
  const stretch = (ch: "r" | "g" | "b", v: number) =>
    clampN((v - black[ch]) / (white[ch] - black[ch]), 0, 1);

  // Gray point: after the stretch, neutralise via per-channel gamma so
  // the sampled grey lands on R=G=B at its own luminance.
  const gamma: Rgb = { r: 1, g: 1, b: 1 };
  if (points.gray) {
    const gs = {
      r: stretch("r", points.gray.r),
      g: stretch("g", points.gray.g),
      b: stretch("b", points.gray.b),
    };
    const target = clampN(lumOf(gs.r, gs.g, gs.b), 0.04, 0.96);
    for (const ch of chans) {
      const v = clampN(gs[ch], 0.02, 0.98);
      // v^gamma = target  =>  gamma = ln(target)/ln(v)
      gamma[ch] = clampN(Math.log(target) / Math.log(v), 0.45, 2.2);
    }
  }

  const make = (ch: "r" | "g" | "b") => {
    const lut = new Uint8ClampedArray(256);
    for (let v = 0; v < 256; v++) {
      let t = stretch(ch, v);
      if (gamma[ch] !== 1) t = Math.pow(t, gamma[ch]);
      // Soft knee: last 4% rolls off instead of hard-clipping, so
      // photo highlights / stamp detail survive a white-point click.
      if (t > 0.96) t = 0.96 + (t - 0.96) * 0.72;
      lut[v] = clampN(t * 255, 0, 255);
    }
    return lut;
  };
  return { r: make("r"), g: make("g"), b: make("b") };
}

/** What a colour becomes under these points (for UI "RGB -> RGB"). */
export function levelsMapRgb(points: LevelsPoints, c: Rgb): Rgb {
  const luts = levelsLuts(points);
  return {
    r: luts.r[Math.round(clampN(c.r, 0, 255))],
    g: luts.g[Math.round(clampN(c.g, 0, 255))],
    b: luts.b[Math.round(clampN(c.b, 0, 255))],
  };
}

/** Apply Levels eyedropper points to RGBA in place. */
export function applyLevelsEyedropperRgba(
  data: Uint8ClampedArray, points: LevelsPoints
): void {
  if (!hasLevelsPoints(points)) return;
  const luts = levelsLuts(points);
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 200) continue;
    data[i] = luts.r[data[i]];
    data[i + 1] = luts.g[data[i + 1]];
    data[i + 2] = luts.b[data[i + 2]];
  }
}

/** Inverse of levelsMapRgb (per-channel LUT search). The pick preview
 *  shows the already-corrected image; a colour sampled from it must be
 *  converted back to pre-eyedropper space before storing, otherwise
 *  picking a second point would double-apply the first. */
export function invertLevelsRgb(points: LevelsPoints, c: Rgb): Rgb {
  if (!hasLevelsPoints(points)) return { ...c };
  const luts = levelsLuts(points);
  const inv = (lut: Uint8ClampedArray, target: number) => {
    let best = 0, bestErr = Infinity;
    for (let v = 0; v < 256; v++) {
      const err = Math.abs(lut[v] - target);
      if (err < bestErr) { bestErr = err; best = v; }
    }
    return best;
  };
  return {
    r: inv(luts.r, clampN(c.r, 0, 255)),
    g: inv(luts.g, clampN(c.g, 0, 255)),
    b: inv(luts.b, clampN(c.b, 0, 255)),
  };
}
