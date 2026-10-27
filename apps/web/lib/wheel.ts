/** Shared wheel normalization. Canvas zoom uses the same curve as the artboard viewport. */

export {
  CANVAS_ZOOM_WHEEL_MAX_DELTA as ZOOM_WHEEL_MAX_DELTA,
  CANVAS_ZOOM_WHEEL_SCALE as ZOOM_WHEEL_SCALE,
  WHEEL_LINE_PX,
  normalizeWheelDelta,
} from "@workspace/canvas";
import {
  CANVAS_ZOOM_WHEEL_MAX_DELTA,
  CANVAS_ZOOM_WHEEL_SCALE,
} from "@workspace/canvas";

/** Exponential zoom factor from a normalized wheel deltaY (pinch / Ctrl+scroll). */
export const zoomFactorFromWheelDelta = (deltaY: number) => {
  const zoomDelta = Math.max(
    -CANVAS_ZOOM_WHEEL_MAX_DELTA,
    Math.min(CANVAS_ZOOM_WHEEL_MAX_DELTA, deltaY),
  );
  return Math.exp(-zoomDelta * CANVAS_ZOOM_WHEEL_SCALE);
};
