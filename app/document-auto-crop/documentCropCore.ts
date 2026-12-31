/* Document Auto Crop — pure core (no DOM), unit-testable in Node.
   Auto corner detection: colour-gradient edge map -> strong-edge points ->
   convex hull -> polygon approximation to 4 corners, tried at several
   thresholds and scored by edge support along the quad perimeter.
   Everything runs in the browser; documents are never uploaded. */

export type Pt = { x: number; y: number };

export type Preset = {
  id: string;
  label: string;
  wMm: number;
  hMm: number;
  fullPage?: boolean;
  /** Booklet spread (two facing pages scanned as one landscape image):
   *  printed as rows on a LANDSCAPE A4 sheet, aspect preserved. */
  spread?: boolean;
};

export const PRESETS: Preset[] = [
  { id: "id", label: "ID Card (Aadhaar/PAN/Voter/DL)", wMm: 85.6, hMm: 54 },
  { id: "ration", label: "Ration Card (approx.)", wMm: 178, hMm: 76 },
  // Indian passport single page is 88x125mm PORTRAIT; an open spread
  // (photo page + facing page) is ~176x125mm LANDSCAPE, ratio ~1.41.
  { id: "passport-page", label: "Passport Single Page", wMm: 88, hMm: 125 },
  { id: "passport-spread", label: "Passport Front/Back Spread (two pages together, Landscape)", wMm: 176, hMm: 125, spread: true },
  { id: "ration-booklet-spread", label: "Ration Card Booklet Spread (first + second page, approx., Landscape)", wMm: 210, hMm: 148, spread: true },
  { id: "cheque", label: "Cheque", wMm: 203, hMm: 92 },
  { id: "a4", label: "A4 Full Page", wMm: 210, hMm: 297, fullPage: true },
  { id: "a5", label: "A5 Page", wMm: 148, hMm: 210 },
  { id: "legal", label: "Legal Page", wMm: 216, hMm: 356 },
  { id: "custom", label: "Custom size (mm)", wMm: 100, hMm: 70 },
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
 *
 * Multi-strategy (2026-12-30 fix): the old detector took the convex
 * hull of ALL strong edge points, so any background clutter with
 * strong edges — floor tiles, a keyboard, another paper, a hand, a
 * table edge — expanded or broke the hull and detection silently
 * failed on real centre photos (clean demo photos passed). Now
 * candidate quads come from several independent strategies and are
 * scored against each other:
 *   1. hull of all edge points (original, clean-background case)
 *   2. connected components of the edge map (document outline/text
 *      cluster separate from background clutter clusters)
 *   3. colour-distance-from-border-background mask components
 *      (document differs from the surface around the frame edge)
 *   4. Otsu luminance mask components (both polarities)
 * Scoring: perimeter edge support + inside/outside colour contrast
 * along the border + rectangularity + area/aspect priors. The best
 * quad is corner-refined by local search. Shared by Document Auto
 * Crop and the Print Station scanner, so both benefit.
 */
export function detectDocumentCorners(
  data: Uint8ClampedArray, width: number, height: number,
  opts?: { fast?: boolean }
): Detection | null {
  // fast: live camera guide (Print Station scanner, 300ms interval) —
  // skips Hough + edge-shift variants; full mode runs on upload/capture.
  const fast = !!opts?.fast;
  const W = width, H = height;
  if (W < 40 || H < 40) return null;
  const maxDim = Math.max(W, H);

  // Colour gradient magnitude (max over channels), blurred once.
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

  /* Border-background colour model (also used for interior fill). */
    const border: number[][] = [[], [], []];
    const pushPx = (x: number, y: number) => {
      const i = (y * W + x) * 4;
      border[0].push(data[i]); border[1].push(data[i + 1]); border[2].push(data[i + 2]);
    };
    for (let x = 0; x < W; x += 2) { pushPx(x, 1); pushPx(x, H - 2); }
    for (let y = 0; y < H; y += 2) { pushPx(1, y); pushPx(W - 2, y); }
    const med: number[] = [], scale: number[] = [];
    for (let ch = 0; ch < 3; ch++) {
      const sorted = [...border[ch]].sort((a, b) => a - b);
      const m = sorted[sorted.length >> 1] || 0;
      const dev = border[ch].map(v => Math.abs(v - m)).sort((a, b) => a - b);
      med.push(m);
      scale.push(Math.max(16, 2.4 * (dev[dev.length >> 1] || 0)));
    }
    const distMap = new Float32Array(W * H);
    for (let i = 0; i < W * H; i++) {
      const j = i * 4;
      distMap[i] = Math.hypot(
        (data[j] - med[0]) / scale[0],
        (data[j + 1] - med[1]) / scale[1],
        (data[j + 2] - med[2]) / scale[2]
      );
    }

  /* ---------- candidate scoring ---------- */

  const edgeSupport = (q: Pt[], thr: number): number => {
    let hit = 0, total = 0;
    const perEdge: number[] = [];
    for (let e = 0; e < 4; e++) {
      let eHit = 0, eTotal = 0;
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
        total++; eTotal++; if (found) { hit++; eHit++; }
      }
      perEdge.push(eTotal ? eHit / eTotal : 0);
    }
    if (!total) return 0;
    // A quad borrowing one strong edge and crossing background on
    // another must not win on mean support alone.
    return (hit / total) * 0.62 + Math.min(...perEdge) * 0.38;
  };

  // Mean colour distance between just-inside and just-outside the
  // border: a real document edge separates paper from surface.
  const borderContrast = (q: Pt[]): number => {
    const cx = q.reduce((s, p) => s + p.x, 0) / 4;
    const cy = q.reduce((s, p) => s + p.y, 0) / 4;
    let sum = 0, n = 0;
    const off = Math.max(4, Math.round(maxDim * 0.012));
    for (let e = 0; e < 4; e++) {
      const a = q[e], b = q[(e + 1) % 4];
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      let nx = mx - cx, ny = my - cy;
      const nl = Math.hypot(nx, ny) || 1; nx /= nl; ny /= nl;
      const steps = Math.max(6, Math.floor(dist(a, b) / 14));
      for (let s = 1; s < steps; s++) {
        const px = a.x + ((b.x - a.x) * s) / steps;
        const py = a.y + ((b.y - a.y) * s) / steps;
        const ix = Math.round(px - nx * off), iy = Math.round(py - ny * off);
        const ox = Math.round(px + nx * off), oy = Math.round(py + ny * off);
        if (ix < 0 || iy < 0 || ix >= W || iy >= H) continue;
        if (ox < 0 || oy < 0 || ox >= W || oy >= H) continue;
        const ii = (iy * W + ix) * 4, oi = (oy * W + ox) * 4;
        sum += Math.hypot(
          data[ii] - data[oi], data[ii + 1] - data[oi + 1], data[ii + 2] - data[oi + 2]
        );
        n++;
      }
    }
    return n ? sum / n : 0;
  };

  // A real document border has the same surface outside all 4 edges.
  // An inner rectangle (e.g. below a coloured header) has header/paper
  // outside one edge and table outside the others — penalise that.
  const exteriorConsistency = (q: Pt[]): number => {
    const cx = q.reduce((s, p) => s + p.x, 0) / 4;
    const cy = q.reduce((s, p) => s + p.y, 0) / 4;
    const off = Math.max(5, Math.round(maxDim * 0.016));
    const means: number[][] = [];
    for (let e = 0; e < 4; e++) {
      const a = q[e], b = q[(e + 1) % 4];
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      let nx = mx - cx, ny = my - cy;
      const nl = Math.hypot(nx, ny) || 1; nx /= nl; ny /= nl;
      let sr = 0, sg = 0, sb = 0, n = 0;
      const steps = Math.max(6, Math.floor(dist(a, b) / 12));
      for (let s = 1; s < steps; s++) {
        const ox = Math.round(a.x + ((b.x - a.x) * s) / steps + nx * off);
        const oy = Math.round(a.y + ((b.y - a.y) * s) / steps + ny * off);
        if (ox < 0 || oy < 0 || ox >= W || oy >= H) continue;
        const oi = (oy * W + ox) * 4;
        sr += data[oi]; sg += data[oi + 1]; sb += data[oi + 2]; n++;
      }
      if (n) means.push([sr / n, sg / n, sb / n]);
    }
    if (means.length < 3) return 0.5;
    let sum = 0, pairs = 0;
    for (let i = 0; i < means.length; i++)
      for (let j = i + 1; j < means.length; j++) {
        sum += Math.hypot(means[i][0] - means[j][0], means[i][1] - means[j][1], means[i][2] - means[j][2]);
        pairs++;
      }
    return 1 - Math.min(1, (sum / pairs) / 95);
  };

  const KNOWN_ASPECTS = [85.6 / 54, 54 / 85.6, 178 / 76, 176 / 125, 210 / 297, 297 / 210, 216 / 356, 203 / 92];
  type Scored = { q: Pt[]; score: number; support: number; aspect: number; exterior: number; fill: number };
  const scoreQuad = (raw: Pt[]): Scored | null => {
    if (raw.length !== 4) return null;
    const q = orderCorners(raw);
    const areaFrac = quadArea(q) / (W * H);
    if (areaFrac < 0.05 || areaFrac > 0.985) return null;
    const aspect = quadAspect(q);
    if (aspect < 0.3 || aspect > 3.4) return null;
    const sides = [dist(q[0], q[1]), dist(q[1], q[2]), dist(q[2], q[3]), dist(q[3], q[0])];
    if (Math.min(...sides) < 0.1 * maxDim) return null;
    // Interior angles: documents are rectangles (perspective-skewed).
    let rect = 0;
    for (let i = 0; i < 4; i++) {
      const p = q[i], a = q[(i + 3) % 4], b = q[(i + 1) % 4];
      const v1 = { x: a.x - p.x, y: a.y - p.y }, v2 = { x: b.x - p.x, y: b.y - p.y };
      const cos = (v1.x * v2.x + v1.y * v2.y) /
        ((Math.hypot(v1.x, v1.y) || 1) * (Math.hypot(v2.x, v2.y) || 1));
      const deg = Math.acos(Math.min(1, Math.max(-1, cos))) * 180 / Math.PI;
      if (deg < 48 || deg > 132) return null;
      rect += 1 - Math.min(1, Math.abs(deg - 90) / 45);
    }
    rect /= 4;
    const support = Math.max(edgeSupport(q, 14), edgeSupport(q, 26) * 1.04);
    const contrast = Math.min(1, borderContrast(q) / 110);
    const exterior = exteriorConsistency(q);
    const areaPrior = Math.exp(-Math.pow(Math.log(areaFrac / 0.45), 2) / 1.1);
    let aspectPrior = 0.35;
    for (const k of KNOWN_ASPECTS) {
      const d = Math.abs(Math.log(aspect / k));
      aspectPrior = Math.max(aspectPrior, Math.exp(-d * d / 0.02));
    }
    // Corners glued to the frame edge usually mean clutter hull,
    // unless the document really fills the frame (area ~1).
    const touch = q.filter(p => p.x <= 3 || p.y <= 3 || p.x >= W - 4 || p.y >= H - 4).length;
    const touchPenalty = areaFrac > 0.9 ? 0 : touch * 0.045;
    // Interior must be mostly document, not background: a quad that
    // swallows a pen/tile triangle or a hand has low fill.
    let fillIn = 0, fillDoc = 0;
    const minX = Math.max(0, Math.floor(Math.min(...q.map(p => p.x))));
    const maxX = Math.min(W - 1, Math.ceil(Math.max(...q.map(p => p.x))));
    const minY = Math.max(0, Math.floor(Math.min(...q.map(p => p.y))));
    const maxY = Math.min(H - 1, Math.ceil(Math.max(...q.map(p => p.y))));
    const sign = (a: Pt, b: Pt, x: number, y: number) =>
      (b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x);
    for (let y = minY; y <= maxY; y += 6)
      for (let x = minX; x <= maxX; x += 6) {
        let inside = true;
        for (let e = 0; e < 4; e++)
          if (sign(q[e], q[(e + 1) % 4], x, y) < 0) { inside = false; break; }
        if (!inside) continue;
        fillIn++;
        if (distMap[y * W + x] > 1.8) fillDoc++;
      }
    const fill = fillIn ? fillDoc / fillIn : 0;
    // Scale by contrast: white-on-white documents have low fill
    // legitimately (paper ~= surface), clutter-swallowing quads on a
    // contrasting surface do not.
    const fillPenalty = Math.max(0, 0.92 - fill) * 0.45 * Math.min(1, contrast * 1.7);
    const score =
      support * 0.32 + contrast * 0.17 + exterior * 0.15 + rect * 0.12 +
      areaPrior * 0.12 + aspectPrior * 0.12 - touchPenalty - fillPenalty;
    return { q, score, support, aspect, exterior, fill };
  };

  const rawCandidates: { q: Pt[]; cheap: boolean }[] = [];
  const seen = new Set<string>();
  const addCandidate = (pts: Pt[], cheap = false) => {
    if (pts.length !== 4) return;
    const q = orderCorners(pts);
    const key = q.map(p => `${Math.round(p.x / 5)},${Math.round(p.y / 5)}`).join(";");
    if (seen.has(key)) return;
    seen.add(key);
    rawCandidates.push({ q, cheap });
  };
  const quadsFromHull = (hull: Pt[]) => {
    if (hull.length < 4) return;
    for (const epsF of [0.006, 0.01, 0.015, 0.022, 0.032, 0.045, 0.065, 0.09]) {
      const approx = approxRing(hull, epsF * maxDim);
      if (approx.length === 4) addCandidate(approx);
    }
    // Extreme-points quad (works when approx keeps a 5th bump).
    let tl = hull[0], tr = hull[0], br = hull[0], bl = hull[0];
    for (const p of hull) {
      if (p.x + p.y < tl.x + tl.y) tl = p;
      if (p.x - p.y > tr.x - tr.y) tr = p;
      if (p.x + p.y > br.x + br.y) br = p;
      if (p.x - p.y < bl.x - bl.y) bl = p;
    }
    addCandidate([tl, tr, br, bl]);
  };

  /* ---------- strategy 1: hull of all edge points ---------- */
  for (const thr of [16, 24, 36, 55, 85]) {
    const pts: Pt[] = [];
    for (let y = 2; y < H - 2; y += 2)
      for (let x = 2; x < W - 2; x += 2)
        if (blurred[y * W + x] > thr) pts.push({ x, y });
    if (pts.length >= 120) quadsFromHull(convexHull(pts));
  }

  /* ---------- connected components helper (half resolution) ---------- */
  const HW = Math.ceil(W / 2), HH = Math.ceil(H / 2);
  // Returns up to `top` largest components as point lists (full-res coords).
  const topComponents = (mask: Uint8Array, top: number, minPx: number): Pt[][] => {
    const label = new Int32Array(HW * HH).fill(-1);
    const comps: { n: number; pts: Pt[] }[] = [];
    const stack: number[] = [];
    for (let start = 0; start < HW * HH; start++) {
      if (!mask[start] || label[start] !== -1) continue;
      const id = comps.length;
      let n = 0;
      const pts: Pt[] = [];
      stack.length = 0; stack.push(start); label[start] = id;
      while (stack.length) {
        const cur = stack.pop() as number;
        n++;
        const x = cur % HW, y = (cur / HW) | 0;
        pts.push({ x: x * 2, y: y * 2 });
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            const xx = x + dx, yy = y + dy;
            if (xx < 0 || yy < 0 || xx >= HW || yy >= HH) continue;
            const j = yy * HW + xx;
            if (mask[j] && label[j] === -1) { label[j] = id; stack.push(j); }
          }
      }
      comps.push({ n, pts });
    }
    return comps
      .filter(c => c.n >= minPx / 4 && c.pts.length >= 40)
      .sort((a, b) => b.n - a.n)
      .slice(0, top)
      .map(c => c.pts);
  };
  const dilate = (mask: Uint8Array): Uint8Array => {
    const out = new Uint8Array(HW * HH);
    for (let y = 0; y < HH; y++)
      for (let x = 0; x < HW; x++) {
        if (!mask[y * HW + x]) continue;
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            const xx = x + dx, yy = y + dy;
            if (xx >= 0 && yy >= 0 && xx < HW && yy < HH) out[yy * HW + xx] = 1;
          }
      }
    return out;
  };

  const erode = (mask: Uint8Array): Uint8Array => {
    const out = new Uint8Array(HW * HH);
    for (let y = 1; y < HH - 1; y++)
      for (let x = 1; x < HW - 1; x++) {
        let ok = 1;
        for (let dy = -1; dy <= 1 && ok; dy++)
          for (let dx = -1; dx <= 1; dx++)
            if (!mask[(y + dy) * HW + (x + dx)]) { ok = 0; break; }
        out[y * HW + x] = ok;
      }
    return out;
  };
  // Closing fills the coloured header/text holes inside a document
  // without growing it into background clutter (plain dilation does).
  const close = (mask: Uint8Array) => erode(erode(dilate(dilate(mask))));
  // Opening removes thin clutter structures (tile grout, pen, table
  // edge lines) that bridge the document to background components.
  const open = (mask: Uint8Array) => dilate(dilate(erode(erode(mask))));

  /* ---------- strategy 2: edge-map components ---------- */
  for (const thr of [18, 30, 48]) {
    let mask: Uint8Array = new Uint8Array(HW * HH);
    for (let y = 0; y < HH; y++)
      for (let x = 0; x < HW; x++)
        if (blurred[(y * 2) * W + x * 2] > thr) mask[y * HW + x] = 1;
    mask = dilate(dilate(mask)); // close small gaps in the outline
    for (const pts of topComponents(mask, 5, 350))
      quadsFromHull(convexHull(pts));
  }

  /* ---------- strategy 3: distance from border background ---------- */
  {
    for (const thr of [1.5, 2.3, 3.4]) {
      const mask: Uint8Array = new Uint8Array(HW * HH);
      for (let y = 0; y < HH; y++)
        for (let x = 0; x < HW; x++)
          if (distMap[(y * 2) * W + x * 2] > thr) mask[y * HW + x] = 1;
      for (const pts of topComponents(open(mask), 4, W * H * 0.04))
        quadsFromHull(convexHull(pts));
      if (!fast)
        for (const pts of topComponents(close(mask), 4, W * H * 0.04))
          quadsFromHull(convexHull(pts));
    }
  }

  /* ---------- strategy 4: Otsu luminance, both polarities ---------- */
  if (!fast) {
    const hist = new Uint32Array(256);
    const lum = new Uint8Array(W * H);
    for (let i = 0; i < W * H; i++) {
      const j = i * 4;
      const v = Math.round(0.2126 * data[j] + 0.7152 * data[j + 1] + 0.0722 * data[j + 2]);
      lum[i] = v; hist[v]++;
    }
    let sumAll = 0;
    for (let v = 0; v < 256; v++) sumAll += v * hist[v];
    let sumB = 0, wB = 0, bestVar = -1, otsu = 128;
    for (let v = 0; v < 256; v++) {
      wB += hist[v]; if (!wB) continue;
      const wF = W * H - wB; if (!wF) break;
      sumB += v * hist[v];
      const mB = sumB / wB, mF = (sumAll - sumB) / wF;
      const between = wB * wF * (mB - mF) * (mB - mF);
      if (between > bestVar) { bestVar = between; otsu = v; }
    }
    for (const bright of [true, false]) {
      let mask: Uint8Array = new Uint8Array(W * H);
      for (let i = 0; i < W * H; i++)
        if (bright ? lum[i] > otsu : lum[i] <= otsu) mask[i] = 1;
      for (const pts of topComponents(close(mask), 3, W * H * 0.04))
        quadsFromHull(convexHull(pts));
    }
  }

  /* ---------- strategy 5: Hough line quads ---------- */
  if (!fast) {
  // Dominant straight lines in the edge map; two roughly-parallel
  // pairs at right angles intersect as a document quad. This finds
  // the true border even when clutter merges every component.
  {
    const edgePts: Pt[] = [];
    for (let y = 2; y < H - 2; y++)
      for (let x = 2; x < W - 2; x++)
        if (blurred[y * W + x] > 26) edgePts.push({ x, y });
    const stride = Math.max(1, Math.floor(edgePts.length / 9000));
    const THETAS = 90; // 2-degree steps, normal angle
    const rhoMax = Math.ceil(Math.hypot(W, H));
    const rhoBins = Math.ceil((2 * rhoMax) / 4);
    const acc = new Int32Array(THETAS * rhoBins);
    const cosT: number[] = [], sinT: number[] = [];
    for (let t = 0; t < THETAS; t++) {
      const a = (t * 2 * Math.PI) / 180;
      cosT.push(Math.cos(a)); sinT.push(Math.sin(a));
    }
    for (let i = 0; i < edgePts.length; i += stride) {
      const p = edgePts[i];
      for (let t = 0; t < THETAS; t++) {
        const rho = p.x * cosT[t] + p.y * sinT[t];
        const bin = Math.floor((rho + rhoMax) / 4);
        if (bin >= 0 && bin < rhoBins) acc[t * rhoBins + bin] += 1;
      }
    }
    type Line = { theta: number; rho: number; votes: number };
    const peaks: Line[] = [];
    for (let t = 0; t < THETAS; t++)
      for (let b = 0; b < rhoBins; b++) {
        const v = acc[t * rhoBins + b];
        if (v > maxDim * 0.16) peaks.push({ theta: t * 2, rho: b * 4 - rhoMax + 2, votes: v });
      }
    peaks.sort((a, b) => b.votes - a.votes);
    const lines: Line[] = [];
    for (const pk of peaks) {
      const dup = lines.some(l => {
        let dt = Math.abs(l.theta - pk.theta) % 180;
        if (dt > 90) dt = 180 - dt;
        return dt < 5 && Math.abs(l.rho - pk.rho) < 9;
      });
      if (!dup) lines.push(pk);
      if (lines.length >= 34) break;
    }
    const intersect = (l1: Line, l2: Line): Pt | null => {
      const a1 = (l1.theta * Math.PI) / 180, a2 = (l2.theta * Math.PI) / 180;
      const c1 = Math.cos(a1), s1 = Math.sin(a1), c2 = Math.cos(a2), s2 = Math.sin(a2);
      const det = c1 * s2 - c2 * s1;
      if (Math.abs(det) < 0.25) return null;
      return {
        x: (l1.rho * s2 - l2.rho * s1) / det,
        y: (c1 * l2.rho - c2 * l1.rho) / det,
      };
    };
    const angDiff = (a: number, b: number) => {
      let d = Math.abs(a - b) % 180;
      return d > 90 ? 180 - d : d;
    };
    for (let i = 0; i < lines.length; i++)
      for (let j = i + 1; j < lines.length; j++) {
        if (angDiff(lines[i].theta, lines[j].theta) > 9) continue;
        if (Math.abs(lines[i].rho - lines[j].rho) < maxDim * 0.16) continue;
        for (let k = 0; k < lines.length; k++) {
          const d1 = angDiff(lines[k].theta, lines[i].theta);
          if (d1 < 68 || d1 > 112) continue;
          for (let m = k + 1; m < lines.length; m++) {
            if (angDiff(lines[k].theta, lines[m].theta) > 9) continue;
            if (Math.abs(lines[k].rho - lines[m].rho) < maxDim * 0.16) continue;
            const corners = [
              intersect(lines[i], lines[k]), intersect(lines[i], lines[m]),
              intersect(lines[j], lines[m]), intersect(lines[j], lines[k]),
            ];
            if (corners.some(c => !c)) continue;
            const cs = corners as Pt[];
            if (cs.some(c => c.x < -W * 0.05 || c.y < -H * 0.05 || c.x > W * 1.05 || c.y > H * 1.05))
              continue;
            addCandidate(cs, true);
          }
        }
      }
  }

  } // end Hough (skipped in fast mode)

  /* ---------- score all candidates ---------- */
  const candidates: Scored[] = [];
  // Hough combinations are numerous: prefilter by edge support only,
  // full-score the best 220 plus every non-Hough candidate.
  const cheapRanked = rawCandidates
    .filter(c => c.cheap)
    .map(c => ({ q: c.q, sup: edgeSupport(c.q, 18) }))
    .sort((a, b) => b.sup - a.sup)
    .slice(0, 220);
  const toScore = [
    ...rawCandidates.filter(c => !c.cheap).map(c => c.q),
    ...cheapRanked.map(c => c.q),
  ];
  for (const raw of toScore) {
    const s = scoreQuad(raw);
    if (s) candidates.push(s);
  }
  if (!candidates.length) return null;
  candidates.sort((a, b) => b.score - a.score);
  // Edge-shift variants: the winning quad is often one edge away
  // from the truth (inner header rectangle, or swallowing a
  // neighbouring paper). Shift each edge in/out and rescore.
  if (!fast) {
    const variants: Pt[][] = [];
    for (const c of candidates.slice(0, 15)) {
      const q = c.q;
      const cx = q.reduce((s2, p) => s2 + p.x, 0) / 4;
      const cy = q.reduce((s2, p) => s2 + p.y, 0) / 4;
      const size = Math.sqrt(quadArea(q));
      for (let e = 0; e < 4; e++) {
        const a = q[e], b = q[(e + 1) % 4];
        let nx = (a.x + b.x) / 2 - cx, ny = (a.y + b.y) / 2 - cy;
        const nl = Math.hypot(nx, ny) || 1; nx /= nl; ny /= nl;
        for (const f of [-0.16, -0.11, -0.07, -0.04, 0.04, 0.07, 0.11, 0.16]) {
          const d = f * size;
          variants.push(q.map((p, i) =>
            i === e || i === (e + 1) % 4
              ? { x: p.x + nx * d, y: p.y + ny * d }
              : p));
        }
      }
    }
    const seenV = new Set(candidates.map(c =>
      c.q.map(p => `${Math.round(p.x / 5)},${Math.round(p.y / 5)}`).join(";")));
    for (const v of variants) {
      const key = orderCorners(v).map(p => `${Math.round(p.x / 5)},${Math.round(p.y / 5)}`).join(";");
      if (seenV.has(key)) continue;
      seenV.add(key);
      const sc = scoreQuad(v);
      if (sc) candidates.push(sc);
    }
    candidates.sort((a, b) => b.score - a.score);
  }
  let best = candidates[0];
  // Containment preference: an inner rectangle (header strip, text
  // block) can outscore the whole document. If a near-equal candidate
  // contains the winner and is substantially larger, it is the
  // document and the winner is a part of it.
  {
    const insideQuad = (q: Pt[], x: number, y: number) => {
      for (let e = 0; e < 4; e++) {
        const a = q[e], b = q[(e + 1) % 4];
        if ((b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x) < -0.016 * maxDim * dist(a, b)) return false;
      }
      return true;
    };
    const bestArea = quadArea(best.q);
    let container: Scored | null = null;
    for (const c of candidates.slice(0, 60)) {
      if (c === best || c.support < Math.max(0.55, best.support - 0.06)) continue;
      if (c.score < best.score - 0.17) continue;
      if (c.exterior < 0.5) continue;
      if (quadArea(c.q) < bestArea * 1.35) continue;
      if (!best.q.every(p => insideQuad(c.q, p.x, p.y))) continue;
      if (!container || quadArea(c.q) > quadArea(container.q)) container = c;
    }
    if (container) best = container;
  }
  // Believability gate: real document borders have edge support.
  if (best.support < 0.42 || best.score < 0.5) return null;

  /* ---------- corner refinement (local search) ---------- */
  const origin = best.q.map(p => ({ ...p }));
  for (const step of [5, 3, 1]) {
    for (let ci = 0; ci < 4; ci++) {
      for (const [dx, dy] of [[step, 0], [-step, 0], [0, step], [0, -step],
                              [step, step], [step, -step], [-step, step], [-step, -step]]) {
        const trial = best.q.map((p, i) =>
          i === ci ? { x: p.x + dx, y: p.y + dy } : p);
        if (Math.hypot(trial[ci].x - origin[ci].x, trial[ci].y - origin[ci].y) > 12) continue;
        const s = scoreQuad(trial);
        if (s && s.score > best.score + 0.001) best = s;
      }
    }
  }

  return {
    corners: best.q,
    confidence: Math.min(1, best.support),
    aspect: best.aspect,
  };
}

