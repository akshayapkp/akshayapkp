/**
 * Shared photo/signature presets and image helpers for Photo Studio
 * (reference: akshayaapp resize_image) and the PSC Photo tool
 * (reference: akshayaapp psc_photo / psc_sign).
 *
 * Everything here runs in the browser only — photos are never uploaded,
 * saved to a server, or kept in any history.
 */

export type PhotoKind = "photo" | "signature";

/**
 * Face-size target for a portrait preset, PSC-style. `faceHeightRatio`
 * is the detected face box (forehead–chin) height as a fraction of the
 * crop height. Official "face covers 75–80% of the photo" rules count
 * the full head incl. hair/ears, so they translate to a smaller
 * face-box ratio here (full head ≈ face box + 40% headroom allowance):
 * 75% head ≈ 0.54 face box, 80% head ≈ 0.57 face box.
 */
export interface FaceTarget {
  faceHeightRatio: number;
  minFaceHeightRatio: number;
  maxFaceHeightRatio: number;
  /** Short human label, e.g. "Face ≥75% of photo, ears visible". */
  label: string;
}

export interface PhotoPreset {
  id: string;
  label: string;
  /** Which Photo Studio mode this preset belongs to ("custom" = either). */
  kind: PhotoKind | "custom";
  width: number;
  height: number;
  /** 0 = no minimum. */
  minKb: number;
  maxKb: number;
  dpi: number;
  /** Official-rule note shown in Photo Studio when this preset is picked. */
  guidance?: string;
  /** Show guidance as an amber warning (live-capture / triple signature). */
  guidanceAlert?: boolean;
  /** Required background, e.g. "White background". */
  background?: string;
  /** Photo presets only — signature presets never get a face badge. */
  faceTarget?: FaceTarget;
  /** Exact download filename the portal expects, when it has one. */
  filename?: string;
  /**
   * Photo is taken live inside the official form — there is no file
   * upload. The preset only keeps the legacy size for old/other forms
   * and must be labelled as such so staff do not export by mistake.
   */
  liveOnly?: boolean;
}

const face = (
  faceHeightRatio: number,
  minFaceHeightRatio: number,
  maxFaceHeightRatio: number,
  label: string
): FaceTarget => ({ faceHeightRatio, minFaceHeightRatio, maxFaceHeightRatio, label });

/**
 * Official exam/document presets, researched 31 Dec 2026 (UPSC portal
 * instructions, SSC CGL 2026 notice, Protean/UTI PAN, Sarathi Parivahan,
 * NTA NEET 2026 / JEE Main 2027 bulletins, IBPS CRP PO 2026, RRB CEN).
 * Fields stay editable after picking. No preset adds a name/date band —
 * none of these portals currently wants one.
 */
