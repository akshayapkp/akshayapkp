"use client";

/** In-browser AI face detection. The photo never leaves this computer;
 *  only the MediaPipe library/model download once (then cached). */

export type FaceBox = { x: number; y: number; width: number; height: number };

type FaceDetectorLike = {
  detect: (source: CanvasImageSource) => Promise<Array<{ boundingBox: FaceBox }>>;
};

let mediaPipeDetector: Promise<{
  detect: (img: HTMLImageElement) => {
    detections: Array<{
      boundingBox?: { originX: number; originY: number; width: number; height: number };
    }>;
  };
}> | null = null;

function loadMediaPipe() {
  if (!mediaPipeDetector) {
    mediaPipeDetector = (async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const vision: any = await import(
        /* webpackIgnore: true */
        "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs" as string
      );
      const fileset = await vision.FilesetResolver.forVisionTasks(
        "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm"
      );
      return vision.FaceDetector.createFromOptions(fileset, {
        baseOptions: {
          // CPU delegate: GPU/WebGL is unavailable on some centre PCs and
          // headless browsers, where detection would fail outright.
          delegate: "CPU",
          modelAssetPath:
            "https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite",
        },
        runningMode: "IMAGE",
      });
    })();
    // Allow a retry later if the first load fails (e.g. no internet).
    mediaPipeDetector.catch(() => {
      mediaPipeDetector = null;
    });
  }
  return mediaPipeDetector;
}

/** Detect the largest face. Returns null when no face is found. */
export async function detectFaceBox(
  src: string
): Promise<{ box: FaceBox; imgW: number; imgH: number } | null> {
  const img = new Image();
  img.src = src;
  await img.decode();

  const Detector = (
    globalThis as unknown as {
      FaceDetector?: new (o?: object) => FaceDetectorLike;
    }
  ).FaceDetector;

  if (Detector) {
    try {
      const faces = await new Detector({
        fastMode: false,
        maxDetectedFaces: 1,
      }).detect(img);
      if (faces.length) {
        return {
          box: faces[0].boundingBox,
          imgW: img.naturalWidth,
          imgH: img.naturalHeight,
        };
      }
    } catch {
      /* fall through to MediaPipe */
    }
  }

  const detector = await Promise.race([
    loadMediaPipe(),
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error("timeout")), 15000)
    ),
  ]);
  const found = detector.detect(img).detections[0]?.boundingBox;
  if (!found) return null;
  return {
    box: { x: found.originX, y: found.originY, width: found.width, height: found.height },
    imgW: img.naturalWidth,
    imgH: img.naturalHeight,
  };
}
