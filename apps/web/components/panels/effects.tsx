"use client";
import React from "react";
import {
  AlignCenterHorizontalIcon,
  AlignCenterVerticalIcon,
  AlignEndHorizontalIcon,
  AlignEndVerticalIcon,
  AlignStartHorizontalIcon,
  AlignStartVerticalIcon,
  AudioLinesIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  DiamondIcon,
  EyeIcon,
  EyeOffIcon,
  FlipHorizontal2Icon,
  FlipVertical2Icon,
  TimerIcon,
  Trash2Icon,
  Volume2Icon,
  VolumeXIcon,
} from "lucide-react";
import {
  disablePathAnimation,
  enablePathAnimation,
  evaluateTimelineItem,
  isPathAnimated,
  keyframePointId,
  secondsToTime,
  selectActiveSequence,
  selectFocusedItem,
  stripEffectKeyframes,
  timeToSeconds,
  upsertKeyframeAtTime,
  isPaintObject,
  normalizePaint,
  solidColor,
  type JsonValue,
  type KeyframeEasing,
  type Paint,
  type ProjectCommand,
  type Sequence,
  type TimelineItem,
} from "@workspace/editor-core";
import { useEditorSelector, useEditorStore } from "@workspace/editor-core/react";
import { Button } from "@workspace/ui/components/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@workspace/ui/components/select";
import { PcColor, PcNumber, PcText, PcTextArea } from "../pcui-fields";
import { FontPicker } from "../font-picker";
import { useShortcutLabel } from "../shortcut-label";
import { useMediaWorkflow } from "../media-workflow";
import { fontEntryFor } from "@/lib/google-fonts";
import { flippedScalePatch, type FlipAxis } from "@/lib/item-flip";
import { measureTextBox, textItemSize } from "@/lib/text-layout";
import { drawingSize } from "@/lib/drawing-path";
import {
  TRANSITIONS,
  TRANSITIONS_ENABLED,
  isTransitionItem,
  transitionFor,
} from "@/lib/transitions";
import {
  createEffectInstance,
  getEffectDefinition,
  isEffectDrag,
  parseEffectDrag,
  patchEffectParameter,
  removeEffectInstance,
  setEffectEnabled,
} from "@/lib/effects";
import { TransitionGrid } from "./transition-grid";
import {
  fpsFromRational,
  patchSequenceSettings,
  type SequenceSettingsPatch,
} from "./sequence-properties";
import { ZoomScrollbar } from "../zoom-scrollbar";
import {
  normalizeWheelDelta,
  zoomFactorFromWheelDelta,
} from "@/lib/wheel";
import { buildTimelineRulerTicks, formatTimecode } from "@/lib/timecode";
import { cn } from "@workspace/ui/lib/utils";

const ROW_HEIGHT = 28;
const TREE_WIDTH = 260;
const VALUE_WIDTH_ANIMATED = 88;
const VALUE_WIDTH_STATIC = 96;
const RULER_HEIGHT = 32;
const MARQUEE_THRESHOLD = 3;
const TEXT_AREA_HEIGHT = 72;
const TRANSITIONS_HEIGHT = 160;
const KEYFRAME_ZOOM_MIN = 1;
const KEYFRAME_ZOOM_MAX = 32;

type KeyframeMarquee = {
  startX: number;
  startY: number;
  currentX: number;
  currentY: number;
};

const rectsIntersect = (
  a: { left: number; top: number; right: number; bottom: number },
  b: { left: number; top: number; right: number; bottom: number },
) =>
  a.left <= b.right &&
  a.right >= b.left &&
  a.top <= b.bottom &&
  a.bottom >= b.top;

const EASINGS: Array<{ value: KeyframeEasing; label: string }> = [
  { value: "linear", label: "Linear" },
  { value: "ease", label: "Ease" },
  { value: "ease-in", label: "Ease in" },
  { value: "ease-out", label: "Ease out" },
  { value: "ease-in-out", label: "Ease in out" },
  { value: "hold", label: "Hold" },
  { value: "spring", label: "Spring" },
  { value: "spring-gentle", label: "Spring gentle" },
  { value: "spring-bouncy", label: "Spring bouncy" },
];

const TEXT_WEIGHTS = [
  { value: 100, label: "Thin" },
  { value: 200, label: "Extra light" },
  { value: 300, label: "Light" },
  { value: 400, label: "Regular" },
  { value: 500, label: "Medium" },
  { value: 600, label: "Semi bold" },
  { value: 700, label: "Bold" },
  { value: 800, label: "Extra bold" },
  { value: 900, label: "Black" },
] as const;

type SelectOption = { value: string; label: string };

type ButtonGroupKind =
  | "align-h"
  | "align-v"
  | "flip"
  | "text-align"
  | "text-valign"
  | "mute"
  | "separate-audio";

type EffectProperty = {
  kind: "property";
  id: string;
  path: string;
  label: string;
  control:
    | "number"
    | "color"
    | "boolean"
    | "string"
    | "text"
    | "select"
    | "font"
    | "buttons"
    | "transitions";
  min?: number;
  max?: number;
  step?: number;
  /** Multiply stored value for display (e.g. opacity 0–1 → 0–100). */
  displayScale?: number;
  suffix?: string;
  /** When false, hide the stopwatch. Defaults to true. */
  animatable?: boolean;
  options?: SelectOption[];
  buttons?: ButtonGroupKind;
  height?: number;
};

type EffectGroup = {
  kind: "group";
  id: string;
  label: string;
  children: EffectNode[];
  /** Applied video-effect instance that can be toggled / removed. */
  appliedEffectId?: string;
  appliedEffectEnabled?: boolean;
};

type EffectNode = EffectGroup | EffectProperty;

export type EffectsPanelMode = "static" | "animated";

const EFFECT_PARAM_PATH = /^effects:([^:]+):(.+)$/;
const SEQUENCE_PATH = /^sequence\.(.+)$/;

const rowHeight = (node: EffectNode) =>
  node.kind === "property" ? (node.height ?? ROW_HEIGHT) : ROW_HEIGHT;

const buildSequenceTree = (title = "Sequence"): EffectNode[] => [
  {
    kind: "group",
    id: "sequence",
    label: title,
    children: [
      {
        kind: "property",
        id: "sequence.name",
        path: "sequence.name",
        label: "Name",
        control: "string",
        animatable: false,
      },
      {
        kind: "property",
        id: "sequence.width",
        path: "sequence.width",
        label: "Width",
        control: "number",
        min: 16,
        max: 16384,
        animatable: false,
      },
      {
        kind: "property",
        id: "sequence.height",
        path: "sequence.height",
        label: "Height",
        control: "number",
        min: 16,
        max: 16384,
        animatable: false,
      },
      {
        kind: "property",
        id: "sequence.frameRate",
        path: "sequence.frameRate",
        label: "Frame rate",
        control: "number",
        min: 1,
        max: 240,
        step: 0.001,
        animatable: false,
      },
      {
        kind: "property",
        id: "sequence.sampleRate",
        path: "sequence.sampleRate",
        label: "Audio rate",
        control: "number",
        min: 8000,
        max: 192000,
        animatable: false,
      },
      {
        kind: "property",
        id: "sequence.background",
        path: "sequence.background",
        label: "Background",
        control: "color",
        animatable: false,
      },
      {
        kind: "property",
        id: "sequence.transparentBackground",
        path: "sequence.transparentBackground",
        label: "Transparent",
        control: "boolean",
        animatable: false,
      },
    ],
  },
];