export const PHOTO_PRESETS: PhotoPreset[] = [
  {
    id: "custom", label: "Custom", kind: "custom", width: 800, height: 600,
    minKb: 20, maxKb: 200, dpi: 300,
    guidance: "Set Width, Height, Min/Max KB and DPI as the portal asks.",
    faceTarget: face(0.46, 0.38, 0.55, "Face centred, full head inside frame"),
  },
  {
    id: "uti-pan-photo", label: "UTI PAN Photo", kind: "photo", width: 213, height: 213,
    minKb: 0, maxKb: 30, dpi: 300, background: "White background",
    guidance: "Colour photo, white background, under 30 KB. No name/date on the photo.",
    faceTarget: face(0.52, 0.44, 0.6, "Face centred, full head inside frame"),
  },
  {
    id: "uti-pan-signature", label: "UTI PAN Signature", kind: "signature", width: 400, height: 200,
    minKb: 0, maxKb: 60, dpi: 600, background: "White paper",
    guidance: "Black ink on white paper, black-and-white scan, under 60 KB.",
  },
  {
    id: "nsdl-pan-photo", label: "Protean (NSDL) PAN Photo", kind: "photo", width: 197, height: 276,
    minKb: 0, maxKb: 20, dpi: 200, background: "White background",
    guidance: "2.5 × 3.5 cm at 200 DPI, max 20 KB (passes e-Sign and DSC), white background. No name/date.",
    faceTarget: face(0.46, 0.38, 0.55, "Face centred, full head inside frame"),
  },
  {
    id: "nsdl-pan-signature", label: "Protean (NSDL) PAN Signature", kind: "signature", width: 354, height: 157,
    minKb: 0, maxKb: 10, dpi: 200, background: "White paper",
    guidance: "Black ink on white paper, max 10 KB — keep the signature bold and fill the frame.",
  },
  {
    id: "upsc-photo", label: "UPSC Photo", kind: "photo", width: 413, height: 531,
    minKb: 20, maxKb: 200, dpi: 300, background: "Plain white background",
    filename: "photo.jpg",
    guidance:
      "Plain white background, face at least 75% of the photo, ears visible. No name/date on the photo. A live photo is also taken in the form and must match this photo.",
    faceTarget: face(0.54, 0.48, 0.62, "Face ≥75% of photo, ears visible"),
  },
  {
    id: "upsc-signature", label: "UPSC Signature (3 signatures)", kind: "signature", width: 400, height: 500,
    minKb: 20, maxKb: 100, dpi: 300, background: "Plain white paper",
    filename: "signature.jpg", guidanceAlert: true,
    guidance:
      "THREE signatures, one below another, in a single image. Black ink on plain white paper. One signature only will be rejected.",
  },
  {
    id: "dl-photo", label: "Driving Licence Photo", kind: "photo", width: 420, height: 525,
    minKb: 10, maxKb: 20, dpi: 300, background: "Light / white background",
    guidance: "Light or white background, 10–20 KB. No name/date on the photo.",
    faceTarget: face(0.5, 0.42, 0.58, "Face centred, full head inside frame"),
  },
  {
    id: "dl-signature", label: "Driving Licence Signature", kind: "signature", width: 256, height: 64,
    minKb: 10, maxKb: 20, dpi: 300, background: "White paper",
    guidance: "Black pen on white paper, 10–20 KB. Sign wide to fill this short frame.",
  },
  {
    id: "ssc-photo", label: "SSC Photo — LIVE capture (legacy size)", kind: "photo", width: 200, height: 230,
    minKb: 20, maxKb: 50, dpi: 300, background: "Plain background",
    liveOnly: true, guidanceAlert: true,
    guidance:
      "SSC takes the photo LIVE inside the form — there is no photo file to upload. Plain background, no cap/mask/spectacles, and never photograph a printed photo. This legacy size is only for old/other forms.",
    faceTarget: face(0.5, 0.42, 0.58, "Face centred, full head inside frame"),
  },
  {
    id: "ssc-signature", label: "SSC Signature", kind: "signature", width: 709, height: 236,
    minKb: 10, maxKb: 20, dpi: 300, background: "White paper",
    guidance: "6 × 2 cm at 300 DPI, 10–20 KB. Black/dark ink on white paper, signature filling at least 80% of the frame.",
  },
  {
    id: "rrb-photo", label: "Railway RRB Photo — LIVE capture (legacy, verify CEN)", kind: "photo", width: 350, height: 450,
    minKb: 20, maxKb: 50, dpi: 300, background: "White background",
    liveOnly: true, guidanceAlert: true,
    guidance:
      "RRB takes the photo LIVE inside the CEN form — white background, dark dress, head at least 50% of the frame, no cap/mask/glasses. This legacy 350×450 file is only if the current CEN asks for an upload — verify the CEN first.",
    faceTarget: face(0.46, 0.36, 0.55, "Head ≥50% of frame, dark dress"),
  },
  {
    id: "rrb-signature", label: "Railway RRB Signature", kind: "signature", width: 350, height: 200,
    minKb: 30, maxKb: 49, dpi: 300, background: "White paper",
    guidance: "Black ink on white paper, 30–49 KB, centred. Running hand only — capital letters are rejected.",
  },
  {
    id: "neet-photo", label: "NEET Photo", kind: "photo", width: 413, height: 531,
    minKb: 10, maxKb: 200, dpi: 300, background: "White background",
    guidance:
      "Recent photo, white background, face about 80% of the photo incl. ears, no mask. Colour or black-and-white. Spectacles only if worn regularly. No name/date on the photo.",
    faceTarget: face(0.57, 0.5, 0.64, "Face ~80% of photo incl. ears"),
  },
  {
    id: "neet-signature", label: "NEET Signature", kind: "signature", width: 350, height: 150,
    minKb: 10, maxKb: 100, dpi: 300, background: "White paper",
    guidance: "Black ink on white paper, 10–100 KB.",
  },
  {
    id: "jee-photo", label: "JEE Main Photo", kind: "photo", width: 413, height: 531,
    minKb: 10, maxKb: 200, dpi: 300, background: "White background",
    guidance:
      "Colour photo only, white background, face about 80% of the photo incl. ears. No name/date on the photo.",
    faceTarget: face(0.57, 0.5, 0.64, "Face ~80% of photo incl. ears"),
  },
  {
    id: "jee-signature", label: "JEE Main Signature", kind: "signature", width: 350, height: 150,
    minKb: 10, maxKb: 100, dpi: 300, background: "White paper",
    guidance: "Black ink on white paper, 10–100 KB.",
  },
  {
    id: "ibps-photo", label: "IBPS Photo", kind: "photo", width: 200, height: 230,
    minKb: 20, maxKb: 50, dpi: 300, background: "Light / white background",
    guidance: "Light or white background, 20–50 KB. No cap, hat or dark glasses.",
    faceTarget: face(0.5, 0.42, 0.58, "Face centred, full head inside frame"),
  },
  {
    id: "ibps-signature", label: "IBPS Signature", kind: "signature", width: 140, height: 60,
    minKb: 10, maxKb: 20, dpi: 300, background: "White paper",
    guidance: "Black ink on white paper, 10–20 KB. Signature in running hand, not capital letters.",
  },
];

