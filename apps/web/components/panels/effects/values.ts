import {
  isPaintObject,
  normalizePaint,
  type JsonValue,
  type Paint,
  type Sequence,
  type TimelineItem,
} from "@workspace/editor-core";
import { fontEntryFor } from "@/lib/google-fonts";
import { measureTextBox } from "@workspace/renderer";
import { patchEffectParameter } from "@workspace/renderer";
import {
  fpsFromRational,
  type SequenceSettingsPatch,
} from "../sequence-properties";
import {
  EFFECT_PARAM_PATH,
  SEQUENCE_PATH,
  TEXT_WEIGHTS,
  type EffectProperty,
} from "./schema";

export const readSequenceValue = (
  sequence: Sequence,
  path: string,
): JsonValue | undefined => {
  const match = path.match(SEQUENCE_PATH);
  if (!match) return undefined;
  const key = match[1]!;
  if (key === "name") return sequence.name;
  if (key === "width") return sequence.width;
  if (key === "height") return sequence.height;
  if (key === "frameRate") return fpsFromRational(sequence.frameRate);
  if (key === "sampleRate") return sequence.sampleRate;
  if (key === "background") return sequence.background ?? "#000000";
  if (key === "transparentBackground")
    return sequence.transparentBackground ?? false;
  return undefined;
};

export const readDisplayedValue = (
  displayed: TimelineItem,
  property: EffectProperty,
  textSize?: { width: number; height: number },
): JsonValue | undefined => {
  if (property.path.startsWith("sequence.")) return undefined;
  if (property.buttons || property.control === "transitions") return undefined;
  const effectMatch = property.path.match(EFFECT_PARAM_PATH);
  if (effectMatch) {
    const effect = (displayed.effects ?? []).find(
      (entry) => entry.id === effectMatch[1],
    );
    return effect?.parameters[effectMatch[2]!] as JsonValue | undefined;
  }
  if (property.path.startsWith("crop.")) {
    const crop = displayed.masks.find((mask) => mask.id === "crop")?.data as
      | Record<string, number>
      | undefined;
    return crop?.[property.path.slice(5)] ?? 0;
  }
  if (property.path === "audio.volume") return displayed.audio?.volume ?? 1;
  if (property.path === "audio.pan") return displayed.audio?.pan ?? 0;
  if (property.path === "audio.muted") return displayed.audio?.muted ?? false;
  if (property.path === "opacity") return displayed.opacity;
  if (property.path === "text.content") return displayed.text?.content;
  if (property.path === "text.sizing") return displayed.text?.sizing ?? "auto";
  if (property.path === "text.boxWidth")
    return displayed.text?.boxWidth ?? textSize?.width ?? 0;
  if (property.path === "text.boxHeight")
    return displayed.text?.boxHeight ?? textSize?.height ?? 0;
  if (property.path === "text.style.fontWeight")
    return displayed.text?.style.fontWeight;
  if (property.path === "text.style.fontFamily")
    return displayed.text?.style.fontFamily;
  if (property.path === "text.style.align") return displayed.text?.style.align;
  if (property.path === "text.style.verticalAlign")
    return displayed.text?.style.verticalAlign ?? "top";
  const parts = property.path.split(".");
  let cursor: unknown = displayed;
  for (const part of parts) {
    if (!cursor || typeof cursor !== "object") return undefined;
    cursor = (cursor as Record<string, unknown>)[part];
  }
  return cursor as JsonValue;
};

