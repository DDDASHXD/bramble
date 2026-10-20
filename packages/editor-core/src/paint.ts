/** Solid or gradient fill used by text, shapes, and sequence backgrounds. */

export type PaintStop = {
  /** 0–1 along the gradient axis. */
  offset: number;
  /** `#rrggbb` (no alpha; use `opacity`). */
  color: string;
  /** 0–1. */
  opacity: number;
};

export type PaintSolid = {
  type: "solid";
  color: string;
};

export type PaintLinear = {
  type: "linear";
  /** Degrees, CSS-like (0 = bottom→top, 90 = left→right). */
  angle: number;
  stops: PaintStop[];
};

export type PaintRadial = {
  type: "radial";
  stops: PaintStop[];
};

export type Paint = PaintSolid | PaintLinear | PaintRadial;

const HEX_RE = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;

export const isPaintObject = (value: unknown): value is Paint => {
  if (!value || typeof value !== "object") return false;
  const type = (value as { type?: unknown }).type;
  return type === "solid" || type === "linear" || type === "radial";
};

export const isSolidPaint = (paint: Paint): paint is PaintSolid =>
  paint.type === "solid";

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

const normalizeHexColor = (input: string, fallback: string) => {
  const raw = input.trim();
  if (!HEX_RE.test(raw.startsWith("#") ? raw : `#${raw}`)) return fallback;
  const withHash = raw.startsWith("#") ? raw : `#${raw}`;
  if (withHash.length === 4) {
    const [, r, g, b] = withHash;
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  return withHash.toLowerCase();
};

const normalizeStops = (stops: unknown, fallbackColor: string): PaintStop[] => {
  if (!Array.isArray(stops) || stops.length === 0) {
    return [
      { offset: 0, color: fallbackColor, opacity: 1 },
      { offset: 1, color: fallbackColor, opacity: 1 },
    ];
  }
  const next = stops
    .map((stop) => {
      if (!stop || typeof stop !== "object") return null;
      const record = stop as Record<string, unknown>;
      const color = normalizeHexColor(
        typeof record.color === "string" ? record.color : fallbackColor,
        fallbackColor,
      );
      const offset = clamp01(
        typeof record.offset === "number" ? record.offset : Number(record.offset) || 0,
      );
      const opacity = clamp01(
        typeof record.opacity === "number"
          ? record.opacity
          : Number(record.opacity) || 1,
      );
      return { offset, color, opacity };
    })
    .filter((stop): stop is PaintStop => Boolean(stop))
    .sort((a, b) => a.offset - b.offset);
  if (next.length === 0) {
    return [
      { offset: 0, color: fallbackColor, opacity: 1 },
      { offset: 1, color: fallbackColor, opacity: 1 },
    ];
  }
  if (next.length === 1) {
    const only = next[0]!;
    return [
      { ...only, offset: 0 },
      { ...only, offset: 1 },
    ];
  }
  return next;
};

export const solidPaint = (color: string): PaintSolid => ({
  type: "solid",
  color: normalizeHexColor(color, "#000000"),
});

export const defaultLinearPaint = (color = "#ffffff"): PaintLinear => ({
  type: "linear",
  angle: 90,
  stops: [
    { offset: 0, color: normalizeHexColor(color, "#ffffff"), opacity: 1 },
    { offset: 1, color: "#000000", opacity: 1 },
  ],
});

export const defaultRadialPaint = (color = "#ffffff"): PaintRadial => ({
  type: "radial",
  stops: [
    { offset: 0, color: normalizeHexColor(color, "#ffffff"), opacity: 1 },
    { offset: 1, color: "#000000", opacity: 1 },
  ],
});

/** Coerce legacy `#hex` strings or partial objects into a valid `Paint`. */
export const normalizePaint = (
  input: Paint | string | null | undefined,
  fallback = "#000000",
): Paint => {
  const fallbackColor = normalizeHexColor(fallback, "#000000");
  if (typeof input === "string") return solidPaint(input || fallbackColor);
  if (!input || typeof input !== "object") return solidPaint(fallbackColor);
  if (input.type === "solid") {
    return solidPaint(
      typeof input.color === "string" ? input.color : fallbackColor,
    );
  }
  if (input.type === "linear") {
    return {
      type: "linear",
      angle:
        typeof input.angle === "number" && Number.isFinite(input.angle)
          ? input.angle
          : 90,
      stops: normalizeStops(input.stops, fallbackColor),
    };
  }
  if (input.type === "radial") {
    return {
      type: "radial",
      stops: normalizeStops(input.stops, fallbackColor),
    };
  }
  return solidPaint(fallbackColor);
};

/** First opaque-ish color for WebGL clear / chrome that needs a single RGB. */
export const solidColor = (
  input: Paint | string | null | undefined,
  fallback = "#000000",
): string => {
  const paint = normalizePaint(input, fallback);
  if (paint.type === "solid") return paint.color;
  const stop =
    paint.stops.find((candidate) => candidate.opacity > 0.01) ?? paint.stops[0];
  return stop?.color ?? fallback;
};

export const paintEquals = (a: Paint, b: Paint) =>
  JSON.stringify(normalizePaint(a)) === JSON.stringify(normalizePaint(b));
