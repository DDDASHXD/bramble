import type { JsonValue, MediaTime } from "./types";
import type { Keyframe, TimelineItem } from "./model";
import { secondsToTime, timeToSeconds } from "./types";

export const keyframePointId = (
  itemId: TimelineItem["id"] | string,
  path: string,
  time: MediaTime,
) => `${itemId}|${path}|${timeToSeconds(time).toFixed(6)}`;

/** Applied effect parameter paths: `effects:<effectInstanceId>:<parameterId>`. */
export const EFFECT_PARAM_PATH = /^effects:([^:]+):(.+)$/;

export const parseEffectParamPath = (path: string) => {
  const match = path.match(EFFECT_PARAM_PATH);
  if (!match) return null;
  return { effectId: match[1]!, parameterId: match[2]! };
};

export const effectParamPath = (effectId: string, parameterId: string) =>
  `effects:${effectId}:${parameterId}`;

/** Drop keyframe curves that belong to a removed effect instance. */
export const stripEffectKeyframes = (
  keyframes: Record<string, Keyframe[]> | undefined,
  effectId: string,
): Record<string, Keyframe[]> | undefined => {
  if (!keyframes) return undefined;
  const prefix = `effects:${effectId}:`;
  const next = Object.fromEntries(
    Object.entries(keyframes).filter(([path]) => !path.startsWith(prefix)),
  );
  return Object.keys(next).length ? next : undefined;
};

const patchEffectParameterOnItem = (
  item: TimelineItem,
  effectId: string,
  parameterId: string,
  value: JsonValue,
): TimelineItem["effects"] =>
  (item.effects ?? []).map((effect) =>
    effect.id !== effectId
      ? effect
      : {
          ...effect,
          parameters: { ...effect.parameters, [parameterId]: value },
        },
  );

export const KEYFRAME_LANE_PROPERTIES = [
  { path: "opacity", label: "Opacity", min: 0, max: 1 },
  { path: "audio.volume", label: "Volume", min: 0, max: 2 },
  { path: "audio.pan", label: "Pan", min: -1, max: 1 },
  { path: "transform.position.x", label: "Position X", min: -1920, max: 1920 },
  { path: "transform.position.y", label: "Position Y", min: -1080, max: 1080 },
  { path: "transform.scale.x", label: "Scale X", min: -3, max: 3 },
  { path: "transform.scale.y", label: "Scale Y", min: -3, max: 3 },
  { path: "transform.rotation", label: "Rotation", min: -180, max: 180 },
  { path: "text.style.fontSize", label: "Font size", min: 8, max: 400 },
  { path: "shape.data.width", label: "Width", min: 1, max: 2000 },
  { path: "shape.data.height", label: "Height", min: 1, max: 2000 },
  { path: "shape.data.sides", label: "Sides", min: 3, max: 12 },
  { path: "shape.data.strokeWidth", label: "Stroke", min: 0, max: 40 },
  { path: "drawing.width", label: "Brush", min: 1, max: 80 },
  { path: "crop.left", label: "Crop left", min: 0, max: 90 },
  { path: "crop.top", label: "Crop top", min: 0, max: 90 },
  { path: "crop.right", label: "Crop right", min: 0, max: 90 },
  { path: "crop.bottom", label: "Crop bottom", min: 0, max: 90 },
] as const;

export const keyframeLaneLabel = (path: string) =>
  KEYFRAME_LANE_PROPERTIES.find((property) => property.path === path)?.label ?? path;

/** Animation is enabled for a path when that path has one or more keyframes. */
export const isPathAnimated = (item: TimelineItem, path: string) =>
  Boolean(item.keyframes?.[path]?.length);

export const getItemPathValue = (item: TimelineItem, path: string): JsonValue | undefined => {
  const effectPath = parseEffectParamPath(path);
  if (effectPath) {
    const effect = (item.effects ?? []).find(
      (entry) => entry.id === effectPath.effectId,
    );
    return effect?.parameters[effectPath.parameterId];
  }
  if (path.startsWith("crop.")) {
    const crop = item.masks.find((mask) => mask.id === "crop")?.data;
    if (!crop || typeof crop !== "object") return undefined;
    return (crop as Record<string, JsonValue>)[path.slice(5)];
  }
  const parts = path.split(".");
  let cursor: unknown = item;
  for (const part of parts) {
    if (!cursor || typeof cursor !== "object") return undefined;
    cursor = (cursor as Record<string, unknown>)[part];
  }
  return cursor as JsonValue;
};

export const keyframeLaneForPath = (item: TimelineItem, path: string) => {
  const spec = KEYFRAME_LANE_PROPERTIES.find((property) => property.path === path);
  const stored = getItemPathValue(item, path);
  const frames = item.keyframes?.[path] ?? [];
  const numeric = frames.flatMap((frame) =>
    typeof frame.value === "number" ? [frame.value] : [],
  );
  const fallback = typeof stored === "number" ? stored : (spec?.min ?? 0);
  const min = Math.min(spec?.min ?? 0, ...numeric, fallback);
  const max = Math.max(spec?.max ?? min + 1, ...numeric, fallback);
  return {
    path,
    min,
    max: max === min ? min + 1 : max,
    fallback,
  };
};

