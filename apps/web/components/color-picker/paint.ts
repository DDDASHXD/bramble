import {
  solidPaint,
  type Paint,
  type PaintStop,
} from "@workspace/editor-core";

type PaintLinearOrRadial = Extract<Paint, { type: "linear" | "radial" }>;

export const activeColorFromPaint = (
  paint: Paint,
  stopIndex: number,
): { color: string; opacity: number } => {
  if (paint.type === "solid") return { color: paint.color, opacity: 1 };
  const stop = paint.stops[stopIndex] ?? paint.stops[0];
  return {
    color: stop?.color ?? "#ffffff",
    opacity: stop?.opacity ?? 1,
  };
};

export const withActiveColor = (
  paint: Paint,
  stopIndex: number,
  color: string,
  opacity?: number,
): Paint => {
  if (paint.type === "solid") return solidPaint(color);
  const stops = paint.stops.map((stop, index) =>
    index === stopIndex
      ? {
          ...stop,
          color,
          opacity: opacity ?? stop.opacity,
        }
      : stop,
  );
  return paint.type === "linear"
    ? { ...paint, stops }
    : { ...paint, stops };
};

export const withStopField = (
  paint: PaintLinearOrRadial,
  stopIndex: number,
  patch: Partial<PaintStop>,
): Paint => {
  const stops = paint.stops.map((stop, index) =>
    index === stopIndex ? { ...stop, ...patch } : stop,
  );
  return { ...paint, stops };
};
