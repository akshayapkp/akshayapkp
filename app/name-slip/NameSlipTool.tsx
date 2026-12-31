"use client";

/**
 * Name Slip maker — school-season name slips.
 * 24+ original template designs drawn in code (gradients, patterns,
 * shapes — no copied artwork). Fillable fields print when typed and stay
 * as dotted handwriting lines when blank. Everything runs in this
 * browser; the photo never leaves the device. No history, no server.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Download, ImagePlus, Printer, RotateCcw, Trash2 } from "lucide-react";

/* ------------------------------- templates -------------------------------- */

type Pattern =
  | "flowers"
  | "stars"
  | "hearts"
  | "bubbles"
  | "stripes"
  | "waves"
  | "confetti"
  | "leaves"
  | "balls"
  | "rainbow"
  | "dots"
  | "zigzag";

type PhotoShape = "oval" | "circle" | "hexagon" | "rounded";

type Template = {
  id: string;
  name: string;
  category: "Floral" | "Cute" | "Sports" | "Geometric" | "Pastel";
  from: string;
  to: string;
  accent: string;
  deco: string;
  panel: string;
  pattern: Pattern;
  shape: PhotoShape;
};

const TEMPLATES: Template[] = [
  { id: "rose-garden", name: "Rose Garden", category: "Floral", from: "#fda4af", to: "#f43f5e", accent: "#881337", deco: "#fff1f2", panel: "#fff7f8", pattern: "flowers", shape: "oval" },
  { id: "marigold", name: "Marigold", category: "Floral", from: "#fcd34d", to: "#f97316", accent: "#7c2d12", deco: "#fffbeb", panel: "#fffaf0", pattern: "flowers", shape: "circle" },
  { id: "lavender-field", name: "Lavender Field", category: "Floral", from: "#c4b5fd", to: "#7c3aed", accent: "#4c1d95", deco: "#ede9fe", panel: "#faf8ff", pattern: "flowers", shape: "oval" },
  { id: "hibiscus", name: "Hibiscus", category: "Floral", from: "#f9a8d4", to: "#db2777", accent: "#831843", deco: "#fdf2f8", panel: "#fff7fb", pattern: "flowers", shape: "rounded" },
  { id: "mint-blossom", name: "Mint Blossom", category: "Floral", from: "#6ee7b7", to: "#059669", accent: "#064e3b", deco: "#ecfdf5", panel: "#f4fff9", pattern: "leaves", shape: "oval" },
  { id: "sunflower", name: "Sunflower", category: "Floral", from: "#fde68a", to: "#d97706", accent: "#78350f", deco: "#fffbeb", panel: "#fffdf4", pattern: "flowers", shape: "hexagon" },
  { id: "rainbow-day", name: "Rainbow Day", category: "Cute", from: "#7dd3fc", to: "#38bdf8", accent: "#075985", deco: "#ffffff", panel: "#f0f9ff", pattern: "rainbow", shape: "circle" },
  { id: "candy-hearts", name: "Candy Hearts", category: "Cute", from: "#fbcfe8", to: "#ec4899", accent: "#831843", deco: "#ffffff", panel: "#fff5fa", pattern: "hearts", shape: "oval" },
  { id: "bubble-pop", name: "Bubble Pop", category: "Cute", from: "#67e8f9", to: "#0891b2", accent: "#164e63", deco: "#ecfeff", panel: "#f2fdff", pattern: "bubbles", shape: "circle" },
  { id: "starry-night", name: "Starry Night", category: "Cute", from: "#312e81", to: "#1e1b4b", accent: "#facc15", deco: "#fde68a", panel: "#eef2ff", pattern: "stars", shape: "rounded" },
  { id: "peach-cloud", name: "Peach Cloud", category: "Cute", from: "#fed7aa", to: "#fb923c", accent: "#7c2d12", deco: "#fff7ed", panel: "#fffaf4", pattern: "bubbles", shape: "oval" },
  { id: "berry-sweet", name: "Berry Sweet", category: "Cute", from: "#d8b4fe", to: "#9333ea", accent: "#581c87", deco: "#faf5ff", panel: "#fdfaff", pattern: "hearts", shape: "hexagon" },
  { id: "football-hero", name: "Football Hero", category: "Sports", from: "#22c55e", to: "#15803d", accent: "#052e16", deco: "#ffffff", panel: "#f2fff6", pattern: "balls", shape: "circle" },
  { id: "cricket-champ", name: "Cricket Champ", category: "Sports", from: "#2563eb", to: "#1e3a8a", accent: "#facc15", deco: "#dbeafe", panel: "#f2f7ff", pattern: "balls", shape: "rounded" },
  { id: "race-day", name: "Race Day", category: "Sports", from: "#ef4444", to: "#991b1b", accent: "#450a0a", deco: "#ffffff", panel: "#fff5f5", pattern: "stripes", shape: "hexagon" },
  { id: "ocean-swim", name: "Ocean Swim", category: "Sports", from: "#2dd4bf", to: "#0f766e", accent: "#042f2e", deco: "#ccfbf1", panel: "#f0fdfa", pattern: "waves", shape: "oval" },
  { id: "golden-geo", name: "Golden Geo", category: "Geometric", from: "#1f2937", to: "#111827", accent: "#f59e0b", deco: "#fbbf24", panel: "#fffbeb", pattern: "confetti", shape: "hexagon" },
  { id: "teal-triangles", name: "Teal Triangles", category: "Geometric", from: "#14b8a6", to: "#115e59", accent: "#042f2e", deco: "#99f6e4", panel: "#f0fdfa", pattern: "confetti", shape: "rounded" },
  { id: "royal-zigzag", name: "Royal Zigzag", category: "Geometric", from: "#7e22ce", to: "#581c87", accent: "#facc15", deco: "#e9d5ff", panel: "#faf5ff", pattern: "zigzag", shape: "hexagon" },
  { id: "sunset-stripes", name: "Sunset Stripes", category: "Geometric", from: "#fb7185", to: "#e11d48", accent: "#881337", deco: "#ffe4e6", panel: "#fff5f7", pattern: "stripes", shape: "rounded" },
  { id: "navy-dots", name: "Navy Dots", category: "Geometric", from: "#1d4ed8", to: "#172554", accent: "#93c5fd", deco: "#bfdbfe", panel: "#eff6ff", pattern: "dots", shape: "circle" },
  { id: "pastel-pink", name: "Pastel Pink", category: "Pastel", from: "#fce7f3", to: "#f9a8d4", accent: "#9d174d", deco: "#ffffff", panel: "#ffffff", pattern: "dots", shape: "oval" },
  { id: "pastel-sky", name: "Pastel Sky", category: "Pastel", from: "#e0f2fe", to: "#7dd3fc", accent: "#075985", deco: "#ffffff", panel: "#ffffff", pattern: "bubbles", shape: "circle" },
  { id: "pastel-mint", name: "Pastel Mint", category: "Pastel", from: "#d1fae5", to: "#6ee7b7", accent: "#065f46", deco: "#ffffff", panel: "#ffffff", pattern: "leaves", shape: "rounded" },
  { id: "pastel-lemon", name: "Pastel Lemon", category: "Pastel", from: "#fef9c3", to: "#fde047", accent: "#854d0e", deco: "#ffffff", panel: "#fffff5", pattern: "stars", shape: "hexagon" },
  { id: "pastel-lilac", name: "Pastel Lilac", category: "Pastel", from: "#ede9fe", to: "#c4b5fd", accent: "#5b21b6", deco: "#ffffff", panel: "#ffffff", pattern: "hearts", shape: "oval" },
];

