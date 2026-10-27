import type { Paint, TimelineItem } from "@workspace/editor-core";
import { drawingSize, renderVectorScene, strokePenPath, vectorSceneSize } from "@workspace/editor-core";
import { applyPaint } from "../paint";
import { drawTextContent, textItemSize } from "../text-layout";

const cache = new Map<string, { signature: string; canvas: HTMLCanvasElement }>();

const getCanvas = (key: string, width: number, height: number, signature: string) => {
  const w = Math.max(1, Math.ceil(width));
  const h = Math.max(1, Math.ceil(height));
  const existing = cache.get(key);
  if (
    existing &&
    existing.signature === signature &&
    existing.canvas.width === w &&
    existing.canvas.height === h
  )
    return existing.canvas;
  const canvas = existing?.canvas ?? document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  cache.set(key, { signature, canvas });
  return canvas;
};

export const rasterizeTextItem = (item: TimelineItem): HTMLCanvasElement | null => {
  if (!item.text || typeof document === "undefined") return null;
  const size = textItemSize(item);
  const signature = JSON.stringify(item.text);
  const canvas = getCanvas(`text:${item.id}`, size.width, size.height, signature);
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.save();
  ctx.translate(canvas.width / 2, canvas.height / 2);
  drawTextContent(ctx, item.text);
  ctx.restore();
  return canvas;
};

export const rasterizeShapeItem = (item: TimelineItem): HTMLCanvasElement | null => {
  if (!item.shape || typeof document === "undefined") return null;
  const data = item.shape.data as {
    width?: number;
    height?: number;
    fill?: Paint | string;
    stroke?: Paint | string;
    strokeWidth?: number;
    sides?: number;
    arrowEnd?: boolean;
  };
  const width = data.width ?? 340;
  const height = data.height ?? 340;
  const pad = Math.max(0, data.strokeWidth ?? 0) + 2;
  const signature = `${item.shape.kind}:${JSON.stringify(data)}`;
  const canvas = getCanvas(
    `shape:${item.id}`,
    width + pad * 2,
    height + pad * 2,
    signature,
  );
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.save();
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.beginPath();
  if (item.shape.kind === "ellipse")
    ctx.ellipse(0, 0, width / 2, height / 2, 0, 0, Math.PI * 2);
  else if (item.shape.kind === "polygon") {
    const sides = Math.max(3, Math.round(data.sides ?? 5));
    for (let index = 0; index < sides; index += 1) {
      const angle = -Math.PI / 2 + (index * Math.PI * 2) / sides;
      const point = {
        x: (Math.cos(angle) * width) / 2,
        y: (Math.sin(angle) * height) / 2,
      };
      if (index === 0) ctx.moveTo(point.x, point.y);
      else ctx.lineTo(point.x, point.y);
    }
    ctx.closePath();
  } else if (item.shape.kind === "line") {
    const startX = -width / 2;
    const endX = width / 2;
    ctx.moveTo(startX, 0);
    ctx.lineTo(endX, 0);
    if (data.arrowEnd) {
      const headLength = Math.min(width * 0.25, Math.max(24, height * 0.35));
      const headHeight = Math.min(height / 2, headLength * 0.65);
      ctx.moveTo(endX - headLength, -headHeight);
      ctx.lineTo(endX, 0);
      ctx.lineTo(endX - headLength, headHeight);
    }
  } else ctx.rect(-width / 2, -height / 2, width, height);
  const bounds = { x: -width / 2, y: -height / 2, w: width, h: height };
  if (item.shape.kind !== "line") {
    applyPaint(ctx, data.fill ?? "#ffffff", bounds);
    ctx.fill();
  }
  if (item.shape.kind === "line" || (data.strokeWidth ?? 0) > 0) {
    applyPaint(ctx, data.stroke ?? "#000000", bounds, "stroke");
    ctx.lineWidth = data.strokeWidth ?? 0;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.stroke();
  }
  ctx.restore();
  return canvas;
};

export const rasterizeDrawingItem = (
  item: TimelineItem,
): HTMLCanvasElement | null => {
  if (!item.drawing?.points.length || typeof document === "undefined") return null;
  const size = drawingSize(item.drawing);
  const signature = JSON.stringify(item.drawing);
  const canvas = getCanvas(
    `drawing:${item.id}`,
    size.width,
    size.height,
    signature,
  );
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.save();
  ctx.translate(canvas.width / 2, canvas.height / 2);
  strokePenPath(ctx, item.drawing);
  ctx.restore();
  return canvas;
};

export const rasterizeVectorItem = (
  item: TimelineItem,
  images?: (assetId: string) => CanvasImageSource | null,
): HTMLCanvasElement | null => {
  if (!item.vector || typeof document === "undefined") return null;
  const size = vectorSceneSize(item.vector);
  const signature = JSON.stringify(item.vector);
  const canvas = getCanvas(`vector:${item.id}`, size.width, size.height, signature);
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  renderVectorScene(ctx, item.vector, images);
  return canvas;
};

export const clearLayerRasterCache = () => {
  cache.clear();
};
