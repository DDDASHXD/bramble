/** Shared artboard fit, zoom, and pan. Both editors write the same session fields. */

export const WHEEL_LINE_PX = 16;
/** Pan speed relative to normalized wheel pixels (1 = 1px pan per 1px delta). */
export const CANVAS_PAN_WHEEL_SCALE = 0.35;
/** Zoom exponent per normalized wheel pixel; mouse notches ~100px → ~8% per step. */
export const CANVAS_ZOOM_WHEEL_SCALE = 0.0025;
/** Cap per-event zoom delta so a single notch never jumps more than ~15%. */
export const CANVAS_ZOOM_WHEEL_MAX_DELTA = 60;

export const MIN_CANVAS_ZOOM = 0.05;
export const MAX_CANVAS_ZOOM = 16;
export const CANVAS_PADDING = 12;
export const RULER_SIZE = 20;

export const clampCanvasZoom = (value: number) =>
  Math.min(MAX_CANVAS_ZOOM, Math.max(MIN_CANVAS_ZOOM, value));

export const normalizeWheelDelta = (event: {
  deltaX: number;
  deltaY: number;
  deltaMode: number;
}) => {
  let { deltaX, deltaY } = event;
  if (event.deltaMode === 1) {
    deltaX *= WHEEL_LINE_PX;
    deltaY *= WHEEL_LINE_PX;
  } else if (event.deltaMode === 2) {
    deltaX *= typeof window !== "undefined" ? window.innerWidth : 800;
    deltaY *= typeof window !== "undefined" ? window.innerHeight : 600;
  }
  return { deltaX, deltaY };
};

export type CanvasLayout = {
  fitScale: number;
  scale: number;
  availableWidth: number;
  availableHeight: number;
  baseLeft: number;
  baseTop: number;
  displayWidth: number;
  displayHeight: number;
  rulerInset: number;
  padding: number;
  left: number;
  top: number;
};

export const computeCanvasLayout = (input: {
  stageWidth: number;
  stageHeight: number;
  artboardWidth: number;
  artboardHeight: number;
  showRulers: boolean;
  canvasFit: boolean;
  canvasZoom: number;
  canvasPan: { x: number; y: number };
}): CanvasLayout => {
  const padding = CANVAS_PADDING;
  const rulerInset = input.showRulers ? RULER_SIZE : 0;
  const availableWidth = Math.max(1, input.stageWidth - rulerInset - padding * 2);
  const availableHeight = Math.max(1, input.stageHeight - rulerInset - padding * 2);
  const fitScale = Math.min(
    1,
    availableWidth / Math.max(1, input.artboardWidth),
    availableHeight / Math.max(1, input.artboardHeight),
  );
  const scale = input.canvasFit ? fitScale : clampCanvasZoom(input.canvasZoom);
  const displayWidth = Math.max(1, input.artboardWidth * scale);
  const displayHeight = Math.max(1, input.artboardHeight * scale);
  const baseLeft = rulerInset + padding + (availableWidth - displayWidth) / 2;
  const baseTop = rulerInset + padding + (availableHeight - displayHeight) / 2;
  return {
    fitScale,
    scale,
    availableWidth,
    availableHeight,
    baseLeft,
    baseTop,
    displayWidth,
    displayHeight,
    rulerInset,
    padding,
    left: baseLeft + input.canvasPan.x,
    top: baseTop + input.canvasPan.y,
  };
};

export const screenToWorld = (
  layout: Pick<CanvasLayout, "left" | "top" | "displayWidth" | "displayHeight">,
  artboard: { width: number; height: number },
  stageX: number,
  stageY: number,
) => ({
  x: ((stageX - layout.left) / Math.max(1, layout.displayWidth)) * artboard.width,
  y: ((stageY - layout.top) / Math.max(1, layout.displayHeight)) * artboard.height,
});

export const worldToScreen = (
  layout: Pick<CanvasLayout, "left" | "top" | "displayWidth" | "displayHeight">,
  artboard: { width: number; height: number },
  worldX: number,
  worldY: number,
) => ({
  x: layout.left + (worldX / Math.max(1, artboard.width)) * layout.displayWidth,
  y: layout.top + (worldY / Math.max(1, artboard.height)) * layout.displayHeight,
});

export const zoomAtPointer = (input: {
  layout: CanvasLayout;
  pan: { x: number; y: number };
  pointerX: number;
  pointerY: number;
  artboardWidth: number;
  artboardHeight: number;
  deltaY: number;
}) => {
  const { layout } = input;
  const worldX =
    ((input.pointerX - (layout.baseLeft + input.pan.x)) / Math.max(1, layout.displayWidth)) *
    input.artboardWidth;
  const worldY =
    ((input.pointerY - (layout.baseTop + input.pan.y)) / Math.max(1, layout.displayHeight)) *
    input.artboardHeight;
  const zoomDelta = Math.max(
    -CANVAS_ZOOM_WHEEL_MAX_DELTA,
    Math.min(CANVAS_ZOOM_WHEEL_MAX_DELTA, input.deltaY),
  );
  const factor = Math.exp(-zoomDelta * CANVAS_ZOOM_WHEEL_SCALE);
  const nextScale = clampCanvasZoom(layout.scale * factor);
  if (Math.abs(nextScale - layout.scale) < 0.0001) return null;
  const nextDisplayWidth = input.artboardWidth * nextScale;
  const nextDisplayHeight = input.artboardHeight * nextScale;
  const nextBaseLeft =
    layout.rulerInset + layout.padding + (layout.availableWidth - nextDisplayWidth) / 2;
  const nextBaseTop =
    layout.rulerInset + layout.padding + (layout.availableHeight - nextDisplayHeight) / 2;
  const nextLeft = input.pointerX - (worldX / input.artboardWidth) * nextDisplayWidth;
  const nextTop = input.pointerY - (worldY / input.artboardHeight) * nextDisplayHeight;
  return {
    canvasFit: false as const,
    canvasZoom: nextScale,
    canvasPan: {
      x: nextLeft - nextBaseLeft,
      y: nextTop - nextBaseTop,
    },
  };
};

export const panFromWheel = (input: {
  pan: { x: number; y: number };
  deltaX: number;
  deltaY: number;
  shiftKey: boolean;
}) => {
  const deltaX = input.shiftKey
    ? input.deltaX !== 0
      ? input.deltaX
      : input.deltaY
    : input.deltaX;
  const deltaY = input.shiftKey ? 0 : input.deltaY;
  if (deltaX === 0 && deltaY === 0) return null;
  return {
    canvasPan: {
      x: input.pan.x - deltaX * CANVAS_PAN_WHEEL_SCALE,
      y: input.pan.y - deltaY * CANVAS_PAN_WHEEL_SCALE,
    },
  };
};
