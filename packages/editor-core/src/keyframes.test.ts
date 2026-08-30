import { describe, expect, it } from "vitest";
import {
  defaultTransform,
  evaluateTimelineItem,
  mediaTime,
  type TimelineItem,
} from "./index";

const item: TimelineItem = {
  id: "item_keyframes" as TimelineItem["id"],
  kind: "shape",
  name: "Animated shape",
  range: { start: mediaTime(5_000_000), duration: mediaTime(4_000_000) },
  enabled: true,
  transform: defaultTransform(),
  opacity: 1,
  blendMode: "normal",
  effects: [],
  masks: [],
  keyframes: {
    opacity: [
      { time: mediaTime(0), value: 0, easing: "linear" },
      { time: mediaTime(2_000_000), value: 1, easing: "linear" },
    ],
  },
};

describe("timeline keyframes", () => {
  it("evaluates numeric keyframes in clip-relative time", () => {
    expect(evaluateTimelineItem(item, 6).opacity).toBeCloseTo(0.5);
  });

  it("holds the first and last values outside the keyed interval", () => {
    expect(evaluateTimelineItem(item, 4).opacity).toBe(0);
    expect(evaluateTimelineItem(item, 9).opacity).toBe(1);
  });
});
