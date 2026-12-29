"use client";

/* AI Poster — full AI image poster for the centre.
   Step 1 subject/occasion/size, Step 2 AI Malayalam heading +
   content + picture prompt (editable), Step 3 AI poster image.
   The centre banner (official Akshaya house logo + name + phone)
   is composited by us on canvas, never drawn by AI, so it is
   always correct. No credits/wallet — staff tool on the centre's
   own Gemini account. */

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Copy,
  Download,
  ImagePlus,
  Loader2,
  RefreshCw,
  Share2,
  Sparkles,
  Trash2,
  TriangleAlert,
  Upload,
  WandSparkles,
  X,
} from "lucide-react";
import styles from "./ai-poster.module.css";
import {
  COST_NOTE,
  OCCASIONS,
  POSTER_SIZES,
  bannerHeight,
  posterSizeById,
  validateReferenceImage,
  type PosterLanguage,
} from "./posterCore";

const CENTRE_DEFAULTS = { centreName: "AKSHAYA POOKIPARAMB", phone: "9447906582" };
const MY_POSTERS_KEY = "ai_poster_my_posters_v1";
const DAILY_KEY = "ai_poster_daily_v1";
const MAX_SAVED = 8;

interface ReferenceState {
  name: string;
  mimeType: string;
  base64: string;
  dataUrl: string;
}

interface SavedPoster {
  id: string;
  date: string;
  heading: string;
  sizeLabel: string;
  /** Downsized saved copy (re-downloadable) as JPEG data URL. */
  image: string;
}

function todayKey() {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

/** Composite AI image + official centre banner at exact export size. */
async function compositePoster(
  aiDataUrl: string,
  sizeId: string,
  centreName: string,
  phone: string
): Promise<HTMLCanvasElement> {
  const size = posterSizeById(sizeId);
  const canvas = document.createElement("canvas");
  canvas.width = size.width;
  canvas.height = size.height;
  const ctx = canvas.getContext("2d")!;
  const bannerH = bannerHeight(size);
  const artH = size.height - bannerH;

  const ai = await loadImage(aiDataUrl);
  // Cover-crop the AI art into the area above the banner.
  const scale = Math.max(size.width / ai.naturalWidth, artH / ai.naturalHeight);
  const dw = ai.naturalWidth * scale;
  const dh = ai.naturalHeight * scale;
  ctx.fillStyle = "#1b0f3d";
  ctx.fillRect(0, 0, size.width, size.height);
  ctx.drawImage(ai, (size.width - dw) / 2, (artH - dh) / 2, dw, dh);

  // Banner: white, gold top line, official logo, name + phone.
  const y0 = artH;
  const grad = ctx.createLinearGradient(0, y0, 0, size.height);
  grad.addColorStop(0, "#ffffff");
  grad.addColorStop(1, "#f3efff");
  ctx.fillStyle = grad;
  ctx.fillRect(0, y0, size.width, bannerH);
  ctx.fillStyle = "#d4a017";
  ctx.fillRect(0, y0, size.width, Math.max(4, size.width * 0.006));

  const pad = size.width * 0.045;
  let textX = pad;
  try {
    const logo = await loadImage("/logo.png");
    const logoH = bannerH * 0.82;
    const logoW = logoH * (logo.naturalWidth / logo.naturalHeight);
    ctx.drawImage(logo, pad, y0 + (bannerH - logoH) / 2, logoW, logoH);
    textX = pad + logoW + size.width * 0.03;
  } catch {
    /* banner still carries name + phone */
  }

  const availW = size.width - textX - pad;
  let nameSize = bannerH * 0.34;
  ctx.textBaseline = "middle";
  const setNameFont = () =>
    (ctx.font = `900 ${nameSize}px "Segoe UI", system-ui, sans-serif`);
  setNameFont();
  while (ctx.measureText(centreName).width > availW && nameSize > 18) {
    nameSize *= 0.94;
    setNameFont();
  }
  ctx.fillStyle = "#2a1458";
  ctx.fillText(centreName, textX, y0 + bannerH * (phone ? 0.36 : 0.5));

  if (phone) {
    const phoneSize = bannerH * 0.26;
    ctx.font = `800 ${phoneSize}px "Segoe UI", system-ui, sans-serif`;
    ctx.fillStyle = "#6d28d9";
    ctx.fillText(`☎ ${phone}`, textX, y0 + bannerH * 0.72);
  }
  return canvas;
}

function canvasBlob(canvas: HTMLCanvasElement, type: string): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("export failed"))),
      type,
      0.92
    )
  );
}

