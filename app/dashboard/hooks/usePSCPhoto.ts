"use client";

import { ChangeEvent, useEffect, useRef, useState } from "react";
import { detectFaceBox, type FaceBox } from "../lib/faceCentre";
import { useBackgroundRemoval } from "./useBackgroundRemoval";
import { screenFitZoom } from "@/lib/screen-fit";
import {
  NO_LIGHTING,
  applyLightingToCanvas,
  downloadBlob,
  encodeJpegInRange,
  formatKb,
  lightingIsNeutral,
  litImageDataUrl,
  loadImage,
  type Lighting,
} from "@/lib/photo-presets";

type Position = { x: number; y: number };

/** Preview card geometry (px) — download is 150x200, same proportions. */
export const PSC_PREVIEW = { width: 225, height: 300, photoHeight: 247, nameHeight: 27, dateHeight: 26 };
/** maxKb 28.9: PSC limit is 29 KB — export must land in the 28.x range, never 29+. */
export const PSC_OUTPUT = { width: 150, height: 200, photoHeight: 165, maxKb: 28.9 };

let measureCtx: CanvasRenderingContext2D | null = null;
/** Largest font size (<= baseSize) at which `text` fits `maxWidth`. Never overflows. */
export function fitFontSize(text: string, maxWidth: number, baseSize: number, bold: boolean, minSize = 6): number {
  const value = (text || "").trim();
  if (!value || typeof document === "undefined") return baseSize;
  if (!measureCtx) measureCtx = document.createElement("canvas").getContext("2d");
  if (!measureCtx) return baseSize;
  let size = baseSize;
  while (size > minSize) {
    measureCtx.font = `${bold ? "bold " : ""}${size}px Arial`;
    if (measureCtx.measureText(value).width <= maxWidth) return size;
    size -= 0.5;
  }
  return minSize;
}

/**
 * PSC face-fit framing (Irfan preview 2026-12-31: old fit — face height
 * 52% of photo area, centre at 40% — cut the top of the head/hijab off,
 * because hair/head covering extends well above the detected face box).
 *
 * New fit is headroom-aware: the estimated head top (face-box top minus
 * 40% of face height, covering hair/hijab above the forehead) is anchored
 * at a 4% margin below the top edge, and the face height target is 46%
 * of the photo area. That puts the face centre at ~45.4% and the chin at
 * ~68.4% of the photo area — face still well inside the Thulasi size /
 * centre specification, full head visible.
 */
export const PSC_FACE_FIT = {
  faceHeightRatio: 0.46,
  headAboveFaceRatio: 0.4,
  headTopMarginRatio: 0.04,
  /** Derived: margin + faceHeight * (headAbove + 0.5). */
  centreYRatio: 0.454,
  minFaceHeightRatio: 0.38,
  maxFaceHeightRatio: 0.55,
} as const;

/** Zoom/position so the face is centred AND the full head (hair/hijab
 *  above the detected face box) stays inside the frame with margin. */
export function computeFaceFit(face: FaceBox, imgW: number, imgH: number) {
  const { width: W, photoHeight: PH } = PSC_PREVIEW;
  const dispH = (W * imgH) / imgW;
  const targetFaceH = PH * PSC_FACE_FIT.faceHeightRatio;
  // Never zoom out so far that the photo stops covering the frame.
  const coverZoom = Math.max(100, (PH / dispH) * 100);
  const zoom = Math.min(
    400,
    Math.max(coverZoom, (targetFaceH / ((face.height * W) / imgW)) * 100)
  );
  const s = zoom / 100;
  const cx = W / 2, cy = PH / 2;
  const px = (face.x + face.width / 2) * (W / imgW);
  // Anchor = estimated head top in display coordinates. If the estimate
  // falls above the source image itself, the original photo may already
  // cut the head — anchor on the source top edge instead (show all of
  // the source, zoomed to target) and flag it for the status message.
  const estHeadTopSrcY = face.y - PSC_FACE_FIT.headAboveFaceRatio * face.height;
  const sourceHeadMayBeCut = estHeadTopSrcY < -0.2 * face.height;
  const anchorSrcY = Math.max(0, estHeadTopSrcY);
  const anchorY = anchorSrcY * (W / imgW) + (cy - dispH / 2);
  const desiredAnchorY = PH * PSC_FACE_FIT.headTopMarginRatio;
  return {
    zoom: Math.round(zoom),
    position: {
      x: Math.round(-s * (px - cx)),
      y: Math.round(desiredAnchorY - cy - s * (anchorY - cy)),
    },
    sourceHeadMayBeCut,
  };
}

