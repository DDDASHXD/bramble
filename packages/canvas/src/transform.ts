import type { ResizeHandle } from "./handles";
import { resizeHandleById } from "./handles";
import { snapMovePosition, snapResize, type ActiveSnapLines, type SnapGuideSet } from "./snapping";

export const snappedMoveDelta = (input: {
  origin: { x: number; y: number };
  current: { x: number; y: number };
  center: { x: number; y: number };
  size: { width: number; height: number };
  guides: SnapGuideSet;
  thresholdX: number;
  thresholdY: number;
  snapping: boolean;
}): { dx: number; dy: number; lines: ActiveSnapLines | null } => {
  const dx = input.current.x - input.origin.x;
  const dy = input.current.y - input.origin.y;
  if (!input.snapping) return { dx, dy, lines: null };
  const snapped = snapMovePosition(
    { x: input.center.x + dx, y: input.center.y + dy },
    input.size,
    input.guides,
    input.thresholdX,
    input.thresholdY,
  );
  return {
    dx: snapped.position.x - input.center.x,
    dy: snapped.position.y - input.center.y,
    lines: snapped.lines,
  };
};

/** Axis-aligned box from a pointer drag. Size is the pointer span, at least 1. */
export const dragBounds = (
  origin: { x: number; y: number },
  current: { x: number; y: number },
) => ({
  x: Math.min(origin.x, current.x),
  y: Math.min(origin.y, current.y),
  width: Math.max(1, Math.abs(current.x - origin.x)),
  height: Math.max(1, Math.abs(current.y - origin.y)),
});

/** Degrees for a rotate handle. 0 points up, matching the vector artboard. */
export const rotationFromPointer = (
  pointer: { x: number; y: number },
  center: { x: number; y: number },
) => (Math.atan2(pointer.y - center.y, pointer.x - center.x) * 180) / Math.PI + 90;

/** Scale factors for an axis-aligned box dragged from a fixed opposite edge. */
export const scaleAboutFixed = (input: {
  origin: { x: number; y: number };
  current: { x: number; y: number };
  fixed: { x: number; y: number };
  handleX: -1 | 0 | 1;
  handleY: -1 | 0 | 1;
}) => {
  const startX = input.origin.x - input.fixed.x;
  const startY = input.origin.y - input.fixed.y;
  return {
    sx:
      input.handleX === 0 || Math.abs(startX) <= 1
        ? 1
        : (input.current.x - input.fixed.x) / startX,
    sy:
      input.handleY === 0 || Math.abs(startY) <= 1
        ? 1
        : (input.current.y - input.fixed.y) / startY,
  };
};

export type OrientedResizeInput = {
  handle: ResizeHandle;
  pointer: { x: number; y: number };
  origin: { x: number; y: number };
  position: { x: number; y: number };
  size: { width: number; height: number };
  scale: { x: number; y: number };
  rotation: number;
  freeAspect: boolean;
  fromCenter: boolean;
  snapping: boolean;
  guides: SnapGuideSet;
  thresholdX: number;
  thresholdY: number;
};

/** Resize an oriented box the way the player canvas does, including snap. */
export const resizeOrientedBox = (input: OrientedResizeInput) => {
  const handle = resizeHandleById(input.handle);
  const angle = (input.rotation * Math.PI) / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const worldDx = input.pointer.x - input.origin.x;
  const worldDy = input.pointer.y - input.origin.y;
  const localDx = (worldDx * cos + worldDy * sin) * (input.fromCenter ? 2 : 1);
  const localDy = (-worldDx * sin + worldDy * cos) * (input.fromCenter ? 2 : 1);
  const scaleSignX = Math.sign(input.scale.x) || 1;
  const scaleSignY = Math.sign(input.scale.y) || 1;
  const oldWidth = input.size.width * Math.abs(input.scale.x);
  const oldHeight = input.size.height * Math.abs(input.scale.y);
  const minWidth = input.size.width * 0.05;
  const minHeight = input.size.height * 0.05;
  const unconstrainedWidth =
    handle.x === 0 ? oldWidth : Math.max(minWidth, oldWidth + handle.x * localDx);
  const unconstrainedHeight =
    handle.y === 0 ? oldHeight : Math.max(minHeight, oldHeight + handle.y * localDy);
  const widthFactor = unconstrainedWidth / oldWidth;
  const heightFactor = unconstrainedHeight / oldHeight;
  const factor =
    handle.x === 0
      ? heightFactor
      : handle.y === 0
        ? widthFactor
        : Math.abs(widthFactor - 1) >= Math.abs(heightFactor - 1)
          ? widthFactor
          : heightFactor;
  let newWidth = input.freeAspect ? unconstrainedWidth : oldWidth * factor;
  let newHeight = input.freeAspect ? unconstrainedHeight : oldHeight * factor;
  const centerLocalX = handle.x === 0 ? 0 : (handle.x * (newWidth - oldWidth)) / 2;
  const centerLocalY = handle.y === 0 ? 0 : (handle.y * (newHeight - oldHeight)) / 2;
  let nextPosition = {
    x: input.position.x + (input.fromCenter ? 0 : centerLocalX * cos - centerLocalY * sin),
    y: input.position.y + (input.fromCenter ? 0 : centerLocalX * sin + centerLocalY * cos),
  };
  let lines: ActiveSnapLines | null = null;
  if (input.snapping) {
    const snapped = snapResize({
      handleX: handle.x,
      handleY: handle.y,
      position: nextPosition,
      width: newWidth,
      height: newHeight,
      minWidth,
      minHeight,
      rotation: input.rotation,
      freeAspect: input.freeAspect,
      fromCenter: input.fromCenter,
      aspectWidth: oldWidth,
      aspectHeight: oldHeight,
      guides: input.guides,
      thresholdX: input.thresholdX,
      thresholdY: input.thresholdY,
      pointer: input.pointer,
    });
    nextPosition = snapped.position;
    newWidth = snapped.width;
    newHeight = snapped.height;
    lines = snapped.lines;
  }
  return {
    position: nextPosition,
    width: newWidth,
    height: newHeight,
    scale: {
      x: (newWidth / input.size.width) * scaleSignX,
      y: (newHeight / input.size.height) * scaleSignY,
    },
    lines,
  };
};
