import { describe, expect, it } from "vitest";
import {
  defaultTransform,
  disablePathAnimation,
  enablePathAnimation,
  evaluateTimelineItem,
  isPathAnimated,
  keyframePointId,
  mediaTime,
  selectKeyframeLane,
  type EffectId,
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

  it("selects an opacity lane for visual clips and a volume lane for audio", () => {
    expect(selectKeyframeLane(item)).toEqual({
      path: "opacity",
      min: 0,
      max: 1,
      fallback: 1,
    });
    expect(
      selectKeyframeLane({
        ...item,
        keyframes: undefined,
        audio: { volume: 0.5, muted: false, pan: 0 },
      }),
    ).toMatchObject({ path: "audio.volume", min: 0, max: 2, fallback: 0.5 });
  });

  it("shows a keyed transform path when opacity and volume are unused", () => {
    expect(
      selectKeyframeLane({
        ...item,
        keyframes: {
          "transform.position.x": [
            { time: mediaTime(0), value: 10, easing: "linear" },
            { time: mediaTime(2_000_000), value: 40, easing: "linear" },
          ],
        },
      }),
    ).toMatchObject({ path: "transform.position.x", fallback: 0 });
  });

  it("honors an explicit automation lane path", () => {
    expect(selectKeyframeLane(item, "transform.rotation")).toMatchObject({
      path: "transform.rotation",
      min: -180,
      max: 180,
    });
  });

  it("keeps keyframe point ids stable across equivalent times", () => {
    const first = keyframePointId(item.id, "opacity", mediaTime(1_000_000));
    const second = keyframePointId(item.id, "opacity", mediaTime(1_000_000));
    expect(first).toBe(second);
    expect(first.endsWith("|1.000000")).toBe(true);
  });

  it("treats keyframe presence as per-path animation enablement", () => {
    expect(isPathAnimated(item, "opacity")).toBe(true);
    expect(isPathAnimated(item, "transform.rotation")).toBe(false);
    const enabled = enablePathAnimation(
      { ...item, keyframes: undefined, opacity: 0.75 },
      "opacity",
      1,
    );
    expect(isPathAnimated({ ...item, ...enabled } as TimelineItem, "opacity")).toBe(
      true,
    );
    const disabled = disablePathAnimation(item, "opacity", 1);
    expect(disabled.opacity).toBeCloseTo(0.5);
    expect(disabled.keyframes).toBeUndefined();
  });

  it("evaluates and toggles animation for applied effect parameters", () => {
    const withEffect: TimelineItem = {
      ...item,
      effects: [
        {
          id: "fx_blur" as EffectId,
          definitionId: "gaussian-blur",
          definitionVersion: "1",
          enabled: true,
          parameters: { radius: 0 },
        },
      ],
      keyframes: {
        "effects:fx_blur:radius": [
          { time: mediaTime(0), value: 0, easing: "linear" },
          { time: mediaTime(2_000_000), value: 20, easing: "linear" },
        ],
      },
    };
    expect(evaluateTimelineItem(withEffect, 6).effects[0]?.parameters.radius).toBeCloseTo(
      10,
    );
    const enabled = enablePathAnimation(
      {
        ...withEffect,
        keyframes: undefined,
        effects: [
          {
            id: "fx_blur" as EffectId,
            definitionId: "gaussian-blur",
            definitionVersion: "1",
            enabled: true,
            parameters: { radius: 4 },
          },
        ],
      },
      "effects:fx_blur:radius",
      0.5,
    );
    expect(enabled.keyframes?.["effects:fx_blur:radius"]?.[0]?.value).toBe(4);
    const baked = disablePathAnimation(withEffect, "effects:fx_blur:radius", 1);
    expect(baked.effects?.[0]?.parameters.radius).toBeCloseTo(10);
    expect(baked.keyframes).toBeUndefined();
  });
});