export function presetById(id: string): PhotoPreset {
  return PHOTO_PRESETS.find((p) => p.id === id) ?? PHOTO_PRESETS[0];
}

/* ------------------------------------------------------------------ */
/* Face fit / live face check (PSC-style, shared by Photo Studio)      */
/* ------------------------------------------------------------------ */

export interface FaceBoxLike {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Crop rectangle as fractions of the (unrotated) image. */
export interface CropFractions {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Headroom allowance, same as the PSC tool: hair/hijab extends about
 * 40% of the face-box height above the detected forehead, and the
 * estimated head top is anchored 4% below the crop top so the full
 * head stays inside the frame.
 */
export const FACE_HEADROOM = {
  headAboveFaceRatio: 0.4,
  headTopMarginRatio: 0.04,
} as const;

const clampNum = (n: number, min: number, max: number) =>
  Math.min(max, Math.max(min, n));

/** Face-centre height (fraction of crop) a perfect fit aims for. */
export function faceCentreYRatio(target: FaceTarget): number {
  return (
    FACE_HEADROOM.headTopMarginRatio +
    target.faceHeightRatio * (FACE_HEADROOM.headAboveFaceRatio + 0.5)
  );
}

export interface FaceFitResult {
  /** Crop centre as image fractions — feed straight into Photo Studio. */
  center: { x: number; y: number };
  /** Photo Studio zoom (100 = largest ratio-locked crop, max 400). */
  zoom: number;
  crop: CropFractions;
  /** Head may already be cut in the source photo itself. */
  sourceHeadMayBeCut: boolean;
}

/**
 * Crop centre + zoom that frames `face` at the preset's target size,
 * centred, with the full head (hair/hijab allowance) inside the frame.
 * `ratio` is output width/height. Rotation must be 0 for this geometry.
 */
export function computePresetFaceFit(
  face: FaceBoxLike,
  imgW: number,
  imgH: number,
  ratio: number,
  target: FaceTarget
): FaceFitResult {
  const bboxAspect = imgW / imgH;
  const maxCropW = Math.min(1, ratio / bboxAspect);
  const desiredCropH = face.height / imgH / target.faceHeightRatio;
  const desiredCropW = (desiredCropH * ratio) / bboxAspect;
  const zoom = clampNum(Math.round((maxCropW / Math.max(desiredCropW, 0.01)) * 100), 100, 400);
  const cropW = maxCropW * (100 / zoom);
  const cropH = (cropW * bboxAspect) / ratio;

  const estHeadTopSrcY = face.y - FACE_HEADROOM.headAboveFaceRatio * face.height;
  const sourceHeadMayBeCut = estHeadTopSrcY < -0.2 * face.height;
  const anchorFracY = Math.max(0, estHeadTopSrcY) / imgH;
  const center = {
    x: clampNum((face.x + face.width / 2) / imgW, cropW / 2, 1 - cropW / 2),
    y: clampNum(
      anchorFracY - FACE_HEADROOM.headTopMarginRatio * cropH + cropH / 2,
      cropH / 2,
      1 - cropH / 2
    ),
  };
  return {
    center,
    zoom,
    crop: { x: center.x - cropW / 2, y: center.y - cropH / 2, w: cropW, h: cropH },
    sourceHeadMayBeCut,
  };
}

export interface FaceCheck {
  ok: boolean;
  centred: boolean;
  sizeOk: boolean;
  headOk: boolean;
  /** Face-box height as a fraction of crop height right now. */
  faceHeightRatio: number;
  /** Estimated head top / chin as fractions of crop height. */
  headTopRatio: number;
  chinRatio: number;
  hint: string;
}

/**
 * Live PSC-style badge check: is the detected face centred, the right
 * size for this preset, and the full head inside the crop right now?
 * A cut head is never shown green. `rotation` ≠ 0 makes the fractions
 * meaningless, so it asks for a straight photo instead of guessing.
 */
export function assessFaceInCrop(
  face: FaceBoxLike,
  imgW: number,
  imgH: number,
  crop: CropFractions,
  target: FaceTarget,
  rotation = 0
): FaceCheck {
  const faceHeightRatio = face.height / imgH / crop.h;
  if (Math.abs(rotation) > 3) {
    return {
      ok: false, centred: false, sizeOk: false, headOk: false, faceHeightRatio,
      headTopRatio: 0, chinRatio: 1,
      hint: "Straighten the photo (Rotate 0°) for the face check",
    };
  }
  const fx = ((face.x + face.width / 2) / imgW - crop.x) / crop.w;
  const fy = ((face.y + face.height / 2) / imgH - crop.y) / crop.h;
  const dx = fx - 0.5;
  const dy = fy - faceCentreYRatio(target);
  const centred = Math.abs(dx) <= 0.06 && Math.abs(dy) <= 0.06;
  const sizeOk =
    faceHeightRatio >= target.minFaceHeightRatio &&
    faceHeightRatio <= target.maxFaceHeightRatio;
  const headTopY = fy - faceHeightRatio * (FACE_HEADROOM.headAboveFaceRatio + 0.5);
  const chinY = fy + faceHeightRatio / 2;
  const sourceHeadMayBeCut =
    face.y - FACE_HEADROOM.headAboveFaceRatio * face.height < -0.2 * face.height;
  const headOk = headTopY >= 0.015 && chinY <= 0.92 && !sourceHeadMayBeCut;
  const hint =
    headTopY < 0.015
      ? "Head is cut — zoom out or move crop box up"
      : sourceHeadMayBeCut
        ? "Head may be cut in original photo — use a photo with space above the head"
        : faceHeightRatio > target.maxFaceHeightRatio
          ? // Too big also throws the centre off (e.g. landscape crop of a
            // portrait photo) — zooming out is the fix, not moving.
            "Face is big for this preset — zoom out a little, or tap Fit face"
          : !centred &&
              ((dx < -0.06 && crop.x <= 0.001) ||
                (dx > 0.06 && crop.x + crop.w >= 0.999) ||
                (dy < -0.06 && crop.y <= 0.001) ||
                (dy > 0.06 && crop.y + crop.h >= 0.999))
            ? // Crop already at the photo edge — moving cannot centre it.
              "Face is near the edge of the photo — zoom in, or use a photo with the face more central"
            : !centred
              ? `Face not centred — move crop box ${dx > 0 ? "right" : "left"}${Math.abs(dy) > 0.06 ? ` and ${dy > 0 ? "down" : "up"}` : ""}, or tap Fit face`
            : !sizeOk
              ? "Face centred — zoom in a little (face is small for this preset)"
              : "✓ Face is centred";
  return {
    ok: centred && sizeOk && headOk, centred, sizeOk, headOk, faceHeightRatio,
    headTopRatio: headTopY, chinRatio: chinY, hint,
  };
}

/* ------------------------------------------------------------------ */
/* KB range safety margin                                              */
/* ------------------------------------------------------------------ */

/**
 * Encode cap sits this far below Max KB (PSC 28.9-style pattern) so a
 * file reported as e.g. "20.0 KB" never rounds over a portal's hard
 * limit. Never caps below Min KB.
 */
export const KB_SAFETY_MARGIN_KB = 0.3;

export function encodeCapKb(minKb: number, maxKb: number): number {
  if (!(maxKb > 0)) return maxKb;
  return Math.max(minKb, maxKb - KB_SAFETY_MARGIN_KB);
}

/** Bytes to pad up to when below Min — a hair over Min, never over Max. */
export function padTargetBytes(minKb: number, maxKb: number): number {
  const minBytes = Math.max(0, minKb) * 1024;
  const wanted = Math.ceil(minBytes) + 64;
  if (!(maxKb > 0)) return wanted;
  return Math.max(Math.ceil(minBytes), Math.min(wanted, Math.floor(maxKb * 1024)));
}

/* ------------------------------------------------------------------ */
/* Image loading                                                       */
/* ------------------------------------------------------------------ */

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not load image."));
    img.src = src;
  });
}

