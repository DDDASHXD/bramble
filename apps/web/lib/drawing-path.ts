import type { BrushKind, PenPath, PenPoint } from "@workspace/editor-core";

export const drawingStrokeWidth = (drawing: PenPath | undefined) =>
  Math.max(1, drawing?.width ?? 8);

export const drawingBounds = (drawing: PenPath | undefined) => {
  const points = drawing?.points ?? [];
  if (!points.length) {
    return { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0 };
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const include = (x: number, y: number) => {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  };
  for (const point of points) {
    include(point.x, point.y);
    if (point.handleIn) include(point.x + point.handleIn.x, point.y + point.handleIn.y);
    if (point.handleOut)
      include(point.x + point.handleOut.x, point.y + point.handleOut.y);
  }
  const pad = drawingStrokeWidth(drawing) / 2;
  return {
    minX: minX - pad,
    minY: minY - pad,
    maxX: maxX + pad,
    maxY: maxY + pad,
    width: Math.max(0, maxX - minX) + pad * 2,
    height: Math.max(0, maxY - minY) + pad * 2,
  };
};

export const drawingSize = (drawing: PenPath | undefined) => {
  const bounds = drawingBounds(drawing);
  return {
    width: Math.max(20, bounds.width),
    height: Math.max(20, bounds.height),
  };
};

/** Shift anchors so the padded bbox center sits at the origin. */
export const normalizeDrawingPath = (drawing: PenPath): {
  drawing: PenPath;
  offset: { x: number; y: number };
} => {
  if (!drawing.points.length) {
    return { drawing, offset: { x: 0, y: 0 } };
  }
  const bounds = drawingBounds(drawing);
  const offset = {
    x: (bounds.minX + bounds.maxX) / 2,
    y: (bounds.minY + bounds.maxY) / 2,
  };
  if (Math.abs(offset.x) < 0.01 && Math.abs(offset.y) < 0.01) {
    return { drawing, offset: { x: 0, y: 0 } };
  }
  return {
    offset,
    drawing: {
      ...drawing,
      points: drawing.points.map((point) => ({
        ...point,
        x: point.x - offset.x,
        y: point.y - offset.y,
      })),
    },
  };
};

export const applyBrushStyle = (
  ctx: CanvasRenderingContext2D,
  brush: BrushKind | undefined,
  color: string,
  width: number,
) => {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.shadowColor = "transparent";
  ctx.shadowBlur = 0;
  ctx.globalAlpha = 1;
  if (brush === "square") {
    ctx.lineCap = "square";
    ctx.lineJoin = "miter";
  } else if (brush === "soft") {
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.shadowColor = color;
    ctx.shadowBlur = Math.max(2, width * 0.85);
    ctx.globalAlpha = 0.85;
  } else {
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
  }
};

export const strokePenPath = (
  ctx: CanvasRenderingContext2D,
  drawing: PenPath,
  options?: { draft?: boolean },
) => {
  const points = drawing.points;
  if (!points.length) return;
  ctx.save();
  applyBrushStyle(
    ctx,
    drawing.brush,
    drawing.color ?? "#ffffff",
    drawingStrokeWidth(drawing),
  );
  ctx.beginPath();
  let started = false;
  let previous: PenPoint | null = null;
  for (let index = 0; index < points.length; index += 1) {
    const point = points[index];
    if (!point) continue;
    if (!started || point.pressure === 0) {
      ctx.moveTo(point.x, point.y);
      started = true;
      previous = point;
      continue;
    }
    const out = previous?.handleOut;
    const incoming = point.handleIn;
    if (out || incoming) {
      ctx.bezierCurveTo(
        previous!.x + (out?.x ?? 0),
        previous!.y + (out?.y ?? 0),
        point.x + (incoming?.x ?? 0),
        point.y + (incoming?.y ?? 0),
        point.x,
        point.y,
      );
    } else {
      ctx.lineTo(point.x, point.y);
    }
    previous = point;
  }
  if (drawing.closed && !options?.draft) ctx.closePath();
  ctx.stroke();
  ctx.restore();
};

/** Remove anchors within radius; split remaining runs into subpaths. */
export const eraseNearPoint = (
  drawing: PenPath,
  x: number,
  y: number,
  radius: number,
): PenPath => {
  if (!drawing.points.length) return drawing;
  const keep: PenPoint[] = [];
  let gap = true;
  for (const point of drawing.points) {
    if (Math.hypot(point.x - x, point.y - y) <= radius) {
      gap = true;
      continue;
    }
    if (gap) {
      keep.push({ ...point, pressure: keep.length ? 0 : point.pressure });
      gap = false;
    } else {
      keep.push(point);
    }
  }
  return { ...drawing, points: keep };
};