const CATEGORIES = ["All", "Floral", "Cute", "Sports", "Geometric", "Pastel"] as const;

const FONTS: { name: string; stack: string }[] = [
  { name: "Rounded Bold", stack: "'Trebuchet MS','Segoe UI',system-ui,sans-serif" },
  { name: "Classic Serif", stack: "Georgia,'Times New Roman',serif" },
  { name: "Handwriting", stack: "'Segoe Print','Comic Sans MS',cursive" },
  { name: "Malayalam Friendly", stack: "'Noto Sans Malayalam','Manjari',system-ui,sans-serif" },
  { name: "Clean Sans", stack: "Verdana,system-ui,sans-serif" },
];

type SlipData = {
  name: string;
  std: string;
  division: string;
  roll: string;
  subject: string;
  school: string;
};

const SAMPLE: SlipData = {
  name: "Student Name",
  std: "",
  division: "",
  roll: "",
  subject: "",
  school: "",
};

/* ------------------------------ slip drawing ------------------------------ */

function seeded(seedText: string) {
  let s = 0;
  for (let i = 0; i < seedText.length; i++) s = (s * 31 + seedText.charCodeAt(i)) >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function shapePath(
  ctx: CanvasRenderingContext2D,
  shape: PhotoShape,
  cx: number,
  cy: number,
  w: number,
  h: number
) {
  ctx.beginPath();
  if (shape === "oval") {
    ctx.ellipse(cx, cy, w / 2, h / 2, 0, 0, Math.PI * 2);
  } else if (shape === "circle") {
    const r = Math.min(w, h) / 2;
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
  } else if (shape === "hexagon") {
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI / 3) * i - Math.PI / 2;
      const px = cx + Math.cos(a) * (w / 2);
      const py = cy + Math.sin(a) * (h / 2);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  } else {
    roundRectPath(ctx, cx - w / 2, cy - h / 2, w, h, Math.min(w, h) * 0.16);
  }
}

function drawStar(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const rad = i % 2 === 0 ? r : r * 0.45;
    const a = (Math.PI / 5) * i - Math.PI / 2;
    const px = cx + Math.cos(a) * rad;
    const py = cy + Math.sin(a) * rad;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
}

function drawHeart(ctx: CanvasRenderingContext2D, cx: number, cy: number, s: number) {
  ctx.beginPath();
  ctx.moveTo(cx, cy + s * 0.85);
  ctx.bezierCurveTo(cx - s * 1.4, cy, cx - s * 0.7, cy - s * 1.1, cx, cy - s * 0.35);
  ctx.bezierCurveTo(cx + s * 0.7, cy - s * 1.1, cx + s * 1.4, cy, cx, cy + s * 0.85);
  ctx.fill();
}

