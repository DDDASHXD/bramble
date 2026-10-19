export const GAP_EQUAL_EPSILON = 1;

export type AxisBox = {
  left: number;
  top: number;
  right: number;
  bottom: number;
};

export type SpacingAxis = "x" | "y";

export type CanvasLayoutItem = {
  id: string;
  trackId: string;
  position: { x: number; y: number };
  scale: { x: number; y: number };
  rotation: number;
  size: { width: number; height: number };
  box: AxisBox;
};

export type GapBand = {
  box: AxisBox;
  gap: number;
  axis: SpacingAxis;
  fromId: string;
  toId: string;
};

export const boxWidth = (box: AxisBox) => box.right - box.left;
export const boxHeight = (box: AxisBox) => box.bottom - box.top;
export const boxCenterX = (box: AxisBox) => (box.left + box.right) / 2;
export const boxCenterY = (box: AxisBox) => (box.top + box.bottom) / 2;

export const unionBoxes = (boxes: AxisBox[]): AxisBox | null => {
  if (!boxes.length) return null;
  return boxes.reduce((acc, box) => ({
    left: Math.min(acc.left, box.left),
    top: Math.min(acc.top, box.top),
    right: Math.max(acc.right, box.right),
    bottom: Math.max(acc.bottom, box.bottom),
  }));
};

export const boxesIntersect = (a: AxisBox, b: AxisBox) =>
  a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

export const pointInBox = (x: number, y: number, box: AxisBox) =>
  x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;

export const normalizeMarquee = (
  x0: number,
  y0: number,
  x1: number,
  y1: number,
): AxisBox => ({
  left: Math.min(x0, x1),
  top: Math.min(y0, y1),
  right: Math.max(x0, x1),
  bottom: Math.max(y0, y1),
});

export const boxFromCenterSize = (
  x: number,
  y: number,
  width: number,
  height: number,
): AxisBox => ({
  left: x - width / 2,
  top: y - height / 2,
  right: x + width / 2,
  bottom: y + height / 2,
});

export const dominantSpacingAxis = (items: CanvasLayoutItem[]): SpacingAxis => {
  if (items.length < 2) return "x";
  const xs = items.map((item) => boxCenterX(item.box));
  const ys = items.map((item) => boxCenterY(item.box));
  const spanX = Math.max(...xs) - Math.min(...xs);
  const spanY = Math.max(...ys) - Math.min(...ys);
  return spanX >= spanY ? "x" : "y";
};

export const sortByAxis = (items: CanvasLayoutItem[], axis: SpacingAxis) =>
  [...items].sort((a, b) =>
    axis === "x" ? a.box.left - b.box.left : a.box.top - b.box.top,
  );

export const consecutiveGaps = (sorted: CanvasLayoutItem[], axis: SpacingAxis) => {
  const gaps: number[] = [];
  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted[i - 1]!;
    const next = sorted[i]!;
    gaps.push(
      axis === "x"
        ? next.box.left - prev.box.right
        : next.box.top - prev.box.bottom,
    );
  }
  return gaps;
};

export const averageGap = (gaps: number[]) =>
  gaps.length ? gaps.reduce((sum, gap) => sum + gap, 0) / gaps.length : 0;

export const gapsAreEqual = (gaps: number[], epsilon = GAP_EQUAL_EPSILON) =>
  gaps.length > 0 && gaps.every((gap) => Math.abs(gap - gaps[0]!) <= epsilon);

export const alignColumnPositions = (items: CanvasLayoutItem[]) => {
  const x = items.reduce((sum, item) => sum + item.position.x, 0) / items.length;
  return new Map(items.map((item) => [item.id, { x, y: item.position.y }]));
};

export const alignRowPositions = (items: CanvasLayoutItem[]) => {
  const y = items.reduce((sum, item) => sum + item.position.y, 0) / items.length;
  return new Map(items.map((item) => [item.id, { x: item.position.x, y }]));
};

export const distributeSpacing = (
  items: CanvasLayoutItem[],
  gap?: number,
): {
  positions: Map<string, { x: number; y: number }>;
  axis: SpacingAxis;
  gap: number;
} => {
  const axis = dominantSpacingAxis(items);
  const sorted = sortByAxis(items, axis);
  const target = gap ?? averageGap(consecutiveGaps(sorted, axis));
  const positions = new Map<string, { x: number; y: number }>();
  if (!sorted.length) return { positions, axis, gap: target };
  const first = sorted[0]!;
  positions.set(first.id, { ...first.position });
  let cursor = axis === "x" ? first.box.right : first.box.bottom;
  for (let i = 1; i < sorted.length; i++) {
    const item = sorted[i]!;
    const extent = axis === "x" ? boxWidth(item.box) : boxHeight(item.box);
    const start = cursor + target;
    const delta = start - (axis === "x" ? item.box.left : item.box.top);
    positions.set(item.id, {
      x: item.position.x + (axis === "x" ? delta : 0),
      y: item.position.y + (axis === "y" ? delta : 0),
    });
    cursor = start + extent;
  }
  return { positions, axis, gap: target };
};

const overlapOrSpan = (a0: number, a1: number, b0: number, b1: number) => {
  const overlapStart = Math.max(a0, b0);
  const overlapEnd = Math.min(a1, b1);
  if (overlapEnd > overlapStart) return { start: overlapStart, end: overlapEnd };
  return { start: Math.min(a0, b0), end: Math.max(a1, b1) };
};

export const spacingBands = (items: CanvasLayoutItem[]): GapBand[] => {
  if (items.length < 2) return [];
  const axis = dominantSpacingAxis(items);
  const sorted = sortByAxis(items, axis);
  const gaps = consecutiveGaps(sorted, axis);
  const bands: GapBand[] = [];
  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted[i - 1]!;
    const next = sorted[i]!;
    const gap = gaps[i - 1]!;
    const cross =
      axis === "x"
        ? overlapOrSpan(
            prev.box.top,
            prev.box.bottom,
            next.box.top,
            next.box.bottom,
          )
        : overlapOrSpan(
            prev.box.left,
            prev.box.right,
            next.box.left,
            next.box.right,
          );
    const alongStart =
      axis === "x"
        ? Math.min(prev.box.right, next.box.left)
        : Math.min(prev.box.bottom, next.box.top);
    const alongEnd =
      axis === "x"
        ? Math.max(prev.box.right, next.box.left)
        : Math.max(prev.box.bottom, next.box.top);
    const box: AxisBox =
      axis === "x"
        ? {
            left: alongStart,
            right: alongEnd,
            top: cross.start,
            bottom: cross.end,
          }
        : {
            left: cross.start,
            right: cross.end,
            top: alongStart,
            bottom: alongEnd,
          };
    bands.push({
      box,
      gap,
      axis,
      fromId: prev.id,
      toId: next.id,
    });
  }
  return bands;
};

export const hitBoxForGap = (band: GapBand, minSize = 16): AxisBox => {
  const cx = boxCenterX(band.box);
  const cy = boxCenterY(band.box);
  const width = Math.max(minSize, Math.abs(boxWidth(band.box)));
  const height = Math.max(minSize, Math.abs(boxHeight(band.box)));
  return {
    left: cx - width / 2,
    right: cx + width / 2,
    top: cy - height / 2,
    bottom: cy + height / 2,
  };
};
