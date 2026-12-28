"use client";

import { useEffect, useRef, useState } from "react";
import {
  adjustAlphaCurve,
  analyseAutoAdjust,
  applyColourLight,
  canvasToRgba,
  COLOUR_LIGHT_DEFAULT,
  hexToRgb,
  imageToCanvas,
  loadImageEl,
  maskAlphaOf,
  recolourDress,
  rgbaToCanvas,
  softenCutoutEdges,
  upscaleCanvas,
  type ColourLight,
  type FaceBoxLike,
} from "../lib/photoEnhance";
import { detectFaceBox } from "../lib/faceCentre";

export type BgMode = "original" | "colour" | "transparent";

export const BG_COLOURS: Array<{ label: string; value: string }> = [
  { label: "White", value: "#ffffff" },
  { label: "Light grey", value: "#e5e7eb" },
  { label: "Light blue", value: "#cfe6fb" },
  { label: "Blue", value: "#2563eb" },
  { label: "Cream", value: "#f5f0e6" },
  { label: "Red", value: "#dc2626" },
];

export const DRESS_COLOURS: Array<{ label: string; value: string }> = [
  { label: "Maroon", value: "#6d071a" },
  { label: "Dark green", value: "#14532d" },
  { label: "Navy blue", value: "#1e3a8a" },
  { label: "Black", value: "#161616" },
  { label: "Grey", value: "#6b7280" },
  { label: "Cream", value: "#f5f0e6" },
  { label: "White", value: "#ffffff" },
  { label: "Light blue", value: "#93c5fd" },
];

type Options = {
  /** Cropped passport photo (original background). */
  image: string | null;
  /** Transparent person cutout from background removal, when ready. */
  cutout: string | null;
  /** Face box in `image` coordinates, if already known (Face Centre). */
  faceBox: FaceBoxLike | null;
  /** Turn the background-removal engine on when a feature needs the mask. */
  ensureCutout: () => void;
};

/**
 * Passport enhancement pipeline: background mode/colour + cut-out tuning,
 * dress recolour, colour & light, upscale & sharpen. Runs fully in this
 * browser on a capped working copy; output feeds preview/sheet/download.
 */