export const selectKeyframeLane = (item: TimelineItem, path?: string) => {
  if (path) return keyframeLaneForPath(item, path);
  const keys = item.keyframes ?? {};
  for (const candidate of ["opacity", "audio.volume"] as const) {
    if (keys[candidate]?.length) return keyframeLaneForPath(item, candidate);
  }
  for (const [candidate, frames] of Object.entries(keys)) {
    if (!frames?.length) continue;
    if (frames.some((frame) => typeof frame.value === "number"))
      return keyframeLaneForPath(item, candidate);
  }
  if (item.audio) return keyframeLaneForPath(item, "audio.volume");
  return keyframeLaneForPath(item, "opacity");
};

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

export const itemPatchForPath = (
  item: TimelineItem,
  path: string,
  value: JsonValue,
): Partial<Omit<TimelineItem, "id">> => {
  const effectPath = parseEffectParamPath(path);
  if (effectPath) {
    return {
      effects: patchEffectParameterOnItem(
        item,
        effectPath.effectId,
        effectPath.parameterId,
        value,
      ),
    };
  }
  if (path.startsWith("crop.")) {
    const side = path.slice(5);
    const crop = {
      left: 0,
      top: 0,
      right: 0,
      bottom: 0,
      ...((item.masks.find((mask) => mask.id === "crop")?.data as
        | Record<string, JsonValue>
        | undefined) ?? {}),
      [side]: value,
    };
    return {
      masks: [
        ...item.masks.filter((mask) => mask.id !== "crop"),
        { id: "crop", kind: "rect", inverted: false, feather: 0, data: crop },
      ],
    };
  }
  const clone = structuredClone(item);
  setPath(clone as unknown as Record<string, unknown>, path, value);
  const root = path.split(".")[0] as keyof TimelineItem;
  return { [root]: clone[root] } as Partial<Omit<TimelineItem, "id">>;
};

export const evaluateTimelineItem = (item: TimelineItem, sequenceSeconds: number) => {
  if (!item.keyframes || !Object.keys(item.keyframes).length) return item;
  const result = { ...item } as TimelineItem;
  const localSeconds = sequenceSeconds - timeToSeconds(item.range.start);
  for (const [path, frames] of Object.entries(item.keyframes)) {
    const value = evaluateKeyframes(frames, localSeconds);
    if (value === undefined) continue;
    const effectPath = parseEffectParamPath(path);
    if (effectPath) {
      result.effects = patchEffectParameterOnItem(
        result,
        effectPath.effectId,
        effectPath.parameterId,
        value,
      );
    } else if (path.startsWith("crop.")) {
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

export const upsertKeyframeAtTime = (
  item: TimelineItem,
  path: string,
  localSeconds: number,
  value: JsonValue,
  easing: Keyframe["easing"] = "linear",
): Record<string, Keyframe[]> => {
  const frames = [...(item.keyframes?.[path] ?? [])];
  const existing = frames.findIndex(
    (frame) => Math.abs(timeToSeconds(frame.time) - localSeconds) < 0.0005,
  );
  if (existing >= 0) frames[existing] = { ...frames[existing]!, value };
  else
    frames.push({
      time: secondsToTime(localSeconds),
      value,
      easing,
    });
  frames.sort((a, b) => timeToSeconds(a.time) - timeToSeconds(b.time));
  return { ...item.keyframes, [path]: frames };
};

const defaultPathValue = (item: TimelineItem, path: string): JsonValue | undefined => {
  const stored = getItemPathValue(item, path);
  if (stored !== undefined) return stored;
  if (path === "opacity") return 1;
  if (path === "audio.volume") return item.audio?.volume ?? 1;
  if (path === "audio.pan") return item.audio?.pan ?? 0;
  if (path.startsWith("crop.")) return 0;
  return KEYFRAME_LANE_PROPERTIES.find((property) => property.path === path)?.min;
};

/** Turn animation on for a path by seeding a keyframe at clip-local time. */
export const enablePathAnimation = (
  item: TimelineItem,
  path: string,
  localSeconds: number,
): Partial<Omit<TimelineItem, "id">> => {
  const sequenceSeconds = timeToSeconds(item.range.start) + localSeconds;
  const evaluated = evaluateTimelineItem(item, sequenceSeconds);
  const value =
    getItemPathValue(evaluated, path) ?? defaultPathValue(item, path);
  if (value === undefined) return {};
  return {
    keyframes: upsertKeyframeAtTime(item, path, localSeconds, value),
  };
};

/** Turn animation off: bake the playhead value into the item and drop that path's curve. */
export const disablePathAnimation = (
  item: TimelineItem,
  path: string,
  localSeconds: number,
): Partial<Omit<TimelineItem, "id">> => {
  const sequenceSeconds = timeToSeconds(item.range.start) + localSeconds;
  const evaluated = evaluateTimelineItem(item, sequenceSeconds);
  const value = getItemPathValue(evaluated, path);
  const nextKeyframes = { ...item.keyframes };
  delete nextKeyframes[path];
  const baked = value === undefined ? {} : itemPatchForPath(item, path, value);
  return {
    ...baked,
    keyframes: Object.keys(nextKeyframes).length ? nextKeyframes : undefined,
  };
};
