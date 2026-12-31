"use client";

import { ChangeEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { detectFaceBox, type FaceBox } from "../lib/faceCentre";
import { useBackgroundRemoval } from "./useBackgroundRemoval";
import {
  PHOTO_PRESETS,
  assessFaceInCrop,
  computePresetFaceFit,
  downloadBlob,
  encodeJpegInRange,
  formatKb,
  loadImage,
  presetById,
  processSignatureImage,
  type InkMode,
  type PhotoKind,
} from "@/lib/photo-presets";

/**
 * Photo Studio (reference: akshayaapp resize_image, improved).
 * Upload only — no Library, no server save, no history. The crop box is
 * ratio-locked to Width/Height; export searches JPEG quality to land
 * between Min KB and Max KB at the chosen DPI.
 *
 * Geometry: the (possibly rotated) image bounding box is the stage.
 * Crop state = centre (fractions of the box) + zoom (100 = largest
 * ratio-locked box that fits). The crop rectangle is derived, so it can
 * never break the W/H ratio.
 */

export interface CropRect {
  x: number; // fractions of the rotated-image bounding box
  y: number;
  w: number;
  h: number;
}

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

export function useCropResize() {
  const [mode, setModeState] = useState<PhotoKind>("photo");
  const [presetId, setPresetId] = useState("custom");
  const [width, setWidth] = useState("800");
  const [height, setHeight] = useState("600");
  const [minKb, setMinKb] = useState("20");
  const [maxKb, setMaxKb] = useState("200");
  const [dpi, setDpi] = useState("300");

  const [image, setImage] = useState<string | null>(null);
  const [imageName, setImageName] = useState("");
  const [naturalSize, setNaturalSize] = useState({ width: 4, height: 3 });

  const [rotation, setRotation] = useState(0);
  const [zoom, setZoomState] = useState(100);
  const [center, setCenter] = useState({ x: 0.5, y: 0.5 });
  const [brightness, setBrightness] = useState(0);
  const [contrast, setContrast] = useState(0);

  // Photo background removal (in-browser @imgly model, undo = toggle off).
  const bg = useBackgroundRemoval(mode === "photo" ? image : null);

  // Signature cleanup (paper removal + blue ink -> black), in-browser canvas.
  const [sigRemoveBg, setSigRemoveBg] = useState(false);
  const [sigInk, setSigInk] = useState<InkMode>("original");
  const [processedSignature, setProcessedSignature] = useState<string | null>(null);
  const [sigProcessing, setSigProcessing] = useState(false);

  const [faceStatus, setFaceStatus] = useState("");
  const [faceInfo, setFaceInfo] = useState<{ box: FaceBox; imgW: number; imgH: number } | null>(null);
  const detectAndFitRef = useRef<(src: string, fit: boolean) => Promise<void>>(async () => undefined);
  const [result, setResult] = useState("");
  const [downloading, setDownloading] = useState(false);

  const preset = presetById(presetId);
  const modeRef = useRef(mode);
  const presetRef = useRef(preset);
  useEffect(() => {
    modeRef.current = mode;
    presetRef.current = preset;
  }, [mode, preset]);

  const outW = Math.max(1, Math.round(parseFloat(width) || 800));
  const outH = Math.max(1, Math.round(parseFloat(height) || 600));
  const ratio = outW / outH;

  /** Aspect (w/h) of the rotated image bounding box. */
  const bboxAspect = useMemo(() => {
    const rad = (Math.abs(rotation) * Math.PI) / 180;
    const cos = Math.cos(rad), sin = Math.sin(rad);
    const w = naturalSize.width * cos + naturalSize.height * sin;
    const h = naturalSize.width * sin + naturalSize.height * cos;
    return w / h;
  }, [naturalSize, rotation]);

  const maxCropW = Math.min(1, ratio / bboxAspect); // fraction of box width at zoom 100
  const cropW = maxCropW * (100 / zoom);
  const cropH = (cropW * bboxAspect) / ratio;

  const crop: CropRect = useMemo(() => {
    const x = clamp(center.x - cropW / 2, 0, 1 - cropW);
    const y = clamp(center.y - cropH / 2, 0, 1 - cropH);
    return { x, y, w: cropW, h: cropH };
  }, [center, cropW, cropH]);

  const setZoom = useCallback((next: number) => {
    setZoomState(clamp(Math.round(next), 100, 400));
  }, []);

  /** Move crop centre (fractions); clamped so the box stays on the image. */
  const moveCropTo = useCallback(
    (cx: number, cy: number) => {
      setCenter({
        x: clamp(cx, cropW / 2, 1 - cropW / 2),
        y: clamp(cy, cropH / 2, 1 - cropH / 2),
      });
    },
    [cropW, cropH]
  );

  /**
   * Resize from a handle drag: `anchor` is the fixed opposite corner/edge
   * in box fractions, `point` the dragged position. Ratio stays locked;
   * zoom + centre are derived from the resulting rectangle.
   */
  const resizeCrop = useCallback(
    (anchor: { x: number; y: number }, point: { x: number; y: number }, lockX: boolean, lockY: boolean) => {
      let w = lockX ? cropW : Math.abs(point.x - anchor.x);
      let h = lockY ? cropH : Math.abs(point.y - anchor.y);
      // Convert both to width-fraction via the locked ratio, take the
      // dimension the user is actually pulling (larger change wins on corners).
      const wFromH = (h * ratio) / bboxAspect;
      if (!lockX && !lockY) w = Math.max(w, wFromH);
      else if (lockX) w = wFromH;
      w = clamp(w, maxCropW / 4, maxCropW);
      h = (w * bboxAspect) / ratio;
      const cx = lockX ? center.x : anchor.x + (point.x >= anchor.x ? w / 2 : -w / 2);
      const cy = lockY ? center.y : anchor.y + (point.y >= anchor.y ? h / 2 : -h / 2);
      setZoomState(clamp(Math.round((maxCropW / w) * 100), 100, 400));
      setCenter({
        x: clamp(cx, w / 2, 1 - w / 2),
        y: clamp(cy, h / 2, 1 - h / 2),
      });
    },
    [bboxAspect, center.x, center.y, cropH, cropW, maxCropW, ratio]
  );

  const resetAdjustments = useCallback(() => {
    setRotation(0);
    setZoomState(100);
    setCenter({ x: 0.5, y: 0.5 });
    setBrightness(0);
    setContrast(0);
    setFaceStatus("");
    setResult("");
  }, []);

  const loadDataUrl = useCallback(
    (dataUrl: string, name: string) => {
      if (!dataUrl.startsWith("data:image/")) return;
      setImage(dataUrl);
      setImageName(name);
      resetAdjustments();
      bg.reset();
      setProcessedSignature(null);
      setFaceInfo(null);
      // Photo mode: detect the face straight away so the live badge
      // works; exam presets also auto-fit the crop to their target.
      if (modeRef.current === "photo") {
        void detectAndFitRef.current(dataUrl, presetRef.current.id !== "custom");
      }
    },
    // bg.reset is stable enough for this reset-on-upload use.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [resetAdjustments]
  );

  const loadFile = useCallback(
    (file: File) => {
      if (!file.type.startsWith("image/")) return;
      const reader = new FileReader();
      reader.onload = () => loadDataUrl(String(reader.result || ""), file.name);
      reader.readAsDataURL(file);
    },
    [loadDataUrl]
  );

  const uploadImage = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) loadFile(file);
    e.target.value = ""; // allow re-selecting the same file
  };

  useEffect(() => {
    if (!image) return;
    let cancelled = false;
    loadImage(image)
      .then((img) => {
        if (!cancelled && img.naturalWidth > 0) {
          setNaturalSize({ width: img.naturalWidth, height: img.naturalHeight });
        }
      })
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, [image]);

  // Signature processing (debounced by the async work itself; latest wins).
  const sigRequestRef = useRef(0);
  useEffect(() => {
    if (mode !== "signature" || !image || (!sigRemoveBg && sigInk === "original")) {
      setProcessedSignature(null);
      setSigProcessing(false);
      return;
    }
    const requestId = ++sigRequestRef.current;
    setSigProcessing(true);
    processSignatureImage(image, { removeBackground: sigRemoveBg, ink: sigInk })
      .then((url) => {
        if (sigRequestRef.current === requestId) setProcessedSignature(url);
      })
      .catch(() => {
        if (sigRequestRef.current === requestId) setProcessedSignature(null);
      })
      .finally(() => {
        if (sigRequestRef.current === requestId) setSigProcessing(false);
      });
  }, [mode, image, sigRemoveBg, sigInk]);

  /** What the stage shows / export draws. */
  const effectiveImage =
    mode === "photo" ? bg.effectiveImage : processedSignature ?? image;
  const backgroundFill =
    mode === "photo" && bg.ready
      ? bg.backgroundColor
      : mode === "signature" && sigRemoveBg && processedSignature
        ? "#ffffff"
        : null;

  const applyPreset = (id: string) => {
    const preset = presetById(id);
    setPresetId(id);
    setWidth(String(preset.width));
    setHeight(String(preset.height));
    setMinKb(String(preset.minKb));
    setMaxKb(String(preset.maxKb));
    setDpi(String(preset.dpi));
    if (preset.kind !== "custom") setModeState(preset.kind);
    setZoomState(100);
    setCenter({ x: 0.5, y: 0.5 });
    setResult("");
    // Exam photo preset + photo already loaded: frame the face for it.
    if (preset.kind === "photo" && image) {
      if (faceInfo) fitFaceToPreset(faceInfo, preset);
      else void detectAndFit(image, true, preset);
    }
  };

  /** Manual Photo/Signature toggle: keep fields, switch the working mode. */
  const setMode = (next: PhotoKind) => {
    setModeState(next);
    setResult("");
    if (next === "photo" && image && !faceInfo) {
      void detectAndFit(image, preset.id !== "custom");
    }
  };

  /** Editing a field after a preset keeps the preset name but frees values. */
  const editField = (setter: (v: string) => void) => (value: string) => {
    setter(value.replace(/[^0-9.]/g, ""));
    setResult("");
  };

  /** Frame the crop around a known face at this preset's target size. */
  const fitFaceToPreset = (
    found: { box: FaceBox; imgW: number; imgH: number },
    forPreset = preset,
    useRatio = forPreset.width / forPreset.height
  ) => {
    const target = forPreset.faceTarget ?? presetById("custom").faceTarget;
    if (!target) return;
    const fit = computePresetFaceFit(found.box, found.imgW, found.imgH, useRatio, target);
    setRotation(0);
    setZoomState(fit.zoom);
    setCenter(fit.center);
    setFaceStatus(
      fit.sourceHeadMayBeCut
        ? "Face fitted, but the head may be cut in the original photo — use a photo with space above the head if possible."
        : `✓ Face fitted for ${forPreset.label} (${target.label}). Drag or zoom to adjust if needed.`
    );
  };

  /** Detect the face (badge + optional auto-fit). Photo never leaves the PC. */
  const detectAndFit = async (src: string, fit: boolean, forPreset = preset) => {
    try {
      if (fit) setFaceStatus("Detecting face…");
      const found = await detectFaceBox(src);
      if (!found) {
        setFaceInfo(null);
        setFaceStatus("Face not found — drag the crop box and zoom to set it manually.");
        return;
      }
      setFaceInfo(found);
      if (fit) fitFaceToPreset(found, forPreset);
    } catch {
      setFaceInfo(null);
      setFaceStatus("AI face centre could not run — check internet for the first model download, or set it manually.");
    }
  };
  useEffect(() => {
    detectAndFitRef.current = (src, fit) => detectAndFit(src, fit);
  });

  /** Fit face button: re-detect (fresh photo/bg) and frame for the preset. */
  const autoCentreFace = async () => {
    if (!image) return;
    if (faceInfo) {
      fitFaceToPreset(faceInfo, preset, ratio);
      return;
    }
    await detectAndFit(image, true);
  };

  // Live PSC-style badge: face centred / right size / head inside crop.
  // Signature presets never get a face badge.
  const faceCheck =
    mode === "photo" && faceInfo && preset.faceTarget
      ? assessFaceInCrop(faceInfo.box, faceInfo.imgW, faceInfo.imgH, crop, preset.faceTarget, rotation)
      : null;

  const download = async () => {
    if (!effectiveImage || downloading) return;
    setDownloading(true);
    setResult("");
    try {
      const img = await loadImage(effectiveImage);
      const rad = (rotation * Math.PI) / 180;
      const cos = Math.abs(Math.cos(rad)), sin = Math.abs(Math.sin(rad));
      let bboxW = img.naturalWidth * cos + img.naturalHeight * sin;
      let bboxH = img.naturalWidth * sin + img.naturalHeight * cos;
      const cap = Math.min(1, 2600 / Math.max(bboxW, bboxH));
      bboxW = Math.max(1, Math.round(bboxW * cap));
      bboxH = Math.max(1, Math.round(bboxH * cap));

      const stage = document.createElement("canvas");
      stage.width = bboxW;
      stage.height = bboxH;
      const sctx = stage.getContext("2d");
      if (!sctx) return;
      sctx.imageSmoothingEnabled = true;
      sctx.imageSmoothingQuality = "high";
      sctx.fillStyle = backgroundFill ?? "#ffffff";
      sctx.fillRect(0, 0, bboxW, bboxH);
      sctx.save();
      sctx.translate(bboxW / 2, bboxH / 2);
      sctx.rotate(rad);
      sctx.filter = `brightness(${100 + brightness}%) contrast(${100 + contrast}%)`;
      sctx.drawImage(
        img,
        (-img.naturalWidth * cap) / 2,
        (-img.naturalHeight * cap) / 2,
        img.naturalWidth * cap,
        img.naturalHeight * cap
      );
      sctx.restore();

      const out = document.createElement("canvas");
      out.width = outW;
      out.height = outH;
      const octx = out.getContext("2d");
      if (!octx) return;
      octx.imageSmoothingEnabled = true;
      octx.imageSmoothingQuality = "high";
      octx.fillStyle = backgroundFill ?? "#ffffff";
      octx.fillRect(0, 0, outW, outH);
      octx.drawImage(
        stage,
        crop.x * bboxW,
        crop.y * bboxH,
        crop.w * bboxW,
        crop.h * bboxH,
        0,
        0,
        outW,
        outH
      );

      const dpiValue = clamp(Math.round(parseFloat(dpi) || 300), 72, 1200);
      const encoded = await encodeJpegInRange(out, {
        minKb: Math.max(0, parseFloat(minKb) || 0),
        maxKb: Math.max(0, parseFloat(maxKb) || 0),
        dpi: dpiValue,
      });
      if (!encoded) {
        setResult("Download failed — please try again.");
        return;
      }
      const filename =
        preset.filename ??
        (preset.liveOnly
          ? `${preset.id}-legacy-${outW}x${outH}.jpg`
          : `${mode}-${outW}x${outH}.jpg`);
      downloadBlob(encoded.blob, filename);
      setResult(
        `Downloaded ${filename} at ${outW}×${outH}px, ${dpiValue} DPI, ${formatKb(encoded.sizeKb)} KB` +
          (encoded.withinRange
            ? " (within target range) ✓"
            : ` — outside the ${minKb}–${maxKb} KB range; try a larger Max KB.`) +
          (preset.liveOnly
            ? " Reminder: this portal takes the photo live in the form — this file is legacy size only."
            : "")
      );
    } catch {
      setResult("Download failed — please try again.");
    } finally {
      setDownloading(false);
    }
  };

  const reset = () => {
    setImage(null);
    setImageName("");
    resetAdjustments();
    bg.reset();
    setFaceInfo(null);
    setSigRemoveBg(false);
    setSigInk("original");
    setProcessedSignature(null);
  };

  return {
    mode,
    setMode,
    presets: PHOTO_PRESETS,
    preset,
    presetId,
    applyPreset,
    width,
    height,
    minKb,
    maxKb,
    dpi,
    setWidth: editField(setWidth),
    setHeight: editField(setHeight),
    setMinKb: editField(setMinKb),
    setMaxKb: editField(setMaxKb),
    setDpi: editField(setDpi),
    outW,
    outH,
    ratio,
    image,
    imageName,
    naturalSize,
    effectiveImage,
    backgroundFill,
    uploadImage,
    loadFile,
    rotation,
    setRotation,
    zoom,
    setZoom,
    crop,
    bboxAspect,
    moveCropTo,
    resizeCrop,
    brightness,
    setBrightness,
    contrast,
    setContrast,
    bg,
    sigRemoveBg,
    setSigRemoveBg,
    sigInk,
    setSigInk,
    sigProcessing,
    faceStatus,
    faceCheck,
    autoCentreFace,
    result,
    downloading,
    download,
    reset,
    resetAdjustments,
  };
}
