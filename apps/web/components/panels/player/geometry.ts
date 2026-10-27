import { timeToSeconds, type TimelineItem } from "@workspace/editor-core";

export {
  CANVAS_PAN_WHEEL_SCALE,
  CANVAS_ZOOM_WHEEL_MAX_DELTA,
  CANVAS_ZOOM_WHEEL_SCALE,
  normalizeWheelDelta,
  resizeHandles,
  type ResizeHandle,
} from "@workspace/canvas";

export const activeAt = (item: TimelineItem, time: number) =>
  time >= timeToSeconds(item.range.start) &&
  time < timeToSeconds(item.range.start) + timeToSeconds(item.range.duration);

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
