"use client";

import { ChangeEvent, useRef, useState } from "react";

type Position = { x: number; y: number };

/** Preview card geometry (px) — download is 150x200, same proportions. */
export const PSC_PREVIEW = { width: 225, height: 300, photoHeight: 247, nameHeight: 27, dateHeight: 26 };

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

type FaceBox = { x: number; y: number; width: number; height: number };
/** Zoom/position so the face is centred (PSC framing: face centre x = card centre,
 *  face centre y = 40% of photo area, face height = 52% of photo area). */
export function computeFaceFit(face: FaceBox, imgW: number, imgH: number) {
  const { width: W, photoHeight: PH } = PSC_PREVIEW;
  const dispH = (W * imgH) / imgW;
  const targetFaceH = PH * 0.52;
  const zoom = Math.min(400, Math.max(40, (targetFaceH / ((face.height * W) / imgW)) * 100));
  const s = zoom / 100;
  const cx = W / 2, cy = PH / 2;
  const px = (face.x + face.width / 2) * (W / imgW);
  const py = (face.y + face.height / 2) * (W / imgW) + (cy - dispH / 2);
  return { zoom: Math.round(zoom), position: { x: Math.round(cx - cx - s * (px - cx)), y: Math.round(PH * 0.4 - cy - s * (py - cy)) } };
}

type FaceDetectorLike = { detect: (source: CanvasImageSource) => Promise<Array<{ boundingBox: FaceBox }>> };

/* MediaPipe fallback (in-browser; only the library/model download, photo stays local). */
let mediaPipeDetector: Promise<{ detect: (img: HTMLImageElement) => { detections: Array<{ boundingBox?: { originX: number; originY: number; width: number; height: number } }> } }> | null = null;
function loadMediaPipe() {
  if (!mediaPipeDetector) {
    mediaPipeDetector = (async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const vision: any = await import(/* webpackIgnore: true */ "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs" as string);
      const fileset = await vision.FilesetResolver.forVisionTasks("https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm");
      return vision.FaceDetector.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: "https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite" },
        runningMode: "IMAGE",
      });
    })();
  }
  return mediaPipeDetector;
}