export const patchForPropertyValue = (
  item: TimelineItem,
  path: string,
  value: JsonValue,
): Partial<Omit<TimelineItem, "id">> => {
  const effectMatch = path.match(EFFECT_PARAM_PATH);
  if (effectMatch) {
    return {
      effects: patchEffectParameter(
        item.effects ?? [],
        effectMatch[1]!,
        effectMatch[2]!,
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
  if (path === "opacity") return { opacity: value as number };
  if (path.startsWith("transform.")) {
    const transform = structuredClone(item.transform);
    const parts = path.split(".").slice(1);
    let cursor: Record<string, unknown> = transform as unknown as Record<
      string,
      unknown
    >;
    for (let index = 0; index < parts.length - 1; index += 1) {
      const key = parts[index]!;
      cursor[key] = { ...(cursor[key] as Record<string, unknown>) };
      cursor = cursor[key] as Record<string, unknown>;
    }
    cursor[parts[parts.length - 1]!] = value;
    return { transform };
  }
  if (path.startsWith("audio.")) {
    const key = path.slice(6);
    if (key === "volume" || key === "pan" || key === "muted") {
      return {
        audio: {
          volume:
            key === "volume" ? (value as number) : (item.audio?.volume ?? 1),
          muted:
            key === "muted" ? Boolean(value) : (item.audio?.muted ?? false),
          pan: key === "pan" ? (value as number) : (item.audio?.pan ?? 0),
        },
      };
    }
  }
  if (path === "text.content" && item.text) {
    return { text: { ...item.text, content: String(value) } };
  }
  if (path === "text.sizing" && item.text) {
    const sizing = value === "fixed" ? "fixed" : "auto";
    if (sizing === "fixed") {
      const measured = measureTextBox({ ...item.text, sizing: "auto" });
      return {
        text: {
          ...item.text,
          sizing,
          boxWidth: item.text.boxWidth ?? measured.width,
          boxHeight: item.text.boxHeight ?? measured.height,
          style: {
            ...item.text.style,
            verticalAlign: item.text.style.verticalAlign ?? "top",
          },
        },
      };
    }
    return {
      text: {
        ...item.text,
        sizing,
        style: { ...item.text.style, verticalAlign: "middle" },
      },
    };
  }
  if ((path === "text.boxWidth" || path === "text.boxHeight") && item.text) {
    const key = path === "text.boxWidth" ? "boxWidth" : "boxHeight";
    return {
      text: {
        ...item.text,
        sizing: "fixed",
        [key]: Math.max(8, value as number),
      },
    };
  }
  if (path === "text.style.fontFamily" && item.text) {
    const fontFamily = String(value);
    const available =
      fontEntryFor(fontFamily)?.weights ??
      TEXT_WEIGHTS.map((weight) => weight.value);
    const fontWeight = available.includes(item.text.style.fontWeight)
      ? item.text.style.fontWeight
      : (available.find((weight) => weight >= 700) ??
        available[available.length - 1] ??
        400);
    return {
      text: {
        ...item.text,
        style: { ...item.text.style, fontFamily, fontWeight },
      },
    };
  }
  if (path === "text.style.fontWeight" && item.text) {
    return {
      text: {
        ...item.text,
        style: { ...item.text.style, fontWeight: Number(value) },
      },
    };
  }
  if (path.startsWith("text.style.") && item.text) {
    const key = path.slice("text.style.".length);
    return {
      text: {
        ...item.text,
        style: { ...item.text.style, [key]: value },
      },
    };
  }
  if (path.startsWith("shape.data.") && item.shape) {
    const key = path.slice("shape.data.".length);
    return {
      shape: {
        ...item.shape,
        data: {
          ...(item.shape.data as Record<string, JsonValue>),
          [key]: value,
        },
      },
    };
  }
  if (path.startsWith("drawing.") && item.drawing) {
    const key = path.slice("drawing.".length);
    return {
      drawing: { ...item.drawing, [key]: value },
    };
  }
  return {};
};

export const sequencePatchForPath = (
  path: string,
  value: JsonValue,
): SequenceSettingsPatch | null => {
  const match = path.match(SEQUENCE_PATH);
  if (!match) return null;
  const key = match[1]!;
  if (key === "name") return { name: String(value) };
  if (key === "width") return { width: Math.round(value as number) };
  if (key === "height") return { height: Math.round(value as number) };
  if (key === "frameRate")
    return {
      frameRate: {
        numerator: Math.round((value as number) * 1000),
        denominator: 1000,
      },
    };
  if (key === "sampleRate")
    return { sampleRate: Math.round(value as number) };
  if (key === "background") {
    if (typeof value === "string" || isPaintObject(value))
      return { background: normalizePaint(value as Paint | string) };
    return { background: normalizePaint("#000000") };
  }
  if (key === "transparentBackground")
    return { transparentBackground: Boolean(value) };
  return null;
};
