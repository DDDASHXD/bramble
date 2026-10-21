import React from "react";
import {
  defaultShapeSize,
  type EditorStore,
  type Sequence,
  type ShapePreset,
} from "@workspace/editor-core";
import type { Workflow } from "../../media-workflow";

export type PlacementDraft = {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
};

type Point = { x: number; y: number };

export type PlacementContext = {
  store: EditorStore;
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  sequence: Sequence | null;
  shapeToolPreset: ShapePreset | null;
  setPlacementDraft: (draft: PlacementDraft | null) => void;
  addShape: Workflow["addShape"];
  addText: Workflow["addText"];
  addDrawing: Workflow["addDrawing"];
};

const canvasPoint = (
  canvas: HTMLCanvasElement | null,
  sequence: Sequence | null,
  clientX: number,
  clientY: number,
): Point => {
  if (!canvas || !sequence) return { x: 0, y: 0 };
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((clientX - rect.left) * sequence.width) / rect.width,
    y: ((clientY - rect.top) * sequence.height) / rect.height,
  };
};

export const shapePlacementFromDrag = (
  preset: ShapePreset,
  origin: Point,
  end: Point,
) => {
  const dx = end.x - origin.x;
  const dy = end.y - origin.y;
  if (Math.hypot(dx, dy) < 4) {
    const size = defaultShapeSize(preset);
    return {
      position: origin,
      width: size.width,
      height: size.height,
    };
  }
  return {
    position: { x: (origin.x + end.x) / 2, y: (origin.y + end.y) / 2 },
    width: Math.max(8, Math.abs(dx)),
    height: Math.max(8, Math.abs(dy)),
  };
};

export const textPlacementFromDrag = (origin: Point, end: Point) => {
  const dx = end.x - origin.x;
  const dy = end.y - origin.y;
  if (Math.hypot(dx, dy) < 4) {
    return {
      position: origin,
      sizing: "auto" as const,
    };
  }
  return {
    position: { x: (origin.x + end.x) / 2, y: (origin.y + end.y) / 2 },
    width: Math.max(8, Math.abs(dx)),
    height: Math.max(8, Math.abs(dy)),
    sizing: "fixed" as const,
  };
};

export const beginShapePlacement = (
  event: React.PointerEvent<HTMLCanvasElement>,
  ctx: PlacementContext,
) => {
  if (
    ctx.store.getState().session.activeTool !== "shape" ||
    !ctx.shapeToolPreset ||
    !ctx.canvasRef.current ||
    !ctx.sequence
  )
    return false;
  event.preventDefault();
  const preset = ctx.shapeToolPreset;
  const sequence = ctx.sequence;
  const origin = canvasPoint(
    ctx.canvasRef.current,
    sequence,
    event.clientX,
    event.clientY,
  );
  let current = origin;
  ctx.setPlacementDraft({ x0: origin.x, y0: origin.y, x1: origin.x, y1: origin.y });
  const move = (moveEvent: PointerEvent) => {
    if (moveEvent.pointerId !== event.pointerId) return;
    current = canvasPoint(
      ctx.canvasRef.current,
      sequence,
      moveEvent.clientX,
      moveEvent.clientY,
    );
    ctx.setPlacementDraft({
      x0: origin.x,
      y0: origin.y,
      x1: current.x,
      y1: current.y,
    });
  };
  const end = (endEvent: PointerEvent) => {
    if (endEvent.pointerId !== event.pointerId) return;
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", end);
    window.removeEventListener("pointercancel", end);
    ctx.setPlacementDraft(null);
    ctx.addShape(preset, shapePlacementFromDrag(preset, origin, current));
  };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", end);
  window.addEventListener("pointercancel", end);
  return true;
};

export const beginTextPlacement = (
  event: React.PointerEvent<HTMLCanvasElement>,
  ctx: PlacementContext,
) => {
  if (
    ctx.store.getState().session.activeTool !== "text" ||
    !ctx.canvasRef.current ||
    !ctx.sequence
  )
    return false;
  event.preventDefault();
  const sequence = ctx.sequence;
  const origin = canvasPoint(
    ctx.canvasRef.current,
    sequence,
    event.clientX,
    event.clientY,
  );
  let current = origin;
  ctx.setPlacementDraft({ x0: origin.x, y0: origin.y, x1: origin.x, y1: origin.y });
  const move = (moveEvent: PointerEvent) => {
    if (moveEvent.pointerId !== event.pointerId) return;
    current = canvasPoint(
      ctx.canvasRef.current,
      sequence,
      moveEvent.clientX,
      moveEvent.clientY,
    );
    ctx.setPlacementDraft({
      x0: origin.x,
      y0: origin.y,
      x1: current.x,
      y1: current.y,
    });
  };
  const end = (endEvent: PointerEvent) => {
    if (endEvent.pointerId !== event.pointerId) return;
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", end);
    window.removeEventListener("pointercancel", end);
    ctx.setPlacementDraft(null);
    ctx.addText(textPlacementFromDrag(origin, current));
  };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", end);
  window.addEventListener("pointercancel", end);
  return true;
};

export const beginDrawing = (
  event: React.PointerEvent<HTMLCanvasElement>,
  ctx: PlacementContext,
) => {
  if (
    ctx.store.getState().session.activeTool !== "pen" ||
    !ctx.canvasRef.current ||
    !ctx.sequence
  )
    return false;
  event.preventDefault();
  const rect = ctx.canvasRef.current.getBoundingClientRect();
  const sequence = ctx.sequence;
  const origin = {
    x: ((event.clientX - rect.left) * sequence.width) / rect.width,
    y: ((event.clientY - rect.top) * sequence.height) / rect.height,
  };
  const created = ctx.addDrawing({
    position: origin,
    drawing: { points: [], closed: false, color: "#ffffff", width: 8 },
  });
  return Boolean(created);
};