function drawFlower(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, centre: string) {
  for (let i = 0; i < 5; i++) {
    const a = (Math.PI * 2 * i) / 5;
    ctx.beginPath();
    ctx.ellipse(cx + Math.cos(a) * r * 0.62, cy + Math.sin(a) * r * 0.62, r * 0.52, r * 0.36, a, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.save();
  ctx.fillStyle = centre;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.34, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawPattern(
  ctx: CanvasRenderingContext2D,
  tpl: Template,
  x: number,
  y: number,
  w: number,
  h: number
) {
  const rand = seeded(tpl.id);
  ctx.save();
  ctx.fillStyle = tpl.deco;
  ctx.strokeStyle = tpl.deco;

  if (tpl.pattern === "stripes") {
    ctx.globalAlpha = 0.22;
    const step = w / 9;
    for (let i = -2; i < 12; i++) {
      ctx.beginPath();
      ctx.moveTo(x + i * step, y + h);
      ctx.lineTo(x + i * step + h * 0.55, y);
      ctx.lineTo(x + i * step + h * 0.55 + step * 0.42, y);
      ctx.lineTo(x + i * step + step * 0.42, y + h);
      ctx.closePath();
      ctx.fill();
    }
  } else if (tpl.pattern === "waves") {
    for (let row = 0; row < 4; row++) {
      ctx.globalAlpha = 0.16 + row * 0.07;
      ctx.beginPath();
      const baseY = y + h * (0.55 + row * 0.13);
      ctx.moveTo(x, baseY);
      for (let px = 0; px <= w; px += w / 24) {
        ctx.lineTo(x + px, baseY + Math.sin((px / w) * Math.PI * 4 + row) * h * 0.035);
      }
      ctx.lineTo(x + w, y + h);
      ctx.lineTo(x, y + h);
      ctx.closePath();
      ctx.fill();
    }
  } else if (tpl.pattern === "rainbow") {
    const cols = ["#f87171", "#fb923c", "#facc15", "#4ade80", "#38bdf8", "#a78bfa"];
    ctx.globalAlpha = 0.85;
    cols.forEach((c, i) => {
      ctx.strokeStyle = c;
      ctx.lineWidth = h * 0.045;
      ctx.beginPath();
      ctx.arc(x + w * 0.16, y + h * 1.02, h * (0.95 - i * 0.055), Math.PI, Math.PI * 2);
      ctx.stroke();
    });
    ctx.fillStyle = "#ffffff";
    ctx.globalAlpha = 0.9;
    for (const [fx, fy, fr] of [[0.86, 0.14, 0.09], [0.93, 0.2, 0.07], [0.06, 0.12, 0.07]] as const) {
      ctx.beginPath();
      ctx.arc(x + w * fx, y + h * fy, h * fr, 0, Math.PI * 2);
      ctx.arc(x + w * fx + h * fr, y + h * fy + h * 0.02, h * fr * 0.75, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (tpl.pattern === "zigzag") {
    ctx.globalAlpha = 0.3;
    ctx.lineWidth = h * 0.035;
    for (let row = 0; row < 5; row++) {
      ctx.beginPath();
      const baseY = y + h * (0.08 + row * 0.22);
      const step = w / 12;
      for (let i = 0; i <= 12; i++) {
        const px = x + i * step;
        const py = baseY + (i % 2 === 0 ? 0 : h * 0.07);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
  } else {
    const count = tpl.pattern === "dots" ? 46 : 26;
    for (let i = 0; i < count; i++) {
      const px = x + rand() * w;
      const py = y + rand() * h;
      const s = h * (0.025 + rand() * 0.05);
      ctx.globalAlpha = 0.35 + rand() * 0.5;
      ctx.fillStyle = tpl.deco;
      switch (tpl.pattern) {
        case "flowers":
          drawFlower(ctx, px, py, s * 1.15, tpl.accent);
          break;
        case "stars":
          drawStar(ctx, px, py, s);
          break;
        case "hearts":
          drawHeart(ctx, px, py, s * 0.8);
          break;
        case "leaves":
          ctx.save();
          ctx.translate(px, py);
          ctx.rotate(rand() * Math.PI);
          ctx.beginPath();
          ctx.ellipse(0, 0, s, s * 0.42, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
          break;
        case "balls": {
          ctx.beginPath();
          ctx.arc(px, py, s, 0, Math.PI * 2);
          ctx.fill();
          ctx.save();
          ctx.globalAlpha *= 0.8;
          ctx.strokeStyle = tpl.accent;
          ctx.lineWidth = Math.max(1, s * 0.14);
          ctx.beginPath();
          ctx.arc(px, py, s * 0.55, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
          break;
        }
        case "confetti": {
          ctx.save();
          ctx.translate(px, py);
          ctx.rotate(rand() * Math.PI);
          ctx.beginPath();
          ctx.moveTo(0, -s);
          ctx.lineTo(s * 0.9, s * 0.8);
          ctx.lineTo(-s * 0.9, s * 0.8);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
          break;
        }
        case "bubbles":
          ctx.save();
          ctx.globalAlpha *= 0.75;
          ctx.lineWidth = Math.max(1, s * 0.16);
          ctx.strokeStyle = tpl.deco;
          ctx.beginPath();
          ctx.arc(px, py, s, 0, Math.PI * 2);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(px - s * 0.35, py - s * 0.35, s * 0.22, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
          break;
        default: // dots
          ctx.beginPath();
          ctx.arc(px, py, s * 0.55, 0, Math.PI * 2);
          ctx.fill();
      }
    }
  }
  ctx.restore();
}

export type PhotoTransform = { zoom: number; ox: number; oy: number };

function drawSlip(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  tpl: Template,
  data: SlipData,
  opts: {
    shape: PhotoShape;
    fontStack: string;
    fontColor: string;
    nameSize: number; // relative to a 750px-tall slip
    photo: HTMLImageElement | null;
    photoTransform: PhotoTransform;
  }
) {
  const u = h / 750; // design unit
  ctx.save();
  roundRectPath(ctx, x, y, w, h, h * 0.055);
  ctx.clip();

  const grad = ctx.createLinearGradient(x, y, x + w, y + h);
  grad.addColorStop(0, tpl.from);
  grad.addColorStop(1, tpl.to);
  ctx.fillStyle = grad;
  ctx.fillRect(x, y, w, h);
  drawPattern(ctx, tpl, x, y, w, h);

  /* panel */
  const panelX = x + w * 0.335;
  const panelY = y + h * 0.235;
  const panelW = w * 0.635;
  const panelH = h * 0.685;
  ctx.save();
  ctx.shadowColor = "rgba(15,23,42,0.25)";
  ctx.shadowBlur = 14 * u;
  ctx.shadowOffsetY = 5 * u;
  roundRectPath(ctx, panelX, panelY, panelW, panelH, h * 0.045);
  ctx.fillStyle = tpl.panel;
  ctx.fill();
  ctx.restore();

  /* student name (top) */
  const nameX = panelX + panelW * 0.045;
  const nameMaxW = panelW * 0.91;
  let namePx = opts.nameSize * u * 1.55;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  const setNameFont = () => {
    ctx.font = `800 ${namePx}px ${opts.fontStack}`;
  };
  setNameFont();
  const nameText = data.name.trim();
  while (nameText && ctx.measureText(nameText).width > nameMaxW && namePx > 16 * u) {
    namePx -= 2 * u;
    setNameFont();
  }
  if (nameText) {
    // On dark designs the name sits on a light pill so the default dark
    // text colour stays readable.
    const lum = (hex: string) => {
      const n = parseInt(hex.slice(1), 16);
      return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
    };
    if (lum(tpl.to) < 0.32) {
      const textW = ctx.measureText(nameText).width;
      roundRectPath(
        ctx,
        nameX - 18 * u,
        y + h * 0.125 - namePx * 0.72,
        textW + 36 * u,
        namePx * 1.44,
        namePx * 0.72
      );
      ctx.fillStyle = tpl.panel;
      ctx.fill();
    }
    ctx.save();
    ctx.shadowColor = "rgba(255,255,255,0.55)";
    ctx.shadowBlur = 3 * u;
    ctx.fillStyle = opts.fontColor;
    ctx.fillText(nameText, nameX, y + h * 0.125);
    ctx.restore();
  } else {
    ctx.save();
    ctx.strokeStyle = "rgba(255,255,255,0.85)";
    ctx.lineWidth = 3 * u;
    ctx.setLineDash([2 * u, 9 * u]);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(nameX, y + h * 0.155);
    ctx.lineTo(nameX + nameMaxW, y + h * 0.155);
    ctx.stroke();
    ctx.restore();
  }

  /* detail lines */
  const labelPx = 34 * u;
  const valuePx = 40 * u;
  const rows: { label: string; value: string; second?: { label: string; value: string } }[] = [
    {
      label: "Std",
      value: data.std.trim(),
      second: { label: "Div", value: data.division.trim() },
    },
    { label: "Roll No", value: data.roll.trim() },
    { label: "Subject", value: data.subject.trim() },
    { label: "School", value: data.school.trim() },
  ];
  const rowH = panelH / rows.length;
  rows.forEach((row, i) => {
    const cy = panelY + rowH * (i + 0.5);
    const drawField = (
      label: string,
      value: string,
      fx: number,
      fw: number
    ) => {
      ctx.font = `800 ${labelPx}px ${opts.fontStack}`;
      // Bright accents (meant for dark backgrounds) are too pale for
      // labels on the light panel — fall back to slate.
      const accentN = parseInt(tpl.accent.slice(1), 16);
      const accentLum =
        (0.299 * (accentN >> 16) +
          0.587 * ((accentN >> 8) & 255) +
          0.114 * (accentN & 255)) /
        255;
      ctx.fillStyle = accentLum > 0.55 ? "#334155" : tpl.accent;
      ctx.fillText(`${label} :`, fx, cy);
      const labelW = ctx.measureText(`${label} :`).width;
      const vx = fx + labelW + 14 * u;
      const vw = fw - labelW - 14 * u;
      if (value) {
        let vPx = valuePx;
        ctx.font = `700 ${vPx}px ${opts.fontStack}`;
        while (ctx.measureText(value).width > vw && vPx > 18 * u) {
          vPx -= 2 * u;
          ctx.font = `700 ${vPx}px ${opts.fontStack}`;
        }
        ctx.fillStyle = opts.fontColor;
        ctx.fillText(value, vx, cy);
      } else {
        ctx.save();
        ctx.strokeStyle = "rgba(100,116,139,0.75)";
        ctx.lineWidth = 3 * u;
        ctx.setLineDash([2 * u, 9 * u]);
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(vx, cy + valuePx * 0.42);
        ctx.lineTo(vx + vw, cy + valuePx * 0.42);
        ctx.stroke();
        ctx.restore();
      }
    };
    const pad = panelW * 0.045;
    if (row.second) {
      drawField(row.label, row.value, panelX + pad, panelW * 0.44);
      drawField(row.second.label, row.second.value, panelX + panelW * 0.52, panelW * 0.435);
    } else {
      drawField(row.label, row.value, panelX + pad, panelW - pad * 2);
    }
  });

  /* photo */
  const pcx = x + w * 0.168;
  const pcy = y + h * 0.52;
  const pw = w * 0.275;
  const ph = h * 0.76;
  ctx.save();
  ctx.shadowColor = "rgba(15,23,42,0.35)";
  ctx.shadowBlur = 16 * u;
  ctx.shadowOffsetY = 6 * u;
  shapePath(ctx, opts.shape, pcx, pcy, pw + 16 * u, ph + 16 * u);
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.restore();

  shapePath(ctx, opts.shape, pcx, pcy, pw, ph);
  ctx.save();
  ctx.clip();
  if (opts.photo) {
    const img = opts.photo;
    const cover = Math.max(pw / img.naturalWidth, ph / img.naturalHeight);
    const scale = cover * opts.photoTransform.zoom;
    const dw = img.naturalWidth * scale;
    const dh = img.naturalHeight * scale;
    const dx = pcx - dw / 2 + opts.photoTransform.ox * pw;
    const dy = pcy - dh / 2 + opts.photoTransform.oy * ph;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, dx, dy, dw, dh);
  } else {
    ctx.fillStyle = "#e2e8f0";
    ctx.fillRect(pcx - pw / 2, pcy - ph / 2, pw, ph);
    // simple silhouette
    ctx.fillStyle = "#94a3b8";
    ctx.beginPath();
    ctx.arc(pcx, pcy - ph * 0.16, pw * 0.21, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(pcx, pcy + ph * 0.42, pw * 0.34, ph * 0.3, 0, Math.PI, Math.PI * 2);
    ctx.fill();
    ctx.font = `800 ${30 * u}px system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.fillStyle = "#64748b";
    ctx.fillText("PHOTO", pcx, pcy + ph * 0.36);
    ctx.textAlign = "left";
  }
  ctx.restore();
  shapePath(ctx, opts.shape, pcx, pcy, pw, ph);
  ctx.strokeStyle = tpl.accent;
  ctx.lineWidth = 3.5 * u;
  ctx.stroke();

  /* inner border */
  roundRectPath(ctx, x + 7 * u, y + 7 * u, w - 14 * u, h - 14 * u, h * 0.045);
  ctx.strokeStyle = "rgba(255,255,255,0.75)";
  ctx.lineWidth = 3 * u;
  ctx.stroke();

  ctx.restore();
}

/* ---------------------------------- tool ---------------------------------- */

const SLIP_ASPECT = 1180 / 750;

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export default function NameSlipTool() {
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]>("All");
  const [templateId, setTemplateId] = useState(TEMPLATES[0].id);
  const [shapeOverride, setShapeOverride] = useState<"auto" | PhotoShape>("auto");
  const [data, setData] = useState<SlipData>({
    name: "",
    std: "",
    division: "",
    roll: "",
    subject: "",
    school: "",
  });
  const [fontIndex, setFontIndex] = useState(0);
  const [fontColor, setFontColor] = useState("#111827");
  const [nameSize, setNameSize] = useState(42);
  const [copies, setCopies] = useState<4 | 6 | 8>(8);
  const [cutLines, setCutLines] = useState(true);
  const [notice, setNotice] = useState("");
  const [photoSrc, setPhotoSrc] = useState<string | null>(null);
  const [photoImg, setPhotoImg] = useState<HTMLImageElement | null>(null);
  const [photoTransform, setPhotoTransform] = useState<PhotoTransform>({
    zoom: 1,
    ox: 0,
    oy: 0,
  });

  const previewRef = useRef<HTMLCanvasElement>(null);
  const sheetThumbRef = useRef<HTMLCanvasElement>(null);
  const thumbRefs = useRef<Map<string, HTMLCanvasElement>>(new Map());
  const dragRef = useRef<{ startX: number; startY: number; ox: number; oy: number } | null>(
    null
  );

  const template = useMemo(
    () => TEMPLATES.find((t) => t.id === templateId) ?? TEMPLATES[0],
    [templateId]
  );
  const shape: PhotoShape = shapeOverride === "auto" ? template.shape : shapeOverride;
  const visibleTemplates = useMemo(
    () => TEMPLATES.filter((t) => category === "All" || t.category === category),
    [category]
  );

  const slipOpts = useCallback(
    () => ({
      shape,
      fontStack: FONTS[fontIndex].stack,
      fontColor,
      nameSize,
      photo: photoImg,
      photoTransform,
    }),
    [shape, fontIndex, fontColor, nameSize, photoImg, photoTransform]
  );

  /* gallery thumbnails */
  useEffect(() => {
    visibleTemplates.forEach((tpl) => {
      const canvas = thumbRefs.current.get(tpl.id);
      if (!canvas) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      drawSlip(ctx, 0, 0, canvas.width, canvas.height, tpl, SAMPLE, {
        shape: tpl.shape,
        fontStack: FONTS[0].stack,
        fontColor: "#111827",
        nameSize: 42,
        photo: null,
        photoTransform: { zoom: 1, ox: 0, oy: 0 },
      });
    });
  }, [visibleTemplates]);

  /* live preview */
  useEffect(() => {
    const canvas = previewRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    drawSlip(ctx, 0, 0, canvas.width, canvas.height, template, data, slipOpts());
  }, [template, data, slipOpts]);

  const drawSheet = useCallback(
    (ctx: CanvasRenderingContext2D, W: number, H: number) => {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, W, H);
      const margin = W * 0.036;
      const gap = W * 0.019;
      const slipW = (W - margin * 2 - gap) / 2;
      const slipH = slipW / SLIP_ASPECT;
      const rows = copies / 2;
      const totalH = rows * slipH + (rows - 1) * gap;
      const originY = (H - totalH) / 2;
      for (let i = 0; i < copies; i++) {
        const col = i % 2;
        const row = Math.floor(i / 2);
        const sx = margin + col * (slipW + gap);
        const sy = originY + row * (slipH + gap);
        drawSlip(ctx, sx, sy, slipW, slipH, template, data, slipOpts());
        if (cutLines) {
          ctx.save();
          ctx.strokeStyle = "rgba(100,116,139,0.85)";
          ctx.lineWidth = Math.max(1, W / 1400);
          ctx.setLineDash([W / 220, W / 320]);
          ctx.strokeRect(sx, sy, slipW, slipH);
          ctx.restore();
        }
      }
    },
    [copies, cutLines, template, data, slipOpts]
  );

  /* sheet thumbnail */
  useEffect(() => {
    const canvas = sheetThumbRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    drawSheet(ctx, canvas.width, canvas.height);
  }, [drawSheet]);

  const handlePhoto = (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setNotice("Please choose a photo file (JPG or PNG).");
      return;
    }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      setPhotoSrc(url);
      setPhotoImg(img);
      setPhotoTransform({ zoom: 1, ox: 0, oy: 0 });
      setNotice("Photo added — drag it in the preview to position, scroll to zoom.");
    };
    img.onerror = () => setNotice("Could not read that photo.");
    img.src = url;
  };

  /* drag / zoom the photo inside its shape */
  const onPointerDown = (e: React.PointerEvent) => {
    if (!photoImg) return;
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      ox: photoTransform.ox,
      oy: photoTransform.oy,
    };
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const drag = dragRef.current;
    const canvas = previewRef.current;
    if (!drag || !canvas) return;
    const rect = canvas.getBoundingClientRect();
    setPhotoTransform((prev) => ({
      ...prev,
      ox: Math.min(0.6, Math.max(-0.6, drag.ox + (e.clientX - drag.startX) / rect.width)),
      oy: Math.min(0.6, Math.max(-0.6, drag.oy + (e.clientY - drag.startY) / rect.height)),
    }));
  };
  useEffect(() => {
    const canvas = previewRef.current;
    if (!canvas) return;
    const onWheel = (e: WheelEvent) => {
      if (!photoImg) return;
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.06 : 0.94;
      setPhotoTransform((prev) => ({
        ...prev,
        zoom: Math.min(3, Math.max(1, prev.zoom * factor)),
      }));
    };
    canvas.addEventListener("wheel", onWheel, { passive: false });
    return () => canvas.removeEventListener("wheel", onWheel);
  }, [photoImg]);

  /* -------------------------------- output -------------------------------- */

  const sheetCanvas = () => {
    const canvas = document.createElement("canvas");
    canvas.width = 2480; // A4 @ 300 dpi
    canvas.height = 3508;
    const ctx = canvas.getContext("2d");
    if (ctx) drawSheet(ctx, canvas.width, canvas.height);
    return canvas;
  };

  const fileBase = () =>
    `name-slip-${(data.name.trim() || "student").replace(/[^\p{L}\p{N}]+/gu, "-")}`;

  const downloadPng = () => {
    sheetCanvas().toBlob((blob) => {
      if (blob) {
        downloadBlob(blob, `${fileBase()}-a4-${copies}.png`);
        setNotice(`Downloaded A4 sheet PNG (2480×3508, ${copies} slips).`);
      }
    }, "image/png");
  };

  const downloadPdf = async () => {
    const { jsPDF } = await import("jspdf");
    const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
    pdf.addImage(sheetCanvas().toDataURL("image/jpeg", 0.95), "JPEG", 0, 0, 210, 297);
    pdf.save(`${fileBase()}-a4-${copies}.pdf`);
    setNotice(`Downloaded A4 PDF (${copies} slips, exact A4 size).`);
  };

  const printSheet = () => {
    const src = sheetCanvas().toDataURL("image/jpeg", 0.95);
    const iframe = document.createElement("iframe");
    iframe.style.position = "fixed";
    iframe.style.right = "0";
    iframe.style.bottom = "0";
    iframe.style.width = "0";
    iframe.style.height = "0";
    iframe.style.border = "0";
    document.body.appendChild(iframe);
    const doc = iframe.contentDocument;
    if (!doc) return;
    doc.open();
    doc.write(
      `<!doctype html><html><head><title>Name slips</title><style>` +
        `@page { size: A4 portrait; margin: 0; } html,body{margin:0;padding:0}` +
        `img{display:block;width:210mm;height:297mm}</style></head>` +
        `<body><img src="${src}" /></body></html>`
    );
    doc.close();
    setTimeout(() => {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
      setTimeout(() => iframe.remove(), 2000);
    }, 350);
  };

  /* --------------------------------- render -------------------------------- */

  const labelClass = "text-[11px] font-extrabold uppercase tracking-wider text-slate-500";
  const inputClass =
    "mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm font-semibold text-slate-800 outline-none focus:border-pink-500 focus:ring-2 focus:ring-pink-200";
  const cardClass = "rounded-2xl bg-white p-3 shadow-sm ring-1 ring-slate-200";

  const field = (
    label: string,
    key: keyof SlipData,
    placeholder: string,
    className = ""
  ) => (
    <label className={`${labelClass} ${className}`}>
      {label}
      <input
        type="text"
        value={data[key]}
        placeholder={placeholder}
        onChange={(e) => setData((d) => ({ ...d, [key]: e.target.value }))}
        className={inputClass}
      />
    </label>
  );

  return (
    <div className="h-full overflow-y-auto bg-gradient-to-br from-pink-50 via-amber-50 to-sky-50 lg:overflow-hidden">
      <div className="mx-auto h-full w-full max-w-none p-3">
        <div className="grid h-full min-h-0 gap-3 lg:grid-cols-[minmax(0,1.15fr)_minmax(380px,0.85fr)]">
          {/* --------------------------- preview + gallery --------------------------- */}
          <div className="flex min-h-0 flex-col gap-3 lg:overflow-y-auto lg:pr-1">
            <section className={cardClass}>
              <div className="mb-2 flex flex-wrap items-baseline gap-2">
                <h2 className="text-sm font-black text-slate-800">
                  Preview — {template.name}
                </h2>
                <span className="text-xs font-semibold text-slate-400">
                  Blank fields stay as dotted lines to write by hand.
                </span>
              </div>
              <canvas
                ref={previewRef}
                width={1180}
                height={750}
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={() => (dragRef.current = null)}
                className={`mx-auto block h-auto max-h-[54vh] w-auto max-w-full rounded-xl shadow ring-1 ring-slate-200 ${
                  photoImg ? "cursor-grab touch-none active:cursor-grabbing" : ""
                }`}
              />
              <p className="mt-2 text-center text-xs font-semibold text-slate-500">
                {photoImg
                  ? "Drag the photo to position it inside the shape · mouse wheel to zoom"
                  : "Choose a design below, add the photo and details on the right."}
              </p>
              {notice && (
                <p className="mt-2 rounded-xl bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-800">
                  {notice}
                </p>
              )}
            </section>

            <section className={cardClass}>
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-black text-slate-800">
                  Designs ({TEMPLATES.length})
                </h2>
                <div className="ml-auto flex flex-wrap gap-1.5">
                  {CATEGORIES.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setCategory(c)}
                      className={`rounded-full px-3 py-1 text-xs font-extrabold transition ${
                        category === c
                          ? "bg-pink-600 text-white shadow"
                          : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                      }`}
                    >
                      {c}
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-5">
                {visibleTemplates.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => setTemplateId(tpl.id)}
                    className={`group overflow-hidden rounded-xl text-left ring-2 transition ${
                      templateId === tpl.id
                        ? "ring-pink-500"
                        : "ring-slate-200 hover:ring-pink-300"
                    }`}
                  >
                    <canvas
                      ref={(el) => {
                        if (el) thumbRefs.current.set(tpl.id, el);
                        else thumbRefs.current.delete(tpl.id);
                      }}
                      width={472}
                      height={300}
                      className="block w-full"
                    />
                    <span
                      className={`block px-2 py-1.5 text-[11px] font-extrabold ${
                        templateId === tpl.id
                          ? "bg-pink-50 text-pink-700"
                          : "bg-white text-slate-600"
                      }`}
                    >
                      {tpl.name}
                    </span>
                  </button>
                ))}
              </div>
            </section>
          </div>

          {/* ------------------------------- editor ------------------------------- */}
          <div className="flex min-h-0 flex-col gap-3 lg:overflow-y-auto lg:pr-1">
            <section className={cardClass}>
              <h2 className="mb-2 text-sm font-black text-slate-800">Photo &amp; details</h2>
              <div className="flex items-center gap-3">
                <label className="flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-dashed border-pink-300 bg-pink-50 px-3 py-3 text-sm font-extrabold text-pink-700 transition hover:bg-pink-100">
                  <ImagePlus size={18} />
                  {photoSrc ? "Change photo" : "Choose photo"}
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      handlePhoto(e.target.files?.[0]);
                      e.target.value = "";
                    }}
                  />
                </label>
                {photoSrc && (
                  <>
                    <button
                      type="button"
                      title="Reset photo position"
                      onClick={() => setPhotoTransform({ zoom: 1, ox: 0, oy: 0 })}
                      className="rounded-xl bg-slate-100 p-3 text-slate-600 transition hover:bg-slate-200"
                    >
                      <RotateCcw size={17} />
                    </button>
                    <button
                      type="button"
                      title="Remove photo"
                      onClick={() => {
                        setPhotoSrc(null);
                        setPhotoImg(null);
                      }}
                      className="rounded-xl bg-rose-50 p-3 text-rose-600 transition hover:bg-rose-100"
                    >
                      <Trash2 size={17} />
                    </button>
                  </>
                )}
              </div>
              {photoSrc && (
                <label className={`${labelClass} mt-3 block`}>
                  Photo zoom — {Math.round(photoTransform.zoom * 100)}%
                  <input
                    type="range"
                    min={100}
                    max={300}
                    value={Math.round(photoTransform.zoom * 100)}
                    onChange={(e) =>
                      setPhotoTransform((p) => ({ ...p, zoom: Number(e.target.value) / 100 }))
                    }
                    className="mt-1 w-full accent-pink-600"
                  />
                </label>
              )}

              <div className="mt-2 grid grid-cols-2 gap-2">
                {field("Student name", "name", "e.g. Aisha Fathima", "col-span-2")}
                {field("Std / Class", "std", "e.g. 5")}
                {field("Division", "division", "e.g. B")}
                {field("Roll No", "roll", "e.g. 12")}
                {field("Subject", "subject", "e.g. Mathematics")}
                {field("School", "school", "School name", "col-span-2")}
              </div>
              <p className="mt-2 text-[11px] font-semibold leading-snug text-slate-400">
                Type only what should print. Anything left blank becomes a
                dotted line for handwriting. Malayalam names print exactly as
                typed.
              </p>
            </section>

            <section className={cardClass}>
              <h2 className="mb-2 text-sm font-black text-slate-800">Style</h2>
              <div className="grid grid-cols-2 gap-2">
                <label className={labelClass}>
                  Font
                  <select
                    value={fontIndex}
                    onChange={(e) => setFontIndex(Number(e.target.value))}
                    className={inputClass}
                  >
                    {FONTS.map((f, i) => (
                      <option key={f.name} value={i}>
                        {f.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className={labelClass}>
                  Photo shape
                  <select
                    value={shapeOverride}
                    onChange={(e) => setShapeOverride(e.target.value as typeof shapeOverride)}
                    className={inputClass}
                  >
                    <option value="auto">Design default</option>
                    <option value="oval">Oval</option>
                    <option value="circle">Circle</option>
                    <option value="hexagon">Hexagon</option>
                    <option value="rounded">Rounded rectangle</option>
                  </select>
                </label>
                <label className={labelClass}>
                  Name size — {nameSize}
                  <input
                    type="range"
                    min={26}
                    max={64}
                    value={nameSize}
                    onChange={(e) => setNameSize(Number(e.target.value))}
                    className="mt-2.5 w-full accent-pink-600"
                  />
                </label>
                <label className={labelClass}>
                  Text colour
                  <span className="mt-1 flex items-center gap-2">
                    <input
                      type="color"
                      value={fontColor}
                      onChange={(e) => setFontColor(e.target.value)}
                      className="h-10 w-14 cursor-pointer rounded-lg border border-slate-300 bg-white p-0.5"
                    />
                    <span className="text-xs font-bold uppercase text-slate-600">
                      {fontColor}
                    </span>
                  </span>
                </label>
              </div>
            </section>

            <section className={`${cardClass} lg:sticky lg:bottom-0 lg:z-10 lg:shadow-lg`}>
              <h2 className="mb-2 text-sm font-black text-slate-800">Print sheet (A4)</h2>
              <div className="flex items-start gap-4">
                <canvas
                  ref={sheetThumbRef}
                  width={496}
                  height={702}
                  className="w-24 shrink-0 rounded-lg shadow ring-1 ring-slate-200"
                />
                <div className="min-w-0 flex-1">
                  <p className={labelClass}>Slips per A4 sheet</p>
                  <div className="mt-1.5 flex gap-2">
                    {([4, 6, 8] as const).map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => setCopies(n)}
                        className={`rounded-lg px-4 py-2 text-sm font-black transition ${
                          copies === n
                            ? "bg-pink-600 text-white shadow"
                            : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                        }`}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                  <label className="mt-3 flex cursor-pointer items-center gap-2 text-xs font-extrabold text-slate-700">
                    <input
                      type="checkbox"
                      checked={cutLines}
                      onChange={(e) => setCutLines(e.target.checked)}
                      className="h-4 w-4 accent-pink-600"
                    />
                    Cut lines
                  </label>
                  <p className="mt-2 text-[11px] font-semibold leading-snug text-slate-400">
                    Each slip is about 95×61 mm. Print at 100% / “Actual size”.
                  </p>
                </div>
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={downloadPng}
                  className="flex items-center justify-center gap-1.5 rounded-xl bg-pink-600 px-2 py-3 text-xs font-black text-white shadow transition hover:bg-pink-700"
                >
                  <Download size={15} /> PNG
                </button>
                <button
                  type="button"
                  onClick={() => void downloadPdf()}
                  className="flex items-center justify-center gap-1.5 rounded-xl bg-rose-600 px-2 py-3 text-xs font-black text-white shadow transition hover:bg-rose-700"
                >
                  <Download size={15} /> PDF
                </button>
                <button
                  type="button"
                  onClick={printSheet}
                  className="flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-2 py-3 text-xs font-black text-white shadow transition hover:bg-emerald-700"
                >
                  <Printer size={15} /> Print
                </button>
              </div>
              <p className="mt-3 rounded-xl bg-sky-50 px-3 py-2 text-[11px] font-semibold leading-relaxed text-sky-900">
                🔒 The photo never leaves this device and nothing is saved to
                any server or history.
              </p>
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
