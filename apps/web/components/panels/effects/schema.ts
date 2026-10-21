import { isTransitionItem, type TimelineItem } from "@workspace/editor-core";
import { TRANSITIONS_ENABLED } from "@workspace/editor-core";
import { getEffectDefinition } from "@workspace/renderer";

export const ROW_HEIGHT = 28;
export const TREE_WIDTH = 260;
export const VALUE_WIDTH_ANIMATED = 88;
export const VALUE_WIDTH_STATIC = 96;
export const RULER_HEIGHT = 32;
export const MARQUEE_THRESHOLD = 3;
export const TEXT_AREA_HEIGHT = 72;
export const TRANSITIONS_HEIGHT = 160;
export const KEYFRAME_ZOOM_MIN = 1;
export const KEYFRAME_ZOOM_MAX = 32;

export const TEXT_WEIGHTS = [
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

export type SelectOption = { value: string; label: string };

export type ButtonGroupKind =
  | "align-h"
  | "align-v"
  | "flip"
  | "text-align"
  | "text-valign"
  | "mute"
  | "separate-audio";

export type EffectProperty = {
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

export type EffectGroup = {
  kind: "group";
  id: string;
  label: string;
  children: EffectNode[];
  /** Applied video-effect instance that can be toggled / removed. */
  appliedEffectId?: string;
  appliedEffectEnabled?: boolean;
};

export type EffectNode = EffectGroup | EffectProperty;

export type EffectsPanelMode = "static" | "animated";

export const EFFECT_PARAM_PATH = /^effects:([^:]+):(.+)$/;
export const SEQUENCE_PATH = /^sequence\.(.+)$/;

export const rowHeight = (node: EffectNode) =>
  node.kind === "property" ? (node.height ?? ROW_HEIGHT) : ROW_HEIGHT;

export const buildSequenceTree = (title = "Sequence"): EffectNode[] => [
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

export const buildEffectTree = (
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

export const flattenVisible = (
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
