/* DP Creator template engine — original canvas artwork drawn with
   shapes/gradients (no copied template images). Design space is
   1600x1600; every text slot sits inside the circular DP safe area
   (radius ~740 from centre) so WhatsApp's circle crop never clips
   the words. Each template declares the fields it actually shows,
   and the editor only offers those fields/sliders. */

export type DpField = "name" | "address" | "phone" | "email";

export interface DpValues {
  name: string;
  address: string;
  phone: string;
  email: string;
}

export interface DpStyle {
  color: string;
  scales: Record<DpField, number>;
  offsets: Record<DpField, { x: number; y: number }>;
}

export interface DpTextRect {
  field: DpField;
  x: number;
  y: number;
  w: number;
  h: number;
}

export const DP_SIZE = 1600;
export const DP_FIELDS: DpField[] = ["name", "address", "phone", "email"];
export const DP_FIELD_LABELS: Record<DpField, string> = {
  name: "Akshaya Name",
  address: "Address",
  phone: "Phone",
  email: "Email",
};

export const defaultDpStyle = (color: string): DpStyle => ({
  color,
  scales: { name: 1, address: 1, phone: 1, email: 1 },
  offsets: {
    name: { x: 0, y: 0 },
    address: { x: 0, y: 0 },
    phone: { x: 0, y: 0 },
    email: { x: 0, y: 0 },
  },
});

const EN_FONT = `"Segoe UI", Inter, Arial, sans-serif`;
const ML_FONT = `"DpMalayalam", "Noto Sans Malayalam", sans-serif`;
const hasMalayalam = (s: string) => /[\u0D00-\u0D7F]/.test(s);
const fontFor = (text: string, weight: number, size: number) =>
  `${weight} ${size}px ${hasMalayalam(text) ? ML_FONT : EN_FONT}`;

interface Slot {
  field: DpField;
  x: number;
  y: number;
  size: number;
  maxWidth: number;
  weight?: number;
  letterSpacing?: number;
  uppercase?: boolean;
  prefix?: string;
  /** Fixed colour instead of the user-picked text colour. */
  fixedColor?: string;
  pill?: { w: number; h: number; fill: string; stroke?: string };
  shadow?: boolean;
}

interface FixedText {
  text: string;
  x: number;
  y: number;
  size: number;
  color: string;
  weight?: number;
  letterSpacing?: number;
  maxWidth?: number;
}

export interface DpTemplate {
  id: string;
  label: string;
  tagline: string;
  fields: DpField[];
  defaultColor: string;
  bg: (c: CanvasRenderingContext2D, logo: HTMLImageElement | null) => void;
  fixed: FixedText[];
  slots: Slot[];
}

/* ---------- drawing helpers ---------- */

function grad(c: CanvasRenderingContext2D, stops: [number, string][], x0 = 0, y0 = 0, x1 = 1600, y1 = 1600) {
  const g = c.createLinearGradient(x0, y0, x1, y1);
  for (const [o, col] of stops) g.addColorStop(o, col);
  c.fillStyle = g;
  c.fillRect(0, 0, 1600, 1600);
}

function radialGlow(c: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) {
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color);
  g.addColorStop(1, "rgba(0,0,0,0)");
  c.fillStyle = g;
  c.fillRect(x - r, y - r, r * 2, r * 2);
}

function ring(c: CanvasRenderingContext2D, r: number, color: string, width: number, dash?: number[]) {
  c.save();
  c.strokeStyle = color;
  c.lineWidth = width;
  if (dash) c.setLineDash(dash);
  c.beginPath();
  c.arc(800, 800, r, 0, Math.PI * 2);
  c.stroke();
  c.restore();
}

function dots(c: CanvasRenderingContext2D, r: number, count: number, dotR: number, color: string, phase = 0) {
  c.save();
  c.fillStyle = color;
  for (let i = 0; i < count; i++) {
    const a = phase + (i / count) * Math.PI * 2;
    c.beginPath();
    c.arc(800 + Math.cos(a) * r, 800 + Math.sin(a) * r, dotR, 0, Math.PI * 2);
    c.fill();
  }
  c.restore();
}

