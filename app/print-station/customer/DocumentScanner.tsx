"use client";

/* In-site document scanner for Print Station (A4 + ID Card Copy).
   Drive-style experience without Drive: the green Scan button opens
   this live camera inside our own page — document outline is detected
   on-device, auto-capture fires when the corners hold still, pages are
   straightened/enhanced in the browser, and only the finished A4 PDF
   (or the ID card photo) is handed to the existing Print Station flow,
   which uploads it to the admin-connected Google Drive. The customer's
   own Drive/Gmail is never opened and no frame leaves the phone. */

import React, { useCallback, useEffect, useRef, useState } from "react";
import { PDFDocument } from "pdf-lib";
import {
  Camera,
  Check,
  Crop,
  Loader2,
  Plus,
  RefreshCcw,
  ScanLine,
  Trash2,
  X,
  Zap,
  ZapOff,
} from "lucide-react";
import {
  autoColourRgba,
  detectDocumentCorners,
} from "@/app/document-auto-crop/documentCropCore";
import {
  canvasToRgba,
  loadImageEl,
  perspectiveOutputSize,
  rgbaToCanvas,
  warpPerspective,
} from "@/app/dashboard/lib/photoEnhance";
import {
  ID_CARD_ASPECT,
  StabilityTracker,
  a4PageForImage,
  aspectCheck,
  clamp01,
  fitImageOnPage,
  guideRect,
  mapBoxPointToVideo,
  mapVideoPointToBox,
  quadMovement,
  scanFileName,
  smoothQuad,
  type ScanMode,
  type ScanPoint,
} from "@/lib/print-station-scan-core";

type ScannedPage = {
  id: string;
  rawBlob: Blob;
  rawUrl: string;
  /** Corners on the raw frame, normalised 0..1, TL TR BR BL. */
  corners: ScanPoint[];
  confidence: number;
  warpedBlob: Blob;
  warpedUrl: string;
  width: number;
  height: number;
};

const uid = () => Math.random().toString(36).slice(2, 11);

function canvasBlob(
  canvas: HTMLCanvasElement,
  quality = 0.92,
): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("Capture failed."))),
      "image/jpeg",
      quality,
    ),
  );
}

