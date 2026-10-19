/** Pixel deltas from a typical mouse-wheel notch; trackpads report smaller values. */
export const WHEEL_LINE_PX = 16;
/** Zoom exponent per normalized wheel pixel; mouse notches ~100px → ~8% per step. */
export const ZOOM_WHEEL_SCALE = 0.0025;
/** Cap per-event zoom delta so a single notch never jumps more than ~15%. */
export const ZOOM_WHEEL_MAX_DELTA = 60;

export const normalizeWheelDelta = (event: WheelEvent) => {
  let { deltaX, deltaY } = event;
  if (event.deltaMode === WheelEvent.DOM_DELTA_LINE) {
    deltaX *= WHEEL_LINE_PX;
    deltaY *= WHEEL_LINE_PX;
  } else if (event.deltaMode === WheelEvent.DOM_DELTA_PAGE) {
    deltaX *= typeof window !== "undefined" ? window.innerWidth : 800;
    deltaY *= typeof window !== "undefined" ? window.innerHeight : 600;
  }
  return { deltaX, deltaY };
};

/** Exponential zoom factor from a normalized wheel deltaY (pinch / Ctrl+scroll). */
export const zoomFactorFromWheelDelta = (deltaY: number) => {
  const zoomDelta = Math.max(
    -ZOOM_WHEEL_MAX_DELTA,
    Math.min(ZOOM_WHEEL_MAX_DELTA, deltaY),
  );
  return Math.exp(-zoomDelta * ZOOM_WHEEL_SCALE);
};