function circle(c: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string) {
  c.save();
  c.fillStyle = fill;
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fill();
  c.restore();
}

function star(c: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string, points = 5) {
  c.save();
  c.fillStyle = fill;
  c.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const rad = i % 2 === 0 ? r : r * 0.45;
    const a = -Math.PI / 2 + (i / (points * 2)) * Math.PI * 2;
    const px = x + Math.cos(a) * rad;
    const py = y + Math.sin(a) * rad;
    if (i === 0) c.moveTo(px, py);
    else c.lineTo(px, py);
  }
  c.closePath();
  c.fill();
  c.restore();
}

function sparkles(c: CanvasRenderingContext2D, seed: number, count: number, color: string, maxR = 16) {
  // Deterministic pseudo-random sparkles inside the safe circle.
  let s = seed;
  const rnd = () => {
    s = (s * 1103515245 + 12345) % 2147483648;
    return s / 2147483648;
  };
  for (let i = 0; i < count; i++) {
    const a = rnd() * Math.PI * 2;
    const r = 180 + rnd() * 560;
    const x = 800 + Math.cos(a) * r;
    const y = 800 + Math.sin(a) * r;
    star(c, x, y, 5 + rnd() * maxR, color, 4);
  }
}

function snow(c: CanvasRenderingContext2D, seed: number, count: number) {
  let s = seed;
  const rnd = () => {
    s = (s * 1103515245 + 12345) % 2147483648;
    return s / 2147483648;
  };
  c.save();
  c.fillStyle = "rgba(255,255,255,0.85)";
  for (let i = 0; i < count; i++) {
    const x = rnd() * 1600;
    const y = rnd() * 1600;
    c.beginPath();
    c.arc(x, y, 3 + rnd() * 7, 0, Math.PI * 2);
    c.fill();
  }
  c.restore();
}

function drawLogo(c: CanvasRenderingContext2D, logo: HTMLImageElement | null, cx: number, cy: number, size: number) {
  if (!logo) return;
  c.save();
  c.shadowColor = "rgba(0,0,0,0.35)";
  c.shadowBlur = 40;
  c.shadowOffsetY = 14;
  c.drawImage(logo, cx - size / 2, cy - size / 2, size, size);
  c.restore();
}

function arcText(
  c: CanvasRenderingContext2D,
  text: string,
  radius: number,
  startAngle: number,
  endAngle: number,
  size: number,
  color: string,
  flip = false
) {
  c.save();
  c.fillStyle = color;
  c.font = fontFor(text, 800, size);
  c.textAlign = "center";
  c.textBaseline = "middle";
  const chars = Array.from(text);
  chars.forEach((ch, i) => {
    const t = chars.length === 1 ? 0.5 : i / (chars.length - 1);
    const a = startAngle + (endAngle - startAngle) * t;
    const x = 800 + Math.cos(a) * radius;
    const y = 800 + Math.sin(a) * radius;
    c.save();
    c.translate(x, y);
    c.rotate(a + (flip ? -Math.PI / 2 : Math.PI / 2));
    c.fillText(ch, 0, 0);
    c.restore();
  });
  c.restore();
}

function pillPath(c: CanvasRenderingContext2D, cx: number, cy: number, w: number, h: number) {
  const r = h / 2;
  c.beginPath();
  c.moveTo(cx - w / 2 + r, cy - h / 2);
  c.lineTo(cx + w / 2 - r, cy - h / 2);
  c.arc(cx + w / 2 - r, cy, r, -Math.PI / 2, Math.PI / 2);
  c.lineTo(cx - w / 2 + r, cy + h / 2);
  c.arc(cx - w / 2 + r, cy, r, Math.PI / 2, Math.PI * 1.5);
  c.closePath();
}

/* ---------- templates (original artwork) ---------- */

