"use client";

import { ChangeEvent, useEffect, useRef, useState } from "react";
import { screenFitZoom } from "@/lib/screen-fit";
import {
  downloadBlob,
  encodeJpegInRange,
  formatKb,
  loadImage,
  processSignatureImage,
  type InkMode,
} from "@/lib/photo-presets";

type Position = { x: number; y: number };

/** Preview card (px) — download is 150x100, exactly half. */
export const PSC_SIGN_PREVIEW = { width: 300, height: 200 };
/** maxKb 28.9: same under-29 KB rule as the PSC photo. */
export const PSC_SIGN_OUTPUT = { width: 150, height: 100, maxKb: 28.9 };

/**
 * PSC Signature (reference: akshayaapp psc_sign, improved with signature
 * background removal + blue-ink-to-black). Upload only, in-browser.
 */
export function useSignature() {
  const [image, setImage] = useState<string | null>(null);
  const [fileName, setFileName] = useState("");
  const [zoom, setZoom] = useState(100);
  const [rotation, setRotation] = useState(0);
  const [position, setPosition] = useState<Position>({ x: 0, y: 0 });
  const [removeBg, setRemoveBg] = useState(false);
  const [ink, setInk] = useState<InkMode>("original");
  const [processed, setProcessed] = useState<string | null>(null);
  const [processing, setProcessing] = useState(false);
  const [result, setResult] = useState("");
  const [downloading, setDownloading] = useState(false);

  const dragging = useRef(false);
  const dragStart = useRef<Position>({ x: 0, y: 0 });
  const dragOrigin = useRef<Position>({ x: 0, y: 0 });

  useEffect(() => {
    if (!image || (!removeBg && ink === "original")) {
      setProcessed(null);
      setProcessing(false);
      return;
    }
    let cancelled = false;
    setProcessing(true);
    processSignatureImage(image, { removeBackground: removeBg, ink })
      .then((url) => { if (!cancelled) setProcessed(url); })
      .catch(() => { if (!cancelled) setProcessed(null); })
      .finally(() => { if (!cancelled) setProcessing(false); });
    return () => { cancelled = true; };
  }, [image, removeBg, ink]);

  const effectiveImage = processed ?? image;

  const resetPosition = () => {
    setZoom(100);
    setRotation(0);
    setPosition({ x: 0, y: 0 });
  };

  const loadFile = (file: File) => {
    if (!file.type.startsWith("image/")) return;
    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || "");
      if (!result.startsWith("data:image/")) return;
      setImage(result);
      setProcessed(null);
      setResult("");
      resetPosition();
    };
    reader.readAsDataURL(file);
  };

  const upload = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file) loadFile(file);
  };

  // position is in preview layout px; mouse deltas are physical px,
  // scaled by the screen-fit zoom — divide so drag tracks the cursor.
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

  const reset = () => {
    setImage(null);
    setFileName("");
    setRemoveBg(false);
    setInk("original");
    setProcessed(null);
    setResult("");
    resetPosition();
  };

  const download = async () => {
    if (!effectiveImage || downloading) return;
    setDownloading(true);
    setResult("");
    try {
      const img = await loadImage(effectiveImage);
      const { width, height, maxKb } = PSC_SIGN_OUTPUT;
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, width, height);
      const positionScale = width / PSC_SIGN_PREVIEW.width;
      const scale = (width / img.naturalWidth) * (zoom / 100);
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, width, height);
      ctx.clip();
      ctx.translate(width / 2, height / 2);
      ctx.translate(position.x * positionScale, position.y * positionScale);
      ctx.scale(scale, scale);
      ctx.rotate((rotation * Math.PI) / 180);
      ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
      ctx.restore();

      const encoded = await encodeJpegInRange(canvas, { minKb: 0, maxKb, dpi: 300 });
      if (!encoded) {
        setResult("Download failed — please try again.");
        return;
      }
      downloadBlob(encoded.blob, "psc-signature.jpg");
      setResult(
        `Downloaded psc-signature.jpg — 150×100px, ${formatKb(encoded.sizeKb)} KB` +
          (encoded.withinRange ? " (under 29 KB) ✓" : " — above 29 KB, please retry.")
      );
    } catch {
      setResult("Download failed — please try again.");
    } finally {
      setDownloading(false);
    }
  };

  return {
    image,
    effectiveImage,
    fileName,
    upload,
    loadFile,
    zoom,
    setZoom,
    rotation,
    setRotation,
    position,
    startDrag,
    moveDrag,
    stopDrag,
    removeBg,
    setRemoveBg,
    ink,
    setInk,
    processing,
    reset,
    resetPosition,
    download,
    downloading,
    result,
  };
}
