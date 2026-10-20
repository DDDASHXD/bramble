import {
  normalizePaint,
  type Paint,
  type PaintStop,
} from "@workspace/editor-core";

export type PaintBounds = { x: number; y: number; w: number; h: number };

const hexToRgba = (hex: string, opacity: number) => {
  const raw = hex.replace(/^#/, "");
  const full =
    raw.length === 3
      ? [...raw].map((digit) => digit + digit).join("")
      : raw.padEnd(6, "0").slice(0, 6);
  const value = Number.parseInt(full, 16);
  if (!Number.isFinite(value)) return `rgba(0, 0, 0, ${opacity})`;
  const r = (value >> 16) & 255;
  const g = (value >> 8) & 255;
  const b = value & 255;
  return `rgba(${r}, ${g}, ${b}, ${opacity})`;
};

const addStops = (gradient: CanvasGradient, stops: PaintStop[]) => {
  for (const stop of stops) {
    gradient.addColorStop(
      Math.min(1, Math.max(0, stop.offset)),
      hexToRgba(stop.color, stop.opacity),
    );
  }
};

/**
 * Sets `fillStyle` or `strokeStyle` from a `Paint` over the given bounds.
 * Linear angles follow CSS (`0` = bottom→top, `90` = left→right).
 * Radial is centered in bounds and reaches the corner.
 */
export const applyPaint = (
  ctx: CanvasRenderingContext2D,
  paint: Paint | string | null | undefined,
  bounds: PaintBounds,
  target: "fill" | "stroke" = "fill",
) => {
  const normalized = normalizePaint(paint, "#000000");
  let style: string | CanvasGradient = "#000000";
  if (normalized.type === "solid") {
    style = normalized.color;
  } else if (normalized.type === "linear") {
    const { x, y, w, h } = bounds;
    const cx = x + w / 2;
    const cy = y + h / 2;
    const rad = (normalized.angle * Math.PI) / 180;
    const dx = Math.sin(rad);
    const dy = -Math.cos(rad);
    const half = Math.hypot(w, h) / 2;
    const gradient = ctx.createLinearGradient(
      cx - dx * half,
      cy - dy * half,
      cx + dx * half,
      cy + dy * half,
    );
    addStops(gradient, normalized.stops);
    style = gradient;
  } else {
    const { x, y, w, h } = bounds;
    const cx = x + w / 2;
    const cy = y + h / 2;
    const radius = Math.hypot(w / 2, h / 2);
    const gradient = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(1, radius));
    addStops(gradient, normalized.stops);
    style = gradient;
  }
  if (target === "fill") ctx.fillStyle = style;
  else ctx.strokeStyle = style;
};

/** CSS background for swatches / previews (not for canvas). */
export const paintCssBackground = (
  paint: Paint | string | null | undefined,
  fallback = "#000000",
): string => {
  const normalized = normalizePaint(paint, fallback);
  if (normalized.type === "solid") return normalized.color;
  const stops = normalized.stops
    .map(
      (stop) =>
        `${hexToRgba(stop.color, stop.opacity)} ${Math.round(stop.offset * 100)}%`,
    )
    .join(", ");
  if (normalized.type === "linear") {
    return `linear-gradient(${normalized.angle}deg, ${stops})`;
  }
  return `radial-gradient(circle, ${stops})`;
};

/** Rasterize a paint into a canvas covering `width` × `height` (origin top-left). */
export const rasterizePaint = (
  paint: Paint | string | null | undefined,
  width: number,
  height: number,
): HTMLCanvasElement | null => {
  if (typeof document === "undefined") return null;
  const w = Math.max(1, Math.ceil(width));
  const h = Math.max(1, Math.ceil(height));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  applyPaint(ctx, paint, { x: 0, y: 0, w, h });
  ctx.fillRect(0, 0, w, h);
  return canvas;
};

export const isTransparentBackgroundCss = (value: string) =>
  value === "transparent" ||
  value === "rgba(0, 0, 0, 0)" ||
  value === "rgba(0,0,0,0)";
