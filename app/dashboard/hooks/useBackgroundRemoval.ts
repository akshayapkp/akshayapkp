"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Shared AI background removal (same proven in-browser @imgly model as the
 * Passport Size tool). The photo never leaves this browser; the model
 * downloads once and is cached. Progress, error and retry are surfaced —
 * failures are never swallowed silently.
 *
 * Fixes vs the old Crop & Resize wiring: source is downscaled before the
 * model (full-size phone photos could fail/OOM silently), errors show with
 * a Retry button, progress is reported, toggling off restores the original
 * instantly, and a cached result is reused for the same photo.
 */

const MAX_SOURCE_PX = 1280;

async function sourceToBlob(src: string): Promise<Blob> {
  const img = new Image();
  img.src = src;
  await img.decode();
  const scale = Math.min(
    1,
    MAX_SOURCE_PX / Math.max(img.naturalWidth, img.naturalHeight)
  );
  if (scale === 1 && src.startsWith("blob:")) {
    const res = await fetch(src);
    if (!res.ok) throw new Error("Could not read photo.");
    return res.blob();
  }
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Could not read photo.");
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/png")
  );
  if (!blob) throw new Error("Could not read photo.");
  return blob;
}

export function useBackgroundRemoval(source: string | null) {
  const [enabled, setEnabledState] = useState(false);
  const [backgroundColor, setBackgroundColor] = useState("#ffffff");
  const [processedImage, setProcessedImage] = useState<string | null>(null);
  const [processedSource, setProcessedSource] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);
  const urlRef = useRef<string | null>(null);
  const requestRef = useRef(0);

  const setEnabled = (next: boolean) => {
    if (next) {
      setError(null);
    } else {
      requestRef.current += 1;
      setIsProcessing(false);
      setProgress(null);
    }
    setEnabledState(next);
  };

  const retry = () => {
    setError(null);
    setRetryNonce((n) => n + 1);
  };

  const reset = () => {
    requestRef.current += 1;
    setEnabledState(false);
    setBackgroundColor("#ffffff");
    setIsProcessing(false);
    setProgress(null);
    setError(null);
  };

  useEffect(
    () => () => {
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    },
    []
  );

  useEffect(() => {
    if (!source || !enabled) return;
    if (processedImage && processedSource === source) return;

    const requestId = ++requestRef.current;
    let cancelled = false;

    const process = async () => {
      setIsProcessing(true);
      setError(null);
      setProgress(null);
      try {
        const { removeBackground: removeBg } = await import(
          "@imgly/background-removal"
        );
        const sourceBlob = await sourceToBlob(source);
        const resultBlob = await removeBg(sourceBlob, {
          output: { format: "image/png" },
          progress: (_key, current, total) => {
            if (cancelled || requestRef.current !== requestId) return;
            if (total > 0) {
              setProgress(Math.min(100, Math.round((current / total) * 100)));
            }
          },
        });
        if (cancelled || requestRef.current !== requestId) return;
        const url = URL.createObjectURL(resultBlob);
        if (urlRef.current) URL.revokeObjectURL(urlRef.current);
        urlRef.current = url;
        setProcessedImage(url);
        setProcessedSource(source);
      } catch (err) {
        if (cancelled || requestRef.current !== requestId) return;
        console.error("Background removal failed:", err);
        setError(
          "Background removal failed. Check the internet connection (the AI model downloads once) and try again. Your original photo is unchanged."
        );
      } finally {
        if (!cancelled && requestRef.current === requestId) {
          setIsProcessing(false);
          setProgress(null);
        }
      }
    };

    process();
    return () => {
      cancelled = true;
    };
    // processedImage/processedSource are cache reads, not triggers.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source, enabled, retryNonce]);

  const ready = Boolean(enabled && processedImage && processedSource === source);
  /** What preview/download should draw: transparent person when ready, else original. */
  const effectiveImage = ready ? processedImage : source;

  return {
    enabled,
    setEnabled,
    backgroundColor,
    setBackgroundColor,
    processedImage: ready ? processedImage : null,
    effectiveImage,
    ready,
    isProcessing,
    progress,
    error,
    retry,
    reset,
  };
}