export const DP_TEMPLATES: DpTemplate[] = [
  {
    id: "royal-violet",
    label: "Royal Violet",
    tagline: "Our brand colours with gold ring",
    fields: ["name", "address", "phone"],
    defaultColor: "#ffffff",
    bg: (c, logo) => {
      grad(c, [[0, "#2b0a8f"], [0.55, "#5b21b6"], [1, "#a21caf"]]);
      radialGlow(c, 800, 420, 700, "rgba(217,70,239,0.35)");
      radialGlow(c, 250, 1350, 520, "rgba(246,217,138,0.20)");
      ring(c, 742, "rgba(246,217,138,0.95)", 7);
      ring(c, 712, "rgba(255,255,255,0.35)", 2.5);
      dots(c, 727, 72, 4, "rgba(246,217,138,0.8)");
      sparkles(c, 42, 26, "rgba(255,255,255,0.5)", 11);
      drawLogo(c, logo, 800, 430, 310);
    },
    fixed: [
      { text: "AKSHAYA", x: 800, y: 705, size: 96, color: "#f6d98a", weight: 800, letterSpacing: 26 },
    ],
    slots: [
      { field: "name", x: 800, y: 842, size: 152, maxWidth: 1180, weight: 900, uppercase: true, shadow: true },
      { field: "address", x: 800, y: 962, size: 47, maxWidth: 1050, weight: 600 },
      {
        field: "phone", x: 800, y: 1092, size: 56, maxWidth: 760, weight: 800,
        prefix: "☎  ", fixedColor: "#2a1458",
        pill: { w: 820, h: 118, fill: "#f6d98a" },
      },
    ],
  },
  {
    id: "minimal-blue",
    label: "Minimal Blue",
    tagline: "Clean white with all contact details",
    fields: ["name", "address", "phone", "email"],
    defaultColor: "#0b3d91",
    bg: (c, logo) => {
      grad(c, [[0, "#ffffff"], [1, "#e8f1fd"]], 0, 0, 0, 1600);
      c.save();
      c.fillStyle = "#0b5ed7";
      c.beginPath();
      c.ellipse(800, 1620, 1050, 420, 0, Math.PI, Math.PI * 2);
      c.fill();
      c.fillStyle = "rgba(14,165,233,0.55)";
      c.beginPath();
      c.ellipse(800, 1660, 1050, 420, 0, Math.PI, Math.PI * 2);
      c.fill();
      c.restore();
      ring(c, 742, "rgba(11,94,215,0.5)", 6);
      ring(c, 712, "rgba(14,165,233,0.35)", 2.5);
      drawLogo(c, logo, 800, 395, 290);
    },
    fixed: [
      { text: "AKSHAYA", x: 800, y: 655, size: 88, color: "#0b5ed7", weight: 800, letterSpacing: 24 },
    ],
    slots: [
      { field: "name", x: 800, y: 782, size: 142, maxWidth: 1180, weight: 900, uppercase: true },
      { field: "address", x: 800, y: 902, size: 47, maxWidth: 1080, weight: 600, fixedColor: "#475569" },
      { field: "phone", x: 800, y: 1006, size: 58, maxWidth: 900, weight: 800, prefix: "☎  " },
      { field: "email", x: 800, y: 1104, size: 46, maxWidth: 1050, weight: 600, prefix: "✉  ", fixedColor: "#475569" },
    ],
  },
  {
    id: "silver-jubilee",
    label: "Silver Jubilee @25",
    tagline: "25 years celebration design",
    fields: ["name", "phone"],
    defaultColor: "#1f2937",
    bg: (c, logo) => {
      grad(c, [[0, "#f8fafc"], [0.5, "#cbd5e1"], [1, "#94a3b8"]]);
      radialGlow(c, 800, 520, 640, "rgba(255,255,255,0.75)");
      ring(c, 742, "rgba(100,116,139,0.9)", 7);
      ring(c, 706, "rgba(255,255,255,0.8)", 3);
      dots(c, 724, 60, 4.5, "rgba(71,85,105,0.65)");
      sparkles(c, 7, 30, "rgba(255,255,255,0.9)", 13);
      drawLogo(c, logo, 800, 318, 190);
    },
    fixed: [
      { text: "@25", x: 800, y: 590, size: 330, color: "#334155", weight: 900, maxWidth: 900 },
      { text: "SILVER JUBILEE", x: 800, y: 800, size: 82, color: "#475569", weight: 800, letterSpacing: 14 },
      { text: "2002 – 2027", x: 800, y: 892, size: 58, color: "#64748b", weight: 700, letterSpacing: 8 },
    ],
    slots: [
      { field: "name", x: 800, y: 1032, size: 104, maxWidth: 1180, weight: 900, uppercase: true, prefix: "AKSHAYA " },
      {
        field: "phone", x: 800, y: 1162, size: 54, maxWidth: 760, weight: 800,
        prefix: "☎  ", fixedColor: "#ffffff",
        pill: { w: 800, h: 112, fill: "#334155" },
      },
    ],
  },
  {
    id: "services-ring",
    label: "Services Ring",
    tagline: "Service names around the logo",
    fields: ["name", "phone"],
    defaultColor: "#ffffff",
    bg: (c, logo) => {
      grad(c, [[0, "#042f3e"], [0.6, "#065f46"], [1, "#0f766e"]]);
      radialGlow(c, 800, 640, 620, "rgba(45,212,191,0.30)");
      ring(c, 742, "rgba(94,234,212,0.85)", 6);
      ring(c, 560, "rgba(255,255,255,0.28)", 2.5, [10, 14]);
      arcText(c, "AADHAAR • PAN • PASSPORT • CERTIFICATES •", 648, -Math.PI * 0.96, -Math.PI * 0.04, 47, "#99f6e4");
      arcText(c, "• RATION CARD • LICENCE • BILLS • PSC •", 648, Math.PI * 0.96, Math.PI * 0.04, 47, "#99f6e4", true);
      drawLogo(c, logo, 800, 625, 285);
    },
    fixed: [
      { text: "AKSHAYA", x: 800, y: 888, size: 84, color: "#5eead4", weight: 800, letterSpacing: 22 },
    ],
    slots: [
      { field: "name", x: 800, y: 1012, size: 128, maxWidth: 1120, weight: 900, uppercase: true, shadow: true },
      { field: "phone", x: 800, y: 1142, size: 56, maxWidth: 900, weight: 800, prefix: "☎  " },
    ],
  },
  {
    id: "name-only",
    label: "Name Only",
    tagline: "Big bold centre name",
    fields: ["name"],
    defaultColor: "#ffffff",
    bg: (c, logo) => {
      grad(c, [[0, "#7c3aed"], [0.55, "#c026d3"], [1, "#db2777"]], 0, 0, 1600, 1600);
      circle(c, 240, 300, 300, "rgba(255,255,255,0.10)");
      circle(c, 1400, 1250, 360, "rgba(255,255,255,0.10)");
      circle(c, 1330, 260, 150, "rgba(246,217,138,0.22)");
      ring(c, 742, "rgba(255,255,255,0.75)", 6);
      sparkles(c, 99, 34, "rgba(255,255,255,0.55)", 12);
      drawLogo(c, logo, 800, 405, 250);
    },
    fixed: [
      { text: "AKSHAYA", x: 800, y: 752, size: 196, color: "#ffffff", weight: 900, letterSpacing: 10, maxWidth: 1250 },
      { text: "e-Centre  •  Govt Services", x: 800, y: 1148, size: 54, color: "#fde68a", weight: 700, letterSpacing: 4 },
    ],
    slots: [
      { field: "name", x: 800, y: 958, size: 176, maxWidth: 1240, weight: 900, uppercase: true, shadow: true },
    ],
  },
  {
    id: "labels",
    label: "Contact Labels",
    tagline: "Every detail in its own label",
    fields: ["name", "address", "phone", "email"],
    defaultColor: "#3b2f63",
    bg: (c, logo) => {
      grad(c, [[0, "#fffbeb"], [1, "#fef3c7"]], 0, 0, 0, 1600);
      radialGlow(c, 800, 300, 560, "rgba(245,158,11,0.22)");
      ring(c, 742, "rgba(217,119,6,0.65)", 6);
      ring(c, 712, "rgba(124,58,237,0.30)", 2.5);
      drawLogo(c, logo, 800, 345, 215);
    },
    fixed: [
      { text: "AKSHAYA", x: 800, y: 552, size: 80, color: "#7c3aed", weight: 800, letterSpacing: 22 },
    ],
    slots: [
      {
        field: "name", x: 800, y: 700, size: 92, maxWidth: 980, weight: 900, uppercase: true,
        pill: { w: 1080, h: 138, fill: "#ede9fe", stroke: "#c4b5fd" },
      },
      {
        field: "address", x: 800, y: 862, size: 50, maxWidth: 980, weight: 700,
        pill: { w: 1080, h: 118, fill: "#ffffff", stroke: "#fcd34d" },
      },
      {
        field: "phone", x: 800, y: 1016, size: 60, maxWidth: 980, weight: 800, prefix: "☎  ",
        pill: { w: 1080, h: 118, fill: "#ffffff", stroke: "#fcd34d" },
      },
      {
        field: "email", x: 800, y: 1170, size: 48, maxWidth: 980, weight: 700, prefix: "✉  ",
        pill: { w: 1080, h: 118, fill: "#ffffff", stroke: "#fcd34d" },
      },
    ],
  },
  {
    id: "christmas",
    label: "Christmas",
    tagline: "Tree, snow and festive greeting",
    fields: ["name", "phone"],
    defaultColor: "#ffffff",
    bg: (c, logo) => {
      grad(c, [[0, "#052e22"], [0.6, "#065f46"], [1, "#7f1d1d"]], 0, 0, 0, 1600);
      radialGlow(c, 800, 700, 620, "rgba(250,204,21,0.18)");
      ring(c, 742, "rgba(250,204,21,0.85)", 6);
      snow(c, 1234, 130);
      // Christmas tree
      c.save();
      const tree = (cy: number, w: number, h: number, fill: string) => {
        c.fillStyle = fill;
        c.beginPath();
        c.moveTo(800, cy - h / 2);
        c.lineTo(800 - w / 2, cy + h / 2);
        c.lineTo(800 + w / 2, cy + h / 2);
        c.closePath();
        c.fill();
      };
      tree(645, 430, 360, "#16a34a");
      tree(775, 560, 400, "#15803d");
      tree(912, 680, 430, "#166534");
      c.fillStyle = "#92400e";
      c.fillRect(768, 1105, 64, 70);
      const baubles: [number, number, string][] = [
        [760, 605, "#ef4444"], [845, 685, "#facc15"], [720, 775, "#38bdf8"],
        [880, 825, "#ef4444"], [800, 905, "#facc15"], [680, 965, "#f472b6"],
        [920, 985, "#38bdf8"], [790, 1035, "#ef4444"],
      ];
      for (const [x, y, col] of baubles) circle(c, x, y, 21, col);
      c.restore();
      star(c, 800, 462, 48, "#facc15");
      drawLogo(c, logo, 800, 238, 118);
    },
    fixed: [
      { text: "Merry Christmas", x: 800, y: 378, size: 98, color: "#fde68a", weight: 800, maxWidth: 1050 },
    ],
    slots: [
      { field: "name", x: 800, y: 1248, size: 96, maxWidth: 1100, weight: 900, uppercase: true, prefix: "AKSHAYA ", shadow: true },
      { field: "phone", x: 800, y: 1360, size: 52, maxWidth: 900, weight: 800, prefix: "☎  " },
    ],
  },
  {
    id: "onam",
    label: "Onam",
    tagline: "Pookalam with Malayalam greeting",
    fields: ["name", "address"],
    defaultColor: "#7f1d1d",
    bg: (c, logo) => {
      grad(c, [[0, "#fff7ed"], [1, "#ffedd5"]], 0, 0, 0, 1600);
      ring(c, 742, "rgba(185,28,28,0.7)", 6);
      ring(c, 712, "rgba(217,119,6,0.55)", 2.5);
      // Pookalam: concentric petal rings
      const petalRing = (r: number, count: number, petalR: number, colors: string[], phase = 0) => {
        for (let i = 0; i < count; i++) {
          const a = phase + (i / count) * Math.PI * 2;
          circle(c, 800 + Math.cos(a) * r, 500 + Math.sin(a) * r, petalR, colors[i % colors.length]);
        }
      };
      circle(c, 800, 500, 268, "#fef3c7");
      petalRing(238, 36, 34, ["#dc2626", "#f59e0b"]);
      petalRing(182, 28, 30, ["#facc15", "#ffffff"], 0.11);
      petalRing(128, 20, 26, ["#db2777", "#f97316"], 0.2);
      circle(c, 800, 500, 92, "#fef9c3");
      drawLogo(c, logo, 800, 500, 150);
    },
    fixed: [
      { text: "ഓണം ആശംസകൾ", x: 800, y: 905, size: 104, color: "#b91c1c", weight: 800, maxWidth: 1100 },
    ],
    slots: [
      { field: "name", x: 800, y: 1048, size: 108, maxWidth: 1160, weight: 900, uppercase: true, prefix: "AKSHAYA " },
      { field: "address", x: 800, y: 1172, size: 52, maxWidth: 1050, weight: 700, fixedColor: "#92400e" },
    ],
  },
  {
    id: "eid",
    label: "Eid",
    tagline: "Crescent moon and stars",
    fields: ["name", "phone"],
    defaultColor: "#ffffff",
    bg: (c, logo) => {
      grad(c, [[0, "#082f49"], [0.6, "#0c4a6e"], [1, "#134e4a"]], 0, 0, 0, 1600);
      radialGlow(c, 800, 430, 560, "rgba(250,204,21,0.20)");
      ring(c, 742, "rgba(250,204,21,0.8)", 6);
      sparkles(c, 555, 44, "rgba(254,240,138,0.8)", 13);
      // Crescent
      c.save();
      c.fillStyle = "#facc15";
      c.beginPath();
      c.arc(800, 440, 175, 0, Math.PI * 2);
      c.fill();
      c.globalCompositeOperation = "destination-out";
      c.beginPath();
      c.arc(872, 392, 152, 0, Math.PI * 2);
      c.fill();
      c.restore();
      // repaint sky inside the cut so it matches the gradient roughly
      c.save();
      c.globalCompositeOperation = "destination-over";
      grad(c, [[0, "#082f49"], [0.6, "#0c4a6e"], [1, "#134e4a"]], 0, 0, 0, 1600);
      c.restore();
      star(c, 955, 330, 40, "#fde68a");
      drawLogo(c, logo, 800, 252, 120);
    },
    fixed: [
      { text: "Eid Mubarak", x: 800, y: 772, size: 128, color: "#fde68a", weight: 800, maxWidth: 1100 },
    ],
    slots: [
      { field: "name", x: 800, y: 948, size: 112, maxWidth: 1160, weight: 900, uppercase: true, prefix: "AKSHAYA ", shadow: true },
      {
        field: "phone", x: 800, y: 1082, size: 56, maxWidth: 760, weight: 800,
        prefix: "☎  ", fixedColor: "#082f49",
        pill: { w: 820, h: 118, fill: "#facc15" },
      },
    ],
  },
  {
    id: "new-year",
    label: "New Year",
    tagline: "Golden 2027 with fireworks",
    fields: ["name", "phone", "email"],
    defaultColor: "#ffffff",
    bg: (c, logo) => {
      grad(c, [[0, "#0f172a"], [0.6, "#1e1b4b"], [1, "#4c1d95"]], 0, 0, 0, 1600);
      ring(c, 742, "rgba(246,217,138,0.9)", 6);
      const firework = (cx: number, cy: number, color: string, seed: number) => {
        c.save();
        c.strokeStyle = color;
        c.lineWidth = 6;
        c.lineCap = "round";
        for (let i = 0; i < 18; i++) {
          const a = (i / 18) * Math.PI * 2 + seed;
          c.beginPath();
          c.moveTo(cx + Math.cos(a) * 42, cy + Math.sin(a) * 42);
          c.lineTo(cx + Math.cos(a) * 128, cy + Math.sin(a) * 128);
          c.stroke();
          circle(c, cx + Math.cos(a) * 142, cy + Math.sin(a) * 142, 8, color);
        }
        c.restore();
      };
      firework(330, 360, "#f472b6", 0.2);
      firework(1270, 330, "#38bdf8", 0.5);
      firework(1260, 1300, "#facc15", 0.1);
      firework(330, 1320, "#a78bfa", 0.35);
      sparkles(c, 2027, 36, "rgba(255,255,255,0.6)", 11);
      drawLogo(c, logo, 800, 330, 190);
    },
    fixed: [
      { text: "Happy New Year", x: 800, y: 548, size: 104, color: "#ffffff", weight: 800, maxWidth: 1150 },
      { text: "2027", x: 800, y: 738, size: 250, color: "#f6d98a", weight: 900, letterSpacing: 16, maxWidth: 1000 },
    ],
    slots: [
      { field: "name", x: 800, y: 950, size: 104, maxWidth: 1160, weight: 900, uppercase: true, prefix: "AKSHAYA ", shadow: true },
      { field: "phone", x: 800, y: 1072, size: 56, maxWidth: 900, weight: 800, prefix: "☎  " },
      { field: "email", x: 800, y: 1170, size: 47, maxWidth: 1050, weight: 600, prefix: "✉  ", fixedColor: "#cbd5e1" },
    ],
  },
];

