"use client";
import React from "react";
import {
  ChevronDownIcon,
  ChevronRightIcon,
  DiamondIcon,
  EyeIcon,
  EyeOffIcon,
  TimerIcon,
  Trash2Icon,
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
  type JsonValue,
  type KeyframeEasing,
  type ProjectCommand,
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
import { PcColor, PcNumber } from "../pcui-fields";
import { useMediaWorkflow } from "../media-workflow";
import { isTransitionItem } from "@/lib/transitions";
import {
  createEffectInstance,
  getEffectDefinition,
  isEffectDrag,
  parseEffectDrag,
  patchEffectParameter,
  removeEffectInstance,
  setEffectEnabled,
} from "@/lib/effects";

const ROW_HEIGHT = 28;
const TREE_WIDTH = 260;
const RULER_HEIGHT = 28;
const MARQUEE_THRESHOLD = 3;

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

type EffectProperty = {
  kind: "property";
  id: string;
  path: string;
  label: string;
  control: "number" | "color" | "boolean";
  min?: number;
  max?: number;
  step?: number;
  /** Multiply stored value for display (e.g. opacity 0–1 → 0–100). */
  displayScale?: number;
  suffix?: string;
  /** When false, hide the stopwatch. Defaults to true. */
  animatable?: boolean;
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

const EFFECT_PARAM_PATH = /^effects:([^:]+):(.+)$/;

const formatClipTime = (seconds: number) => {
  const clamped = Math.max(0, seconds);
  const minutes = Math.floor(clamped / 60);
  const rest = clamped - minutes * 60;
  const whole = Math.floor(rest);
  const frames = Math.floor((rest - whole) * 100);
  return `${String(minutes).padStart(2, "0")}:${String(whole).padStart(2, "0")}.${String(frames).padStart(2, "0")}`;
};

const buildEffectTree = (
  item: TimelineItem,
  options: { isAudioOnly: boolean },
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
  if (item.kind === "text" && item.text) {
    nodes.push({
      kind: "group",
      id: "text",
      label: "Text",
      children: [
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
      ],
    });
  }
  if (item.kind === "shape" && item.shape) {
    const shapeData = item.shape.data as {
      width?: number;
      height?: number;
      fill?: string;
      stroke?: string;
      strokeWidth?: number;
      sides?: number;
    };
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
    void shapeData;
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
    nodes.push({
      kind: "group",
      id: "audio",
      label: "Audio",
      children: [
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
      ],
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

const readDisplayedValue = (
  displayed: TimelineItem,
  property: EffectProperty,
): JsonValue | undefined => {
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
  if (property.path === "opacity") return displayed.opacity;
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
    const key = path.slice(6) as "volume" | "pan";
    return {
      audio: {
        volume: key === "volume" ? (value as number) : (item.audio?.volume ?? 1),
        muted: item.audio?.muted ?? false,
        pan: key === "pan" ? (value as number) : (item.audio?.pan ?? 0),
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

export const EffectsPanel = () => {
  const store = useEditorStore();
  const { patchItem } = useMediaWorkflow();
  const item = useEditorSelector(selectFocusedItem);
  const sequence = useEditorSelector(selectActiveSequence);
  const projectAssets = useEditorSelector((state) => state.project?.assets);
  const track = sequence?.tracks.find((candidate) =>
    candidate.items.some((entry) => entry.id === item?.id),
  );
  // Effects must follow the playhead while playing so the clip timeline stays live.
  const playhead = useEditorSelector((state) =>
    timeToSeconds(state.session.playhead),
  );
  const selectedKeyframeIds = useEditorSelector(
    (state) => state.session.selectedKeyframeIds,
  );
  const [expanded, setExpanded] = React.useState<Set<string>>(
    () => new Set(["motion", "crop", "audio", "text", "shape", "drawing"]),
  );
  /** Applied effect groups are open by default; ids here are user-collapsed. */
  const [collapsedEffects, setCollapsedEffects] = React.useState<Set<string>>(
    () => new Set(),
  );
  const [timelineWidth, setTimelineWidth] = React.useState(320);
  const timelineRef = React.useRef<HTMLDivElement>(null);
  const lanesRef = React.useRef<HTMLDivElement>(null);
  const [drag, setDrag] = React.useState<{
    keys: string[];
    timeDelta: number;
  } | null>(null);
  const [marquee, setMarquee] = React.useState<KeyframeMarquee | null>(null);
  const [effectDropActive, setEffectDropActive] = React.useState(false);

  React.useEffect(() => {
    const node = timelineRef.current;
    if (!node) return;
    const update = () => setTimelineWidth(Math.max(120, node.clientWidth));
    update();
    const observer = new ResizeObserver(update);
    observer.observe(node);
    return () => observer.disconnect();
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

  if (!item || !sequence || !track || isTransitionItem(item))
    return (
      <div className="flex flex-1 items-center justify-center p-4 text-center text-[11px] text-muted-foreground">
        Select a clip to edit controls. Drop effects onto a timeline clip or
        here when a clip is open.
      </div>
    );

  const focusedAsset = item.assetId
    ? projectAssets?.find((asset) => asset.id === item.assetId)
    : undefined;
  const isAudioOnly =
    item.kind === "clip" &&
    (track.kind === "audio" ||
      (focusedAsset?.kind === "media" && focusedAsset.mediaKind === "audio"));

  const duration = Math.max(0.001, timeToSeconds(item.range.duration));
  const clipStart = timeToSeconds(item.range.start);
  // Playhead-relative time for UI (diamond toggle, evaluated values). Selected
  // keyframes must not hijack this, or the toggle stays lit off-playhead.
  const localTime = Math.max(0, Math.min(duration, playhead - clipStart));
  const displayedItem = evaluateTimelineItem(item, clipStart + localTime);
  const tree = buildEffectTree(item, { isAudioOnly });
  const rows = flattenVisible(tree, treeExpanded);
  const pps = timelineWidth / duration;
  const playheadLocal = localTime;
  const playheadInClip = playhead >= clipStart && playhead <= clipStart + duration;

  const patch = (next: Partial<Omit<TimelineItem, "id">>) => {
    patchItem(sequence.id, track.id, item.id, next, {
      mergeKey: `effects:${item.id}`,
    });
  };

  const putKeyframe = (path: string, value: JsonValue) => {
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
    const frames = (item.keyframes?.[path] ?? []).filter(
      (frame) => Math.abs(timeToSeconds(frame.time) - localTime) >= 0.0005,
    );
    const next = { ...item.keyframes };
    if (frames.length) next[path] = frames;
    else delete next[path];
    patch({ keyframes: Object.keys(next).length ? next : undefined });
    store.updateSession({
      selectedKeyframeIds: selectedKeyframeIds.filter(
        (key) => key !== keyframePointId(item.id, path, secondsToTime(localTime)),
      ),
    });
  };

  const toggleAnimation = (path: string) => {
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

  const setPropertyValue = (property: EffectProperty, raw: JsonValue) => {
    const value =
      property.displayScale && typeof raw === "number"
        ? raw / property.displayScale
        : raw;
    const next = patchForPropertyValue(item, property.path, value);
    if (isPathAnimated(item, property.path)) {
      patch({
        ...next,
        keyframes: upsertKeyframeAtTime(item, property.path, localTime, value),
      });
      return;
    }
    patch(next);
  };

  const setSelectedEasing = (easing: KeyframeEasing) => {
    if (!selectedKeyframeIds.length) return;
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
  const selectedEasings = [
    ...new Set(
      Object.entries(item.keyframes ?? {}).flatMap(([path, frames]) =>
        frames.flatMap((frame) =>
          selectedKeyframeSet.has(keyframePointId(item.id, path, frame.time))
            ? [frame.easing]
            : [],
        ),
      ),
    ),
  ];

  const beginKeyframeDrag = (
    event: React.PointerEvent<HTMLElement>,
    anchorKey: string,
    keys: string[],
  ) => {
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
      Math.min(duration, ((clientX - bounds.left) / Math.max(1, bounds.width)) * duration),
    );
    store.updateSession({
      playhead: secondsToTime(clipStart + local),
      ...(options?.clearSelection ? { selectedKeyframeIds: [] } : {}),
    });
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
    if (event.button !== 0) return;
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
        const timelineBounds = timelineRef.current?.getBoundingClientRect();
        if (timelineBounds)
          seekLocal(startX, timelineBounds, { clearSelection: !additive });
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

  const tickCount = Math.max(2, Math.min(8, Math.floor(timelineWidth / 64)));
  const ticks = Array.from({ length: tickCount + 1 }, (_, index) => {
    const time = (index / tickCount) * duration;
    return { time, left: (index / tickCount) * timelineWidth };
  });

  const removeAppliedEffect = (effectId: string) => {
    patch({
      effects: removeEffectInstance(item.effects ?? [], effectId),
      keyframes: stripEffectKeyframes(item.keyframes, effectId),
    });
  };

  const toggleAppliedEffect = (effectId: string, enabled: boolean) => {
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

  return (
    <div
      className={`flex h-full min-h-0 flex-col ${effectDropActive ? "ring-2 ring-inset ring-primary" : ""}`}
      onDragEnter={(event) => {
        if (acceptEffectDrop(event)) setEffectDropActive(true);
      }}
      onDragOver={(event) => {
        acceptEffectDrop(event);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node))
          setEffectDropActive(false);
      }}
      onDrop={addDroppedEffect}
    >
      <div className="flex items-center justify-between gap-2 border-b border-border px-3 py-1.5">
        <div className="min-w-0">
          <p className="truncate text-xs font-semibold text-foreground">{item.name}</p>
          <p className="text-[10px] text-muted-foreground">
            {formatClipTime(0)} – {formatClipTime(duration)}
          </p>
        </div>
        {selectedKeyframeIds.length > 0 && (
          <div className="flex shrink-0 items-center gap-2">
            <span className="text-[10px] text-muted-foreground">Easing</span>
            <Select
              value={selectedEasings.length === 1 ? selectedEasings[0] : null}
              onValueChange={(value) =>
                value && setSelectedEasing(value as KeyframeEasing)
              }
            >
              <SelectTrigger size="sm" className="h-7 w-32 text-[11px]">
                <SelectValue
                  placeholder={selectedEasings.length > 1 ? "Mixed" : "Easing"}
                />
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
      <div className="flex min-h-0 flex-1 overflow-hidden">
        <div
          className="shrink-0 overflow-y-auto border-r border-border"
          style={{ width: TREE_WIDTH }}
        >
          <div style={{ height: RULER_HEIGHT }} className="border-b border-border" />
          {rows.map(({ node, depth }) => {
            if (node.kind === "group") {
              const open = treeExpanded.has(node.id);
              const effectEnabled = node.appliedEffectEnabled !== false;
              return (
                <div
                  key={node.id}
                  className="flex items-center gap-0.5 border-b border-border/60"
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
                        title={effectEnabled ? "Disable effect" : "Enable effect"}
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
                        className="mr-1 size-5 shrink-0 text-muted-foreground hover:text-destructive"
                        aria-label={`Delete ${node.label}`}
                        title={`Delete ${node.label}`}
                        onClick={() => removeAppliedEffect(node.appliedEffectId!)}
                      >
                        <Trash2Icon className="size-3" />
                      </Button>
                    </>
                  ) : null}
                </div>
              );
            }
            const animatable = node.animatable !== false;
            const animated = animatable && isPathAnimated(item, node.path);
            const raw = readDisplayedValue(displayedItem, node);
            const hasPoint = Boolean(
              item.keyframes?.[node.path]?.some(
                (frame) => Math.abs(timeToSeconds(frame.time) - localTime) < 0.0005,
              ),
            );
            const displayValue =
              typeof raw === "number" && node.displayScale
                ? raw * node.displayScale
                : raw;
            return (
              <div
                key={node.id}
                className="flex items-center gap-0.5 border-b border-border/60 px-1"
                style={{ height: ROW_HEIGHT, paddingLeft: 6 + depth * 10 }}
              >
                {animatable ? (
                  <Button
                    type="button"
                    size="icon-xs"
                    variant="ghost"
                    className="size-5 shrink-0"
                    aria-label={
                      animated
                        ? `Disable ${node.label} animation`
                        : `Enable ${node.label} animation`
                    }
                    title={
                      animated
                        ? "Stopwatch on — edits create keyframes"
                        : "Stopwatch off — static value"
                    }
                    onClick={() => toggleAnimation(node.path)}
                  >
                    <TimerIcon
                      className={`size-3 ${animated ? "text-primary" : "text-muted-foreground"}`}
                    />
                  </Button>
                ) : (
                  <span className="size-5 shrink-0" aria-hidden />
                )}
                <span className="min-w-0 flex-1 truncate text-[11px] text-foreground">
                  {node.label}
                </span>
                <div className="flex w-[88px] shrink-0 items-center justify-end gap-0.5">
                  {node.control === "color" && typeof displayValue === "string" ? (
                    <div className="min-w-0 flex-1 [&_.pcui-element]:m-0 [&_.pcui-element]:w-full">
                      <PcColor
                        value={displayValue}
                        onChange={(color) => setPropertyValue(node, color)}
                      />
                    </div>
                  ) : node.control === "boolean" ? (
                    <input
                      type="checkbox"
                      className="size-3.5 accent-primary"
                      checked={Boolean(displayValue)}
                      aria-label={node.label}
                      onChange={(event) =>
                        setPropertyValue(node, event.target.checked)
                      }
                    />
                  ) : typeof displayValue === "number" ? (
                    <div className="min-w-0 flex-1 [&_.pcui-element]:m-0 [&_.pcui-element]:w-full">
                      <PcNumber
                        variant="bare"
                        min={node.min}
                        max={node.max}
                        step={node.step ?? 1}
                        value={
                          node.displayScale
                            ? Math.round(displayValue)
                            : displayValue
                        }
                        onChange={(next) => setPropertyValue(node, next)}
                      />
                    </div>
                  ) : (
                    <span className="text-[10px] text-muted-foreground">—</span>
                  )}
                  {animated && (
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
        <div
          ref={timelineRef}
          className="relative min-w-0 flex-1 select-none overflow-hidden"
        >
          <div
            className="relative border-b border-border bg-muted/20"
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
            {ticks.map((tick) => (
              <div
                key={tick.time}
                className="absolute top-0 h-full border-l border-border/70"
                style={{ left: tick.left }}
              >
                <span className="absolute top-3 left-0.5 text-[9px] text-muted-foreground">
                  {formatClipTime(tick.time)}
                </span>
              </div>
            ))}
          </div>
          <div
            ref={lanesRef}
            className="relative overflow-y-auto"
            style={{ height: `calc(100% - ${RULER_HEIGHT}px)` }}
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
              const frames = (item.keyframes?.[node.path] ?? []).map((frame) => {
                const id = keyframePointId(item.id, node.path, frame.time);
                if (!drag?.keys.includes(id)) return frame;
                const nextTime = Math.max(
                  0,
                  Math.min(duration, timeToSeconds(frame.time) + drag.timeDelta),
                );
                return { ...frame, time: secondsToTime(nextTime) };
              });
              return (
                <div
                  key={`lane-${node.id}`}
                  className="relative border-b border-border/60"
                  style={{ height: ROW_HEIGHT }}
                >
                  <div className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-border/80" />
                  {frames.map((frame, index) => {
                    const source = (item.keyframes?.[node.path] ?? [])[index] ?? frame;
                    const time = timeToSeconds(frame.time);
                    const id = keyframePointId(item.id, node.path, source.time);
                    const selected =
                      selectedKeyframeIds.includes(id) || drag?.keys.includes(id);
                    const left = Math.max(4, Math.min(timelineWidth - 4, time * pps));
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
                          const already = selectedKeyframeIds.includes(id);
                          const nextSelection = event.shiftKey
                            ? already
                              ? selectedKeyframeIds.filter((key) => key !== id)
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
                            nextSelection.includes(id) ? nextSelection : [id],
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
              >
                <div className="absolute -top-1 left-1/2 size-2 -translate-x-1/2 rotate-45 bg-primary" />
              </div>
            )}
          </div>
          {playheadInClip && (
            <div
              className="pointer-events-none absolute top-0 z-30 w-px bg-primary"
              style={{ left: playheadLocal * pps, height: RULER_HEIGHT }}
            >
              <div className="absolute top-0 left-1/2 size-2 -translate-x-1/2 rotate-45 bg-primary" />
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default EffectsPanel;