/** Auto-format typed digits as dd-mm-yyyy. */
export function formatPscDate(value: string): string {
  const digits = value.replace(/\D/g, "").slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}-${digits.slice(2)}`;
  return `${digits.slice(0, 2)}-${digits.slice(2, 4)}-${digits.slice(4)}`;
}

export function usePSCPhoto() {
  const [photo, setPhoto] = useState<string | null>(null);
  const [fileName, setFileName] = useState("");
  const [applicantName, setApplicantName] = useState("");
  const [photoDate, setPhotoDate] = useState("");
  const [nameFontSize, setNameFontSize] = useState(14);
  const [dateFontSize, setDateFontSize] = useState(12);
  const [zoom, setZoom] = useState(100);
  const [rotation, setRotation] = useState(0);
  const [position, setPosition] = useState<Position>({ x: 0, y: 0 });
  const [lighting, setLighting] = useState<Lighting>(NO_LIGHTING);
  const [faceStatus, setFaceStatus] = useState("");
  const [faceInfo, setFaceInfo] = useState<{ box: FaceBox; imgW: number; imgH: number } | null>(null);
  const [result, setResult] = useState("");
  const [downloading, setDownloading] = useState(false);
  const bg = useBackgroundRemoval(photo);

  // Auto-fit: slider is the maximum; long names shrink to stay inside the box.
  const fittedNameFontSize = fitFontSize((applicantName || "NAME").toUpperCase(), PSC_PREVIEW.width - 12, nameFontSize, true);
  const fittedDateFontSize = fitFontSize(photoDate || "DD-MM-YYYY", PSC_PREVIEW.width - 12, dateFontSize, true);

  // Lighting-adjusted preview (same pixel curve as the download).
  const [litPhoto, setLitPhoto] = useState<string | null>(null);
  useEffect(() => {
    const source = bg.effectiveImage;
    if (!source || lightingIsNeutral(lighting)) {
      setLitPhoto(null);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      litImageDataUrl(source, lighting)
        .then((url) => { if (!cancelled) setLitPhoto(url); })
        .catch(() => { if (!cancelled) setLitPhoto(null); });
    }, 120);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [bg.effectiveImage, lighting]);

  const previewImage = litPhoto ?? bg.effectiveImage;

  // Live face-centre check (Thulasi-style guidance): where is the detected
  // face right now vs the PSC target (card centre x, centre ~45.4% of
  // photo height, face height ~46% of photo area, estimated head top —
  // hair/hijab above the face box — inside the frame with margin)?
  // Updates as staff drag/zoom. A cut head is never shown green.
  const faceCentre = (() => {
    if (!faceInfo) return null;
    const { width: W, photoHeight: PH } = PSC_PREVIEW;
    const { box, imgW, imgH } = faceInfo;
    const dispH = (W * imgH) / imgW;
    const s = zoom / 100;
    const px = (box.x + box.width / 2) * (W / imgW);
    const py = (box.y + box.height / 2) * (W / imgW) + (PH / 2 - dispH / 2);
    const shownX = W / 2 + s * (px - W / 2) + position.x;
    const shownY = PH / 2 + s * (py - PH / 2) + position.y;
    const faceH = box.height * (W / imgW) * s;
    const dx = shownX - W / 2;
    const dy = shownY - PH * PSC_FACE_FIT.centreYRatio;
    const centred = Math.abs(dx) <= W * 0.06 && Math.abs(dy) <= PH * 0.06;
    const sizeOk =
      faceH >= PH * PSC_FACE_FIT.minFaceHeightRatio &&
      faceH <= PH * PSC_FACE_FIT.maxFaceHeightRatio;
    // Estimated head top (hair/hijab) and chin in shown coordinates.
    const headTopY = shownY - faceH / 2 - PSC_FACE_FIT.headAboveFaceRatio * faceH;
    const chinY = shownY + faceH / 2;
    const sourceHeadMayBeCut =
      box.y - PSC_FACE_FIT.headAboveFaceRatio * box.height < -0.2 * box.height;
    const headOk = headTopY >= PH * 0.015 && chinY <= PH * 0.92 && !sourceHeadMayBeCut;
    const hint =
      headTopY < PH * 0.015
        ? "Head is cut — zoom out or move photo down"
        : sourceHeadMayBeCut
          ? "Head may be cut in original photo — use a photo with space above the head"
          : !centred
            ? `Face not centred — move photo ${dx > 0 ? "left" : "right"}${Math.abs(dy) > PH * 0.06 ? ` and ${dy > 0 ? "up" : "down"}` : ""}, or tap Fit face`
            : !sizeOk
              ? faceH < PH * PSC_FACE_FIT.minFaceHeightRatio
                ? "Face centred — zoom in a little (face is small)"
                : "Face centred — zoom out a little (face is big)"
              : "✓ Face is centred";
    return { centred, sizeOk, headOk, headTopY, ok: centred && sizeOk && headOk, hint };
  })();

  /** In-browser AI face centring. Photo never leaves the computer. */
  const autoCentreFace = async (src?: string) => {
    const source = src ?? photo;
    if (!source) return;
    try {
      setFaceStatus("Detecting face…");
      const found = await detectFaceBox(source);
      if (!found) { setFaceInfo(null); setFaceStatus("Face not found — use the guide oval and drag/zoom to set it manually."); return; }
      setFaceInfo(found);
      const fit = computeFaceFit(found.box, found.imgW, found.imgH);
      setRotation(0);
      setZoom(fit.zoom); setPosition(fit.position);
      setFaceStatus(
        fit.sourceHeadMayBeCut
          ? "Face fitted, but the head may be cut in the original photo — use a photo with space above the head if possible."
          : "✓ Face centred with AI, full head inside the frame. Drag or zoom to adjust if needed."
      );
    } catch { setFaceStatus("AI face centre could not run — check internet for the first model download, or set it manually with the guide."); }
  };

  const dragging = useRef(false);
  const dragStart = useRef<Position>({ x: 0, y: 0 });
  const dragOrigin = useRef<Position>({ x: 0, y: 0 });

  const resetPosition = () => {
    setZoom(100);
    setRotation(0);
    setPosition({ x: 0, y: 0 });
  };

  const reset = () => {
    setPhoto(null);
    setFileName("");
    setApplicantName("");
    setPhotoDate("");
    setNameFontSize(14);
    setDateFontSize(12);
    setLighting(NO_LIGHTING);
    setFaceStatus("");
    setFaceInfo(null);
    setResult("");
    resetPosition();
    bg.reset();
  };

  const loadFile = (file: File) => {
    if (!file.type.startsWith("image/")) return;
    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || "");
      if (!result.startsWith("data:image/")) return;
      setPhoto(result);
      resetPosition();
      setResult("");
      void autoCentreFace(result);
    };
    reader.readAsDataURL(file);
  };

  const uploadPhoto = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file) loadFile(file);
  };

  // position is in layout px; mouse deltas are physical px, scaled down
  // by the screen-fit zoom — divide so drag tracks the cursor exactly.
  const startDrag = (x: number, y: number) => {
    dragging.current = true;
    dragStart.current = { x, y };
    dragOrigin.current = { ...position };
  };

  const moveDrag = (x: number, y: number) => {
    if (!dragging.current) return;
    const fit = screenFitZoom() || 1;
    setPosition({
      x: dragOrigin.current.x + (x - dragStart.current.x) / fit,
      y: dragOrigin.current.y + (y - dragStart.current.y) / fit,
    });
  };

  const stopDrag = () => {
    dragging.current = false;
  };

  const download = async () => {
    if (!photo || downloading) return;
    setDownloading(true);
    setResult("");
    try {
      const image = await loadImage(bg.effectiveImage ?? photo);
      const { width, height, photoHeight, maxKb } = PSC_OUTPUT;
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext("2d");
      if (!context) return;

      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, width, height);
      if (bg.ready) {
        context.fillStyle = bg.backgroundColor;
        context.fillRect(0, 0, width, photoHeight);
      }

      // Photo layer on its own canvas so Lighting touches only the photo,
      // never the white name/date board.
      const layer = document.createElement("canvas");
      layer.width = width;
      layer.height = photoHeight;
      const lctx = layer.getContext("2d");
      if (!lctx) return;
      const positionScale = width / PSC_PREVIEW.width;
      const scale = (width / image.naturalWidth) * (zoom / 100);
      lctx.save();
      lctx.translate(width / 2, photoHeight / 2);
      lctx.translate(position.x * positionScale, position.y * positionScale);
      lctx.scale(scale, scale);
      lctx.rotate((rotation * Math.PI) / 180);
      lctx.drawImage(image, -image.naturalWidth / 2, -image.naturalHeight / 2);
      lctx.restore();
      applyLightingToCanvas(layer, lighting);
      context.drawImage(layer, 0, 0);

      // Borderless export (Irfan 2026-12-31): no frame/border around the card.

      context.textAlign = "center";
      context.textBaseline = "middle";
      context.fillStyle = "#000000";
      const nameText = (applicantName || "NAME").trim().toUpperCase();
      context.font = `bold ${fitFontSize(nameText, width - 10, nameFontSize * positionScale, true, 4)}px Arial`;
      context.fillText(nameText, width / 2, photoHeight + 9, width - 10);

      const dateText = photoDate || "DD-MM-YYYY";
      context.font = `bold ${fitFontSize(dateText, width - 10, dateFontSize * positionScale, true, 4)}px Arial`;
      context.fillText(dateText, width / 2, photoHeight + 25, width - 10);

      const encoded = await encodeJpegInRange(canvas, { minKb: 0, maxKb, dpi: 300 });
      if (!encoded) {
        setResult("Download failed — please try again.");
        return;
      }
      const slug =
        applicantName.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") ||
        "photo";
      downloadBlob(encoded.blob, `psc-photo-${slug}.jpg`);
      setResult(
        `Downloaded psc-photo-${slug}.jpg — 150×200px, ${formatKb(encoded.sizeKb)} KB` +
          (encoded.withinRange ? " (under 29 KB) ✓" : " — above 29 KB, please retry.")
      );
    } catch {
      setResult("Download failed — please try again.");
    } finally {
      setDownloading(false);
    }
  };

  return {
    photo,
    fileName,
    previewImage,
    applicantName,
    setApplicantName,
    photoDate,
    setPhotoDate: (value: string) => setPhotoDate(formatPscDate(value)),
    nameFontSize,
    setNameFontSize,
    dateFontSize,
    setDateFontSize,
    zoom,
    setZoom,
    rotation,
    setRotation,
    lighting,
    setLighting,
    fittedNameFontSize,
    fittedDateFontSize,
    faceStatus,
    faceCentre,
    autoCentreFace,
    position,
    uploadPhoto,
    loadFile,
    startDrag,
    moveDrag,
    stopDrag,
    reset,
    resetPosition,
    download,
    downloading,
    result,
    bg,
  };
}