export function usePSCPhoto() {
  const [photo, setPhoto] = useState<string | null>(null);
  const [fileName, setFileName] = useState("");
  const [applicantName, setApplicantName] = useState("");
  const [photoDate, setPhotoDate] = useState("");
  const [nameFontSize, setNameFontSize] = useState(14);
  const [dateFontSize, setDateFontSize] = useState(12);
  const [zoom, setZoom] = useState(120);
  const [position, setPosition] = useState<Position>({ x: 0, y: 0 });
  const [faceStatus, setFaceStatus] = useState("");

  // Auto-fit: slider is the maximum; long names shrink to stay inside the box.
  const fittedNameFontSize = fitFontSize((applicantName || "NAME").toUpperCase(), PSC_PREVIEW.width - 12, nameFontSize, true);
  const fittedDateFontSize = fitFontSize(photoDate || "DD-MM-YYYY", PSC_PREVIEW.width - 12, dateFontSize, false);

  /** In-browser AI face centring (native FaceDetector). Photo never leaves the computer. */
  const autoCentreFace = async (src?: string) => {
    const source = src ?? photo;
    if (!source) return;
    try {
      setFaceStatus("മുഖം കണ്ടെത്തുന്നു…");
      const img = new Image(); img.src = source;
      await img.decode();
      let box: FaceBox | null = null;
      const Detector = (globalThis as unknown as { FaceDetector?: new (o?: object) => FaceDetectorLike }).FaceDetector;
      if (Detector) {
        const faces = await new Detector({ fastMode: false, maxDetectedFaces: 1 }).detect(img);
        if (faces.length) box = faces[0].boundingBox;
      }
      if (!box) {
        const detector = await Promise.race([
          loadMediaPipe(),
          new Promise<never>((_, reject) => setTimeout(() => reject(new Error("timeout")), 12000)),
        ]);
        const found = detector.detect(img).detections[0]?.boundingBox;
        if (found) box = { x: found.originX, y: found.originY, width: found.width, height: found.height };
      }
      if (!box) { setFaceStatus("മുഖം കണ്ടെത്താനായില്ല — guide നോക്കി drag/zoom ചെയ്ത് set ചെയ്യൂ."); return; }
      const fit = computeFaceFit(box, img.naturalWidth, img.naturalHeight);
      setZoom(fit.zoom); setPosition(fit.position);
      setFaceStatus("✓ മുഖം നടുക്ക് set ചെയ്തു (AI). വേണമെങ്കിൽ drag/zoom ചെയ്ത് മാറ്റാം.");
    } catch { setFaceStatus("AI face-centre നടന്നില്ല — guide നോക്കി manual ആയി set ചെയ്യൂ."); }
  };

  const dragging = useRef(false);
  const dragStart = useRef<Position>({ x: 0, y: 0 });

  const reset = () => {
    setPhoto(null);
    setFileName("");
    setApplicantName("");
    setPhotoDate("");
    setNameFontSize(14);
    setDateFontSize(12);
    setZoom(120);
    setPosition({ x: 0, y: 0 });
    setFaceStatus("");
  };

  const setPhotoFromPerspective = (image: string, name = fileName) => {
    setPhoto(image);
    setFileName(name);
    setZoom(120);
    setPosition({ x: 0, y: 0 });
    void autoCentreFace(image);
  };

  const uploadPhoto = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setFileName(file.name);

    const reader = new FileReader();

    reader.onload = () => {
      const result = reader.result as string;
      setPhoto(result);
      setZoom(120);
      setPosition({ x: 0, y: 0 });
      void autoCentreFace(result);
    };

    reader.readAsDataURL(file);
  };

  const startDrag = (x: number, y: number) => {
    dragging.current = true;
    dragStart.current = {
      x: x - position.x,
      y: y - position.y,
    };
  };

  const moveDrag = (x: number, y: number) => {
    if (!dragging.current) return;

    setPosition({
      x: x - dragStart.current.x,
      y: y - dragStart.current.y,
    });
  };

  const stopDrag = () => {
    dragging.current = false;
  };

  const download = () => {
    if (!photo) return;

    const image = new Image();
    image.src = photo;

    image.onload = () => {
      const canvas = document.createElement("canvas");
      const context = canvas.getContext("2d");

      if (!context) return;

      const width = 150;
      const height = 200;

      const photoHeight = 165;

      canvas.width = width;
      canvas.height = height;

      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, width, height);

      /*
       * Preview photo area is 225px wide.
       * Download photo area is 150px wide.
       *
       * Therefore preview drag position must be converted
       * from preview pixels to download pixels.
       */
      const previewWidth = 225;
      const positionScale = width / previewWidth;

      const downloadX = position.x * positionScale;
      const downloadY = position.y * positionScale;

      context.save();

      context.beginPath();
      context.rect(0, 0, width, photoHeight);
      context.clip();

      context.translate(width / 2, photoHeight / 2);

      const scale =
        (width / image.width) * (zoom / 100);

      context.scale(scale, scale);

      /*
       * Convert the preview drag position to the
       * corresponding download position.
       */
      context.translate(
        downloadX / scale,
        downloadY / scale
      );

      context.drawImage(
        image,
        -image.width / 2,
        -image.height / 2
      );

      context.restore();

      context.textAlign = "center";
      context.textBaseline = "middle";

      // Applicant name
      context.fillStyle = "#000000";
      const nameText = (applicantName || "NAME").toUpperCase();
      context.font = `bold ${fitFontSize(nameText, width - 8, nameFontSize * (width / PSC_PREVIEW.width), true, 4)}px Arial`;
      context.fillText(nameText, width / 2, 176, width - 8);

      // Date
      // Same dark colour as the applicant name
      context.fillStyle = "#000000";
      const dateText = photoDate || "DD-MM-YYYY";
      context.font = `${fitFontSize(dateText, width - 8, dateFontSize * (width / PSC_PREVIEW.width), false, 4)}px Arial`;
      context.fillText(dateText, width / 2, 192, width - 8);

      let quality = 0.9;

      const save = () => {
        canvas.toBlob(
          (blob) => {
            if (!blob) return;

            if (
              blob.size > 30 * 1024 &&
              quality > 0.1
            ) {
              quality -= 0.05;
              save();
              return;
            }

            const url = URL.createObjectURL(blob);

            const link = document.createElement("a");
            link.href = url;
            link.download = "psc_photo.jpg";
            link.click();

            URL.revokeObjectURL(url);
          },
          "image/jpeg",
          quality
        );
      };

      save();
    };
  };

  return {
    photo,
    fileName,

    applicantName,
    setApplicantName,

    photoDate,
    setPhotoDate,

    nameFontSize,
    setNameFontSize,

    dateFontSize,
    setDateFontSize,

    zoom,
    setZoom,
    fittedNameFontSize,
    fittedDateFontSize,
    faceStatus,
    autoCentreFace,

    position,

    uploadPhoto,
    setPhotoFromPerspective,
    startDrag,
    moveDrag,
    stopDrag,

    reset,
    download,
  };
}