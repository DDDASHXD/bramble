import { timeToSeconds, type TimelineItem } from "@workspace/editor-core";

export const activeAt = (item: TimelineItem, time: number) =>
  time >= timeToSeconds(item.range.start) &&
  time < timeToSeconds(item.range.start) + timeToSeconds(item.range.duration);

/** Pixel deltas from a typical mouse-wheel notch; trackpads report smaller values. */
export const WHEEL_LINE_PX = 16;
/** Pan speed relative to normalized wheel pixels (1 = 1px pan per 1px delta). */
export const CANVAS_PAN_WHEEL_SCALE = 0.35;
/** Zoom exponent per normalized wheel pixel; mouse notches ~100px → ~8% per step. */
export const CANVAS_ZOOM_WHEEL_SCALE = 0.0025;
/** Cap per-event zoom delta so a single notch never jumps more than ~15%. */
export const CANVAS_ZOOM_WHEEL_MAX_DELTA = 60;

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

export type ResizeHandle = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w";

export const resizeHandles: Array<{
  id: ResizeHandle;
  x: -1 | 0 | 1;
  y: -1 | 0 | 1;
  cursor: string;
}> = [
  { id: "nw", x: -1, y: -1, cursor: "nwse-resize" },
  { id: "n", x: 0, y: -1, cursor: "ns-resize" },
  { id: "ne", x: 1, y: -1, cursor: "nesw-resize" },
  { id: "e", x: 1, y: 0, cursor: "ew-resize" },
  { id: "se", x: 1, y: 1, cursor: "nwse-resize" },
  { id: "s", x: 0, y: 1, cursor: "ns-resize" },
  { id: "sw", x: -1, y: 1, cursor: "nesw-resize" },
  { id: "w", x: -1, y: 0, cursor: "ew-resize" },
];

export const itemCenter = (item: TimelineItem, width: number, height: number) => {
  const x = item.transform.position.x,
    y = item.transform.position.y;
  return { x: x || width / 2, y: y || height / 2 };
};

export const itemBounds = (
  size: { width: number; height: number },
  scale: { x: number; y: number },
  rotation: number,
) => {
  const angle = (rotation * Math.PI) / 180;
  const cos = Math.abs(Math.cos(angle));
  const sin = Math.abs(Math.sin(angle));
  const width = size.width * Math.abs(scale.x);
  const height = size.height * Math.abs(scale.y);
  return {
    width: width * cos + height * sin,
    height: width * sin + height * cos,
  };
};