const clamp255 = (v: number) => Math.min(255, Math.max(0, v));

/* ------------------------------------------------------------------ */
/* Signature cleanup: background removal + blue ink -> black           */
/* ------------------------------------------------------------------ */

export type InkMode = "original" | "black" | "blue";

export interface SignatureOptions {
  /** Make the paper transparent (ink keeps soft, feathered edges). */
  removeBackground: boolean;
  /** "black"/"blue" re-render ink in that colour; "original" keeps ink colour. */
  ink: InkMode;
}

/**
 * Ink strength 0..1 for one pixel. Dark pixels are ink; strongly blue
 * pixels (blue pen on white paper) count as ink even when fairly light.
 */
function inkStrength(r: number, g: number, b: number): number {
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  let s = Math.min(1, Math.max(0, (238 - lum) / 190));
  if (b > r + 14 && b > g + 6) {
    s = Math.max(s, Math.min(1, (b - r) / 85) * 0.95);
  }
  return s;
}

/**
 * Process a signature scan in-browser. Returns a PNG data URL.
 * - removeBackground: paper -> transparent, ink alpha feathered by strength.
 * - ink "black": ink rendered pure black (on white if background kept,
 *   with the paper cleaned to white by the same strength curve).
 * - ink "original" + background kept: returns the source unchanged.
 */