/** Suggest a preset from detected aspect ratio. Never forces: UI shows a
 *  chip staff can accept or override. */
/** Landscape booklet-spread ratio: passport spread 176/125=1.41,
 *  ration booklet spread ~1.42. NOTE ambiguity: A4 landscape is also
 *  1.414 — context resolves it (two front/back spreads = booklet,
 *  single landscape page = suggestion chip only, staff can override). */
export const isSpreadAspect = (aspect: number) => aspect >= 1.34 && aspect <= 1.47;

export function suggestPreset(aspect: number): { presetId: string; label: string } {
  const near = (target: number, tol: number) => Math.abs(aspect - target) / target <= tol;
  if (isSpreadAspect(aspect))
    return { presetId: "passport-spread", label: "This looks like a Passport/Ration booklet spread (two pages together)" };
  if (near(85.6 / 54, 0.06))
    return { presetId: "id", label: "This looks like an ID Card (Aadhaar/PAN/Voter/DL)" };
  if (aspect >= 2.05 && aspect <= 2.65)
    return { presetId: "ration", label: "This looks like a Ration Card / wide document" };
  if (near(210 / 297, 0.09) || near(297 / 210, 0.09))
    return { presetId: "a4", label: "This looks like an A4 full page" };
  if (aspect < 0.9)
    return { presetId: "a4", label: "This looks like a full-page document" };
  return { presetId: "custom", label: "Document size is not clear — check Custom size" };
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
  /** Photoshop Input Levels sliders: black 0..253, gamma 0.1..9.99,
   *  white 2..255. Defaults 0 / 1 / 255 = no change. */
  sliders?: { black: number; gamma: number; white: number } | null;
};