export default function DocumentScanner({
  mode,
  title,
  completeFileName,
  onClose,
  onFallbackCamera,
  onComplete,
}: {
  mode: ScanMode;
  title: string;
  /** ID mode: name for the captured card photo handed to the editor. */
  completeFileName?: string;
  onClose: () => void;
  onFallbackCamera: () => void;
  onComplete: (file: File) => void;
}) {
  const [phase, setPhase] = useState<"camera" | "review" | "adjust">("camera");
  const [pages, setPages] = useState<ScannedPage[]>([]);
  const [auto, setAuto] = useState(true);
  const [quad, setQuad] = useState<ScanPoint[] | null>(null);
  const [aspectOk, setAspectOk] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [torchSupported, setTorchSupported] = useState(false);
  const [boxSize, setBoxSize] = useState({ width: 390, height: 600 });
  const [videoSize, setVideoSize] = useState({ width: 720, height: 1280 });
  const [adjustId, setAdjustId] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const trackerRef = useRef(new StabilityTracker(900, 0.012, 0.6));
  const quadRef = useRef<ScanPoint[] | null>(null);
  const autoRef = useRef(auto);
  const busyRef = useRef(false);
  const missRef = useRef(0);
  const retakeIdRef = useRef<string | null>(null);
  const pagesRef = useRef<ScannedPage[]>([]);
  useEffect(() => {
    pagesRef.current = pages;
  }, [pages]);
  useEffect(() => {
    autoRef.current = auto;
  }, [auto]);

  const stopStream = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }, []);

  /* ---- camera start / stop ---- */
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error("unsupported");
        }
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: "environment" },
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        const track = stream.getVideoTracks()[0];
        const caps = track?.getCapabilities?.() as
          | (MediaTrackCapabilities & { torch?: boolean })
          | undefined;
        setTorchSupported(!!caps?.torch);
        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          await video.play().catch(() => undefined);
        }
      } catch {
        if (!cancelled) {
          setError(
            "Camera തുറക്കാൻ കഴിഞ്ഞില്ല. Camera permission കൊടുക്കൂ, അല്ലെങ്കിൽ താഴെയുള്ള Camera button ഉപയോഗിച്ച് photo എടുക്കൂ.",
          );
        }
      }
    })();
    return () => {
      cancelled = true;
      stopStream();
      pagesRef.current.forEach((p) => {
        URL.revokeObjectURL(p.rawUrl);
        URL.revokeObjectURL(p.warpedUrl);
      });
    };
  }, [stopStream]);

  /* ---- overlay box size (for object-cover mapping) ---- */
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const measure = () =>
      setBoxSize({ width: el.clientWidth, height: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const warpPage = useCallback(
    async (
      rawCanvas: HTMLCanvasElement,
      corners: ScanPoint[],
    ): Promise<{ blob: Blob; width: number; height: number }> => {
      const pts = corners.map((p) => ({
        x: p.x * rawCanvas.width,
        y: p.y * rawCanvas.height,
      }));
      let { w, h } = perspectiveOutputSize(pts, 1800);
      if (mode === "id") {
        // Lock the card ratio so the exact-size sheet slot fills cleanly.
        if (w >= h) {
          w = 1400;
          h = Math.round(1400 / ID_CARD_ASPECT);
        } else {
          h = 1400;
          w = Math.round(1400 / ID_CARD_ASPECT);
        }
      }
      const warped = warpPerspective(canvasToRgba(rawCanvas), pts, w, h);
      if (!warped) throw new Error("Corner-കൾ ശരിയാക്കൂ.");
      autoColourRgba(warped.data, warped.width, warped.height, "normal");
      const blob = await canvasBlob(rgbaToCanvas(warped), 0.9);
      return { blob, width: w, height: h };
    },
    [mode],
  );

  const capture = useCallback(async () => {
    const video = videoRef.current;
    if (!video || busyRef.current || video.readyState < 2) return;
    busyRef.current = true;
    setBusy(true);
    try {
      const vw = video.videoWidth;
      const vh = video.videoHeight;
      const scale = Math.min(1, 2200 / Math.max(vw, vh));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(vw * scale);
      canvas.height = Math.round(vh * scale);
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Capture failed.");
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

      let corners = quadRef.current;
      // Full-quality detection on the captured still (live guide uses
      // fast mode); prefer it over the smoothed live quad.
      try {
        const ds = Math.min(1, 640 / Math.max(canvas.width, canvas.height));
        const small = document.createElement("canvas");
        small.width = Math.max(40, Math.round(canvas.width * ds));
        small.height = Math.max(40, Math.round(canvas.height * ds));
        const sctx = small.getContext("2d", { willReadFrequently: true });
        if (sctx) {
          sctx.drawImage(canvas, 0, 0, small.width, small.height);
          const img = sctx.getImageData(0, 0, small.width, small.height);
          const found = detectDocumentCorners(img.data, small.width, small.height);
          if (found)
            corners = found.corners.map((c) => ({
              x: clamp01(c.x / small.width),
              y: clamp01(c.y / small.height),
            }));
        }
      } catch { /* live quad / guide frame remains */ }
      if (!corners) {
        // Manual capture with no detection: use the guide frame, mapped
        // back through the object-cover crop into video coordinates.
        const g = guideRect(mode, boxSize.width, boxSize.height);
        const boxCorners = [
          { x: g.x, y: g.y },
          { x: g.x + g.width, y: g.y },
          { x: g.x + g.width, y: g.y + g.height },
          { x: g.x, y: g.y + g.height },
        ];
        corners = boxCorners.map((p) => {
          const v = mapBoxPointToVideo(
            { x: p.x * boxSize.width, y: p.y * boxSize.height },
            vw,
            vh,
            boxSize.width,
            boxSize.height,
          );
          return { x: clamp01(v.x / vw), y: clamp01(v.y / vh) };
        });
      }
      const rawBlob = await canvasBlob(canvas, 0.92);
      const warped = await warpPage(canvas, corners);
      const page: ScannedPage = {
        id: retakeIdRef.current || uid(),
        rawBlob,
        rawUrl: URL.createObjectURL(rawBlob),
        corners,
        confidence: quadRef.current ? 1 : 0,
        warpedBlob: warped.blob,
        warpedUrl: URL.createObjectURL(warped.blob),
        width: warped.width,
        height: warped.height,
      };
      setPages((prev) => {
        if (retakeIdRef.current) {
          const old = prev.find((p) => p.id === retakeIdRef.current);
          if (old) {
            URL.revokeObjectURL(old.rawUrl);
            URL.revokeObjectURL(old.warpedUrl);
          }
          return prev.map((p) => (p.id === page.id ? page : p));
        }
        return mode === "id" ? [page] : [...prev, page];
      });
      retakeIdRef.current = null;
      trackerRef.current.reset();
      quadRef.current = null;
      setQuad(null);
      setProgress(0);
      setPhase("review");
    } catch {
      setError("Photo എടുക്കാൻ കഴിഞ്ഞില്ല. വീണ്ടും ശ്രമിക്കൂ.");
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, [boxSize, mode, warpPage]);

  /* ---- live corner detection, throttled for phone performance ---- */
  useEffect(() => {
    if (phase !== "camera" || error) return;
    const canvas = document.createElement("canvas");
    const timer = window.setInterval(() => {
      const video = videoRef.current;
      if (!video || video.readyState < 2 || busyRef.current) return;
      const vw = video.videoWidth;
      const vh = video.videoHeight;
      if (!vw || !vh) return;
      setVideoSize((prev) =>
        prev.width === vw && prev.height === vh
          ? prev
          : { width: vw, height: vh },
      );
      const scale = Math.min(1, 560 / Math.max(vw, vh));
      canvas.width = Math.max(40, Math.round(vw * scale));
      canvas.height = Math.max(40, Math.round(vh * scale));
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) return;
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      let image: ImageData;
      try {
        image = ctx.getImageData(0, 0, canvas.width, canvas.height);
      } catch {
        return;
      }
      const found = detectDocumentCorners(
        image.data,
        canvas.width,
        canvas.height,
        { fast: true }, // live guide only; full detection on capture
      );
      if (!found) {
        missRef.current += 1;
        if (missRef.current >= 2) {
          quadRef.current = null;
          setQuad(null);
          setAspectOk(false);
          setProgress(0);
          trackerRef.current.reset();
        }
        return;
      }
      missRef.current = 0;
      const normalised = found.corners.map((c) => ({
        x: c.x / canvas.width,
        y: c.y / canvas.height,
      }));
      const previous = quadRef.current;
      const smoothed =
        previous && quadMovement(previous, normalised) <= 0.08
          ? smoothQuad(previous, normalised, 0.45)
          : normalised;
      quadRef.current = smoothed;
      setQuad(smoothed);
      const check = aspectCheck(mode, found.aspect);
      setAspectOk(check.ok);
      if (autoRef.current && check.ok) {
        const update = trackerRef.current.update(
          smoothed,
          found.confidence,
          performance.now(),
        );
        setProgress(update.progress);
        if (update.shouldCapture) void capture();
      } else {
        trackerRef.current.reset();
        setProgress(0);
      }
    }, 300);
    return () => window.clearInterval(timer);
  }, [phase, error, mode, capture]);

  async function toggleTorch() {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      setTorchSupported(false);
    }
  }

  function closeScanner() {
    stopStream();
    onClose();
  }

  function fallback() {
    stopStream();
    onFallbackCamera();
  }

  async function finishA4() {
    if (!pages.length || busy) return;
    setBusy(true);
    try {
      const pdf = await PDFDocument.create();
      for (const page of pages) {
        const embedded = await pdf.embedJpg(
          await page.warpedBlob.arrayBuffer(),
        );
        const pageSize = a4PageForImage(page.width, page.height);
        const sheet = pdf.addPage([pageSize.width, pageSize.height]);
        sheet.drawImage(
          embedded,
          fitImageOnPage(
            page.width,
            page.height,
            pageSize.width,
            pageSize.height,
          ),
        );
      }
      const bytes = await pdf.save();
      const file = new File([new Uint8Array(bytes)], scanFileName(new Date()), {
        type: "application/pdf",
        lastModified: Date.now(),
      });
      stopStream();
      onComplete(file);
    } catch {
      setError("PDF ഉണ്ടാക്കാൻ കഴിഞ്ഞില്ല. വീണ്ടും ശ്രമിക്കൂ.");
      setBusy(false);
    }
  }

  function finishId() {
    const page = pages[0];
    if (!page) return;
    // Hand the raw captured frame to the existing card flow: the familiar
    // auto-crop editor opens next and the exact-size A4 sheet is built
    // exactly as with a Camera photo.
    const file = new File([page.rawBlob], completeFileName || "ID_Scan.jpg", {
      type: "image/jpeg",
      lastModified: Date.now(),
    });
    stopStream();
    onComplete(file);
  }

  async function confirmAdjust(page: ScannedPage, corners: ScanPoint[]) {
    setBusy(true);
    try {
      const img = await loadImageEl(page.rawUrl);
      const canvas = document.createElement("canvas");
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Adjust failed.");
      ctx.drawImage(img, 0, 0);
      const warped = await warpPage(canvas, corners);
      setPages((prev) =>
        prev.map((p) => {
          if (p.id !== page.id) return p;
          URL.revokeObjectURL(p.warpedUrl);
          return {
            ...p,
            corners,
            warpedBlob: warped.blob,
            warpedUrl: URL.createObjectURL(warped.blob),
            width: warped.width,
            height: warped.height,
          };
        }),
      );
      setAdjustId(null);
      setPhase("review");
    } catch {
      setError("Corner ശരിയാക്കാൻ കഴിഞ്ഞില്ല. വീണ്ടും ശ്രമിക്കൂ.");
    } finally {
      setBusy(false);
    }
  }

  const guide = guideRect(mode, boxSize.width, boxSize.height);
  const overlayPoints = quad
    ? quad
        .map((p) => {
          const box = mapVideoPointToBox(
            { x: p.x * videoSize.width, y: p.y * videoSize.height },
            videoSize.width,
            videoSize.height,
            boxSize.width,
            boxSize.height,
          );
          return `${(box.x / boxSize.width) * 100},${(box.y / boxSize.height) * 100}`;
        })
        .join(" ")
    : "";
  const hint = error
    ? ""
    : !quad
      ? mode === "id"
        ? "Card frame-നുള്ളിൽ കൊണ്ടുവരൂ"
        : "രേഖ frame-നുള്ളിൽ കൊണ്ടുവരൂ"
      : !aspectOk
        ? "കുറച്ച് നേരെ പിടിച്ച് അടുത്തേക്ക് കൊണ്ടുവരൂ"
        : auto
          ? progress > 0
            ? "അനങ്ങാതെ പിടിക്കൂ…"
            : "ശരിയായി — അനങ്ങാതെ പിടിക്കൂ"
          : "ശരിയായാൽ താഴെയുള്ള button അമർത്തൂ";
  const adjustPage = pages.find((p) => p.id === adjustId) || null;

  return (
    <div className="fixed inset-0 z-[70] flex flex-col bg-black text-white">
      <header className="flex items-center gap-2 bg-black/90 px-3 pb-2 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-green-600 text-white">
          <ScanLine size={22} />
        </span>
        <div className="min-w-0 flex-1">
          <b className="block truncate text-sm">{title}</b>
          <small className="block truncate text-[11px] text-white/60">
            AKSHAYA POOKIPARAMB · Scan
          </small>
        </div>
        {phase === "camera" && !error && (
          <div className="flex shrink-0 rounded-full bg-white/15 p-1 text-xs font-black">
            {(["auto", "manual"] as const).map((value) => (
              <button
                key={value}
                onClick={() => {
                  setAuto(value === "auto");
                  trackerRef.current.reset();
                  setProgress(0);
                }}
                className={
                  "rounded-full px-3 py-1.5 capitalize " +
                  ((value === "auto") === auto
                    ? "bg-green-600 text-white"
                    : "text-white/70")
                }
              >
                {value}
              </button>
            ))}
          </div>
        )}
        {phase === "camera" && torchSupported && !error && (
          <button
            onClick={toggleTorch}
            aria-label="Torch"
            className={
              "grid h-10 w-10 shrink-0 place-items-center rounded-full " +
              (torchOn ? "bg-amber-400 text-black" : "bg-white/15 text-white")
            }
          >
            {torchOn ? <Zap size={18} /> : <ZapOff size={18} />}
          </button>
        )}
        <button
          onClick={closeScanner}
          aria-label="Close scanner"
          className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white/15"
        >
          <X size={19} />
        </button>
      </header>

      <div ref={containerRef} className="relative min-h-0 flex-1 overflow-hidden">
        <video
          ref={videoRef}
          playsInline
          muted
          autoPlay
          className={
            "absolute inset-0 h-full w-full object-cover " +
            (phase === "camera" ? "" : "invisible")
          }
        />
        {phase === "camera" && !error && (
          <>
            <div
              className="pointer-events-none absolute rounded-2xl border-2 border-dashed border-white/50"
              style={{
                left: `${guide.x * 100}%`,
                top: `${guide.y * 100}%`,
                width: `${guide.width * 100}%`,
                height: `${guide.height * 100}%`,
              }}
            />
            {quad && (
              <svg
                className="pointer-events-none absolute inset-0 h-full w-full"
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
              >
                <polygon
                  points={overlayPoints}
                  fill="rgba(34,197,94,0.16)"
                  stroke="#22c55e"
                  strokeWidth={3}
                  strokeLinejoin="round"
                  vectorEffect="non-scaling-stroke"
                />
              </svg>
            )}
            {hint && (
              <p className="absolute inset-x-0 top-3 mx-auto w-fit max-w-[92%] rounded-full bg-black/65 px-4 py-2 text-center text-sm font-bold">
                {hint}
              </p>
            )}
            {auto && progress > 0 && (
              <div className="absolute inset-x-8 top-16 h-1.5 overflow-hidden rounded-full bg-white/25">
                <div
                  className="h-full rounded-full bg-green-500 transition-[width] duration-300"
                  style={{ width: `${progress * 100}%` }}
                />
              </div>
            )}
          </>
        )}

        {error && (
          <div className="absolute inset-0 grid place-items-center bg-slate-950 p-5">
            <div className="w-full max-w-sm rounded-3xl bg-white p-5 text-center text-slate-800">
              <Camera className="mx-auto mb-3 text-violet-700" size={36} />
              <p className="text-sm font-semibold leading-relaxed">{error}</p>
              <button
                onClick={fallback}
                className="mt-4 w-full rounded-xl bg-violet-600 p-3 font-black text-white"
              >
                <Camera className="mr-1 inline" size={17} /> Camera ഉപയോഗിക്കൂ
              </button>
              <button
                onClick={closeScanner}
                className="mt-2 w-full rounded-xl border border-slate-200 p-3 font-bold"
              >
                അടയ്ക്കൂ · Close
              </button>
            </div>
          </div>
        )}

        {phase === "review" && (
          <div className="absolute inset-0 overflow-y-auto bg-slate-950 p-4">
            <b className="text-base">
              {mode === "a4"
                ? `✓ ${pages.length} page scan ചെയ്തു`
                : "✓ Card scan ചെയ്തു"}
            </b>
            <p className="mt-1 text-xs text-white/60">
              {mode === "a4"
                ? "Page തൊട്ടാൽ corner ശരിയാക്കാം. വേണമെങ്കിൽ page കൂടി ചേർക്കൂ."
                : "അടുത്ത screen-ൽ crop ശരിയാക്കാം."}
            </p>
            <div
              className={
                "mt-4 grid gap-3 " +
                (mode === "a4" ? "grid-cols-2 sm:grid-cols-3" : "grid-cols-1")
              }
            >
              {pages.map((page, index) => (
                <article
                  key={page.id}
                  className="overflow-hidden rounded-2xl bg-white text-slate-800"
                >
                  <button
                    className="block w-full"
                    onClick={() => {
                      if (mode !== "a4") return;
                      setAdjustId(page.id);
                      setPhase("adjust");
                    }}
                  >
                    <img
                      src={page.warpedUrl}
                      alt={`Scanned page ${index + 1}`}
                      className={
                        "w-full bg-slate-100 object-contain " +
                        (mode === "a4" ? "h-44" : "max-h-[46dvh]")
                      }
                    />
                  </button>
                  <div className="flex items-center gap-1 p-2">
                    <b className="flex-1 text-xs">
                      {mode === "a4" ? `Page ${index + 1}` : title}
                    </b>
                    {mode === "a4" && (
                      <button
                        aria-label={`Adjust corners page ${index + 1}`}
                        onClick={() => {
                          setAdjustId(page.id);
                          setPhase("adjust");
                        }}
                        className="rounded-lg bg-violet-50 p-2 text-violet-800"
                      >
                        <Crop size={15} />
                      </button>
                    )}
                    <button
                      aria-label={`Retake page ${index + 1}`}
                      onClick={() => {
                        retakeIdRef.current = page.id;
                        trackerRef.current.reset();
                        setPhase("camera");
                      }}
                      className="rounded-lg bg-slate-100 p-2 text-slate-700"
                    >
                      <RefreshCcw size={15} />
                    </button>
                    {mode === "a4" && (
                      <button
                        aria-label={`Delete page ${index + 1}`}
                        onClick={() =>
                          setPages((prev) => {
                            URL.revokeObjectURL(page.rawUrl);
                            URL.revokeObjectURL(page.warpedUrl);
                            return prev.filter((p) => p.id !== page.id);
                          })
                        }
                        className="rounded-lg bg-rose-50 p-2 text-rose-600"
                      >
                        <Trash2 size={15} />
                      </button>
                    )}
                  </div>
                </article>
              ))}
            </div>
            {mode === "a4" && !pages.length && (
              <p className="mt-6 text-center text-sm text-white/70">
                Page ഒന്നുമില്ല — വീണ്ടും scan ചെയ്യൂ.
              </p>
            )}
          </div>
        )}

        {phase === "adjust" && adjustPage && (
          <CornerAdjust
            page={adjustPage}
            busy={busy}
            onCancel={() => {
              setAdjustId(null);
              setPhase("review");
            }}
            onConfirm={(corners) => void confirmAdjust(adjustPage, corners)}
          />
        )}
      </div>

      {phase === "camera" && !error && (
        <footer className="bg-black/90 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3">
          <div className="mx-auto flex max-w-md items-center justify-between">
            <div className="w-20">
              {mode === "a4" && pages.length > 0 && (
                <button
                  onClick={() => setPhase("review")}
                  className="relative block"
                  aria-label="Scanned pages"
                >
                  <img
                    src={pages[pages.length - 1].warpedUrl}
                    alt="Last scanned page"
                    className="h-14 w-11 rounded-lg border-2 border-white object-cover"
                  />
                  <span className="absolute -right-2 -top-2 grid h-6 w-6 place-items-center rounded-full bg-green-600 text-xs font-black">
                    {pages.length}
                  </span>
                </button>
              )}
            </div>
            <button
              onClick={() => void capture()}
              disabled={busy}
              aria-label="Capture scan"
              className="grid h-[74px] w-[74px] place-items-center rounded-full p-[5px] disabled:opacity-60"
              style={{
                background: `conic-gradient(#22c55e ${progress * 360}deg, rgba(255,255,255,.35) 0deg)`,
              }}
            >
              <span className="grid h-full w-full place-items-center rounded-full bg-white text-slate-900">
                {busy ? (
                  <Loader2 className="animate-spin" size={26} />
                ) : (
                  <ScanLine size={28} />
                )}
              </span>
            </button>
            <div className="flex w-20 justify-end">
              {mode === "a4" && pages.length > 0 && (
                <button
                  onClick={() => void finishA4()}
                  disabled={busy}
                  className="rounded-full bg-green-600 px-4 py-2.5 text-sm font-black disabled:opacity-60"
                >
                  Done
                </button>
              )}
            </div>
          </div>
          <p className="mt-2 text-center text-[11px] text-white/55">
            Photo ഈ phone-ൽ തന്നെ process ചെയ്യും · അയക്കുമ്പോൾ മാത്രം
            സെന്ററിലേക്ക് പോകും
          </p>
        </footer>
      )}

      {phase === "review" && (
        <footer className="flex gap-2 bg-black/90 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3">
          {mode === "a4" ? (
            <>
              <button
                onClick={() => {
                  retakeIdRef.current = null;
                  trackerRef.current.reset();
                  setPhase("camera");
                }}
                className="flex-1 rounded-xl bg-white/15 p-3.5 font-black"
              >
                <Plus className="mr-1 inline" size={17} /> Page ചേർക്കൂ
              </button>
              <button
                onClick={() => void finishA4()}
                disabled={!pages.length || busy}
                className="flex-[1.4] rounded-xl bg-green-600 p-3.5 font-black disabled:opacity-50"
              >
                {busy ? (
                  <Loader2 className="mr-1 inline animate-spin" size={17} />
                ) : (
                  <Check className="mr-1 inline" size={17} />
                )}
                Done · PDF ആക്കൂ ({pages.length})
              </button>
            </>
          ) : (
            <>
              <button
                onClick={() => {
                  retakeIdRef.current = pages[0]?.id || null;
                  trackerRef.current.reset();
                  setPhase("camera");
                }}
                className="flex-1 rounded-xl bg-white/15 p-3.5 font-black"
              >
                <RefreshCcw className="mr-1 inline" size={16} /> വീണ്ടും
                എടുക്കൂ
              </button>
              <button
                onClick={finishId}
                disabled={!pages.length || busy}
                className="flex-[1.4] rounded-xl bg-green-600 p-3.5 font-black disabled:opacity-50"
              >
                <Check className="mr-1 inline" size={17} /> ഇത് ഉപയോഗിക്കൂ
              </button>
            </>
          )}
        </footer>
      )}
    </div>
  );
}

/* Drag the 4 corners on the captured still, then re-warp. */
function CornerAdjust({
  page,
  busy,
  onCancel,
  onConfirm,
}: {
  page: ScannedPage;
  busy: boolean;
  onCancel: () => void;
  onConfirm: (corners: ScanPoint[]) => void;
}) {
  const [corners, setCorners] = useState<ScanPoint[]>(page.corners);
  const [active, setActive] = useState<number | null>(null);
  const [dims, setDims] = useState({ width: 3, height: 4 });
  const frameRef = useRef<HTMLDivElement>(null);
  const aspect = dims.width / dims.height;

  function move(event: React.PointerEvent) {
    if (active === null || !frameRef.current) return;
    const rect = frameRef.current.getBoundingClientRect();
    const x = clamp01((event.clientX - rect.left) / rect.width);
    const y = clamp01((event.clientY - rect.top) / rect.height);
    setCorners((prev) =>
      prev.map((p, i) => (i === active ? { x, y } : p)),
    );
  }

  return (
    <div className="absolute inset-0 flex flex-col overflow-hidden bg-slate-950">
      <p className="p-3 text-center text-sm font-bold">
        Corner-കൾ രേഖയുടെ മൂലകളിലേക്ക് വലിക്കൂ
      </p>
      <div className="flex min-h-0 flex-1 items-center justify-center p-3">
        <div
          ref={frameRef}
          className="relative touch-none"
          style={{
            aspectRatio: `${aspect}`,
            width: `min(100%, calc((100dvh / var(--screen-fit, 1) - 300px) * ${aspect}))`,
            maxWidth: 560,
            maxHeight: "100%",
          }}
          onPointerMove={move}
          onPointerUp={() => setActive(null)}
          onPointerCancel={() => setActive(null)}
        >
          <img
            src={page.rawUrl}
            alt="Adjust scan corners"
            onLoad={(e) =>
              setDims({
                width: e.currentTarget.naturalWidth,
                height: e.currentTarget.naturalHeight,
              })
            }
            className="absolute inset-0 h-full w-full rounded-lg object-cover"
            draggable={false}
          />
          <svg
            className="pointer-events-none absolute inset-0 h-full w-full"
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
          >
            <polygon
              points={corners.map((p) => `${p.x * 100},${p.y * 100}`).join(" ")}
              fill="rgba(34,197,94,0.14)"
              stroke="#22c55e"
              strokeWidth={2.5}
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
          {corners.map((p, i) => (
            <button
              key={i}
              aria-label={`Corner ${i + 1}`}
              onPointerDown={(e) => {
                e.preventDefault();
                setActive(i);
              }}
              className="absolute grid h-9 w-9 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border-[3px] border-green-500 bg-white/90 shadow"
              style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%` }}
            >
              <span className="h-2 w-2 rounded-full bg-green-600" />
            </button>
          ))}
        </div>
      </div>
      <div className="flex gap-2 p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <button
          onClick={onCancel}
          className="flex-1 rounded-xl bg-white/15 p-3.5 font-black"
        >
          പിന്നോട്ട്
        </button>
        <button
          onClick={() => onConfirm(corners)}
          disabled={busy}
          className="flex-[1.4] rounded-xl bg-green-600 p-3.5 font-black disabled:opacity-50"
        >
          {busy ? (
            <Loader2 className="mr-1 inline animate-spin" size={17} />
          ) : (
            <Check className="mr-1 inline" size={17} />
          )}
          ശരിയാക്കൂ
        </button>
      </div>
    </div>
  );
}