export async function processSignatureImage(
  src: string,
  options: SignatureOptions
): Promise<string> {
  if (!options.removeBackground && options.ink === "original") return src;
  const img = await loadImage(src);
  const MAX = 1600;
  const scale = Math.min(1, MAX / Math.max(img.naturalWidth, img.naturalHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) return src;
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const px = data.data;
  for (let i = 0; i < px.length; i += 4) {
    const r = px[i], g = px[i + 1], b = px[i + 2];
    const s = inkStrength(r, g, b);
    if (options.removeBackground) {
      if (options.ink === "black") {
        px[i] = 0; px[i + 1] = 0; px[i + 2] = 0;
      } else if (options.ink === "blue") {
        px[i] = 0; px[i + 1] = 0; px[i + 2] = 180;
      }
      // Feather: faint paper noise disappears, ink edges stay smooth.
      px[i + 3] = Math.round(255 * Math.min(1, s * 1.25));
    } else {
      // Chosen ink colour on cleaned white paper (strength = darkness).
      const k = Math.min(1, s * 1.2);
      if (options.ink === "blue") {
        px[i] = Math.round(255 * (1 - k));
        px[i + 1] = Math.round(255 * (1 - k));
        px[i + 2] = Math.round(255 - 75 * k);
      } else {
        const v = Math.round(255 * (1 - k));
        px[i] = v; px[i + 1] = v; px[i + 2] = v;
      }
      px[i + 3] = 255;
    }
  }
  ctx.putImageData(data, 0, 0);
  return canvas.toDataURL("image/png");
}

/* ------------------------------------------------------------------ */
/* Lighting (brightness / contrast / shadows / highlights)             */
/* ------------------------------------------------------------------ */

export interface Lighting {
  brightness: number; // -50..50
  contrast: number; // -50..50
  shadows: number; // -50..50
  highlights: number; // -50..50
}

export const NO_LIGHTING: Lighting = { brightness: 0, contrast: 0, shadows: 0, highlights: 0 };

export function lightingIsNeutral(l: Lighting): boolean {
  return l.brightness === 0 && l.contrast === 0 && l.shadows === 0 && l.highlights === 0;
}

/** Apply lighting to a canvas in place (pixel curve, alpha preserved). */
export function applyLightingToCanvas(canvas: HTMLCanvasElement, l: Lighting): void {
  if (lightingIsNeutral(l)) return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const px = data.data;
  const bright = l.brightness * 1.6; // -80..80 levels
  const contrastFactor = (259 * (l.contrast * 2.55 + 255)) / (255 * (259 - l.contrast * 2.55));
  const shadowAmt = l.shadows / 50; // -1..1
  const highlightAmt = l.highlights / 50;
  for (let i = 0; i < px.length; i += 4) {
    for (let c = 0; c < 3; c++) {
      let v = px[i + c];
      const t = v / 255;
      // Shadows lift/crush the dark end, highlights the bright end.
      v += shadowAmt * 70 * (1 - t) * (1 - t) * t * 4 * 0.25 + shadowAmt * 26 * (1 - t) * (1 - t);
      v += highlightAmt * 70 * t * t * (1 - t) * 4 * 0.25 + highlightAmt * 26 * t * t;
      v = contrastFactor * (v - 128) + 128 + bright;
      px[i + c] = clamp255(v);
    }
  }
  ctx.putImageData(data, 0, 0);
}

/** Lighting-adjusted copy of an image as a data URL (for live preview). */
export async function litImageDataUrl(src: string, l: Lighting): Promise<string> {
  if (lightingIsNeutral(l)) return src;
  const img = await loadImage(src);
  const MAX = 900;
  const scale = Math.min(1, MAX / Math.max(img.naturalWidth, img.naturalHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) return src;
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  applyLightingToCanvas(canvas, l);
  return canvas.toDataURL("image/png");
}

/* ------------------------------------------------------------------ */
/* JPEG export: real DPI metadata + exact Min/Max KB search            */
/* ------------------------------------------------------------------ */

/**
 * Write real JFIF density metadata (units = pixels/inch) so portals and
 * Photoshop read the requested DPI. Pixel dimensions never change.
 */
export async function applyJpegDpi(blob: Blob, dpi: number): Promise<Blob> {
  const input = new Uint8Array(await blob.arrayBuffer());
  if (input.length < 2 || input[0] !== 0xff || input[1] !== 0xd8) return blob;

  let offset = 2;
  while (offset + 4 <= input.length) {
    if (input[offset] !== 0xff) { offset += 1; continue; }
    const marker = input[offset + 1];
    if (marker === 0xda || marker === 0xd9) break; // SOS / EOI
    if (marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7)) {
      offset += 2;
      continue;
    }
    const segmentLength = (input[offset + 2] << 8) | input[offset + 3];
    if (segmentLength < 2) break;
    if (
      marker === 0xe0 &&
      segmentLength >= 16 &&
      offset + 2 + segmentLength <= input.length &&
      input[offset + 4] === 0x4a && // J
      input[offset + 5] === 0x46 && // F
      input[offset + 6] === 0x49 && // I
      input[offset + 7] === 0x46 && // F
      input[offset + 8] === 0x00
    ) {
      const result = new Uint8Array(input);
      result[offset + 11] = 1; // units: pixels/inch
      result[offset + 12] = (dpi >> 8) & 0xff;
      result[offset + 13] = dpi & 0xff;
      result[offset + 14] = (dpi >> 8) & 0xff;
      result[offset + 15] = dpi & 0xff;
      return new Blob([result], { type: "image/jpeg" });
    }
    offset += 2 + segmentLength;
  }

  // No JFIF APP0 found — insert one right after SOI.
  const app0 = new Uint8Array([
    0xff, 0xe0, 0x00, 0x10,
    0x4a, 0x46, 0x49, 0x46, 0x00,
    0x01, 0x02, 0x01,
    (dpi >> 8) & 0xff, dpi & 0xff,
    (dpi >> 8) & 0xff, dpi & 0xff,
    0x00, 0x00,
  ]);
  const result = new Uint8Array(input.length + app0.length);
  result.set(input.subarray(0, 2), 0);
  result.set(app0, 2);
  result.set(input.subarray(2), 2 + app0.length);
  return new Blob([result], { type: "image/jpeg" });
}

/**
 * Grow a JPEG to at least `minBytes` with standard COM (comment) segments.
 * The image data is untouched — this only meets portals that reject files
 * below a minimum KB (e.g. SSC signature 10–20 KB at 140×60 px, which is
 * naturally ~3 KB). Segments go right after SOI, before the image data.
 */
async function padJpegToMinBytes(blob: Blob, minBytes: number): Promise<Blob> {
  if (blob.size >= minBytes) return blob;
  const input = new Uint8Array(await blob.arrayBuffer());
  if (input.length < 2 || input[0] !== 0xff || input[1] !== 0xd8) return blob;
  let needed = minBytes - blob.size;
  const segments: Uint8Array[] = [];
  while (needed > 0) {
    // Each COM segment: FF FE + 2-byte length (incl. length bytes) + payload.
    const payload = Math.min(needed - 4, 65533);
    if (payload < 0) {
      // 1–3 bytes short: one tiny segment overshoots by a few bytes,
      // still far inside any Max limit that also has a Min.
      segments.push(new Uint8Array([0xff, 0xfe, 0x00, 0x02]));
      needed = 0;
      break;
    }
    const seg = new Uint8Array(payload + 4);
    seg[0] = 0xff; seg[1] = 0xfe;
    seg[2] = ((payload + 2) >> 8) & 0xff;
    seg[3] = (payload + 2) & 0xff;
    seg.fill(0x20, 4);
    segments.push(seg);
    needed -= payload + 4;
  }
  const padLength = segments.reduce((n, s) => n + s.length, 0);
  const result = new Uint8Array(input.length + padLength);
  result.set(input.subarray(0, 2), 0);
  let at = 2;
  for (const seg of segments) { result.set(seg, at); at += seg.length; }
  result.set(input.subarray(2), at);
  return new Blob([result], { type: "image/jpeg" });
}

export interface JpegExportResult {
  blob: Blob;
  sizeKb: number;
  /** True when the final file sits inside [minKb, maxKb]. */
  withinRange: boolean;
  quality: number;
}

function canvasToJpegBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
}