export default function AiPosterTool() {
  const [step, setStep] = useState(1);
  const [subject, setSubject] = useState("");
  const [occasion, setOccasion] = useState<string>("New Year");
  const [language, setLanguage] = useState<PosterLanguage>("ml");
  const [sizeId, setSizeId] = useState("poster");
  const [centreName, setCentreName] = useState(CENTRE_DEFAULTS.centreName);
  const [phone, setPhone] = useState(CENTRE_DEFAULTS.phone);
  const [reference, setReference] = useState<ReferenceState | null>(null);

  const [heading, setHeading] = useState("");
  const [content, setContent] = useState("");
  const [pictureSubject, setPictureSubject] = useState("");
  const [suggestion, setSuggestion] = useState("");

  const [busy, setBusy] = useState<"" | "content" | "suggest" | "picture" | "image">("");
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const [posterUrl, setPosterUrl] = useState("");
  const [saved, setSaved] = useState<SavedPoster[]>([]);
  const [dailyCount, setDailyCount] = useState(0);
  const [showMine, setShowMine] = useState(false);

  const finalCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const toastTimer = useRef<number | undefined>(undefined);
  const fileRef = useRef<HTMLInputElement>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(""), 3600);
  }, []);

  useEffect(() => {
    try {
      const mine = JSON.parse(localStorage.getItem(MY_POSTERS_KEY) || "[]");
      if (Array.isArray(mine)) setSaved(mine.slice(0, MAX_SAVED));
      const daily = JSON.parse(localStorage.getItem(DAILY_KEY) || "{}");
      if (daily?.date === todayKey()) setDailyCount(Number(daily.count) || 0);
    } catch {
      /* fresh */
    }
    fetch("/api/homepage-settings", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((payload) => {
        const contact = payload?.homepageSettings?.contact;
        if (!contact) return;
        if (contact.mobile || contact.whatsapp)
          setPhone((prev) => (prev === CENTRE_DEFAULTS.phone ? contact.mobile || contact.whatsapp : prev));
      })
      .catch(() => {});
  }, []);

  const persistSaved = (list: SavedPoster[]) => {
    setSaved(list);
    try {
      localStorage.setItem(MY_POSTERS_KEY, JSON.stringify(list));
    } catch {
      showToast("My Posters storage full — delete old posters.");
    }
  };

  const bumpDaily = () => {
    const next = dailyCount + 1;
    setDailyCount(next);
    try {
      localStorage.setItem(DAILY_KEY, JSON.stringify({ date: todayKey(), count: next }));
    } catch {
      /* counter is advisory only */
    }
  };

  async function callApi(path: string, payload: unknown) {
    const res = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.success) {
      throw new Error(
        typeof data?.message === "string" ? data.message : "AI service ippol labhyamalla. Veendum try cheyyu."
      );
    }
    return data;
  }

  async function writeContent(action: "generate" | "suggest" | "picture") {
    setError("");
    if (action === "generate" && !subject.trim()) {
      setError("Poster enthaanu ennu subject ezhuthu. (Write what the poster is about.)");
      return;
    }
    setBusy(action === "generate" ? "content" : action);
    try {
      const data = await callApi("/api/ai-poster/content", {
        action,
        subject,
        occasion,
        language,
        centreName,
        phone,
        heading,
        content,
        suggestion,
      });
      setHeading(data.heading || heading);
      setContent(data.content || content);
      if (data.pictureSubject) setPictureSubject(data.pictureSubject);
      setSuggestion("");
      setStep(2);
      showToast(action === "picture" ? "New picture subject ready." : "Content ready — check and edit if needed.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "AI content undakkan kazhinjilla.");
    } finally {
      setBusy("");
    }
  }

  async function createPoster() {
    setError("");
    if (!heading.trim() || !content.trim()) {
      setError("Heading-um content-um venam.");
      return;
    }
    setBusy("image");
    try {
      const data = await callApi("/api/ai-poster/image", {
        heading,
        content,
        pictureSubject,
        occasion,
        language,
        sizeId,
        reference: reference
          ? { mimeType: reference.mimeType, data: reference.base64 }
          : undefined,
      });
      const aiUrl = `data:${data.mimeType || "image/png"};base64,${data.imageData}`;
      const canvas = await compositePoster(aiUrl, sizeId, centreName, phone);
      finalCanvasRef.current = canvas;
      setPosterUrl(canvas.toDataURL("image/jpeg", 0.9));
      setStep(3);
      bumpDaily();

      // Save a downsized copy to My Posters (this browser only).
      const thumb = document.createElement("canvas");
      const tw = 750;
      thumb.width = tw;
      thumb.height = Math.round((canvas.height / canvas.width) * tw);
      thumb.getContext("2d")!.drawImage(canvas, 0, 0, thumb.width, thumb.height);
      const entry: SavedPoster = {
        id: String(Date.now()),
        date: todayKey(),
        heading,
        sizeLabel: posterSizeById(sizeId).label,
        image: thumb.toDataURL("image/jpeg", 0.82),
      };
      persistSaved([entry, ...saved].slice(0, MAX_SAVED));
      showToast("Poster ready — Malayalam spelling check cheythittu share cheyyu.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Poster undakkan kazhinjilla.");
    } finally {
      setBusy("");
    }
  }

  function onReferenceFile(file: File | undefined) {
    if (!file) return;
    const problem = validateReferenceImage(file.type, file.size);
    if (problem) {
      setError(problem);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || "");
      setReference({
        name: file.name,
        mimeType: file.type,
        base64: dataUrl.split(",")[1] || "",
        dataUrl,
      });
      setError("");
    };
    reader.readAsDataURL(file);
  }

  async function download(kind: "jpg" | "png", savedImage?: string) {
    try {
      let blob: Blob;
      if (savedImage) {
        blob = await (await fetch(savedImage)).blob();
      } else {
        if (!finalCanvasRef.current) return;
        blob = await canvasBlob(
          finalCanvasRef.current,
          kind === "jpg" ? "image/jpeg" : "image/png"
        );
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `akshaya-ai-poster-${todayKey()}.${savedImage ? "jpg" : kind}`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 4000);
      showToast(`Downloaded ${kind.toUpperCase()}.`);
    } catch {
      showToast("Download failed — try again.");
    }
  }

  async function copyImage() {
    try {
      if (!finalCanvasRef.current) return;
      const blob = await canvasBlob(finalCanvasRef.current, "image/png");
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      showToast("Poster copied — WhatsApp-il paste cheyyam.");
    } catch {
      showToast("Copy not allowed in this browser — download cheythu share cheyyu.");
    }
  }

  async function sharePoster() {
    try {
      if (!finalCanvasRef.current) return;
      const blob = await canvasBlob(finalCanvasRef.current, "image/jpeg");
      const file = new File([blob], `akshaya-ai-poster-${todayKey()}.jpg`, {
        type: "image/jpeg",
      });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: heading || "AKSHAYA POOKIPARAMB" });
      } else {
        showToast("Share ee browser-il illa — download cheythu WhatsApp-il ayakkam.");
      }
    } catch {
      /* user cancelled share sheet */
    }
  }

  const size = posterSizeById(sizeId);

  return (
    <div className={styles.root}>
      <div className={styles.shell}>
        <div className={styles.hero}>
          <div>
            <h2>
              <Sparkles size={24} /> AI Poster Studio
            </h2>
            <p>
              Make a Malayalam poster in minutes — AI writes the content and designs
              the poster, centre banner with official logo added automatically.
            </p>
          </div>
          <div className={styles.heroMeta}>
            <span>{COST_NOTE}</span>
            <span>Today: {dailyCount} poster{dailyCount === 1 ? "" : "s"} made</span>
            <button type="button" className={styles.ghostBtn} onClick={() => setShowMine((v) => !v)}>
              My Posters ({saved.length})
            </button>
          </div>
        </div>

        <ol className={styles.steps} aria-label="Poster steps">
          {["1 Details", "2 Content", "3 Poster"].map((label, i) => (
            <li key={label} className={step === i + 1 ? styles.stepActive : step > i + 1 ? styles.stepDone : ""}>
              {step > i + 1 ? <Check size={14} /> : null} {label}
            </li>
          ))}
        </ol>

        {error && (
          <div className={styles.error} role="alert">
            <TriangleAlert size={16} /> {error}
          </div>
        )}

        {showMine && (
          <section className={styles.card} aria-label="My posters">
            <h3>My Posters</h3>
            {saved.length === 0 ? (
              <p className={styles.muted}>No posters yet. Created posters are saved in this browser.</p>
            ) : (
              <div className={styles.mineGrid}>
                {saved.map((p) => (
                  <figure key={p.id} className={styles.mineItem}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={p.image} alt={p.heading} />
                    <figcaption>
                      <strong>{p.heading}</strong>
                      <span>{p.sizeLabel} · {p.date}</span>
                      <span className={styles.mineActions}>
                        <button type="button" onClick={() => download("jpg", p.image)}>
                          <Download size={13} /> Download
                        </button>
                        <button
                          type="button"
                          aria-label="Delete saved poster"
                          onClick={() => persistSaved(saved.filter((x) => x.id !== p.id))}
                        >
                          <Trash2 size={13} />
                        </button>
                      </span>
                    </figcaption>
                  </figure>
                ))}
              </div>
            )}
          </section>
        )}

        {step === 1 && (
          <section className={styles.card}>
            <h3>Poster details</h3>
            <p className={styles.muted}>Tell AI what the poster is about (English or Malayalam).</p>

            <label className={styles.label}>Occasion</label>
            <div className={styles.chips}>
              {OCCASIONS.map((o) => (
                <button
                  key={o}
                  type="button"
                  className={occasion === o ? styles.chipActive : styles.chip}
                  onClick={() => setOccasion(o)}
                >
                  {o}
                </button>
              ))}
            </div>

            <label className={styles.label} htmlFor="ai-poster-subject">
              Subject and details (English or Malayalam)
            </label>
            <textarea
              id="ai-poster-subject"
              className={styles.textarea}
              rows={5}
              maxLength={2000}
              placeholder="e.g. New Year 2027 greeting poster for our centre. Wish all customers a Happy New Year. Thank you for your support."
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
            />

            <div className={styles.grid2}>
              <div>
                <label className={styles.label}>Heading language</label>
                <div className={styles.chips}>
                  <button type="button" className={language === "ml" ? styles.chipActive : styles.chip} onClick={() => setLanguage("ml")}>
                    മലയാളം
                  </button>
                  <button type="button" className={language === "en" ? styles.chipActive : styles.chip} onClick={() => setLanguage("en")}>
                    English
                  </button>
                </div>
              </div>
              <div>
                <label className={styles.label}>Poster size</label>
                <div className={styles.chips}>
                  {POSTER_SIZES.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      className={sizeId === s.id ? styles.chipActive : styles.chip}
                      onClick={() => setSizeId(s.id)}
                      title={s.sub}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
                <p className={styles.muted}>{size.sub}</p>
              </div>
            </div>

            <div className={styles.grid2}>
              <div>
                <label className={styles.label} htmlFor="ai-poster-centre">Centre name (banner)</label>
                <input id="ai-poster-centre" className={styles.input} value={centreName} onChange={(e) => setCentreName(e.target.value)} />
              </div>
              <div>
                <label className={styles.label} htmlFor="ai-poster-phone">Phone (banner)</label>
                <input id="ai-poster-phone" className={styles.input} value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" />
              </div>
            </div>
            <p className={styles.muted}>
              Centre name and phone always appear correctly in the bottom banner with the
              official Akshaya logo.
            </p>

            <label className={styles.label}>Style reference (optional)</label>
            {reference ? (
              <div className={styles.reference}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={reference.dataUrl} alt="Style reference" />
                <span>
                  Style reference added
                  <small>{reference.name}</small>
                </span>
                <button type="button" aria-label="Remove style reference" onClick={() => setReference(null)}>
                  <X size={16} />
                </button>
              </div>
            ) : (
              <button type="button" className={styles.dropzone} onClick={() => fileRef.current?.click()}>
                <Upload size={20} />
                Add a poster whose style AI should follow
                <small>Optional. Without one, AI picks a style. The image is sent to AI.</small>
              </button>
            )}
            <input
              ref={fileRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              hidden
              onChange={(e) => onReferenceFile(e.target.files?.[0])}
            />

            <div className={styles.actions}>
              <button type="button" className={styles.primaryBtn} disabled={busy !== ""} onClick={() => writeContent("generate")}>
                {busy === "content" ? <Loader2 size={16} className={styles.spin} /> : <WandSparkles size={16} />}
                Write heading &amp; content
              </button>
            </div>
          </section>
        )}

        {step === 2 && (
          <section className={styles.card}>
            <h3>Check the content</h3>
            <p className={styles.muted}>Edit anything, or ask AI to change it.</p>

            <label className={styles.label} htmlFor="ai-poster-heading">Heading</label>
            <input id="ai-poster-heading" className={styles.input} value={heading} onChange={(e) => setHeading(e.target.value)} />

            <label className={styles.label} htmlFor="ai-poster-content">Content</label>
            <textarea id="ai-poster-content" className={styles.textarea} rows={4} value={content} onChange={(e) => setContent(e.target.value)} />

            <label className={styles.label} htmlFor="ai-poster-suggest">Not happy? Suggest changes to the content</label>
            <div className={styles.inlineRow}>
              <input
                id="ai-poster-suggest"
                className={styles.input}
                placeholder="e.g. Add phone number clearly, keep greeting tone"
                value={suggestion}
                onChange={(e) => setSuggestion(e.target.value)}
              />
              <button type="button" className={styles.ghostBtn} disabled={busy !== ""} onClick={() => writeContent("suggest")}>
                {busy === "suggest" ? <Loader2 size={15} className={styles.spin} /> : <RefreshCw size={15} />}
                Regenerate
              </button>
            </div>

            <label className={styles.label} htmlFor="ai-poster-picture">Picture subject</label>
            <textarea id="ai-poster-picture" className={styles.textarea} rows={4} value={pictureSubject} onChange={(e) => setPictureSubject(e.target.value)} />
            <p className={styles.muted}>
              AI wrote this from your content. Edit it if you like. Layout, typography and
              colours follow your reference image automatically.
            </p>
            <button type="button" className={styles.ghostBtn} disabled={busy !== ""} onClick={() => writeContent("picture")}>
              {busy === "picture" ? <Loader2 size={15} className={styles.spin} /> : <ImagePlus size={15} />}
              Change subject
            </button>

            <div className={styles.actions}>
              <button type="button" className={styles.ghostBtn} onClick={() => setStep(1)}>
                <ArrowLeft size={15} /> Back
              </button>
              <button type="button" className={styles.primaryBtn} disabled={busy !== ""} onClick={createPoster}>
                {busy === "image" ? <Loader2 size={16} className={styles.spin} /> : <Sparkles size={16} />}
                {busy === "image" ? "AI poster undakkunnu…" : "Create poster"}
              </button>
            </div>
            <p className={styles.muted}>{COST_NOTE}. No credits needed.</p>
          </section>
        )}

        {step === 3 && posterUrl && (
          <section className={styles.card}>
            <h3>Your poster</h3>
            <div className={styles.warning}>
              <TriangleAlert size={16} />
              Share cheyyunnathinu munpu Malayalam spelling check cheyyu — AI image text
              chilappol thettaam. Centre banner always correct aanu.
            </div>
            <div className={styles.posterWrap}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={posterUrl} alt={heading || "AI poster"} className={styles.posterImg} />
            </div>
            <p className={styles.muted}>
              {size.label} · {size.width} × {size.height}
            </p>
            <div className={styles.actions}>
              <button type="button" className={styles.primaryBtn} onClick={() => download("jpg")}>
                <Download size={15} /> Download JPG
              </button>
              <button type="button" className={styles.ghostBtn} onClick={() => download("png")}>
                <Download size={15} /> PNG
              </button>
              <button type="button" className={styles.ghostBtn} onClick={copyImage}>
                <Copy size={15} /> Copy image
              </button>
              <button type="button" className={styles.ghostBtn} onClick={sharePoster}>
                <Share2 size={15} /> Share / WhatsApp
              </button>
              <button type="button" className={styles.ghostBtn} disabled={busy !== ""} onClick={createPoster}>
                {busy === "image" ? <Loader2 size={15} className={styles.spin} /> : <RefreshCw size={15} />}
                New version
              </button>
              <button type="button" className={styles.ghostBtn} onClick={() => setStep(2)}>
                <ArrowLeft size={15} /> Edit content
              </button>
              <button
                type="button"
                className={styles.ghostBtn}
                onClick={() => {
                  setStep(1);
                  setPosterUrl("");
                }}
              >
                New poster <ArrowRight size={15} />
              </button>
            </div>
          </section>
        )}

        {toast && <div className={styles.toast} role="status">{toast}</div>}
      </div>
    </div>
  );
}