/* ---------- text rendering ---------- */

function measure(c: CanvasRenderingContext2D, text: string, weight: number, size: number, ls: number) {
  c.font = fontFor(text, weight, size);
  return c.measureText(text).width + ls * Math.max(0, text.length - 1);
}

function fitSize(
  c: CanvasRenderingContext2D,
  text: string,
  weight: number,
  baseSize: number,
  maxWidth: number,
  ls: number
) {
  let size = baseSize;
  while (size > 26 && measure(c, text, weight, size, ls) > maxWidth) size -= 4;
  return size;
}

function drawCentered(
  c: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  weight: number,
  size: number,
  color: string,
  ls: number,
  shadow = false
) {
  c.save();
  c.font = fontFor(text, weight, size);
  c.fillStyle = color;
  c.textAlign = "center";
  c.textBaseline = "middle";
  try {
    (c as unknown as { letterSpacing: string }).letterSpacing = `${ls}px`;
  } catch {
    /* older engines: spacing is decorative only */
  }
  if (shadow) {
    c.shadowColor = "rgba(0,0,0,0.38)";
    c.shadowBlur = 18;
    c.shadowOffsetY = 6;
  }
  // letterSpacing shifts the visual centre; nudge back by half a step.
  c.fillText(text, x + ls / 2, y);
  c.restore();
  return measure(c, text, weight, size, ls);
}