/**
 * Encode a canvas as JPEG landing inside [minKb, maxKb] at the best
 * quality that fits: binary-search quality against Max, then (only if
 * still below Min at top quality) pad with COM segments to reach Min.
 * DPI metadata is applied before measuring, so the reported size is the
 * exact downloaded file.
 */
export async function encodeJpegInRange(
  canvas: HTMLCanvasElement,
  opts: { minKb: number; maxKb: number; dpi?: number }
): Promise<JpegExportResult | null> {
  const minBytes = Math.max(0, opts.minKb) * 1024;
  const maxBytes = opts.maxKb > 0 ? opts.maxKb * 1024 : Infinity;
  // Search against Max minus the safety margin, so the downloaded file
  // sits safely under the portal limit (never below Min, see encodeCapKb).
  const capBytes =
    opts.maxKb > 0 ? encodeCapKb(Math.max(0, opts.minKb), opts.maxKb) * 1024 : Infinity;
  const dpi = opts.dpi ?? 300;

  const encode = async (quality: number): Promise<Blob | null> => {
    const raw = await canvasToJpegBlob(canvas, quality);
    return raw ? applyJpegDpi(raw, dpi) : null;
  };

  let best = await encode(0.98);
  if (!best) return null;
  let bestQuality = 0.98;

  if (best.size > capBytes) {
    // Highest quality whose file still fits under the safety cap.
    let lo = 0.02, hi = 0.98;
    let fitted: Blob | null = null;
    let fittedQuality = lo;
    for (let i = 0; i < 12; i++) {
      const mid = (lo + hi) / 2;
      const blob = await encode(mid);
      if (!blob) break;
      if (blob.size <= capBytes) {
        fitted = blob;
        fittedQuality = mid;
        lo = mid;
      } else {
        hi = mid;
      }
    }
    if (fitted) {
      best = fitted;
      bestQuality = fittedQuality;
    } else {
      const smallest = await encode(0.02);
      if (smallest) { best = smallest; bestQuality = 0.02; }
    }
  }

  if (best.size < minBytes) {
    best = await padJpegToMinBytes(best, padTargetBytes(opts.minKb, opts.maxKb));
  }

  return {
    blob: best,
    sizeKb: best.size / 1024,
    withinRange: best.size >= minBytes && best.size <= maxBytes,
    quality: bestQuality,
  };
}

export function formatKb(kb: number): string {
  return kb >= 100 ? kb.toFixed(0) : kb.toFixed(1);
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