const buildEffectTree = (
  item: TimelineItem,
  options: {
    isAudioOnly: boolean;
    canSeparateAudio: boolean;
    textSizingFixed: boolean;
    includeNestedSequence: boolean;
  },
): EffectNode[] => {
  const nodes: EffectNode[] = [];
  const appliedEffects = item.effects ?? [];
  for (const effect of appliedEffects) {
    const definition = getEffectDefinition(effect.definitionId);
    if (!definition) continue;
    nodes.push({
      kind: "group",
      id: `applied-effect:${effect.id}`,
      label: definition.name,
      appliedEffectId: effect.id,
      appliedEffectEnabled: effect.enabled,
      children: definition.parameters.map((parameter) => ({
        kind: "property" as const,
        id: `effects:${effect.id}:${parameter.id}`,
        path: `effects:${effect.id}:${parameter.id}`,
        label: parameter.label,
        control: (parameter.type === "color"
          ? "color"
          : parameter.type === "boolean"
            ? "boolean"
            : "number") as "color" | "number" | "boolean",
        min: parameter.min,
        max: parameter.max,
        step: parameter.step,
        displayScale: parameter.displayScale,
        suffix: parameter.suffix,
      })),
    });
  }

  if (options.includeNestedSequence) {
    nodes.push(...buildSequenceTree("Nested sequence"));
  }

  if (TRANSITIONS_ENABLED && item.kind === "transition") {
    nodes.push({
      kind: "group",
      id: "transitions",
      label: "Transitions",
      children: [
        {
          kind: "property",
          id: "transition.definition",
          path: "transition.definition",
          label: "Type",
          control: "transitions",
          animatable: false,
          height: TRANSITIONS_HEIGHT,
        },
      ],
    });
    return nodes;
  }

  if (item.kind === "text" && item.text) {
    const textChildren: EffectProperty[] = [
      {
        kind: "property",
        id: "text.content",
        path: "text.content",
        label: "Content",
        control: "text",
        animatable: false,
        height: TEXT_AREA_HEIGHT,
      },
      {
        kind: "property",
        id: "text.style.fontFamily",
        path: "text.style.fontFamily",
        label: "Font",
        control: "font",
        animatable: false,
      },
      {
        kind: "property",
        id: "text.style.fontWeight",
        path: "text.style.fontWeight",
        label: "Weight",
        control: "select",
        animatable: false,
        options: TEXT_WEIGHTS.map((weight) => ({
          value: String(weight.value),
          label: weight.label,
        })),
      },
      {
        kind: "property",
        id: "text.style.fontSize",
        path: "text.style.fontSize",
        label: "Font size",
        control: "number",
        min: 1,
      },
      {
        kind: "property",
        id: "text.style.color",
        path: "text.style.color",
        label: "Color",
        control: "color",
      },
      {
        kind: "property",
        id: "text.style.align",
        path: "text.style.align",
        label: "Align",
        control: "buttons",
        buttons: "text-align",
        animatable: false,
      },
      {
        kind: "property",
        id: "text.sizing",
        path: "text.sizing",
        label: "Sizing",
        control: "select",
        animatable: false,
        options: [
          { value: "auto", label: "Automatic" },
          { value: "fixed", label: "Manual" },
        ],
      },
    ];
    if (options.textSizingFixed) {
      textChildren.push(
        {
          kind: "property",
          id: "text.boxWidth",
          path: "text.boxWidth",
          label: "Box width",
          control: "number",
          min: 8,
          animatable: false,
        },
        {
          kind: "property",
          id: "text.boxHeight",
          path: "text.boxHeight",
          label: "Box height",
          control: "number",
          min: 8,
          animatable: false,
        },
        {
          kind: "property",
          id: "text.style.verticalAlign",
          path: "text.style.verticalAlign",
          label: "V align",
          control: "buttons",
          buttons: "text-valign",
          animatable: false,
        },
      );
    }
    nodes.push({ kind: "group", id: "text", label: "Text", children: textChildren });
  }

  if (item.kind === "shape" && item.shape) {
    const children: EffectProperty[] = [
      {
        kind: "property",
        id: "shape.data.width",
        path: "shape.data.width",
        label: "Width",
        control: "number",
        min: 1,
      },
      {
        kind: "property",
        id: "shape.data.height",
        path: "shape.data.height",
        label: "Height",
        control: "number",
        min: 1,
      },
    ];
    if (item.shape.kind === "polygon")
      children.push({
        kind: "property",
        id: "shape.data.sides",
        path: "shape.data.sides",
        label: "Sides",
        control: "number",
        min: 3,
        max: 24,
      });
    if (item.shape.kind !== "line")
      children.push({
        kind: "property",
        id: "shape.data.fill",
        path: "shape.data.fill",
        label: "Fill",
        control: "color",
      });
    children.push(
      {
        kind: "property",
        id: "shape.data.stroke",
        path: "shape.data.stroke",
        label: "Outline",
        control: "color",
      },
      {
        kind: "property",
        id: "shape.data.strokeWidth",
        path: "shape.data.strokeWidth",
        label: "Outline width",
        control: "number",
        min: 0,
      },
    );
    nodes.push({ kind: "group", id: "shape", label: "Shape", children });
  }

  if (item.kind === "drawing" && item.drawing) {
    nodes.push({
      kind: "group",
      id: "drawing",
      label: "Drawing",
      children: [
        {
          kind: "property",
          id: "drawing.color",
          path: "drawing.color",
          label: "Color",
          control: "color",
        },
        {
          kind: "property",
          id: "drawing.width",
          path: "drawing.width",
          label: "Width",
          control: "number",
          min: 1,
          max: 200,
        },
      ],
    });
  }

  if (item.kind === "clip") {
    const audioChildren: EffectProperty[] = [];
    if (options.canSeparateAudio) {
      audioChildren.push({
        kind: "property",
        id: "audio.separate",
        path: "audio.separate",
        label: "Separate",
        control: "buttons",
        buttons: "separate-audio",
        animatable: false,
      });
    }
    audioChildren.push(
      {
        kind: "property",
        id: "audio.volume",
        path: "audio.volume",
        label: "Volume",
        control: "number",
        min: 0,
        max: 200,
        step: 1,
        displayScale: 100,
        suffix: "%",
      },
      {
        kind: "property",
        id: "audio.pan",
        path: "audio.pan",
        label: "Pan",
        control: "number",
        min: -1,
        max: 1,
        step: 0.05,
      },
      {
        kind: "property",
        id: "audio.muted",
        path: "audio.muted",
        label: "Mute",
        control: "buttons",
        buttons: "mute",
        animatable: false,
      },
    );
    nodes.push({ kind: "group", id: "audio", label: "Audio", children: audioChildren });
  }

  const canAlign =
    ((item.kind === "clip" && !options.isAudioOnly) ||
      item.kind === "composition" ||
      item.kind === "shape" ||
      item.kind === "drawing" ||
      item.kind === "text") &&
    !isTransitionItem(item);

  if (canAlign) {
    nodes.push({
      kind: "group",
      id: "alignment",
      label: "Alignment",
      children: [
        {
          kind: "property",
          id: "align.horizontal",
          path: "align.horizontal",
          label: "Horizontal",
          control: "buttons",
          buttons: "align-h",
          animatable: false,
        },
        {
          kind: "property",
          id: "align.vertical",
          path: "align.vertical",
          label: "Vertical",
          control: "buttons",
          buttons: "align-v",
          animatable: false,
        },
      ],
    });
  }

  if (!options.isAudioOnly && item.kind !== "transition") {
    const motion: EffectProperty[] = [
      {
        kind: "property",
        id: "transform.position.x",
        path: "transform.position.x",
        label: "Position X",
        control: "number",
      },
      {
        kind: "property",
        id: "transform.position.y",
        path: "transform.position.y",
        label: "Position Y",
        control: "number",
      },
      {
        kind: "property",
        id: "transform.scale.x",
        path: "transform.scale.x",
        label: "Scale X",
        control: "number",
        step: 0.05,
      },
      {
        kind: "property",
        id: "transform.scale.y",
        path: "transform.scale.y",
        label: "Scale Y",
        control: "number",
        step: 0.05,
      },
      {
        kind: "property",
        id: "transform.rotation",
        path: "transform.rotation",
        label: "Rotation",
        control: "number",
      },
      {
        kind: "property",
        id: "transform.flip",
        path: "transform.flip",
        label: "Flip",
        control: "buttons",
        buttons: "flip",
        animatable: false,
      },
    ];
    nodes.push({
      kind: "group",
      id: "motion",
      label: "Motion",
      children: motion,
    });
    nodes.push({
      kind: "property",
      id: "opacity",
      path: "opacity",
      label: "Opacity",
      control: "number",
      min: 0,
      max: 100,
      step: 1,
      displayScale: 100,
      suffix: "%",
    });
  }

  if (item.kind === "clip" && !options.isAudioOnly) {
    nodes.push({
      kind: "group",
      id: "crop",
      label: "Crop",
      children: (["left", "top", "right", "bottom"] as const).map((side) => ({
        kind: "property" as const,
        id: `crop.${side}`,
        path: `crop.${side}`,
        label: side[0]!.toUpperCase() + side.slice(1),
        control: "number" as const,
        min: 0,
        max: 90,
        suffix: "%",
      })),
    });
  }

  return nodes;
};

const flattenVisible = (
  nodes: EffectNode[],
  expanded: Set<string>,
  depth = 0,
): Array<{ node: EffectNode; depth: number }> => {
  const rows: Array<{ node: EffectNode; depth: number }> = [];
  for (const node of nodes) {
    rows.push({ node, depth });
    if (node.kind === "group" && expanded.has(node.id))
      rows.push(...flattenVisible(node.children, expanded, depth + 1));
  }
  return rows;
};

