import type { Filter, Frame, Layout } from "./types";

/**
 * Photostrip renderer shared by the lobby preview, the editor and the final result, so
 * every view is pixel-identical. Remote mode: each slot holds a *pair* (host photo left,
 * guest right). Local mode (`single`): each slot holds one wide 4:3 photo from the one device.
 */

export interface StripPair {
  host: CanvasImageSource | null;
  guest: CanvasImageSource | null;
}

export interface StripInput {
  layout: Layout;
  frame: Frame;
  filter: Filter;
  caption: string;
  names: [string, string];
  /** One photo per slot (local mode) instead of a host/guest pair. */
  single?: boolean;
  date?: Date;
  pairs: (StripPair | null)[];
}

interface Theme {
  bg: string;
  fg: string;
  muted: string;
  empty: string;
  sprockets?: boolean;
}

const THEMES: Record<Frame, Theme> = {
  classic: { bg: "#fbf7f0", fg: "#1d1b19", muted: "#8a8178", empty: "#e7e0d5" },
  noir: { bg: "#121212", fg: "#f4f1ea", muted: "#8f8a83", empty: "#2a2a2a" },
  blush: { bg: "#f6d9df", fg: "#5d1f30", muted: "#a4596c", empty: "#eec3cc" },
  mint: { bg: "#d7efe2", fg: "#1c4634", muted: "#4f8a70", empty: "#bfe2cf" },
  film: { bg: "#1b1917", fg: "#f1e6cf", muted: "#9c907a", empty: "#2c2925", sprockets: true },
};

export const FRAME_SWATCH: Record<Frame, string> = Object.fromEntries(
  Object.entries(THEMES).map(([k, t]) => [k, t.bg]),
) as Record<Frame, string>;

// Base geometry in CSS px; `scale` multiplies everything for output resolution.
const PAD = 28;
const GAP = 14;
const PAIR_GAP = 6;
const FOOTER = 104;

function geometry(layout: Layout, single = false) {
  const cols = layout === "grid" ? 2 : 1;
  const rows = { strip3: 3, strip4: 4, grid: 2 }[layout];
  const photo = layout === "grid" ? 200 : 250; // square photo cell (pair mode)
  const pairW = photo * 2 + PAIR_GAP; // width of one slot
  // Slot height: a square per person, or one 4:3 photo spanning the slot.
  const slotH = single ? Math.round((pairW * 3) / 4) : photo;
  const side = layout === "grid" ? PAD : PAD + 14; // room for film sprockets
  const width = side * 2 + cols * pairW + (cols - 1) * GAP;
  const height = PAD + rows * slotH + (rows - 1) * GAP + FOOTER;
  return { cols, rows, photo, pairW, slotH, side, width, height };
}

export function stripSize(layout: Layout, scale = 1, single = false) {
  const g = geometry(layout, single);
  return { width: Math.round(g.width * scale), height: Math.round(g.height * scale) };
}

// ---- filters (pixel ops, because ctx.filter is missing on older Safari) ----

const filterCache = new WeakMap<object, Map<string, HTMLCanvasElement>>();

function applyFilter(data: Uint8ClampedArray, f: Filter) {
  for (let i = 0; i < data.length; i += 4) {
    let r = data[i];
    let g = data[i + 1];
    let b = data[i + 2];
    switch (f) {
      case "bw": {
        const y = 0.299 * r + 0.587 * g + 0.114 * b;
        const c = (y - 128) * 1.15 + 128; // a bit of contrast
        r = g = b = c;
        break;
      }
      case "warm":
        r = r * 1.08 + 8;
        g = g * 1.02 + 2;
        b = b * 0.9;
        break;
      case "cool":
        r = r * 0.92;
        g = g * 1.0 + 2;
        b = b * 1.08 + 10;
        break;
      case "vintage": {
        const tr = 0.393 * r + 0.769 * g + 0.189 * b;
        const tg = 0.349 * r + 0.686 * g + 0.168 * b;
        const tb = 0.272 * r + 0.534 * g + 0.131 * b;
        r = r * 0.45 + tr * 0.55 + 6;
        g = g * 0.45 + tg * 0.55 + 4;
        b = b * 0.45 + tb * 0.55 - 6;
        // lift blacks for a faded look
        r = r * 0.9 + 20;
        g = g * 0.9 + 18;
        b = b * 0.9 + 16;
        break;
      }
    }
    data[i] = r;
    data[i + 1] = g;
    data[i + 2] = b;
  }
}

/** Center-crops src to a w×h cell (cover) and applies the filter. Cached per image. */
function coverCell(src: CanvasImageSource, cw: number, ch: number, filter: Filter): CanvasImageSource {
  const key = `${filter}:${cw}x${ch}`;
  const cacheable = typeof src === "object" && !(src instanceof HTMLVideoElement);
  if (cacheable) {
    const hit = filterCache.get(src)?.get(key);
    if (hit) return hit;
  }
  const { w, h } = sourceSize(src);
  const c = document.createElement("canvas");
  c.width = cw;
  c.height = ch;
  const ctx = c.getContext("2d", { willReadFrequently: filter !== "none" })!;
  const k = Math.min(w / cw, h / ch);
  const sw = cw * k;
  const sh = ch * k;
  ctx.drawImage(src, (w - sw) / 2, (h - sh) / 2, sw, sh, 0, 0, cw, ch);
  if (filter !== "none") {
    const img = ctx.getImageData(0, 0, cw, ch);
    applyFilter(img.data, filter);
    ctx.putImageData(img, 0, 0);
  }
  if (cacheable) {
    let m = filterCache.get(src);
    if (!m) filterCache.set(src, (m = new Map()));
    m.set(key, c);
  }
  return c;
}