export function usePassportEnhance({ image, cutout, faceBox, ensureCutout }: Options) {
  const [bgMode, setBgMode] = useState<BgMode>("original");
  const [bgColour, setBgColour] = useState("#ffffff");
  const [cutoutStrength, setCutoutStrength] = useState(50);
  const [edgeSoftness, setEdgeSoftness] = useState(2);

  const [dressEnabled, setDressEnabled] = useState(false);
  const [dressColour, setDressColour] = useState("#6d071a");
  const [dressStrength, setDressStrength] = useState(90);
  const [shadowDetail, setShadowDetail] = useState(60);
  const [dressStatus, setDressStatus] = useState("");

  const [colourLight, setColourLight] = useState<ColourLight>(COLOUR_LIGHT_DEFAULT);
  const [autoStatus, setAutoStatus] = useState("");

  const [upscale, setUpscale] = useState(false);
  const [upscaleInfo, setUpscaleInfo] = useState<{ before: string; after: string } | null>(null);

  const [enhancedImage, setEnhancedImage] = useState<string | null>(null);
  const [enhancedFor, setEnhancedFor] = useState<string | null>(null);
  const [enhancedSize, setEnhancedSize] = useState<{ w: number; h: number } | null>(null);
  const [isEnhancing, setIsEnhancing] = useState(false);
  const [detectedFace, setDetectedFace] = useState<{ src: string; box: FaceBoxLike } | null>(null);
  const runRef = useRef(0);

  const needsCutout = bgMode !== "original" || dressEnabled;
  useEffect(() => {
    if (image && needsCutout) ensureCutout();
    // ensureCutout is a stable-enough callback from the parent hook.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [image, needsCutout]);

  const effectiveFace: FaceBoxLike | null =
    faceBox ?? (detectedFace && detectedFace.src === image ? detectedFace.box : null);

  // Dress recolour needs the neckline: detect the face once per photo.
  useEffect(() => {
    if (!image || !dressEnabled || effectiveFace) return;
    let cancelled = false;
    detectFaceBox(image)
      .then((found) => {
        if (!cancelled && found) setDetectedFace({ src: image, box: found.box });
      })
      .catch(() => { /* heuristic neckline fallback still works */ });
    return () => { cancelled = true; };
  }, [image, dressEnabled, effectiveFace]);

  useEffect(() => {
    if (!image) return;
    const runId = ++runRef.current;
    const timer = window.setTimeout(async () => {
      setIsEnhancing(true);
      try {
        const originalImg = await loadImageEl(image);
        const originalCanvas = imageToCanvas(originalImg);
        const W = originalCanvas.width, H = originalCanvas.height;

        let personCanvas: HTMLCanvasElement | null = null;
        let mask: Uint8ClampedArray | null = null;
        if (cutout) {
          const cutoutImg = await loadImageEl(cutout);
          personCanvas = imageToCanvas(cutoutImg);
          // Align cutout to the working size.
          if (personCanvas.width !== W || personCanvas.height !== H) {
            const aligned = document.createElement("canvas");
            aligned.width = W; aligned.height = H;
            aligned.getContext("2d")?.drawImage(personCanvas, 0, 0, W, H);
            personCanvas = aligned;
          }
          const rgba = canvasToRgba(personCanvas);
          adjustAlphaCurve(rgba, cutoutStrength);
          personCanvas = softenCutoutEdges(rgbaToCanvas(rgba), edgeSoftness);
          mask = maskAlphaOf(personCanvas, W, H);
        }

        // Enhance the PERSON first (colour/light, then dress so auto
        // adjust cannot wash out the dress colour), then composite over
        // the chosen background. Working on the transparent cut-out
        // avoids white-mixed fringe pixels turning grey/pink.
        let output: HTMLCanvasElement;
        const colourChanged = Object.values(colourLight).some((v) => v !== 0);
        if (personCanvas && mask && (bgMode !== "original" || dressEnabled || colourChanged)) {
          const rgba = canvasToRgba(personCanvas);
          applyColourLight(rgba, colourLight, mask);
          if (dressEnabled) {
            // Face box may be in original-image pixels; scale to working size.
            let face: FaceBoxLike | null = effectiveFace;
            if (face && originalImg.naturalWidth !== W) {
              const s = W / originalImg.naturalWidth;
              face = { x: face.x * s, y: face.y * s, width: face.width * s, height: face.height * s };
            }
            const result = recolourDress(rgba, mask, face, dressColour, dressStrength, shadowDetail);
            if (runRef.current === runId) setDressStatus(result.message);
          } else if (runRef.current === runId) {
            setDressStatus("");
          }
          const person = rgbaToCanvas(rgba);
          output = document.createElement("canvas");
          output.width = W; output.height = H;
          const ctx = output.getContext("2d");
          if (ctx) {
            if (bgMode === "colour") {
              ctx.fillStyle = bgColour;
              ctx.fillRect(0, 0, W, H);
            } else if (bgMode === "original") {
              ctx.drawImage(originalCanvas, 0, 0);
            }
            ctx.drawImage(person, 0, 0);
          }
        } else {
          if (dressEnabled && runRef.current === runId) {
            setDressStatus("Removing background first — dress colour needs the person cut-out…");
          } else if (runRef.current === runId) {
            setDressStatus("");
          }
          const rgba = canvasToRgba(originalCanvas);
          applyColourLight(rgba, colourLight, null);
          output = rgbaToCanvas(rgba);
        }


        if (upscale) {
          const before = `${output.width} × ${output.height}px`;
          output = upscaleCanvas(output, 2);
          if (runRef.current === runId) {
            setUpscaleInfo({ before, after: `${output.width} × ${output.height}px` });
          }
        } else if (runRef.current === runId) {
          setUpscaleInfo(null);
        }

        if (runRef.current !== runId) return;
        setEnhancedImage(output.toDataURL("image/png"));
        setEnhancedFor(image);
        setEnhancedSize({ w: output.width, h: output.height });
      } catch {
        if (runRef.current === runId) {
          // Never blank the tool: fall back to the original photo.
          setEnhancedImage(image);
          setEnhancedFor(image);
          setEnhancedSize(null);
        }
      } finally {
        if (runRef.current === runId) setIsEnhancing(false);
      }
    }, 120);
    return () => window.clearTimeout(timer);
  }, [image, cutout, bgMode, bgColour, cutoutStrength, edgeSoftness,
      dressEnabled, dressColour, dressStrength, shadowDetail,
      colourLight, upscale, effectiveFace]);

  /** Analyse the person pixels and set sensible colour/light values. */
  const autoAdjust = async () => {
    if (!image) return;
    try {
      const src = cutout ?? image;
      const img = await loadImageEl(src);
      const canvas = imageToCanvas(img, 640);
      const rgba = canvasToRgba(canvas);
      const mask = cutout ? maskAlphaOf(canvas, canvas.width, canvas.height) : null;
      const settings = analyseAutoAdjust(rgba, mask);
      setColourLight(settings);
      setAutoStatus(
        `Auto adjust applied: Brightness ${settings.brightness >= 0 ? "+" : ""}${settings.brightness}, ` +
        `Contrast ${settings.contrast >= 0 ? "+" : ""}${settings.contrast}, Shadows +${settings.shadows}, ` +
        `Colour strength +${settings.colourStrength}. Fine-tune with the sliders, or press Reset.`
      );
    } catch {
      setAutoStatus("Auto adjust could not read the photo. Use the sliders manually.");
    }
  };

  const resetColourLight = () => {
    setColourLight(COLOUR_LIGHT_DEFAULT);
    setAutoStatus("");
  };

  const resetEnhancements = () => {
    setBgMode("original");
    setBgColour("#ffffff");
    setCutoutStrength(50);
    setEdgeSoftness(2);
    setDressEnabled(false);
    setDressStatus("");
    resetColourLight();
    setUpscale(false);
  };

  return {
    bgMode, setBgMode, bgColour, setBgColour,
    cutoutStrength, setCutoutStrength, edgeSoftness, setEdgeSoftness,
    dressEnabled, setDressEnabled, dressColour, setDressColour,
    dressStrength, setDressStrength, shadowDetail, setShadowDetail, dressStatus,
    colourLight, setColourLight, autoAdjust, autoStatus, resetColourLight,
    upscale, setUpscale, upscaleInfo,
    enhancedImage: enhancedFor === image ? enhancedImage : null,
    enhancedSize: enhancedFor === image ? enhancedSize : null, isEnhancing,
    needsCutout, resetEnhancements,
    bgColourRgb: hexToRgb(bgColour),
  };
}