export const hasLevelsPoints = (p?: LevelsPoints | null): boolean =>
  !!(
    p &&
    (p.black ||
      p.gray ||
      p.white ||
      (p.sliders &&
        (p.sliders.black > 0 || p.sliders.gamma !== 1 || p.sliders.white < 255)))
  );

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

  const sl = points.sliders;
  const slBlack = sl ? clampN(sl.black, 0, 253) : 0;
  const slWhite = sl ? clampN(sl.white, slBlack + 2, 255) : 255;
  const slGamma = sl ? clampN(sl.gamma, 0.1, 9.99) : 1;

  const make = (ch: "r" | "g" | "b") => {
    const lut = new Uint8ClampedArray(256);
    for (let v = 0; v < 256; v++) {
      let t = stretch(ch, v);
      if (gamma[ch] !== 1) t = Math.pow(t, gamma[ch]);
      // Soft knee: last 4% rolls off instead of hard-clipping, so
      // photo highlights / stamp detail survive a white-point click.
      if (t > 0.96) t = 0.96 + (t - 0.96) * 0.72;
      let out = t * 255;
      // Photoshop Input Levels sliders on top of the eyedroppers.
      if (sl) {
        const s = clampN((out - slBlack) / (slWhite - slBlack), 0, 1);
        out = 255 * Math.pow(s, 1 / slGamma);
      }
      lut[v] = clampN(out, 0, 255);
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

/* ---- Free Size page (preview canvas) ----------------------------------
   Page choices: A4 portrait, A4 landscape, or Free Size (any custom
   width x height in mm). Pure maths so it is unit-testable: clamping
   the page, rotated-item bounds, and Fit-to-content. Items are never
   resized by a page change — only clamped inside / shifted. */

export type PageDims = { w: number; h: number };
export type PagePlacement = { x: number; y: number; w: number; h: number; rot?: number };

export const FREE_PAGE_MIN_MM = 20;
export const FREE_PAGE_MAX_MM = 600;

/** Clamp a staff-typed free page size to a sane printable range. */
export function clampFreePageDims(w: number, h: number): PageDims {
  const c = (v: number, fallback: number) =>
    Number.isFinite(v) && v > 0
      ? Math.min(FREE_PAGE_MAX_MM, Math.max(FREE_PAGE_MIN_MM, Math.round(v * 10) / 10))
      : fallback;
  return { w: c(w, 210), h: c(h, 297) };
}

/** Axis-aligned bounds of placements, rotation included. */
export function placementBounds(items: PagePlacement[]):
  { minX: number; minY: number; maxX: number; maxY: number } | null {
  if (!items.length) return null;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of items) {
    const cx = p.x + p.w / 2, cy = p.y + p.h / 2;
    const rad = ((p.rot || 0) * Math.PI) / 180;
    const cos = Math.cos(rad), sin = Math.sin(rad);
    for (const [dx, dy] of [[-p.w / 2, -p.h / 2], [p.w / 2, -p.h / 2], [p.w / 2, p.h / 2], [-p.w / 2, p.h / 2]] as const) {
      const x = cx + dx * cos - dy * sin;
      const y = cy + dx * sin + dy * cos;
      minX = Math.min(minX, x); minY = Math.min(minY, y);
      maxX = Math.max(maxX, x); maxY = Math.max(maxY, y);
    }
  }
  return { minX, minY, maxX, maxY };
}

/** Fit-to-content: page = content bounds + padding on every side.
 *  dx/dy shift items so content sits inside the new page. */
export function fitPageToContent(items: PagePlacement[], padMm: number):
  { dims: PageDims; dx: number; dy: number } | null {
  const b = placementBounds(items);
  if (!b) return null;
  const pad = Math.max(0, padMm);
  const dims = clampFreePageDims(b.maxX - b.minX + pad * 2, b.maxY - b.minY + pad * 2);
  return { dims, dx: pad - b.minX, dy: pad - b.minY };
}

/** Minimal move so an item's top-left stays on the page (size/rot kept). */
export function clampPlacementToPage<T extends PagePlacement>(p: T, dims: PageDims): T {
  return {
    ...p,
    x: Math.min(Math.max(0, p.x), Math.max(0, dims.w - p.w)),
    y: Math.min(Math.max(0, p.y), Math.max(0, dims.h - p.h)),
  };
}
