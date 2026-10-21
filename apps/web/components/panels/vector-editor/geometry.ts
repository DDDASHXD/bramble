"use client";

import type { BrushKind, PenPath, PenPoint } from "@workspace/editor-core";

export type EditorTool = "select" | "brush" | "pen" | "eraser";

export type DraftStroke = {
  points: PenPoint[];
};

export type BezierDraft = {
  points: PenPoint[];
  /** Index of the anchor currently being dragged for handles. */
  dragging: number | null;
};

export const SIZE_PRESETS = [2, 4, 8, 16, 32] as const;
export const BRUSH_KINDS: Array<{ id: BrushKind; label: string }> = [
  { id: "round", label: "Round" },
  { id: "square", label: "Square" },
  { id: "soft", label: "Soft" },
];

export const emptyDrawing = (): PenPath => ({
  points: [],
  closed: false,
  color: "#ffffff",
  width: 8,
  brush: "round",
});

export const mirrorHandle = (handle: { x: number; y: number }) => ({
  x: -handle.x,
  y: -handle.y,
});

export const localPoint = (
  clientX: number,
  clientY: number,
  canvas: HTMLCanvasElement | null,
  sequence: { width: number; height: number } | null,
  origin: { x: number; y: number },
  instance: {
    transform: {
      rotation: number;
      scale: { x: number; y: number };
    };
  } | null,
) => {
  if (!canvas || !sequence) return null;
  const rect = canvas.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return null;
  let x = ((clientX - rect.left) / rect.width) * sequence.width - origin.x;
  let y = ((clientY - rect.top) / rect.height) * sequence.height - origin.y;
  if (instance) {
    const angle = (-instance.transform.rotation * Math.PI) / 180;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const scaleX = instance.transform.scale.x || 1;
    const scaleY = instance.transform.scale.y || 1;
    const rotatedX = x * cos - y * sin;
    const rotatedY = x * sin + y * cos;
    x = rotatedX / scaleX;
    y = rotatedY / scaleY;
  }
  return { x, y };
};
