import React from "react";
import { dragBounds } from "@workspace/canvas";
import {
  defaultShapeSize,
  type EditorStore,
  type Sequence,
  type ShapePreset,
  type TimelineItem,
} from "@workspace/editor-core";
import type { Workflow } from "../../media-workflow";

type Point = { x: number; y: number };
type Placed = NonNullable<ReturnType<Workflow["addShape"]>>;

export type PlacementContext = {
  store: EditorStore;
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  sequence: Sequence | null;
  shapeToolPreset: ShapePreset | null;
  addShape: Workflow["addShape"];
  addText: Workflow["addText"];
  addDrawing: Workflow["addDrawing"];
  patchItem: Workflow["patchItem"];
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

const placedItem = (store: EditorStore, placed: Placed) => {
  const sequence = store
    .getState()
    .project?.sequences.find((entry) => entry.id === placed.sequenceId);
  const track = sequence?.tracks.find((entry) => entry.id === placed.trackId);
  return track?.items.find((entry) => entry.id === placed.itemId);
};

const shapeData = (item: TimelineItem) => {
  const data = item.shape?.data;
  if (!data || typeof data !== "object" || Array.isArray(data)) return null;
  return data;
};

const patchShapeBox = (
  ctx: PlacementContext,
  placed: Placed,
  mergeKey: string,
  position: Point,
  width: number,
  height: number,
) => {
  const item = placedItem(ctx.store, placed);
  const data = item?.shape ? shapeData(item) : null;
  if (!item?.shape || !data) return;
  ctx.patchItem(
    placed.sequenceId,
    placed.trackId,
    placed.itemId,
    {
      transform: { ...item.transform, position },
      shape: { ...item.shape, data: { ...data, width, height } },
    },
    { mergeKey, label: "Draw shape" },
  );
};

const patchTextBox = (
  ctx: PlacementContext,
  placed: Placed,
  mergeKey: string,
  position: Point,
  box: { sizing: "auto" } | { sizing: "fixed"; width: number; height: number },
) => {
  const item = placedItem(ctx.store, placed);
  if (!item?.text) return;
  ctx.patchItem(
    placed.sequenceId,
    placed.trackId,
    placed.itemId,
    {
      transform: { ...item.transform, position },
      text:
        box.sizing === "auto"
          ? { ...item.text, sizing: "auto", boxWidth: undefined, boxHeight: undefined }
          : {
              ...item.text,
              sizing: "fixed",
              boxWidth: box.width,
              boxHeight: box.height,
            },
    },
    { mergeKey, label: "Draw text" },
  );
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
  const origin = canvasPoint(ctx.canvasRef.current, sequence, event.clientX, event.clientY);
  const mergeKey = `shape-draw:${crypto.randomUUID()}`;
  const placed = ctx.addShape(
    preset,
    { position: origin, width: 1, height: 1 },
    { mergeKey },
  );
  if (!placed) return true;
  let current = origin;
  const move = (moveEvent: PointerEvent) => {
    if (moveEvent.pointerId !== event.pointerId) return;
    current = canvasPoint(ctx.canvasRef.current, sequence, moveEvent.clientX, moveEvent.clientY);
    const box = dragBounds(origin, current);
    patchShapeBox(ctx, placed, mergeKey, { x: box.x + box.width / 2, y: box.y + box.height / 2 }, box.width, box.height);
  };
  const end = (endEvent: PointerEvent) => {
    if (endEvent.pointerId !== event.pointerId) return;
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", end);
    window.removeEventListener("pointercancel", end);
    if (Math.hypot(current.x - origin.x, current.y - origin.y) < 4) {
      const size = defaultShapeSize(preset);
      patchShapeBox(ctx, placed, mergeKey, origin, size.width, size.height);
    }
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
  const origin = canvasPoint(ctx.canvasRef.current, sequence, event.clientX, event.clientY);
  const mergeKey = `text-draw:${crypto.randomUUID()}`;
  const placed = ctx.addText(
    { position: origin, width: 1, height: 1, sizing: "fixed" },
    { mergeKey },
  );
  if (!placed) return true;
  let current = origin;
  const move = (moveEvent: PointerEvent) => {
    if (moveEvent.pointerId !== event.pointerId) return;
    current = canvasPoint(ctx.canvasRef.current, sequence, moveEvent.clientX, moveEvent.clientY);
    const box = dragBounds(origin, current);
    patchTextBox(
      ctx,
      placed,
      mergeKey,
      { x: box.x + box.width / 2, y: box.y + box.height / 2 },
      { sizing: "fixed", width: box.width, height: box.height },
    );
  };
  const end = (endEvent: PointerEvent) => {
    if (endEvent.pointerId !== event.pointerId) return;
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", end);
    window.removeEventListener("pointercancel", end);
    if (Math.hypot(current.x - origin.x, current.y - origin.y) < 4) {
      patchTextBox(ctx, placed, mergeKey, origin, { sizing: "auto" });
    }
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
