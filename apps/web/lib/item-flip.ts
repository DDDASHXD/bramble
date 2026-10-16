import type { TimelineItem } from "@workspace/editor-core";

export type FlipAxis = "x" | "y";

export const canFlipTimelineItem = (
  item: TimelineItem,
  options?: { trackKind?: string; mediaKind?: string },
) => {
  if (item.kind === "transition") return false;
  if (options?.trackKind === "audio") return false;
  if (options?.mediaKind === "audio") return false;
  return true;
};

export const flippedScalePatch = (
  item: TimelineItem,
  axis: FlipAxis,
): Partial<Omit<TimelineItem, "id">> => {
  const path = `transform.scale.${axis}`;
  const scale = {
    ...item.transform.scale,
    [axis]: -item.transform.scale[axis],
  };
  const frames = item.keyframes?.[path];
  if (!frames?.length) {
    return { transform: { ...item.transform, scale } };
  }
  return {
    transform: { ...item.transform, scale },
    keyframes: {
      ...item.keyframes,
      [path]: frames.map((frame) =>
        typeof frame.value === "number"
          ? { ...frame, value: -frame.value }
          : frame,
      ),
    },
  };
};