function sourceSize(src: CanvasImageSource): { w: number; h: number } {
  if (src instanceof HTMLVideoElement) return { w: src.videoWidth, h: src.videoHeight };
  if (src instanceof HTMLImageElement) return { w: src.naturalWidth, h: src.naturalHeight };
  const s = src as { width: number | SVGAnimatedLength; height: number | SVGAnimatedLength };
  return { w: Number(s.width), h: Number(s.height) };
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function renderStrip(canvas: HTMLCanvasElement, input: StripInput, scale = 1) {
  const g = geometry(input.layout, input.single);
  const t = THEMES[input.frame] ?? THEMES.classic;
  canvas.width = Math.round(g.width * scale);
  canvas.height = Math.round(g.height * scale);
  const ctx = canvas.getContext("2d")!;
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.imageSmoothingQuality = "high";

  ctx.fillStyle = t.bg;
  ctx.fillRect(0, 0, g.width, g.height);

  if (t.sprockets) {
    ctx.fillStyle = t.fg;
    ctx.globalAlpha = 0.85;
    for (let y = 14; y < g.height - 10; y += 26) {
      roundRect(ctx, 10, y, 12, 14, 3);
      ctx.fill();
      roundRect(ctx, g.width - 22, y, 12, 14, 3);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  const slots = g.cols * g.rows;
  for (let i = 0; i < slots; i++) {
    const col = i % g.cols;
    const row = Math.floor(i / g.cols);
    const x = g.side + col * (g.pairW + GAP);
    const y = PAD + row * (g.slotH + GAP);
    const pair = input.pairs[i] ?? null;
    if (input.single) {
      drawPhoto(ctx, pair?.host ?? null, x, y, g.pairW, g.slotH, scale, input.filter, t, input.names[0]);
    } else {
      drawPhoto(ctx, pair?.host ?? null, x, y, g.photo, g.photo, scale, input.filter, t, input.names[0]);
      const gx = x + g.photo + PAIR_GAP;
      drawPhoto(ctx, pair?.guest ?? null, gx, y, g.photo, g.photo, scale, input.filter, t, input.names[1]);
    }
  }

  // footer
  const fy = PAD + g.rows * g.slotH + (g.rows - 1) * GAP;
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = t.fg;
  ctx.font = `600 26px ui-rounded, "SF Pro Rounded", system-ui, sans-serif`;
  const caption = input.caption.trim() || "snap.bareng";
  ctx.fillText(caption, g.width / 2, fy + 46, g.width - PAD * 2);
  ctx.fillStyle = t.muted;
  ctx.font = `500 14px ui-monospace, SFMono-Regular, Menlo, monospace`;
  const d = input.date ?? new Date();
  const dateStr = `${String(d.getDate()).padStart(2, "0")}.${String(d.getMonth() + 1).padStart(2, "0")}.${d.getFullYear()}`;
  const names = input.names.filter(Boolean).join(" & ");
  ctx.fillText([names, dateStr].filter(Boolean).join("  ·  "), g.width / 2, fy + 74, g.width - PAD * 2);
}

function drawPhoto(
  ctx: CanvasRenderingContext2D,
  src: CanvasImageSource | null,
  x: number,
  y: number,
  w: number,
  h: number,
  scale: number,
  filter: Filter,
  t: Theme,
  label: string,
) {
  ctx.save();
  roundRect(ctx, x, y, w, h, 6);
  ctx.clip();
  if (src && sourceSize(src).w > 0) {
    ctx.drawImage(coverCell(src, Math.round(w * scale), Math.round(h * scale), filter), x, y, w, h);
  } else {
    ctx.fillStyle = t.empty;
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = t.muted;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `600 ${Math.round(Math.min(w, h) / 4)}px system-ui, sans-serif`;
    ctx.fillText((label.trim()[0] ?? "?").toUpperCase(), x + w / 2, y + h / 2);
  }
  ctx.restore();
}

// ---- image loading ----

const images = new Map<string, Promise<HTMLImageElement>>();

export function loadImage(url: string): Promise<HTMLImageElement> {
  let p = images.get(url);
  if (!p) {
    p = new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.decoding = "async";
      img.onload = () => resolve(img);
      img.onerror = () => {
        images.delete(url);
        reject(new Error("Gagal memuat foto"));
      };
      img.src = url;
    });
    images.set(url, p);
  }
  return p;
}

/** Renders at `scale` and returns a PNG, stepping the scale down until it fits maxBytes. */
export async function renderStripPng(input: StripInput, scale = 2, maxBytes = 4 * 1024 * 1024): Promise<Blob> {
  const canvas = document.createElement("canvas");
  for (let s = scale; s >= 1; s -= 0.25) {
    renderStrip(canvas, input, s);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/png"));
    if (!blob) throw new Error("Gagal membuat PNG");
    if (blob.size <= maxBytes || s <= 1) return blob;
  }
  throw new Error("Gagal membuat PNG");
}