function wrapTwoLines(c: CanvasRenderingContext2D, text: string, weight: number, size: number, maxWidth: number) {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length < 2) return null;
  let best: [string, string] | null = null;
  let bestScore = Infinity;
  for (let i = 1; i < words.length; i++) {
    const a = words.slice(0, i).join(" ");
    const b = words.slice(i).join(" ");
    const wa = measure(c, a, weight, size, 0);
    const wb = measure(c, b, weight, size, 0);
    if (wa > maxWidth || wb > maxWidth) continue;
    const score = Math.abs(wa - wb);
    if (score < bestScore) {
      bestScore = score;
      best = [a, b];
    }
  }
  return best;
}

export function drawDp(
  canvas: HTMLCanvasElement,
  template: DpTemplate,
  values: DpValues,
  style: DpStyle,
  logo: HTMLImageElement | null,
  opts: { guides?: boolean; selected?: DpField | null } = {}
): DpTextRect[] {
  const size = canvas.width;
  const c = canvas.getContext("2d");
  if (!c) return [];
  c.save();
  c.clearRect(0, 0, size, size);
  c.scale(size / DP_SIZE, size / DP_SIZE);

  template.bg(c, logo);

  for (const f of template.fixed) {
    if (!f.text || f.size <= 0) continue;
    const weight = f.weight ?? 800;
    const ls = f.letterSpacing ?? 0;
    const fitted = fitSize(c, f.text, weight, f.size, f.maxWidth ?? 1250, ls);
    drawCentered(c, f.text, f.x, f.y, weight, fitted, f.color, ls);
  }

  const rects: DpTextRect[] = [];
  for (const slot of template.slots) {
    const raw = (values[slot.field] || "").trim();
    if (!raw) continue;
    const offset = style.offsets[slot.field] || { x: 0, y: 0 };
    const x = slot.x + offset.x;
    const y = slot.y + offset.y;
    const weight = slot.weight ?? 800;
    const ls = slot.letterSpacing ?? 0;
    const text = (slot.prefix || "") + (slot.uppercase ? raw.toUpperCase() : raw);
    const baseSize = slot.size * (style.scales[slot.field] || 1);
    const color = slot.fixedColor || style.color;

    if (slot.pill) {
      c.save();
      if (slot.shadow) {
        c.shadowColor = "rgba(0,0,0,0.3)";
        c.shadowBlur = 24;
        c.shadowOffsetY = 8;
      }
      pillPath(c, x, y, slot.pill.w, slot.pill.h);
      c.fillStyle = slot.pill.fill;
      c.fill();
      if (slot.pill.stroke) {
        c.strokeStyle = slot.pill.stroke;
        c.lineWidth = 4;
        c.stroke();
      }
      c.restore();
    }

    // Long address/email: wrap to two lines instead of shrinking to dust.
    let lines: string[] = [text];
    let fitted = fitSize(c, text, weight, baseSize, slot.maxWidth, ls);
    if ((slot.field === "address" || slot.field === "email") && fitted < baseSize * 0.66) {
      const wrapped = wrapTwoLines(c, text, weight, baseSize * 0.92, slot.maxWidth);
      if (wrapped) {
        lines = wrapped;
        fitted = Math.min(
          fitSize(c, wrapped[0], weight, baseSize * 0.92, slot.maxWidth, ls),
          fitSize(c, wrapped[1], weight, baseSize * 0.92, slot.maxWidth, ls)
        );
      }
    }

    const lineH = fitted * 1.18;
    let maxW = 0;
    lines.forEach((line, i) => {
      const ly = y + (i - (lines.length - 1) / 2) * lineH;
      const w = drawCentered(c, line, x, ly, weight, fitted, color, ls, slot.shadow);
      maxW = Math.max(maxW, w);
    });

    const rect: DpTextRect = {
      field: slot.field,
      x: x - Math.max(maxW, slot.pill?.w ?? 0) / 2,
      y: y - Math.max(lineH * lines.length, slot.pill?.h ?? 0) / 2,
      w: Math.max(maxW, slot.pill?.w ?? 0),
      h: Math.max(lineH * lines.length, slot.pill?.h ?? 0),
    };
    rects.push(rect);

    if (opts.guides && opts.selected === slot.field) {
      c.save();
      c.strokeStyle = "rgba(217,70,239,0.95)";
      c.lineWidth = 4;
      c.setLineDash([16, 12]);
      c.strokeRect(rect.x - 14, rect.y - 12, rect.w + 28, rect.h + 24);
      c.restore();
    }
  }

  c.restore();
  return rects;
}
