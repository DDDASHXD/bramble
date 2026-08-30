import type { JsonValue } from "./types";
import type { Keyframe, TimelineItem } from "./model";
import { timeToSeconds } from "./types";

export type KeyframeEasing = Keyframe["easing"];

const clamp01 = (value: number) => Math.max(0, Math.min(1, value));

export const easeKeyframeProgress = (progress: number, easing: KeyframeEasing) => {
  const t = clamp01(progress);
  if (easing === "hold") return 0;
  if (easing === "ease-in") return t * t;
  if (easing === "ease-out") return 1 - (1 - t) * (1 - t);
  if (easing === "ease-in-out")
    return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
  if (easing === "ease") return t * t * (3 - 2 * t);
  if (easing.startsWith("spring")) {
    const damping =
      easing === "spring-gentle" ? 7 : easing === "spring-bouncy" ? 3.5 : 5;
    const frequency =
      easing === "spring-gentle" ? 8 : easing === "spring-bouncy" ? 14 : 11;
    const value = 1 - Math.exp(-damping * t) * Math.cos(frequency * t);
    return t === 1 ? 1 : value;
  }
  return t;
};

const interpolate = (from: JsonValue, to: JsonValue, progress: number): JsonValue => {
  if (typeof from === "number" && typeof to === "number")
    return from + (to - from) * progress;
  if (
    typeof from === "string" &&
    typeof to === "string" &&
    /^#[0-9a-f]{6}$/i.test(from) &&
    /^#[0-9a-f]{6}$/i.test(to)
  ) {
    const channel = (offset: number) =>
      Math.round(
        parseInt(from.slice(offset, offset + 2), 16) +
          (parseInt(to.slice(offset, offset + 2), 16) -
            parseInt(from.slice(offset, offset + 2), 16)) *
            progress,
      )
        .toString(16)
        .padStart(2, "0");
    return `#${channel(1)}${channel(3)}${channel(5)}`;
  }
  return progress < 1 ? from : to;
};

export const evaluateKeyframes = (
  keyframes: Keyframe[] | undefined,
  localSeconds: number,
): JsonValue | undefined => {
  if (!keyframes?.length) return undefined;
  const ordered = [...keyframes].sort(
    (a, b) => timeToSeconds(a.time) - timeToSeconds(b.time),
  );
  if (localSeconds <= timeToSeconds(ordered[0]!.time)) return ordered[0]!.value;
  const last = ordered[ordered.length - 1]!;
  if (localSeconds >= timeToSeconds(last.time)) return last.value;
  const index = ordered.findIndex((frame) => timeToSeconds(frame.time) > localSeconds);
  const from = ordered[index - 1]!;
  const to = ordered[index]!;
  const start = timeToSeconds(from.time);
  const span = timeToSeconds(to.time) - start;
  return interpolate(
    from.value,
    to.value,
    easeKeyframeProgress((localSeconds - start) / span, from.easing),
  );
};

const setPath = (target: Record<string, unknown>, path: string, value: JsonValue) => {
  const parts = path.split(".");
  let cursor = target;
  for (let index = 0; index < parts.length - 1; index += 1) {
    const key = parts[index]!;
    cursor[key] = { ...(cursor[key] as Record<string, unknown> | undefined) };
    cursor = cursor[key] as Record<string, unknown>;
  }
  cursor[parts[parts.length - 1]!] = value;
};

export const evaluateTimelineItem = (item: TimelineItem, sequenceSeconds: number) => {
  if (!item.keyframes || !Object.keys(item.keyframes).length) return item;
  const result = { ...item } as TimelineItem;
  const localSeconds = sequenceSeconds - timeToSeconds(item.range.start);
  for (const [path, frames] of Object.entries(item.keyframes)) {
    const value = evaluateKeyframes(frames, localSeconds);
    if (value === undefined) continue;
    if (path.startsWith("crop.")) {
      const side = path.slice(5);
      result.masks = result.masks.map((mask) =>
        mask.id === "crop"
          ? {
              ...mask,
              data: {
                ...(mask.data as Record<string, JsonValue>),
                [side]: value,
              },
            }
          : mask,
      );
    } else setPath(result as unknown as Record<string, unknown>, path, value);
  }
  return result;
};
