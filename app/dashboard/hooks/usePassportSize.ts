"use client";

import { useEffect, useRef, useState } from "react";
import { drawPassportSheet } from "../lib/passportCanvas";

export type PaperType = "A4" | "6x4";

export interface PassportPhotoState {
  image: string | null;
  imageName: string;
  paperType: PaperType;
  copies: number;
  borderSize: number;
  backgroundColor: string;
  brightness: number;
  contrast: number;
  saturation: number;
  hue: number;
  zoom: number;
  rotation: number;
  imagePosition: {
    x: number;
    y: number;
  };
}

export function usePassportSize() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDraggingRef = useRef(false);

  const dragStartRef = useRef({
    x: 0,
    y: 0,
  });

  const previewContainerRef = useRef<HTMLDivElement | null>(null);

  const [image, setImageState] = useState<string | null>(null);
  // Full uploaded photo before cropping: Face Centre / Perspective /
  // Crop Again work from this so shoulders are never lost to an early crop.
  const [originalImage, setOriginalImage] = useState<string | null>(null);
  const [cropImage, setCropImage] = useState<string | null>(null);

  // Background removal (same in-browser @imgly model as the Crop/Resize
  // tool; the photo never leaves this browser).
  const [removeBackground, setRemoveBackgroundState] = useState(false);
  const [processedImage, setProcessedImage] = useState<string | null>(null);
  const [processedSource, setProcessedSource] = useState<string | null>(null);
  const [isProcessingBackground, setIsProcessingBackground] =
    useState(false);
  const [backgroundProgress, setBackgroundProgress] = useState<{
    percent: number;
    label: string;
  } | null>(null);
  const [backgroundError, setBackgroundError] = useState<string | null>(null);
  const [backgroundRetryNonce, setBackgroundRetryNonce] = useState(0);
  const processedUrlRef = useRef<string | null>(null);
  const backgroundRequestRef = useRef(0);

  const clearProcessedBackground = () => {
    backgroundRequestRef.current += 1;
    if (processedUrlRef.current) {
      URL.revokeObjectURL(processedUrlRef.current);
      processedUrlRef.current = null;
    }
    setProcessedImage(null);
    setProcessedSource(null);
    setIsProcessingBackground(false);
    setBackgroundProgress(null);
    setBackgroundError(null);
  };

  // A new cropped photo invalidates any earlier background removal.
  const setImage = (next: string | null) => {
    clearProcessedBackground();
    setImageState(next);
  };

  const setRemoveBackground = (next: boolean) => {
    if (next) {
      setBackgroundError(null);
    } else {
      // Stop waiting on any in-flight removal; original shows instantly.
      backgroundRequestRef.current += 1;
      setIsProcessingBackground(false);
      setBackgroundProgress(null);
    }
    setRemoveBackgroundState(next);
  };

  const retryBackgroundRemoval = () => {
    setBackgroundError(null);
    setBackgroundRetryNonce((n) => n + 1);
  };

  // Revoke the transparent PNG object URL when the tool unmounts.
  useEffect(
    () => () => {
      if (processedUrlRef.current) {
        URL.revokeObjectURL(processedUrlRef.current);
        processedUrlRef.current = null;
      }
    },
    []
  );

  useEffect(() => {
    if (!image || !removeBackground) return;
    // Reuse the cached result for this exact cropped photo.
    if (processedImage && processedSource === image) return;

    const requestId = ++backgroundRequestRef.current;
    let cancelled = false;

    const process = async () => {
      setIsProcessingBackground(true);
      setBackgroundError(null);
      setBackgroundProgress(null);

      try {
        const { removeBackground: removeBg } = await import(
          "@imgly/background-removal"
        );

        // Downscale before the model: full-size phone photos can fail
        // or run out of memory silently (same fix as Photo Studio).
        const sourceImg = new Image();
        sourceImg.src = image;
        await sourceImg.decode();
        const scale = Math.min(1, 1280 / Math.max(sourceImg.naturalWidth, sourceImg.naturalHeight));
        const srcCanvas = document.createElement("canvas");
        srcCanvas.width = Math.max(1, Math.round(sourceImg.naturalWidth * scale));
        srcCanvas.height = Math.max(1, Math.round(sourceImg.naturalHeight * scale));
        srcCanvas.getContext("2d")?.drawImage(sourceImg, 0, 0, srcCanvas.width, srcCanvas.height);
        const sourceBlob = await new Promise<Blob | null>((resolve) => srcCanvas.toBlob(resolve, "image/png"));
        if (!sourceBlob) throw new Error("Could not read photo.");

        const resultBlob = await removeBg(sourceBlob, {
          output: { format: "image/png" },
          progress: (key, current, total) => {
            if (cancelled || backgroundRequestRef.current !== requestId) {
              return;
            }
            if (total > 0) {
              setBackgroundProgress({
                percent: Math.min(100, Math.round((current / total) * 100)),
                label: key,
              });
            }
          },
        });

        if (cancelled || backgroundRequestRef.current !== requestId) return;

        const url = URL.createObjectURL(resultBlob);
        if (processedUrlRef.current) {
          URL.revokeObjectURL(processedUrlRef.current);
        }
        processedUrlRef.current = url;
        setProcessedImage(url);
        setProcessedSource(image);
      } catch (error) {
        if (cancelled || backgroundRequestRef.current !== requestId) return;
        console.error("Passport background removal failed:", error);
        setBackgroundError(
          "Background removal failed. Check the internet connection (the AI model downloads once) and try again. Your original photo is unchanged."
        );
      } finally {
        if (!cancelled && backgroundRequestRef.current === requestId) {
          setIsProcessingBackground(false);
          setBackgroundProgress(null);
        }
      }
    };

    process();

    return () => {
      cancelled = true;
    };
    // processedImage/processedSource are cache reads, not triggers.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [image, removeBackground, backgroundRetryNonce]);

  // What preview + download draw: transparent person when removal is ON
  // and ready, otherwise the original photo (never blank while working).
  const effectiveImage =
    removeBackground && processedImage && processedSource === image
      ? processedImage
      : image;

  const backgroundReady = Boolean(
    removeBackground && processedImage && processedSource === image
  );
  const [imageName, setImageName] = useState("");
  const [paperType, setPaperType] = useState<PaperType>("A4");
  const [copies, setCopies] = useState(8);
  const [borderSize, setBorderSize] = useState(5);
  const [backgroundColor, setBackgroundColor] = useState("#ffffff");
  const [brightness, setBrightness] = useState(100);
  const [contrast, setContrast] = useState(100);
  const [saturation, setSaturation] = useState(100);
  const [hue, setHue] = useState(0);
  const [zoom, setZoom] = useState(1);   const [rotation, setRotation] = useState(0);
  const [imagePosition, setImagePosition] = useState({
    x: 0,
    y: 0,
  });

  const [cropOpen, setCropOpen] = useState(false);
  const [croppedImage, setCroppedImage] = useState<string | null>(null);

  const resetAll = () => {
    setRemoveBackgroundState(false);
    setOriginalImage(null);
    setImage(null);
    setImageName("");
    setPaperType("A4");
    setCopies(8);
    setBorderSize(5);
    setBackgroundColor("#ffffff");
    setBrightness(100);
    setContrast(100);
    setSaturation(100);
    setHue(0);
    setZoom(1);     setRotation(0);
    setImagePosition({ x: 0, y: 0 });

    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const handleSelectImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setImageName(file.name);
    const reader = new FileReader();

    reader.onload = () => {
      const img = reader.result as string;
      setZoom(1);
      setOriginalImage(img);
      setCropImage(img);
      setCropOpen(true);
    };

    reader.readAsDataURL(file);
  };

  const openFilePicker = () => {
    fileInputRef.current?.click();
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    const file = e.dataTransfer.files?.[0];
    if (!file) return;

    setImageName(file.name);
    const reader = new FileReader();

    reader.onload = () => {
      const img = reader.result as string;
      setZoom(1);
      setOriginalImage(img);
      setCropImage(img);
      setCropOpen(true);
    };

    reader.readAsDataURL(file);
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    isDraggingRef.current = true;
    dragStartRef.current = {
      x: e.clientX - imagePosition.x,
      y: e.clientY - imagePosition.y,
    };
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!isDraggingRef.current) return;
    setImagePosition({
      x: e.clientX - dragStartRef.current.x,
      y: e.clientY - dragStartRef.current.y,
    });
  };

  const handleMouseUp = () => {
    isDraggingRef.current = false;
  };

  const handleMouseLeave = () => {
    isDraggingRef.current = false;
  };

  useEffect(() => {
    if (!effectiveImage) {
      if (previewCanvasRef.current) {
        const canvas = previewCanvasRef.current;
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.clearRect(0, 0, canvas.width, canvas.height);
        }
        canvas.width = 0;
        canvas.height = 0;
      }
      return;
    }

    const previewCanvas = previewCanvasRef.current;
    if (!previewCanvas) return;

    const img = new Image();
    img.src = effectiveImage;

    img.onload = () => {
      const sheet = drawPassportSheet({
        image: img,
        paperType,
        copies,
        borderSize,
        backgroundColor,
        brightness,
        contrast,
        saturation,
        hue,
        zoom,
        rotation,
        imagePosition,
      });

      if (!sheet) return;

      previewCanvas.width = sheet.width;
      previewCanvas.height = sheet.height;

      previewCanvas.style.width = "100%";
      previewCanvas.style.height = "100%";
      previewCanvas.style.objectFit = "contain";

      const ctx = previewCanvas.getContext("2d");
      if (!ctx) return;

      ctx.clearRect(0, 0, previewCanvas.width, previewCanvas.height);
      ctx.drawImage(sheet, 0, 0, previewCanvas.width, previewCanvas.height);
    };
  }, [
    effectiveImage,
    paperType,
    copies,
    borderSize,
    backgroundColor,
    brightness,
    contrast,
    saturation,
    hue,
    zoom,
    rotation,
    imagePosition,
  ]);

  return {
    previewContainerRef,
    handleMouseDown,
    handleMouseMove,
    handleMouseUp,
    handleMouseLeave,
    fileInputRef,
    canvasRef,
    previewCanvasRef,
    image,
    imageName,
    paperType,
    copies,
    borderSize,
    backgroundColor,
    brightness,
    contrast,
    saturation,
    hue,
    zoom,
    rotation,
    imagePosition,
    setPaperType,
    setCopies,
    setBorderSize,
    setBackgroundColor,
    setBrightness,
    setContrast,
    setSaturation,
    setHue,
    setZoom,
    setRotation,
    setImagePosition,
    handleSelectImage,
    openFilePicker,
    handleDrop,
    handleDragOver,
    cropOpen,
    setCropOpen,
    croppedImage,
    setCroppedImage,
    cropImage,
    setCropImage,
    setImage,
    resetAll,
    removeBackground,
    setRemoveBackground,
    processedImage: backgroundReady ? processedImage : null,
    originalImage,
    setOriginalImage,
    effectiveImage,
    backgroundReady,
    isProcessingBackground,
    backgroundProgress,
    backgroundError,
    retryBackgroundRemoval,
  };
}