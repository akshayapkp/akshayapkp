export interface EditorPage {
  id: string;
  srcIndex: number | null; // null = blank page inserted in the editor
  width: number; // PDF points
  height: number;
  rotate: number; // extra rotation added in the editor (0/90/180/270)
}

export type EditType =
  | "text"
  | "whiteout"
  | "image"
  | "shape"
  | "highlight"
  | "underline"
  | "strikeout"
  | "draw"
  | "note"
  | "link"
  | "field";

/** All coordinates are PDF points, origin at the TOP-left of the page. */
export interface EditItem {
  id: string;
  pageId: string;
  type: EditType;
  x: number;
  y: number;
  w: number;
  h: number;
  text?: string;
  fontSize?: number;
  fontFamily?: string;
  bold?: boolean;
  italic?: boolean;
  color?: string;
  cover?: boolean; // paint a cover rectangle behind the text (in-place edit)
  coverColor?: string;
  imageData?: string; // data URL (png/jpeg)
  shape?: "rect" | "ellipse" | "line" | "arrow" | "check" | "cross";
  fill?: boolean;
  strokeWidth?: number;
  points?: { x: number; y: number }[]; // freehand draw, page coords
  url?: string;
  fieldKind?: "text" | "checkbox" | "dropdown" | "date" | "signature";
  fieldName?: string;
  fieldOptions?: string;
}

export interface ExistingField {
  name: string;
  kind: "text" | "checkbox" | "dropdown" | "other";
  srcIndex: number;
  x: number;
  y: number; // top-left origin
  w: number;
  h: number;
  value: string;
  options?: string[];
}

export const uid = () =>
  Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);

export const hasMalayalam = (s: string) => /[\u0D00-\u0D7F]/.test(s);

export function hexToRgb(hex: string) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || "#000000");
  if (!m) return { r: 0, g: 0, b: 0 };
  const n = parseInt(m[1], 16);
  return { r: ((n >> 16) & 255) / 255, g: ((n >> 8) & 255) / 255, b: (n & 255) / 255 };
}
