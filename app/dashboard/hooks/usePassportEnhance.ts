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
  rgbaToCanvas,
  softenCutoutEdges,
  upscaleCanvas,
  type ColourLight,
} from "../lib/photoEnhance";

export type BgMode = "original" | "colour" | "transparent";

export const BG_COLOURS: Array<{ label: string; value: string }> = [
  { label: "White", value: "#ffffff" },
  { label: "Light grey", value: "#e5e7eb" },
  { label: "Light blue", value: "#cfe6fb" },
  { label: "Blue", value: "#2563eb" },
  { label: "Cream", value: "#f5f0e6" },
  { label: "Red", value: "#dc2626" },
];

type Options = {
  /** Cropped passport photo (original background). */
  image: string | null;
  /** Transparent person cutout from background removal, when ready. */
  cutout: string | null;
  /** Turn the background-removal engine on when a feature needs the mask. */
  ensureCutout: () => void;
};

/**
 * Passport enhancement pipeline: background mode/colour + cut-out tuning,
 * colour & light, upscale & sharpen. Runs fully in this
 * browser on a capped working copy; output feeds preview/sheet/download.
 */
export function usePassportEnhance({ image, cutout, ensureCutout }: Options) {
  const [bgMode, setBgMode] = useState<BgMode>("original");
  const [bgColour, setBgColour] = useState("#ffffff");
  const [cutoutStrength, setCutoutStrength] = useState(50);
  const [edgeSoftness, setEdgeSoftness] = useState(2);

  const [colourLight, setColourLight] = useState<ColourLight>(COLOUR_LIGHT_DEFAULT);
  const [autoStatus, setAutoStatus] = useState("");

  const [upscale, setUpscale] = useState(false);
  const [upscaleInfo, setUpscaleInfo] = useState<{ before: string; after: string } | null>(null);

  const [enhancedImage, setEnhancedImage] = useState<string | null>(null);
  const [enhancedFor, setEnhancedFor] = useState<string | null>(null);
  const [enhancedSize, setEnhancedSize] = useState<{ w: number; h: number } | null>(null);
  const [isEnhancing, setIsEnhancing] = useState(false);
  const runRef = useRef(0);

  const needsCutout = bgMode !== "original";
  useEffect(() => {
    if (image && needsCutout) ensureCutout();
    // ensureCutout is a stable-enough callback from the parent hook.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [image, needsCutout]);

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

        // Enhance the PERSON first (colour/light), then composite over
        // the chosen background. Working on the transparent cut-out
        // avoids white-mixed fringe pixels turning grey/pink.
        let output: HTMLCanvasElement;
        const colourChanged = Object.values(colourLight).some((v) => v !== 0);
        if (personCanvas && mask && (bgMode !== "original" || colourChanged)) {
          const rgba = canvasToRgba(personCanvas);
          applyColourLight(rgba, colourLight, mask);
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
      colourLight, upscale]);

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
    resetColourLight();
    setUpscale(false);
  };

  return {
    bgMode, setBgMode, bgColour, setBgColour,
    cutoutStrength, setCutoutStrength, edgeSoftness, setEdgeSoftness,
    colourLight, setColourLight, autoAdjust, autoStatus, resetColourLight,
    upscale, setUpscale, upscaleInfo,
    enhancedImage: enhancedFor === image ? enhancedImage : null,
    enhancedSize: enhancedFor === image ? enhancedSize : null, isEnhancing,
    needsCutout, resetEnhancements,
    bgColourRgb: hexToRgb(bgColour),
  };
}