const readSequenceValue = (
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

const readDisplayedValue = (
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

const patchForPropertyValue = (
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

const sequencePatchForPath = (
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

export const EffectsPanel = ({
  mode = "animated",
}: {
  mode?: EffectsPanelMode;
}) => {
  const store = useEditorStore();
  const { assets, separateAudio, patchItem } = useMediaWorkflow();
  const item = useEditorSelector(selectFocusedItem);
  const sequence = useEditorSelector(selectActiveSequence);
  const nestedSequence = useEditorSelector((state) => {
    if (item?.kind !== "composition" || !item.sequenceId) return null;
    return (
      state.project?.sequences.find(
        (candidate) => candidate.id === item.sequenceId,
      ) ?? null
    );
  });
  const projectAssets = useEditorSelector((state) => state.project?.assets);
  const track = sequence?.tracks.find((candidate) =>
    candidate.items.some((entry) => entry.id === item?.id),
  );
  const playhead = useEditorSelector((state) =>
    timeToSeconds(state.session.playhead),
  );
  const selectedKeyframeIds = useEditorSelector(
    (state) => state.session.selectedKeyframeIds,
  );
  const [expanded, setExpanded] = React.useState<Set<string>>(
    () =>
      new Set([
        "motion",
        "crop",
        "audio",
        "text",
        "shape",
        "drawing",
        "alignment",
        "sequence",
        "transitions",
      ]),
  );
  const [collapsedEffects, setCollapsedEffects] = React.useState<Set<string>>(
    () => new Set(),
  );
  const [timelineWidth, setTimelineWidth] = React.useState(320);
  const [keyframeZoom, setKeyframeZoom] = React.useState(KEYFRAME_ZOOM_MIN);
  const [keyframeScrollLeft, setKeyframeScrollLeft] = React.useState(0);
  const timelineRef = React.useRef<HTMLDivElement>(null);
  const treeScrollRef = React.useRef<HTMLDivElement>(null);
  const keyframeScrollRef = React.useRef<HTMLDivElement>(null);
  const keyframeContentRef = React.useRef<HTMLDivElement>(null);
  const pendingKeyframeScrollLeft = React.useRef<number | null>(null);
  const syncingVerticalScroll = React.useRef(false);
  const lanesRef = React.useRef<HTMLDivElement>(null);
  const [drag, setDrag] = React.useState<{
    keys: string[];
    timeDelta: number;
  } | null>(null);
  const [marquee, setMarquee] = React.useState<KeyframeMarquee | null>(null);
  const [effectDropActive, setEffectDropActive] = React.useState(false);
  const flipHorizontalShortcut = useShortcutLabel("clip.flipHorizontal");
  const flipVerticalShortcut = useShortcutLabel("clip.flipVertical");
  const animated = mode === "animated";

  React.useEffect(() => {
    if (!animated) return;
    const node = timelineRef.current;
    if (!node) return;
    const update = () => setTimelineWidth(Math.max(120, node.clientWidth));
    update();
    const observer = new ResizeObserver(update);
    observer.observe(node);
    return () => observer.disconnect();
  }, [animated, item?.id]);

  React.useEffect(() => {
    setKeyframeZoom(KEYFRAME_ZOOM_MIN);
    setKeyframeScrollLeft(0);
    pendingKeyframeScrollLeft.current = null;
    if (keyframeScrollRef.current) keyframeScrollRef.current.scrollLeft = 0;
  }, [item?.id]);

  const acceptEffectDrop = React.useCallback(
    (event: React.DragEvent) => {
      if (!isEffectDrag(event.dataTransfer.types)) return false;
      event.preventDefault();
      event.dataTransfer.dropEffect = "copy";
      return true;
    },
    [],
  );

  const addDroppedEffect = React.useCallback(
    (event: React.DragEvent) => {
      event.preventDefault();
      event.stopPropagation();
      setEffectDropActive(false);
      if (!item || !sequence || !track || isTransitionItem(item)) return;
      const definitionId = parseEffectDrag(event.dataTransfer);
      if (!definitionId) return;
      const effect = createEffectInstance(definitionId);
      if (!effect) return;
      const definition = getEffectDefinition(definitionId);
      store.dispatch(
        {
          type: "effect/add",
          sequenceId: sequence.id,
          trackId: track.id,
          itemId: item.id,
          effect,
        },
        { label: `Add ${definition?.name ?? "effect"}` },
      );
      setCollapsedEffects((current) => {
        const next = new Set(current);
        next.delete(`applied-effect:${effect.id}`);
        return next;
      });
    },
    [item, sequence, store, track],
  );

  const itemEffects = item?.effects;
  const treeExpanded = React.useMemo(() => {
    const next = new Set(expanded);
    for (const effect of itemEffects ?? []) {
      const id = `applied-effect:${effect.id}`;
      if (!collapsedEffects.has(id)) next.add(id);
    }
    return next;
  }, [collapsedEffects, expanded, itemEffects]);

  const settingsSequence =
    item?.kind === "composition" && nestedSequence
      ? nestedSequence
      : !item
        ? sequence
        : null;

  const duration = item
    ? Math.max(0.001, timeToSeconds(item.range.duration))
    : 1;
  const contentWidth = timelineWidth * keyframeZoom;
  const pps = contentWidth / duration;
  const keyframeViewStart = keyframeScrollLeft / pps;
  const keyframeViewSize = timelineWidth / pps;
  const keyframeMinViewSize = duration / KEYFRAME_ZOOM_MAX;
  const keyframeMaxViewSize = duration;
  const sequenceFps = sequence
    ? sequence.frameRate.numerator / Math.max(1, sequence.frameRate.denominator)
    : 25;
  const formatClipTime = (seconds: number) =>
    formatTimecode(seconds, sequenceFps);
  const syncVerticalScroll = React.useCallback(
    (source: "tree" | "keyframe", scrollTop: number) => {
      if (syncingVerticalScroll.current) return;
      syncingVerticalScroll.current = true;
      if (source === "tree") {
        const pane = keyframeScrollRef.current;
        if (pane) pane.scrollTop = scrollTop;
      } else {
        const pane = treeScrollRef.current;
        if (pane) pane.scrollTop = scrollTop;
      }
      requestAnimationFrame(() => {
        syncingVerticalScroll.current = false;
      });
    },
    [],
  );

  React.useLayoutEffect(() => {
    const pane = keyframeScrollRef.current;
    if (!pane || pendingKeyframeScrollLeft.current === null) return;
    pane.scrollLeft = pendingKeyframeScrollLeft.current;
    setKeyframeScrollLeft(pane.scrollLeft);
    pendingKeyframeScrollLeft.current = null;
  }, [keyframeZoom, contentWidth]);

  React.useEffect(() => {
    if (!animated) return;
    const pane = keyframeScrollRef.current;
    if (!pane) return;
    const onWheel = (event: WheelEvent) => {
      const wheel = normalizeWheelDelta(event);
      if (event.ctrlKey || event.metaKey) {
        event.preventDefault();
        event.stopPropagation();
        setKeyframeZoom((currentZoom) => {
          const nextZoom = Math.min(
            KEYFRAME_ZOOM_MAX,
            Math.max(
              KEYFRAME_ZOOM_MIN,
              currentZoom * zoomFactorFromWheelDelta(wheel.deltaY),
            ),
          );
          if (Math.abs(nextZoom - currentZoom) < 0.0001) return currentZoom;
          const rect = pane.getBoundingClientRect();
          const pointerX = Math.max(0, event.clientX - rect.left);
          const currentPps = (timelineWidth * currentZoom) / duration;
          const timeAtPointer = (pane.scrollLeft + pointerX) / currentPps;
          const nextPps = (timelineWidth * nextZoom) / duration;
          pendingKeyframeScrollLeft.current = Math.max(
            0,
            timeAtPointer * nextPps - pointerX,
          );
          return nextZoom;
        });
        return;
      }
      if (wheel.deltaX === 0 && wheel.deltaY === 0) return;
      event.preventDefault();
      pane.scrollLeft += wheel.deltaX;
      pane.scrollTop += wheel.deltaY;
      setKeyframeScrollLeft(pane.scrollLeft);
      if (treeScrollRef.current)
        treeScrollRef.current.scrollTop = pane.scrollTop;
    };
    pane.addEventListener("wheel", onWheel, { passive: false });
    return () => pane.removeEventListener("wheel", onWheel);
  }, [animated, duration, item?.id, timelineWidth]);

  const applyKeyframeView = React.useCallback(
    (viewStart: number, viewSize: number) => {
      const pane = keyframeScrollRef.current;
      const viewportPx = Math.max(1, timelineWidth);
      const nextZoom = Math.min(
        KEYFRAME_ZOOM_MAX,
        Math.max(KEYFRAME_ZOOM_MIN, duration / Math.max(1e-6, viewSize)),
      );
      const nextPps = (viewportPx * nextZoom) / duration;
      const actualViewSize = viewportPx / nextPps;
      const maxStart = Math.max(0, duration - actualViewSize);
      const nextStart = Math.min(Math.max(0, viewStart), maxStart);
      const scrollLeft = nextStart * nextPps;
      if (Math.abs(nextZoom - keyframeZoom) < 0.0001) {
        if (pane) {
          pane.scrollLeft = scrollLeft;
          setKeyframeScrollLeft(pane.scrollLeft);
        } else {
          setKeyframeScrollLeft(scrollLeft);
        }
        return;
      }
      pendingKeyframeScrollLeft.current = scrollLeft;
      setKeyframeZoom(nextZoom);
    },
    [duration, keyframeZoom, timelineWidth],
  );

  if (!item && animated)
    return (
      <div className="flex flex-1 items-center justify-center p-4 text-center text-[11px] text-muted-foreground">
        Select a clip to edit controls. Drop effects onto a timeline clip or
        here when a clip is open.
      </div>
    );

  if (!item && !sequence)
    return (
      <div className="flex flex-1 items-center justify-center p-4 text-center text-[11px] text-muted-foreground">
        Select a timeline or canvas element to edit it.
      </div>
    );

  const focusedAsset = item?.assetId
    ? projectAssets?.find((asset) => asset.id === item.assetId)
    : undefined;
  const isAudioOnly = Boolean(
    item &&
      item.kind === "clip" &&
      (track?.kind === "audio" ||
        (focusedAsset?.kind === "media" && focusedAsset.mediaKind === "audio")),
  );
  const canSeparateAudio = Boolean(
    item &&
      item.kind === "clip" &&
      track?.kind !== "audio" &&
      focusedAsset?.kind === "media" &&
      focusedAsset.mediaKind === "video" &&
      item.assetId &&
      assets.get(item.assetId)?.waveform,
  );

  const clipStart = item ? timeToSeconds(item.range.start) : 0;
  const localTime = item
    ? Math.max(0, Math.min(duration, playhead - clipStart))
    : 0;
  const displayedItem =
    item && sequence
      ? evaluateTimelineItem(item, clipStart + localTime)
      : null;
  const textSize =
    displayedItem?.kind === "text"
      ? textItemSize(displayedItem)
      : { width: 0, height: 0 };

  const tree = item
    ? buildEffectTree(item, {
        isAudioOnly,
        canSeparateAudio,
        textSizingFixed: (item.text?.sizing ?? "auto") === "fixed",
        includeNestedSequence: Boolean(nestedSequence),
      })
    : buildSequenceTree();
  const rows = flattenVisible(tree, treeExpanded);
  const playheadLocal = localTime;
  const playheadInClip =
    Boolean(item) && playhead >= clipStart && playhead <= clipStart + duration;

  const patch = (next: Partial<Omit<TimelineItem, "id">>) => {
    if (!item || !sequence || !track) return;
    patchItem(sequence.id, track.id, item.id, next, {
      mergeKey: `effects:${item.id}`,
    });
  };

  const putKeyframe = (path: string, value: JsonValue) => {
    if (!item) return;
    const selectedTarget = [...selectedKeyframeIds]
      .reverse()
      .map((key) => key.split("|"))
      .find(
        ([selectedItemId, selectedPath]) =>
          selectedItemId === item.id && selectedPath === path,
      );
    const selectedTime = selectedTarget ? Number(selectedTarget[2]) : Number.NaN;
    const targetTime = Number.isFinite(selectedTime) ? selectedTime : localTime;
    patch({
      keyframes: upsertKeyframeAtTime(item, path, targetTime, value),
    });
  };

  const removeKeyframeAtPlayhead = (path: string) => {
    if (!item) return;
    const frames = (item.keyframes?.[path] ?? []).filter(
      (frame) => Math.abs(timeToSeconds(frame.time) - localTime) >= 0.0005,
    );
    const next = { ...item.keyframes };
    if (frames.length) next[path] = frames;
    else delete next[path];
    patch({ keyframes: Object.keys(next).length ? next : undefined });
    store.updateSession({
      selectedKeyframeIds: selectedKeyframeIds.filter(
        (key) =>
          key !== keyframePointId(item.id, path, secondsToTime(localTime)),
      ),
    });
  };

  const toggleAnimation = (path: string) => {
    if (!item) return;
    if (isPathAnimated(item, path)) {
      const next = disablePathAnimation(item, path, localTime);
      patch(next);
      store.updateSession({
        selectedKeyframeIds: selectedKeyframeIds.filter(
          (key) => !key.startsWith(`${item.id}|${path}|`),
        ),
      });
      return;
    }
    patch(enablePathAnimation(item, path, localTime));
  };

  const setSequencePropertyValue = (property: EffectProperty, raw: JsonValue) => {
    if (!settingsSequence) return;
    const value =
      property.displayScale && typeof raw === "number"
        ? raw / property.displayScale
        : raw;
    const next = sequencePatchForPath(property.path, value);
    if (!next) return;
    const labels: Record<string, string> = {
      name: "Rename sequence",
      width: "Sequence width",
      height: "Sequence height",
      frameRate: "Sequence frame rate",
      sampleRate: "Sequence sample rate",
      background: "Sequence background",
      transparentBackground: "Sequence transparency",
    };
    const key = property.path.replace("sequence.", "");
    patchSequenceSettings(store, settingsSequence, next, labels[key] ?? "Update sequence");
  };

  const setPropertyValue = (property: EffectProperty, raw: JsonValue) => {
    if (property.path.startsWith("sequence.")) {
      setSequencePropertyValue(property, raw);
      return;
    }
    if (!item) return;
    const value =
      property.displayScale && typeof raw === "number"
        ? raw / property.displayScale
        : raw;
    const next = patchForPropertyValue(item, property.path, value);
    if (isPathAnimated(item, property.path) && property.animatable !== false) {
      patch({
        ...next,
        keyframes: upsertKeyframeAtTime(item, property.path, localTime, value),
      });
      return;
    }
    patch(next);
  };

  const alignClip = (
    axis: "horizontal" | "vertical",
    alignment: "start" | "center" | "end",
  ) => {
    if (!item || !sequence || !displayedItem) return;
    const transform = displayedItem.transform;
    const shapeData = displayedItem.shape?.data as
      | { width?: number; height?: number }
      | undefined;
    const drawnSize =
      item.kind === "drawing" ? drawingSize(displayedItem.drawing) : null;
    const clipWidth =
      item.kind === "text"
        ? textSize.width
        : item.kind === "shape"
          ? (shapeData?.width ?? 340)
          : item.kind === "drawing"
            ? drawnSize!.width
            : focusedAsset?.kind === "media"
              ? (focusedAsset.metadata?.width ?? 400)
              : 400;
    const clipHeight =
      item.kind === "text"
        ? textSize.height
        : item.kind === "shape"
          ? (shapeData?.height ?? 340)
          : item.kind === "drawing"
            ? drawnSize!.height
            : focusedAsset?.kind === "media"
              ? (focusedAsset.metadata?.height ?? 225)
              : 225;
    const rotation = (transform.rotation * Math.PI) / 180;
    const scaledWidth = clipWidth * Math.abs(transform.scale.x);
    const scaledHeight = clipHeight * Math.abs(transform.scale.y);
    const boundsWidth =
      scaledWidth * Math.abs(Math.cos(rotation)) +
      scaledHeight * Math.abs(Math.sin(rotation));
    const boundsHeight =
      scaledWidth * Math.abs(Math.sin(rotation)) +
      scaledHeight * Math.abs(Math.cos(rotation));
    const extent = axis === "horizontal" ? boundsWidth : boundsHeight;
    const canvasExtent =
      axis === "horizontal" ? sequence.width : sequence.height;
    const value =
      alignment === "start"
        ? extent / 2
        : alignment === "center"
          ? canvasExtent / 2
          : canvasExtent - extent / 2;
    patch({
      transform: {
        ...transform,
        position: {
          ...transform.position,
          [axis === "horizontal" ? "x" : "y"]: value,
        },
      },
    });
  };

  const flipClip = (axis: FlipAxis) => {
    if (!item) return;
    patch(flippedScalePatch(item, axis));
  };

  const setSelectedEasing = (easing: KeyframeEasing) => {
    if (!sequence || !selectedKeyframeIds.length) return;
    const selected = new Set(selectedKeyframeIds);
    const commands: ProjectCommand[] = [];
    for (const candidateTrack of sequence.tracks)
      for (const candidateItem of candidateTrack.items) {
        let changed = false;
        const keyframes = Object.fromEntries(
          Object.entries(candidateItem.keyframes ?? {}).map(([path, frames]) => {
            const selectedTimes = frames
              .filter((frame) =>
                selected.has(keyframePointId(candidateItem.id, path, frame.time)),
              )
              .map((frame) => timeToSeconds(frame.time));
            if (!selectedTimes.length) return [path, frames];
            const minimum = Math.min(...selectedTimes);
            const maximum = Math.max(...selectedTimes);
            const next = frames.map((frame) => {
              const time = timeToSeconds(frame.time);
              const inSelectedInterval =
                selectedTimes.length > 1
                  ? time >= minimum && time < maximum
                  : selectedTimes.includes(time);
              if (!inSelectedInterval) return frame;
              changed = true;
              return { ...frame, easing };
            });
            return [path, next];
          }),
        );
        if (changed)
          commands.push({
            type: "item/update",
            sequenceId: sequence.id,
            trackId: candidateTrack.id,
            itemId: candidateItem.id,
            patch: { keyframes },
          });
      }
    if (commands.length)
      store.transaction(commands, { label: "Change keyframe easing" });
  };

  const selectedKeyframeSet = new Set(selectedKeyframeIds);
  const selectedEasings = item
    ? [
        ...new Set(
          Object.entries(item.keyframes ?? {}).flatMap(([path, frames]) =>
            frames.flatMap((frame) =>
              selectedKeyframeSet.has(keyframePointId(item.id, path, frame.time))
                ? [frame.easing]
                : [],
            ),
          ),
        ),
      ]
    : [];

  const beginKeyframeDrag = (
    event: React.PointerEvent<HTMLElement>,
    anchorKey: string,
    keys: string[],
  ) => {
    if (!item) return;
    event.preventDefault();
    event.stopPropagation();
    const selected = new Set(keys);
    const points = Object.entries(item.keyframes ?? {}).flatMap(([path, frames]) =>
      frames.flatMap((frame) => {
        const time = timeToSeconds(frame.time);
        return selected.has(keyframePointId(item.id, path, frame.time))
          ? [{ path, time }]
          : [];
      }),
    );
    if (!points.length) return;
    const minimumDelta = Math.max(...points.map(({ time }) => -time));
    const maximumDelta = Math.min(
      ...points.map(({ time }) => duration - time),
    );
    const startX = event.clientX;
    let timeDelta = 0;
    setDrag({ keys, timeDelta });
    const move = (moveEvent: PointerEvent) => {
      timeDelta = Math.max(
        minimumDelta,
        Math.min(maximumDelta, (moveEvent.clientX - startX) / pps),
      );
      setDrag({ keys, timeDelta });
    };
    const stop = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", stop);
      window.removeEventListener("pointercancel", stop);
      setDrag(null);
      if (Math.abs(timeDelta) < 0.000001) return;
      const movedKeys: string[] = [];
      const keyframes = Object.fromEntries(
        Object.entries(item.keyframes ?? {}).map(([path, frames]) => {
          const moved = frames.map((frame) => {
            const oldKey = keyframePointId(item.id, path, frame.time);
            if (!selected.has(oldKey)) return frame;
            const nextLocal = Math.max(
              0,
              Math.min(duration, timeToSeconds(frame.time) + timeDelta),
            );
            const next = { ...frame, time: secondsToTime(nextLocal) };
            movedKeys.push(keyframePointId(item.id, path, next.time));
            return next;
          });
          const unique = new Map(
            moved.map((frame) => [timeToSeconds(frame.time).toFixed(6), frame]),
          );
          return [
            path,
            [...unique.values()].sort(
              (a, b) => timeToSeconds(a.time) - timeToSeconds(b.time),
            ),
          ];
        }),
      );
      patch({ keyframes });
      store.updateSession({ selectedKeyframeIds: movedKeys });
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", stop, { once: true });
    window.addEventListener("pointercancel", stop, { once: true });
  };

  const seekLocal = (
    clientX: number,
    bounds: DOMRect,
    options?: { clearSelection?: boolean },
  ) => {
    const local = Math.max(
      0,
      Math.min(
        duration,
        ((clientX - bounds.left) / Math.max(1, bounds.width)) * duration,
      ),
    );
    store.updateSession({
      playhead: secondsToTime(clipStart + local),
      ...(options?.clearSelection ? { selectedKeyframeIds: [] } : {}),
    });
  };

  const seekLocalFromClientX = (
    clientX: number,
    options?: { clearSelection?: boolean },
  ) => {
    const content = keyframeContentRef.current;
    if (!content) return;
    seekLocal(clientX, content.getBoundingClientRect(), options);
  };

  const hitTestKeyframeMarquee = (
    left: number,
    right: number,
    top: number,
    bottom: number,
  ) =>
    [
      ...new Set(
        Array.from(
          lanesRef.current?.querySelectorAll<HTMLElement>("[data-keyframe-ids]") ??
            [],
        ).flatMap((element) => {
          const bounds = element.getBoundingClientRect();
          if (
            !rectsIntersect(
              { left, right, top, bottom },
              {
                left: bounds.left,
                right: bounds.right,
                top: bounds.top,
                bottom: bounds.bottom,
              },
            ) ||
            !element.dataset.keyframeIds
          )
            return [];
          try {
            return JSON.parse(element.dataset.keyframeIds) as string[];
          } catch {
            return [];
          }
        }),
      ),
    ];

  const beginKeyframeMarquee = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!item || event.button !== 0) return;
    if ((event.target as HTMLElement).closest("[data-keyframe-ids]")) return;
    event.preventDefault();
    event.stopPropagation();
    const startX = event.clientX;
    const startY = event.clientY;
    const additive = event.shiftKey || event.metaKey || event.ctrlKey;
    const baseline = additive ? [...selectedKeyframeIds] : [];
    let currentX = startX;
    let currentY = startY;
    setMarquee({ startX, startY, currentX, currentY });
    if (!additive)
      store.updateSession({
        selectedKeyframeIds: [],
        selectedItemIds: [item.id],
        focusedItemId: item.id,
      });

    const applyHits = () => {
      const left = Math.min(startX, currentX);
      const right = Math.max(startX, currentX);
      const top = Math.min(startY, currentY);
      const bottom = Math.max(startY, currentY);
      const hits = hitTestKeyframeMarquee(left, right, top, bottom);
      const selectedKeyframeIdsNext = additive
        ? [...new Set([...baseline, ...hits])]
        : hits;
      store.updateSession({
        selectedKeyframeIds: selectedKeyframeIdsNext,
        selectedItemIds: [item.id],
        focusedItemId: item.id,
      });
    };

    const move = (moveEvent: PointerEvent) => {
      currentX = moveEvent.clientX;
      currentY = moveEvent.clientY;
      setMarquee({ startX, startY, currentX, currentY });
      if (
        Math.abs(currentX - startX) >= MARQUEE_THRESHOLD ||
        Math.abs(currentY - startY) >= MARQUEE_THRESHOLD
      )
        applyHits();
    };
    const stop = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", stop);
      window.removeEventListener("pointercancel", stop);
      setMarquee(null);
      const dx = Math.abs(currentX - startX);
      const dy = Math.abs(currentY - startY);
      if (dx < MARQUEE_THRESHOLD && dy < MARQUEE_THRESHOLD) {
        seekLocalFromClientX(startX, { clearSelection: !additive });
        return;
      }
      applyHits();
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", stop, { once: true });
    window.addEventListener("pointercancel", stop, { once: true });
  };

  const marqueeStyle = (() => {
    if (!marquee) return null;
    const width = Math.abs(marquee.currentX - marquee.startX);
    const height = Math.abs(marquee.currentY - marquee.startY);
    if (width < MARQUEE_THRESHOLD && height < MARQUEE_THRESHOLD) return null;
    return {
      left: Math.min(marquee.startX, marquee.currentX),
      top: Math.min(marquee.startY, marquee.currentY),
      width,
      height,
    };
  })();

  const rulerTicks = (() => {
    const ticks = buildTimelineRulerTicks(duration, pps, sequenceFps);
    const last = ticks[ticks.length - 1];
    const frame = 1 / Math.max(1, sequenceFps);
    if (!last || Math.abs(last.time - duration) > frame * 0.51) {
      ticks.push({
        time: duration,
        kind: "major",
        label: formatTimecode(duration, sequenceFps),
      });
    } else if (last.kind !== "major") {
      last.kind = "major";
      last.label = formatTimecode(last.time, sequenceFps);
    }
    return ticks;
  })();

  const removeAppliedEffect = (effectId: string) => {
    if (!item) return;
    patch({
      effects: removeEffectInstance(item.effects ?? [], effectId),
      keyframes: stripEffectKeyframes(item.keyframes, effectId),
    });
  };

  const toggleAppliedEffect = (effectId: string, enabled: boolean) => {
    if (!item) return;
    patch({ effects: setEffectEnabled(item.effects ?? [], effectId, enabled) });
  };

  const toggleGroup = (node: EffectGroup) => {
    if (node.appliedEffectId) {
      setCollapsedEffects((current) => {
        const next = new Set(current);
        if (next.has(node.id)) next.delete(node.id);
        else next.add(node.id);
        return next;
      });
      return;
    }
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(node.id)) next.delete(node.id);
      else next.add(node.id);
      return next;
    });
  };

  const renderButtonGroup = (property: EffectProperty) => {
    if (!property.buttons) return null;
    if (property.buttons === "separate-audio") {
      return (
        <Button
          type="button"
          size="sm"
          variant="secondary"
          className="h-6 px-2 text-[10px]"
          onClick={() =>
            item &&
            separateAudio(item.id).catch((error) =>
              window.alert(
                error instanceof Error
                  ? error.message
                  : "Could not separate audio.",
              ),
            )
          }
        >
          <AudioLinesIcon className="size-3" /> Separate
        </Button>
      );
    }
    if (property.buttons === "mute") {
      const muted = item?.audio?.muted ?? false;
      return (
        <Button
          type="button"
          size="icon-xs"
          variant={muted ? "secondary" : "ghost"}
          className="size-5"
          aria-label={muted ? "Unmute clip" : "Mute clip"}
          onClick={() =>
            item &&
            patch({
              audio: {
                volume: item.audio?.volume ?? 1,
                muted: !muted,
                pan: item.audio?.pan ?? 0,
              },
            })
          }
        >
          {muted ? (
            <VolumeXIcon className="size-3" />
          ) : (
            <Volume2Icon className="size-3" />
          )}
        </Button>
      );
    }
    if (property.buttons === "flip") {
      const scale = displayedItem?.transform.scale ?? item?.transform.scale;
      return (
        <div className="flex overflow-hidden rounded-md bg-muted">
          <Button
            type="button"
            size="icon-xs"
            variant={scale && scale.x < 0 ? "secondary" : "ghost"}
            className="size-5 rounded-none"
            aria-label="Flip horizontal"
            title={`Flip horizontal (${flipHorizontalShortcut})`}
            onClick={() => flipClip("x")}
          >
            <FlipHorizontal2Icon className="size-3" />
          </Button>
          <Button
            type="button"
            size="icon-xs"
            variant={scale && scale.y < 0 ? "secondary" : "ghost"}
            className="size-5 rounded-none border-l"
            aria-label="Flip vertical"
            title={`Flip vertical (${flipVerticalShortcut})`}
            onClick={() => flipClip("y")}
          >
            <FlipVertical2Icon className="size-3" />
          </Button>
        </div>
      );
    }
    if (property.buttons === "align-h" || property.buttons === "align-v") {
      const horizontal = property.buttons === "align-h";
      const entries = horizontal
        ? ([
            ["start", "Align left", AlignStartVerticalIcon],
            ["center", "Align horizontal center", AlignCenterVerticalIcon],
            ["end", "Align right", AlignEndVerticalIcon],
          ] as const)
        : ([
            ["start", "Align top", AlignStartHorizontalIcon],
            ["center", "Align vertical center", AlignCenterHorizontalIcon],
            ["end", "Align bottom", AlignEndHorizontalIcon],
          ] as const);
      return (
        <div className="flex overflow-hidden rounded-md bg-muted">
          {entries.map(([alignment, label, Icon], index) => (
            <Button
              key={alignment}
              type="button"
              size="icon-xs"
              variant="ghost"
              className={`size-5 rounded-none ${index ? "border-l" : ""}`}
              aria-label={label}
              title={label}
              onClick={() =>
                alignClip(horizontal ? "horizontal" : "vertical", alignment)
              }
            >
              <Icon className="size-3" />
            </Button>
          ))}
        </div>
      );
    }
    if (property.buttons === "text-align") {
      const current = item?.text?.style.align ?? "left";
      return (
        <div className="flex overflow-hidden rounded-md bg-muted">
          {(
            [
              ["left", "Align text left", AlignStartVerticalIcon],
              ["center", "Align text center", AlignCenterVerticalIcon],
              ["right", "Align text right", AlignEndVerticalIcon],
            ] as const
          ).map(([align, label, Icon], index) => (
            <Button
              key={align}
              type="button"
              size="icon-xs"
              variant={current === align ? "secondary" : "ghost"}
              className={`size-5 rounded-none ${index ? "border-l" : ""}`}
              aria-label={label}
              title={label}
              onClick={() => setPropertyValue(property, align)}
            >
              <Icon className="size-3" />
            </Button>
          ))}
        </div>
      );
    }
    if (property.buttons === "text-valign") {
      const current = item?.text?.style.verticalAlign ?? "top";
      return (
        <div className="flex overflow-hidden rounded-md bg-muted">
          {(
            [
              ["top", "Align text top", AlignStartHorizontalIcon],
              ["middle", "Align text middle", AlignCenterHorizontalIcon],
              ["bottom", "Align text bottom", AlignEndHorizontalIcon],
            ] as const
          ).map(([verticalAlign, label, Icon], index) => (
            <Button
              key={verticalAlign}
              type="button"
              size="icon-xs"
              variant={current === verticalAlign ? "secondary" : "ghost"}
              className={`size-5 rounded-none ${index ? "border-l" : ""}`}
              aria-label={label}
              title={label}
              onClick={() => setPropertyValue(property, verticalAlign)}
            >
              <Icon className="size-3" />
            </Button>
          ))}
        </div>
      );
    }
    return null;
  };

  const renderValueControl = (node: EffectProperty) => {
    if (node.control === "transitions" && item) {
      return (
        <div className="w-full overflow-y-auto py-1" style={{ maxHeight: TRANSITIONS_HEIGHT - 4 }}>
          <TransitionGrid
            selectedId={
              item.transitionOut?.definitionId ??
              item.transitionIn?.definitionId ??
              "cross-dissolve"
            }
            onSelect={(definitionId) => {
              const definition = TRANSITIONS.find(
                (entry) => entry.id === definitionId,
              );
              if (!definition || !sequence || !track) return;
              store.dispatch({
                type: "item/update",
                sequenceId: sequence.id,
                trackId: track.id,
                itemId: item.id,
                patch: {
                  name: definition.name,
                  transitionOut: transitionFor(
                    definition.id,
                    timeToSeconds(item.range.duration),
                    item.transitionOut?.parameters.automatic === true,
                  ),
                  transitionIn: undefined,
                },
              });
            }}
          />
        </div>
      );
    }
    if (node.control === "buttons") return renderButtonGroup(node);

    const sourceItem = displayedItem ?? item;
    const raw =
      node.path.startsWith("sequence.") && settingsSequence
        ? readSequenceValue(settingsSequence, node.path)
        : sourceItem
          ? readDisplayedValue(sourceItem, node, textSize)
          : undefined;
    const displayValue =
      typeof raw === "number" && node.displayScale
        ? raw * node.displayScale
        : raw;

    if (node.control === "text" && typeof displayValue === "string") {
      return (
        <div className="min-w-0 flex-1 py-1 [&_textarea]:min-h-14">
          <PcTextArea
            value={displayValue}
            rows={2}
            onChange={(content) => setPropertyValue(node, content)}
          />
        </div>
      );
    }
    if (node.control === "string" && typeof displayValue === "string") {
      return (
        <div className="min-w-0 flex-1 [&_.pcui-element]:m-0 [&_.pcui-element]:w-full">
          <PcText
            value={displayValue}
            onChange={(next) => setPropertyValue(node, next)}
          />
        </div>
      );
    }
    if (node.control === "font" && typeof displayValue === "string") {
      return (
        <div className="min-w-0 flex-1">
          <FontPicker
            value={displayValue}
            onChange={(fontFamily) => setPropertyValue(node, fontFamily)}
          />
        </div>
      );
    }
    if (node.control === "select") {
      const stringValue =
        displayValue === undefined || displayValue === null
          ? null
          : String(displayValue);
      let options = node.options ?? [];
      if (node.path === "text.style.fontWeight" && item?.text) {
        const available = fontEntryFor(item.text.style.fontFamily)?.weights;
        if (available)
          options = options.filter((option) =>
            available.includes(Number(option.value)),
          );
      }
      return (
        <Select
          value={stringValue}
          items={options}
          onValueChange={(value) => value && setPropertyValue(node, value)}
        >
          <SelectTrigger size="sm" className="h-6 w-full min-w-0 text-[10px]">
            <SelectValue>
              {(value) =>
                options.find((option) => option.value === value)?.label ??
                (value == null ? null : String(value))
              }
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {options.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      );
    }
    if (node.control === "color") {
      const paintCapable =
        node.path === "text.style.color" ||
        node.path === "shape.data.fill" ||
        node.path === "shape.data.stroke" ||
        node.path === "sequence.background";
      const rawPaint =
        typeof displayValue === "string" || isPaintObject(displayValue)
          ? (displayValue as Paint | string)
          : "#000000";
      return (
        <div className="min-w-0 flex-1 [&_.pcui-element]:m-0 [&_.pcui-element]:w-full">
          <PcColor
            value={rawPaint}
            modes={paintCapable ? undefined : ["solid"]}
            onChange={(paint) =>
              setPropertyValue(
                node,
                paintCapable
                  ? (normalizePaint(paint) as unknown as JsonValue)
                  : solidColor(paint),
              )
            }
          />
        </div>
      );
    }
    if (node.control === "boolean") {
      return (
        <input
          type="checkbox"
          className="size-3.5 accent-primary"
          checked={Boolean(displayValue)}
          aria-label={node.label}
          onChange={(event) => setPropertyValue(node, event.target.checked)}
        />
      );
    }
    if (typeof displayValue === "number") {
      return (
        <div className="min-w-0 flex-1 [&_.pcui-element]:m-0 [&_.pcui-element]:w-full">
          <PcNumber
            variant="bare"
            min={node.min}
            max={node.max}
            step={node.step ?? 1}
            value={node.displayScale ? Math.round(displayValue) : displayValue}
            onChange={(next) => setPropertyValue(node, next)}
          />
        </div>
      );
    }
    return <span className="text-[10px] text-muted-foreground">—</span>;
  };

  const headerTitle = item
    ? item.name
    : (sequence?.name ?? "Sequence");
  const headerSubtitle = item
    ? animated
      ? `${formatClipTime(0)} – ${formatClipTime(duration)}`
      : item.kind
    : "Sequence settings";

  const canDropEffects = Boolean(
    item && sequence && track && !isTransitionItem(item),
  );

  return (
    <div
      className={`flex h-full min-h-0 flex-col ${effectDropActive ? "ring-2 ring-inset ring-primary" : ""}`}
      onDragEnter={(event) => {
        if (canDropEffects && acceptEffectDrop(event)) setEffectDropActive(true);
      }}
      onDragOver={(event) => {
        if (canDropEffects) acceptEffectDrop(event);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node))
          setEffectDropActive(false);
      }}
      onDrop={canDropEffects ? addDroppedEffect : undefined}
    >
      <div className="flex items-center justify-between gap-2 border-b border-border px-3 py-1.5">
        <div className="min-w-0">
          <p className="truncate text-xs font-semibold text-foreground">
            {headerTitle}
          </p>
          <p
            className={`text-[10px] text-muted-foreground ${!animated && item ? "uppercase" : ""}`}
          >
            {headerSubtitle}
          </p>
        </div>
        {animated && selectedKeyframeIds.length > 0 && (
          <div className="flex shrink-0 items-center gap-2">
            <span className="text-[10px] text-muted-foreground">Easing</span>
            <Select
              value={selectedEasings.length === 1 ? selectedEasings[0] : null}
              items={EASINGS}
              onValueChange={(value) =>
                value && setSelectedEasing(value as KeyframeEasing)
              }
            >
              <SelectTrigger size="sm" className="h-7 w-32 text-[11px]">
                <SelectValue>
                  {(value) =>
                    value
                      ? (EASINGS.find((easing) => easing.value === value)?.label ??
                        String(value))
                      : selectedEasings.length > 1
                        ? "Mixed"
                        : "Easing"
                  }
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {EASINGS.map((easing) => (
                  <SelectItem key={easing.value} value={easing.value}>
                    {easing.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
      </div>
      <div className="flex min-h-0 min-w-0 flex-1 overflow-hidden">
        <div
          ref={treeScrollRef}
          className={`min-h-0 overflow-y-auto ${animated ? "shrink-0 border-r border-border" : "min-w-0 flex-1"}`}
          style={animated ? { width: TREE_WIDTH } : undefined}
          onScroll={
            animated
              ? (event) =>
                  syncVerticalScroll("tree", event.currentTarget.scrollTop)
              : undefined
          }
        >
          {animated ? (
            <div
              style={{ height: RULER_HEIGHT }}
              className="sticky top-0 z-20 border-b border-border bg-card"
            />
          ) : null}
          {rows.map(({ node, depth }) => {
            const rowPadRight = animated ? "pr-2" : "pr-4";
            if (node.kind === "group") {
              const open = treeExpanded.has(node.id);
              const effectEnabled = node.appliedEffectEnabled !== false;
              return (
                <div
                  key={node.id}
                  className={`flex items-center gap-0.5 border-b border-border/60 ${rowPadRight}`}
                  style={{ height: ROW_HEIGHT, paddingLeft: 6 + depth * 10 }}
                >
                  <button
                    type="button"
                    className="flex min-w-0 flex-1 items-center gap-1 px-1.5 text-left text-[11px] hover:bg-muted/40"
                    style={{ height: ROW_HEIGHT }}
                    onClick={() => toggleGroup(node)}
                  >
                    {open ? (
                      <ChevronDownIcon className="size-3.5 shrink-0 text-muted-foreground" />
                    ) : (
                      <ChevronRightIcon className="size-3.5 shrink-0 text-muted-foreground" />
                    )}
                    <span
                      className={`truncate font-medium ${
                        node.appliedEffectId && !effectEnabled
                          ? "text-muted-foreground line-through"
                          : "text-foreground"
                      }`}
                    >
                      {node.label}
                    </span>
                  </button>
                  {node.appliedEffectId ? (
                    <>
                      <Button
                        type="button"
                        size="icon-xs"
                        variant="ghost"
                        className="size-5 shrink-0"
                        aria-label={
                          effectEnabled
                            ? `Disable ${node.label}`
                            : `Enable ${node.label}`
                        }
                        title={
                          effectEnabled ? "Disable effect" : "Enable effect"
                        }
                        onClick={() =>
                          toggleAppliedEffect(
                            node.appliedEffectId!,
                            !effectEnabled,
                          )
                        }
                      >
                        {effectEnabled ? (
                          <EyeIcon className="size-3" />
                        ) : (
                          <EyeOffIcon className="size-3 text-muted-foreground" />
                        )}
                      </Button>
                      <Button
                        type="button"
                        size="icon-xs"
                        variant="ghost"
                        className="size-5 shrink-0 text-muted-foreground hover:text-destructive"
                        aria-label={`Delete ${node.label}`}
                        title={`Delete ${node.label}`}
                        onClick={() =>
                          removeAppliedEffect(node.appliedEffectId!)
                        }
                      >
                        <Trash2Icon className="size-3" />
                      </Button>
                    </>
                  ) : null}
                </div>
              );
            }
            const animatable = animated && node.animatable !== false;
            const pathAnimated =
              animatable && item ? isPathAnimated(item, node.path) : false;
            const raw =
              node.path.startsWith("sequence.") && settingsSequence
                ? readSequenceValue(settingsSequence, node.path)
                : displayedItem
                  ? readDisplayedValue(displayedItem, node, textSize)
                  : undefined;
            const hasPoint = Boolean(
              item?.keyframes?.[node.path]?.some(
                (frame) =>
                  Math.abs(timeToSeconds(frame.time) - localTime) < 0.0005,
              ),
            );
            const tall =
              node.control === "text" || node.control === "transitions";
            const valueWidth = animated
              ? VALUE_WIDTH_ANIMATED
              : VALUE_WIDTH_STATIC;
            const controlWidth = tall
              ? "min-w-0 flex-1"
              : "flex shrink-0 items-center justify-end gap-0.5";
            return (
              <div
                key={node.id}
                className={`flex border-b border-border/60 px-1 ${rowPadRight} ${tall ? "items-start py-0.5" : "items-center gap-0.5"}`}
                style={{
                  height: rowHeight(node),
                  paddingLeft: 6 + depth * 10,
                }}
              >
                {animated ? (
                  animatable ? (
                    <Button
                      type="button"
                      size="icon-xs"
                      variant="ghost"
                      className="size-5 shrink-0"
                      aria-label={
                        pathAnimated
                          ? `Disable ${node.label} animation`
                          : `Enable ${node.label} animation`
                      }
                      title={
                        pathAnimated
                          ? "Stopwatch on — edits create keyframes"
                          : "Stopwatch off — static value"
                      }
                      onClick={() => toggleAnimation(node.path)}
                    >
                      <TimerIcon
                        className={`size-3 ${pathAnimated ? "text-primary" : "text-muted-foreground"}`}
                      />
                    </Button>
                  ) : (
                    <span className="size-5 shrink-0" aria-hidden />
                  )
                ) : null}
                {!tall ? (
                  <span className="min-w-0 flex-1 truncate text-[11px] text-foreground">
                    {node.label}
                  </span>
                ) : (
                  <span className="w-16 shrink-0 pt-1.5 text-[11px] text-foreground">
                    {node.label}
                  </span>
                )}
                <div
                  className={controlWidth}
                  style={tall ? undefined : { width: valueWidth }}
                >
                  {renderValueControl(node)}
                  {pathAnimated && (
                    <Button
                      type="button"
                      size="icon-xs"
                      variant="ghost"
                      className={`size-5 shrink-0 ${hasPoint ? "text-primary" : "text-muted-foreground"}`}
                      aria-label={
                        hasPoint
                          ? `Remove ${node.label} keyframe`
                          : `Add ${node.label} keyframe`
                      }
                      title={
                        hasPoint
                          ? "Remove keyframe at playhead"
                          : "Add keyframe at playhead"
                      }
                      onClick={() => {
                        if (hasPoint) removeKeyframeAtPlayhead(node.path);
                        else if (raw !== undefined) putKeyframe(node.path, raw);
                      }}
                    >
                      <DiamondIcon className="size-3" />
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
        {animated && item ? (
          <div
            ref={timelineRef}
            className="relative flex w-0 min-w-0 flex-1 flex-col select-none overflow-hidden"
          >
            <div
              ref={keyframeScrollRef}
              className="skx-zoom-scroll relative min-h-0 min-w-0 flex-1 overflow-x-auto overflow-y-auto"
              onScroll={(event) => {
                setKeyframeScrollLeft(event.currentTarget.scrollLeft);
                syncVerticalScroll("keyframe", event.currentTarget.scrollTop);
              }}
            >
              <div
                ref={keyframeContentRef}
                className="relative min-h-full overflow-x-clip"
                style={{ width: contentWidth }}
              >
                <div
                  className="sticky top-0 z-30 overflow-x-clip border-b border-border bg-card"
                  style={{ height: RULER_HEIGHT }}
                  onPointerDown={(event) => {
                    if (event.button !== 0) return;
                    const bounds = event.currentTarget.getBoundingClientRect();
                    seekLocal(event.clientX, bounds, { clearSelection: true });
                    const move = (moveEvent: PointerEvent) =>
                      seekLocal(moveEvent.clientX, bounds);
                    const stop = () => {
                      window.removeEventListener("pointermove", move);
                      window.removeEventListener("pointerup", stop);
                    };
                    window.addEventListener("pointermove", move);
                    window.addEventListener("pointerup", stop, { once: true });
                  }}
                >
                  <div
                    className="pointer-events-none absolute inset-x-0 bottom-0 h-px bg-muted-foreground/45"
                    aria-hidden
                  />
                  {rulerTicks.map((tick) => (
                    <div
                      key={`${tick.kind}-${tick.time}`}
                      className="pointer-events-none absolute bottom-0 top-0"
                      style={{ left: tick.time * pps }}
                    >
                      {tick.label ? (
                        <span
                          className={cn(
                            "absolute top-px whitespace-nowrap font-mono text-[8px] leading-none text-muted-foreground",
                            tick.time === 0
                              ? "left-0"
                              : tick.time >= duration - 1 / sequenceFps
                                ? "right-0 left-auto"
                                : "left-0 -translate-x-1/2",
                          )}
                        >
                          {tick.label}
                        </span>
                      ) : null}
                      <span
                        className={cn(
                          "absolute bottom-0 left-0 w-px bg-muted-foreground/55",
                          tick.kind === "major" && "h-2.5 bg-muted-foreground/80",
                          tick.kind === "minor" && "h-1.5",
                          tick.kind === "micro" && "h-1 bg-muted-foreground/40",
                        )}
                      />
                    </div>
                  ))}
                  {playheadInClip && (
                    <div
                      className="pointer-events-none absolute inset-y-0 z-30 w-0"
                      style={{ left: playheadLocal * pps }}
                    >
                      <div className="absolute inset-y-0 left-0 w-px -translate-x-1/2 bg-primary" />
                      <div className="absolute bottom-px left-0 flex w-0 -translate-x-1/2 justify-center">
                        <span
                          className="block border-x-[5px] border-t-[8px] border-x-transparent border-t-primary drop-shadow-sm"
                          style={{ width: 0, height: 0 }}
                        />
                      </div>
                    </div>
                  )}
                </div>
                <div
                  ref={lanesRef}
                  className="relative"
                  onPointerDown={beginKeyframeMarquee}
                >
                  {marqueeStyle ? (
                    <div
                      className="pointer-events-none fixed z-[100] border border-primary bg-primary/15"
                      style={{
                        left: marqueeStyle.left,
                        top: marqueeStyle.top,
                        width: marqueeStyle.width,
                        height: marqueeStyle.height,
                      }}
                    />
                  ) : null}
                  {rows.map(({ node }) => {
                    if (node.kind === "group")
                      return (
                        <div
                          key={`lane-${node.id}`}
                          className="border-b border-border/60 bg-muted/10"
                          style={{ height: ROW_HEIGHT }}
                        />
                      );
                    const frames = (item.keyframes?.[node.path] ?? []).map(
                      (frame) => {
                        const id = keyframePointId(
                          item.id,
                          node.path,
                          frame.time,
                        );
                        if (!drag?.keys.includes(id)) return frame;
                        const nextTime = Math.max(
                          0,
                          Math.min(
                            duration,
                            timeToSeconds(frame.time) + drag.timeDelta,
                          ),
                        );
                        return { ...frame, time: secondsToTime(nextTime) };
                      },
                    );
                    return (
                      <div
                        key={`lane-${node.id}`}
                        className="relative border-b border-border/60"
                        style={{ height: rowHeight(node) }}
                      >
                        <div className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-border/80" />
                        {node.animatable !== false &&
                          frames.map((frame, index) => {
                            const source =
                              (item.keyframes?.[node.path] ?? [])[index] ??
                              frame;
                            const time = timeToSeconds(frame.time);
                            const id = keyframePointId(
                              item.id,
                              node.path,
                              source.time,
                            );
                            const selected =
                              selectedKeyframeIds.includes(id) ||
                              drag?.keys.includes(id);
                            const left = Math.max(
                              4,
                              Math.min(contentWidth - 4, time * pps),
                            );
                            return (
                              <button
                                key={id}
                                type="button"
                                data-keyframe-ids={JSON.stringify([id])}
                                aria-label={`${node.label} keyframe at ${formatClipTime(time)}`}
                                title={`${node.label} · ${formatClipTime(time)}`}
                                className="absolute top-1/2 z-10 flex size-4 -translate-x-1/2 -translate-y-1/2 items-center justify-center"
                                style={{ left }}
                                onPointerDown={(event) => {
                                  event.preventDefault();
                                  event.stopPropagation();
                                  const already =
                                    selectedKeyframeIds.includes(id);
                                  const nextSelection = event.shiftKey
                                    ? already
                                      ? selectedKeyframeIds.filter(
                                          (key) => key !== id,
                                        )
                                      : [...selectedKeyframeIds, id]
                                    : already && selectedKeyframeIds.length
                                      ? selectedKeyframeIds
                                      : [id];
                                  store.updateSession({
                                    selectedKeyframeIds: nextSelection,
                                    selectedItemIds: [item.id],
                                    focusedItemId: item.id,
                                  });
                                  if (event.shiftKey && already) return;
                                  beginKeyframeDrag(
                                    event,
                                    id,
                                    nextSelection.includes(id)
                                      ? nextSelection
                                      : [id],
                                  );
                                }}
                                onDoubleClick={(event) => {
                                  event.preventDefault();
                                  event.stopPropagation();
                                  store.updateSession({
                                    playhead: secondsToTime(clipStart + time),
                                    selectedKeyframeIds: [id],
                                    selectedItemIds: [item.id],
                                    focusedItemId: item.id,
                                  });
                                }}
                              >
                                <span
                                  className={`block size-2.5 rotate-45 border shadow-sm ${
                                    selected
                                      ? "border-background bg-primary"
                                      : "border-foreground/80 bg-background"
                                  }`}
                                />
                              </button>
                            );
                          })}
                      </div>
                    );
                  })}
                  {playheadInClip && (
                    <div
                      className="pointer-events-none absolute inset-y-0 z-20 w-px bg-primary"
                      style={{ left: playheadLocal * pps }}
                    />
                  )}
                </div>
              </div>
            </div>
            <ZoomScrollbar
              contentSize={duration}
              viewStart={keyframeViewStart}
              viewSize={keyframeViewSize}
              minViewSize={keyframeMinViewSize}
              maxViewSize={keyframeMaxViewSize}
              onChange={applyKeyframeView}
              aria-label="Effect controls timeline zoom and scroll"
              className="border-t border-border"
            />
          </div>
        ) : null}
      </div>
    </div>
  );
};

export default EffectsPanel;
