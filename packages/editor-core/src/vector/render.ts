import type { PenPoint, VectorNode, VectorScene } from "../model";
import { normalizePaint, type Paint } from "../paint";
import { childNodes, pathBounds } from "./geometry";

export type VectorImageSource = CanvasImageSource;

const hexToRgba = (hex: string, opacity: number) => {
  const raw = hex.replace(/^#/, "");
  const full = raw.length === 3 ? [...raw].map((digit) => digit + digit).join("") : raw.padEnd(6, "0").slice(0, 6);
  const value = Number.parseInt(full, 16);
  if (!Number.isFinite(value)) return `rgba(0,0,0,${opacity})`;
  return `rgba(${(value >> 16) & 255}, ${(value >> 8) & 255}, ${value & 255}, ${opacity})`;
};

const applyPaint = (
  ctx: CanvasRenderingContext2D,
  paint: Paint | string | null | undefined,
  bounds: { x: number; y: number; w: number; h: number },
  target: "fill" | "stroke",
) => {
  const normalized = normalizePaint(paint, "#000000");
  let style: string | CanvasGradient = "#000000";
  if (normalized.type === "solid") style = normalized.color;
  else if (normalized.type === "linear") {
    const { x, y, w, h } = bounds;
    const cx = x + w / 2;
    const cy = y + h / 2;
    const rad = (normalized.angle * Math.PI) / 180;
    const dx = Math.sin(rad);
    const dy = -Math.cos(rad);
    const half = Math.hypot(w, h) / 2;
    const gradient = ctx.createLinearGradient(cx - dx * half, cy - dy * half, cx + dx * half, cy + dy * half);
    for (const stop of normalized.stops) {
      gradient.addColorStop(Math.min(1, Math.max(0, stop.offset)), hexToRgba(stop.color, stop.opacity));
    }
    style = gradient;
  } else {
    const { x, y, w, h } = bounds;
    const gradient = ctx.createRadialGradient(
      x + w / 2,
      y + h / 2,
      0,
      x + w / 2,
      y + h / 2,
      Math.max(1, Math.hypot(w / 2, h / 2)),
    );
    for (const stop of normalized.stops) {
      gradient.addColorStop(Math.min(1, Math.max(0, stop.offset)), hexToRgba(stop.color, stop.opacity));
    }
    style = gradient;
  }
  if (target === "fill") ctx.fillStyle = style;
  else ctx.strokeStyle = style;
};

const tracePoints = (
  ctx: CanvasRenderingContext2D,
  points: PenPoint[],
  closed: boolean,
) => {
  let started = false;
  let previous: PenPoint | null = null;
  for (const point of points) {
    if (!started || point.pressure === 0) {
      if (previous?.closeSubpath) ctx.closePath();
      ctx.moveTo(point.x, point.y);
      started = true;
      previous = point;
      continue;
    }
    const out = previous?.handleOut;
    const incoming = point.handleIn;
    if ((out && (out.x || out.y)) || (incoming && (incoming.x || incoming.y))) {
      ctx.bezierCurveTo(
        (previous?.x ?? point.x) + (out?.x ?? 0),
        (previous?.y ?? point.y) + (out?.y ?? 0),
        point.x + (incoming?.x ?? 0),
        point.y + (incoming?.y ?? 0),
        point.x,
        point.y,
      );
    } else {
      ctx.lineTo(point.x, point.y);
    }
    if (point.closeSubpath) ctx.closePath();
    previous = point;
  }
  if (closed) ctx.closePath();
};

const paintNode = (
  ctx: CanvasRenderingContext2D,
  node: VectorNode,
  images?: (assetId: string) => VectorImageSource | null,
) => {
  if (node.type === "group") return;
  const bounds =
    node.type === "line"
      ? { x: Math.min(0, node.x2), y: Math.min(0, node.y2), w: Math.abs(node.x2) || 1, h: Math.abs(node.y2) || 1 }
      : node.type === "path"
        ? (() => {
            const box = pathBounds(node.points);
            return { x: box.x, y: box.y, w: Math.max(box.width, 1), h: Math.max(box.height, 1) };
          })()
        : { x: 0, y: 0, w: node.width, h: node.height };
  ctx.beginPath();
  if (node.type === "rectangle") {
    const radius = Math.max(0, node.cornerRadius);
    if (radius && ctx.roundRect) ctx.roundRect(0, 0, node.width, node.height, radius);
    else ctx.rect(0, 0, node.width, node.height);
  } else if (node.type === "ellipse") {
    ctx.ellipse(node.width / 2, node.height / 2, Math.max(0, node.width / 2), Math.max(0, node.height / 2), 0, 0, Math.PI * 2);
  } else if (node.type === "polygon") {
    const sides = Math.max(3, Math.round(node.sides));
    for (let index = 0; index < sides; index += 1) {
      const angle = -Math.PI / 2 + (index * Math.PI * 2) / sides;
      const x = node.width / 2 + (Math.cos(angle) * node.width) / 2;
      const y = node.height / 2 + (Math.sin(angle) * node.height) / 2;
      if (index === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  } else if (node.type === "line") {
    ctx.moveTo(0, 0);
    ctx.lineTo(node.x2, node.y2);
  } else if (node.type === "path") {
    tracePoints(ctx, node.points, node.closed);
  } else if (node.type === "text") {
    const style = node.text.style;
    const family = /[^\w-]/.test(style.fontFamily)
      ? `"${style.fontFamily.replaceAll('"', "")}"`
      : style.fontFamily;
    ctx.font = `${style.fontWeight} ${style.fontSize}px ${family}`;
    ctx.textBaseline = "top";
    applyPaint(ctx, style.color, bounds, "fill");
    const lines = node.text.content.split("\n");
    lines.forEach((line, index) => {
      ctx.fillText(line, 0, index * style.fontSize * 1.2);
    });
    return;
  } else if (node.type === "image") {
    const image = images?.(node.assetId);
    if (image) ctx.drawImage(image, 0, 0, node.width, node.height);
    else {
      ctx.fillStyle = "#d4d4d4";
      ctx.fillRect(0, 0, node.width, node.height);
    }
    return;
  }
  if (node.type !== "line" && node.fill) {
    applyPaint(ctx, node.fill, bounds, "fill");
    ctx.fill(node.type === "path" && node.fillRule === "evenodd" ? "evenodd" : "nonzero");
  }
  if (node.stroke && node.stroke.width > 0) {
    applyPaint(ctx, node.stroke.paint, bounds, "stroke");
    ctx.lineWidth = node.stroke.width;
    ctx.lineCap = node.stroke.cap;
    ctx.lineJoin = node.stroke.join;
    ctx.setLineDash(node.stroke.dash ?? []);
    ctx.stroke();
    ctx.setLineDash([]);
  }
};

const drawNode = (
  ctx: CanvasRenderingContext2D,
  scene: VectorScene,
  node: VectorNode,
  images?: (assetId: string) => VectorImageSource | null,
) => {
  if (!node.visible) return;
  ctx.save();
  ctx.globalAlpha *= Math.max(0, Math.min(1, node.opacity));
  const transform = node.transform;
  ctx.translate(transform.position.x, transform.position.y);
  ctx.rotate((transform.rotation * Math.PI) / 180);
  ctx.scale(transform.scale.x || 1, transform.scale.y || 1);
  paintNode(ctx, node, images);
  for (const child of childNodes(scene, node.id)) drawNode(ctx, scene, child, images);
  ctx.restore();
};

export const renderVectorScene = (
  ctx: CanvasRenderingContext2D,
  scene: VectorScene,
  images?: (assetId: string) => VectorImageSource | null,
) => {
  for (const node of childNodes(scene, null)) drawNode(ctx, scene, node, images);
};
