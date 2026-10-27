/** Canvas move/resize snapping against frame edges, item bounds, and user guides. */

import type { CanvasGuide } from "@workspace/editor-core";

export type { CanvasGuide };

export type SnapGuideSet = {
  vertical: number[];
  horizontal: number[];
};

export type ActiveSnapLines = {
  vertical: number | null;
  horizontal: number | null;
};

export type ItemSnapBounds = {
  left: number;
  right: number;
  top: number;
  bottom: number;
  centerX: number;
  centerY: number;
};

const SNAP_EPSILON = 0.001;

export const createGuideId = () =>
  `guide-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

export const collectFrameGuides = (width: number, height: number): SnapGuideSet => ({
  vertical: [0, width / 2, width],
  horizontal: [0, height / 2, height],
});

export const boundsFromCenterSize = (
  centerX: number,
  centerY: number,
  width: number,
  height: number,
): ItemSnapBounds => ({
  left: centerX - width / 2,
  right: centerX + width / 2,
  top: centerY - height / 2,
  bottom: centerY + height / 2,
  centerX,
  centerY,
});

export const mergeGuideSets = (...sets: SnapGuideSet[]): SnapGuideSet => {
  const vertical = new Set<number>();
  const horizontal = new Set<number>();
  for (const set of sets) {
    for (const value of set.vertical) vertical.add(value);
    for (const value of set.horizontal) horizontal.add(value);
  }
  return {
    vertical: [...vertical],
    horizontal: [...horizontal],
  };
};

export const guidesFromCanvasGuides = (guides: CanvasGuide[]): SnapGuideSet => ({
  vertical: guides
    .filter((guide) => guide.orientation === "vertical")
    .map((guide) => guide.position),
  horizontal: guides
    .filter((guide) => guide.orientation === "horizontal")
    .map((guide) => guide.position),
});

export const guidesFromItemBounds = (bounds: ItemSnapBounds): SnapGuideSet => ({
  vertical: [bounds.left, bounds.centerX, bounds.right],
  horizontal: [bounds.top, bounds.centerY, bounds.bottom],
});

/** Closest guide for any of the anchors, within threshold. */
export const findAxisSnap = (
  anchors: number[],
  guides: number[],
  threshold: number,
): { delta: number; guide: number | null } => {
  let bestDelta = 0;
  let bestDistance = threshold;
  let bestGuide: number | null = null;
  for (const anchor of anchors) {
    for (const guide of guides) {
      const delta = guide - anchor;
      const distance = Math.abs(delta);
      if (distance <= bestDistance + SNAP_EPSILON) {
        if (
          distance < bestDistance - SNAP_EPSILON ||
          bestGuide === null ||
          Math.abs(delta) < Math.abs(bestDelta)
        ) {
          bestDistance = distance;
          bestDelta = delta;
          bestGuide = guide;
        }
      }
    }
  }
  return bestGuide === null
    ? { delta: 0, guide: null }
    : { delta: bestDelta, guide: bestGuide };
};

/** Snap a single guide line position to the nearest target on its axis. */
export const snapGuidePosition = (
  position: number,
  targets: number[],
  threshold: number,
): { position: number; guide: number | null } => {
  const result = findAxisSnap([position], targets, threshold);
  return result.guide === null
    ? { position, guide: null }
    : { position: position + result.delta, guide: result.guide };
};

export const snapMovePosition = (
  position: { x: number; y: number },
  size: { width: number; height: number },
  guides: SnapGuideSet,
  thresholdX: number,
  thresholdY: number,
): { position: { x: number; y: number }; lines: ActiveSnapLines } => {
  const bounds = boundsFromCenterSize(
    position.x,
    position.y,
    size.width,
    size.height,
  );
  const xSnap = findAxisSnap(
    [bounds.left, bounds.centerX, bounds.right],
    guides.vertical,
    thresholdX,
  );
  const ySnap = findAxisSnap(
    [bounds.top, bounds.centerY, bounds.bottom],
    guides.horizontal,
    thresholdY,
  );
  return {
    position: {
      x: position.x + xSnap.delta,
      y: position.y + ySnap.delta,
    },
    lines: {
      vertical: xSnap.guide,
      horizontal: ySnap.guide,
    },
  };
};

const snapScalar = (
  value: number,
  guides: number[],
  threshold: number,
): { value: number; guide: number | null } => {
  const result = findAxisSnap([value], guides, threshold);
  return result.guide === null
    ? { value, guide: null }
    : { value: value + result.delta, guide: result.guide };
};

export type ResizeSnapInput = {
  handleX: -1 | 0 | 1;
  handleY: -1 | 0 | 1;
  position: { x: number; y: number };
  width: number;
  height: number;
  minWidth: number;
  minHeight: number;
  rotation: number;
  freeAspect: boolean;
  fromCenter: boolean;
  /** Original aspect width/height before this gesture step. */
  aspectWidth: number;
  aspectHeight: number;
  guides: SnapGuideSet;
  thresholdX: number;
  thresholdY: number;
  /** Pointer in sequence space — used when the item is rotated. */
  pointer: { x: number; y: number };
};

export type ResizeSnapResult = {
  position: { x: number; y: number };
  width: number;
  height: number;
  lines: ActiveSnapLines;
};

/**
 * Snap a resize result so moving edges (or the active handle when rotated)
 * magnet to frame edges, centers, other items, and user guides.
 */
export const snapResize = (input: ResizeSnapInput): ResizeSnapResult => {
  const rotated = Math.abs(input.rotation % 360) > 0.5;
  if (rotated) {
    return snapResizeRotated(input);
  }
  return snapResizeAxisAligned(input);
};

const snapResizeRotated = (input: ResizeSnapInput): ResizeSnapResult => {
  let { width, height } = input;
  let position = { ...input.position };
  const lines: ActiveSnapLines = { vertical: null, horizontal: null };
  const angle = (input.rotation * Math.PI) / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);

  const handleLocalX = (input.handleX * width) / 2;
  const handleLocalY = (input.handleY * height) / 2;
  let handleWorldX = position.x + handleLocalX * cos - handleLocalY * sin;
  let handleWorldY = position.y + handleLocalX * sin + handleLocalY * cos;

  if (input.handleX !== 0) {
    const snapped = snapScalar(handleWorldX, input.guides.vertical, input.thresholdX);
    if (snapped.guide !== null) {
      lines.vertical = snapped.guide;
      const dx = snapped.value - handleWorldX;
      if (input.fromCenter) {
        const projected = dx * cos + 0 * sin;
        width = Math.max(input.minWidth, width + input.handleX * projected * 2);
      } else {
        position = { x: position.x + dx / 2, y: position.y };
        const localDx = dx * cos + 0 * sin;
        width = Math.max(input.minWidth, width + input.handleX * localDx);
      }
      const nextLocalX = (input.handleX * width) / 2;
      const nextLocalY = (input.handleY * height) / 2;
      handleWorldX = position.x + nextLocalX * cos - nextLocalY * sin;
      handleWorldY = position.y + nextLocalX * sin + nextLocalY * cos;
    }
  }

  if (input.handleY !== 0) {
    const snapped = snapScalar(handleWorldY, input.guides.horizontal, input.thresholdY);
    if (snapped.guide !== null) {
      lines.horizontal = snapped.guide;
      const dy = snapped.value - handleWorldY;
      if (input.fromCenter) {
        const projected = -dy * sin + dy * cos;
        height = Math.max(input.minHeight, height + input.handleY * projected * 2);
      } else {
        position = { x: position.x, y: position.y + dy / 2 };
        const localDy = -dy * sin + dy * cos;
        height = Math.max(input.minHeight, height + input.handleY * localDy);
      }
    }
  }

  if (!input.freeAspect && input.handleX !== 0 && input.handleY !== 0) {
    const aspect = input.aspectWidth / Math.max(SNAP_EPSILON, input.aspectHeight);
    const widthFactor = width / input.aspectWidth;
    const heightFactor = height / input.aspectHeight;
    if (Math.abs(widthFactor - 1) >= Math.abs(heightFactor - 1)) {
      height = Math.max(input.minHeight, width / aspect);
    } else {
      width = Math.max(input.minWidth, height * aspect);
    }
  }

  return { position, width, height, lines };
};

const snapResizeAxisAligned = (input: ResizeSnapInput): ResizeSnapResult => {
  let width = input.width;
  let height = input.height;
  let left = input.position.x - width / 2;
  let right = input.position.x + width / 2;
  let top = input.position.y - height / 2;
  let bottom = input.position.y + height / 2;
  const lines: ActiveSnapLines = { vertical: null, horizontal: null };
  const centerX = input.position.x;
  const centerY = input.position.y;

  if (input.handleX === 1) {
    const snapped = snapScalar(right, input.guides.vertical, input.thresholdX);
    if (snapped.guide !== null) {
      lines.vertical = snapped.guide;
      if (input.fromCenter) {
        width = Math.max(input.minWidth, Math.abs(snapped.value - centerX) * 2);
        left = centerX - width / 2;
        right = centerX + width / 2;
      } else {
        right = snapped.value;
        width = Math.max(input.minWidth, right - left);
        right = left + width;
      }
    }
  } else if (input.handleX === -1) {
    const snapped = snapScalar(left, input.guides.vertical, input.thresholdX);
    if (snapped.guide !== null) {
      lines.vertical = snapped.guide;
      if (input.fromCenter) {
        width = Math.max(input.minWidth, Math.abs(centerX - snapped.value) * 2);
        left = centerX - width / 2;
        right = centerX + width / 2;
      } else {
        left = snapped.value;
        width = Math.max(input.minWidth, right - left);
        left = right - width;
      }
    }
  }

  if (input.handleY === 1) {
    const snapped = snapScalar(bottom, input.guides.horizontal, input.thresholdY);
    if (snapped.guide !== null) {
      lines.horizontal = snapped.guide;
      if (input.fromCenter) {
        height = Math.max(input.minHeight, Math.abs(snapped.value - centerY) * 2);
        top = centerY - height / 2;
        bottom = centerY + height / 2;
      } else {
        bottom = snapped.value;
        height = Math.max(input.minHeight, bottom - top);
        bottom = top + height;
      }
    }
  } else if (input.handleY === -1) {
    const snapped = snapScalar(top, input.guides.horizontal, input.thresholdY);
    if (snapped.guide !== null) {
      lines.horizontal = snapped.guide;
      if (input.fromCenter) {
        height = Math.max(input.minHeight, Math.abs(centerY - snapped.value) * 2);
        top = centerY - height / 2;
        bottom = centerY + height / 2;
      } else {
        top = snapped.value;
        height = Math.max(input.minHeight, bottom - top);
        top = bottom - height;
      }
    }
  }

  if (!input.freeAspect) {
    const aspect = input.aspectWidth / Math.max(SNAP_EPSILON, input.aspectHeight);
    if (input.handleX !== 0 && input.handleY === 0) {
      const nextHeight = Math.max(input.minHeight, width / aspect);
      if (input.fromCenter) {
        height = nextHeight;
        top = centerY - height / 2;
        bottom = centerY + height / 2;
      } else {
        const delta = nextHeight - height;
        height = nextHeight;
        top -= delta / 2;
        bottom = top + height;
      }
    } else if (input.handleY !== 0 && input.handleX === 0) {
      const nextWidth = Math.max(input.minWidth, height * aspect);
      if (input.fromCenter) {
        width = nextWidth;
        left = centerX - width / 2;
        right = centerX + width / 2;
      } else {
        const delta = nextWidth - width;
        width = nextWidth;
        left -= delta / 2;
        right = left + width;
      }
    } else if (input.handleX !== 0 && input.handleY !== 0) {
      const widthFactor = width / input.aspectWidth;
      const heightFactor = height / input.aspectHeight;
      if (Math.abs(widthFactor - 1) >= Math.abs(heightFactor - 1)) {
        const nextHeight = Math.max(input.minHeight, width / aspect);
        if (input.fromCenter) {
          height = nextHeight;
          top = centerY - height / 2;
          bottom = centerY + height / 2;
        } else if (input.handleY === 1) {
          height = nextHeight;
          bottom = top + height;
        } else {
          height = nextHeight;
          top = bottom - height;
        }
      } else {
        const nextWidth = Math.max(input.minWidth, height * aspect);
        if (input.fromCenter) {
          width = nextWidth;
          left = centerX - width / 2;
          right = centerX + width / 2;
        } else if (input.handleX === 1) {
          width = nextWidth;
          right = left + width;
        } else {
          width = nextWidth;
          left = right - width;
        }
      }
    }
  }

  return {
    position: { x: (left + right) / 2, y: (top + bottom) / 2 },
    width,
    height,
    lines,
  };
};

/** Pick tick spacing so major ticks land roughly `targetPx` apart on screen. */
export const niceTickInterval = (unitsPerPixel: number, targetPx = 64): number => {
  const raw = Math.max(1, unitsPerPixel * targetPx);
  const power = 10 ** Math.floor(Math.log10(raw));
  const normalized = raw / power;
  const nice =
    normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10;
  return nice * power;
};

export const buildRulerTicks = (
  start: number,
  end: number,
  interval: number,
): number[] => {
  if (!(interval > 0) || !(end > start)) return [];
  const first = Math.ceil(start / interval) * interval;
  const ticks: number[] = [];
  for (let value = first; value <= end + SNAP_EPSILON; value += interval) {
    ticks.push(Math.round(value * 1000) / 1000);
  }
  return ticks;
};
