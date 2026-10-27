import { defaultTransform, type EditorProject, type Sequence, type TimelineItem, type Track, type TransitionInstance } from "./model";
import type { ProjectCommand } from "./commands";
import { createId, secondsToTime, timeToSeconds, type ItemId, type TrackId } from "./types";

export const TRANSITION_DRAG_TYPE = "application/x-skx-transition";
export const DEFAULT_TRANSITION_SECONDS = 1;
export const MIN_TRANSITION_SECONDS = 0.08;

/** Clip transitions are fully disabled until the feature is rebuilt. */
export const TRANSITIONS_ENABLED = false;

const NEUTRAL_PROGRESS = { incoming: 1, outgoing: 1 } as const;
const NEUTRAL_DRAW_STATE = {
  opacity: 1,
  translateX: 0,
  translateY: 0,
  scale: 1,
} as const;

export const TRANSITIONS = [
  {
    id: "cross-dissolve",
    name: "Cross Dissolve",
    description: "Opacity ramps: outgoing falls as incoming rises.",
  },
  {
    id: "dip-to-black",
    name: "Dip to Black",
    description: "Both sides fall through black at the midpoint.",
  },
  {
    id: "dip-to-white",
    name: "Dip to White",
    description: "Both sides bleach through white at the midpoint.",
  },
  {
    id: "additive-dissolve",
    name: "Additive Dissolve",
    description: "Incoming exposes over the outgoing with a screen mix.",
  },
  {
    id: "film-dissolve",
    name: "Film Dissolve",
    description: "Crossfade with a slight push-in on both pictures.",
  },
  {
    id: "blur-dissolve",
    name: "Blur Dissolve",
    description: "Soft-focus blend as one clip yields to the next.",
  },
  {
    id: "zoom-dissolve",
    name: "Zoom Dissolve",
    description: "Outgoing enlarges while the incoming scales into place.",
  },
  {
    id: "iris",
    name: "Iris",
    description: "A circle opens from the center onto the incoming clip.",
  },
  {
    id: "clock-wipe",
    name: "Clock Wipe",
    description: "A radial sweep reveals the incoming clip.",
  },
  {
    id: "wipe-left",
    name: "Wipe Left",
    description: "A hard edge travels left to reveal the next clip.",
  },
  {
    id: "wipe-right",
    name: "Wipe Right",
    description: "A hard edge travels right to reveal the next clip.",
  },
  {
    id: "slide-left",
    name: "Slide Left",
    description: "Both pictures push left across the cut.",
  },
] as const;

export type TransitionDefinitionId = (typeof TRANSITIONS)[number]["id"];

export const isTransitionId = (value: string): value is TransitionDefinitionId =>
  TRANSITIONS.some((item) => item.id === value);

export const hasDragType = (types: readonly string[], type: string) =>
  Array.from(types).some((entry) => entry.toLowerCase() === type.toLowerCase());

export const parseTransitionDrag = (dataTransfer: DataTransfer) => {
  if (!TRANSITIONS_ENABLED) return undefined;
  const typed = dataTransfer.getData(TRANSITION_DRAG_TYPE);
  if (isTransitionId(typed)) return typed;
  const plain = dataTransfer.getData("text/plain");
  const match = /^skx-transition:(.+)$/.exec(plain);
  return match && isTransitionId(match[1]!) ? match[1] : undefined;
};

export const itemEndSeconds = (item: TimelineItem) =>
  timeToSeconds(item.range.start) + timeToSeconds(item.range.duration);

export const overlapSeconds = (first: TimelineItem, second: TimelineItem) => {
  const start = Math.max(
    timeToSeconds(first.range.start),
    timeToSeconds(second.range.start),
  );
  const end = Math.min(itemEndSeconds(first), itemEndSeconds(second));
  return Math.max(0, end - start);
};

export const overlapStartSeconds = (first: TimelineItem, second: TimelineItem) =>
  Math.max(timeToSeconds(first.range.start), timeToSeconds(second.range.start));

export const transitionableItems = (track: Track) =>
  [...track.items]
    .filter(
      (item) =>
        item.kind === "clip" ||
        item.kind === "shape" ||
        item.kind === "text" ||
        item.kind === "drawing" ||
        item.kind === "vector",
    )
    .sort((a, b) => {
      const delta = timeToSeconds(a.range.start) - timeToSeconds(b.range.start);
      return delta === 0 ? a.id.localeCompare(b.id) : delta;
    });

export const isTransitionItem = (item: TimelineItem) => item.kind === "transition";

export const transitionDefinitionOf = (item: TimelineItem) =>
  item.transitionOut?.definitionId ?? item.transitionIn?.definitionId;

export const clipsCoveredByTransition = (track: Track, transition: TimelineItem) =>
  transitionableItems(track).filter((item) => overlapSeconds(item, transition) > 0);

const itemActiveAt = (item: TimelineItem, time: number) => {
  const start = timeToSeconds(item.range.start);
  return time >= start && time < itemEndSeconds(item);
};

export const transitionPairAt = (
  track: Track,
  transition: TimelineItem,
  time: number,
) => {
  const covered = clipsCoveredByTransition(track, transition).filter((item) =>
    itemActiveAt(item, time),
  );
  if (covered.length < 2) return undefined;
  return { outgoing: covered[0]!, incoming: covered[covered.length - 1]! };
};

export const transitionFor = (
  definitionId: TransitionDefinitionId,
  duration: number,
  automatic = false,
): TransitionInstance => ({
  definitionId,
  definitionVersion: "1",
  duration: secondsToTime(duration),
  parameters: { automatic },
});

export const createTransitionItem = (
  definitionId: TransitionDefinitionId,
  start: number,
  duration: number,
  automatic = false,
): TimelineItem => ({
  id: createId("ItemId"),
  kind: "transition",
  name: TRANSITIONS.find((item) => item.id === definitionId)?.name ?? "Transition",
  range: {
    start: secondsToTime(Math.max(0, start)),
    duration: secondsToTime(Math.max(MIN_TRANSITION_SECONDS, duration)),
  },
  enabled: true,
  transform: defaultTransform(),
  opacity: 1,
  blendMode: "normal",
  effects: [],
  masks: [],
  transitionOut: transitionFor(definitionId, duration, automatic),
});

export const stripAllTransitionCommands = (
  sequence: Sequence,
): ProjectCommand[] => {
  const commands: ProjectCommand[] = [];
  for (const track of sequence.tracks) {
    for (const item of track.items) {
      if (item.kind === "transition") {
        commands.push({
          type: "item/remove",
          sequenceId: sequence.id,
          trackId: track.id,
          itemId: item.id,
        });
        continue;
      }
      if (item.transitionIn || item.transitionOut)
        commands.push({
          type: "item/update",
          sequenceId: sequence.id,
          trackId: track.id,
          itemId: item.id,
          patch: { transitionIn: undefined, transitionOut: undefined },
        });
    }
  }
  return commands;
};

export const transitionPairCommands = (
  sequence: Sequence,
  trackId: TrackId,
  first: TimelineItem,
  second: TimelineItem,
  definitionId: TransitionDefinitionId,
  automatic = false,
): ProjectCommand[] => {
  if (!TRANSITIONS_ENABLED) return [];
  const duration = overlapSeconds(first, second);
  if (duration <= 0) return [];
  return [
    {
      type: "item/add",
      sequenceId: sequence.id,
      trackId,
      item: createTransitionItem(
        definitionId,
        overlapStartSeconds(first, second),
        duration,
        automatic,
      ),
    },
  ];
};

export const applyTransitionCommands = (
  _project: EditorProject,
  sequence: Sequence,
  trackId: TrackId,
  first: TimelineItem,
  second: TimelineItem,
  definitionId: TransitionDefinitionId,
  automatic = false,
): { commands: ProjectCommand[]; error?: string } => {
  if (!TRANSITIONS_ENABLED) return { commands: [] };
  const earlier =
    timeToSeconds(first.range.start) <= timeToSeconds(second.range.start)
      ? first
      : second;
  const later = earlier.id === first.id ? second : first;
  const existing = overlapSeconds(earlier, later);
  if (existing >= MIN_TRANSITION_SECONDS) {
    return {
      commands: transitionPairCommands(
        sequence,
        trackId,
        earlier,
        later,
        definitionId,
        automatic,
      ),
    };
  }

  const earlierDuration = timeToSeconds(earlier.range.duration);
  const laterDuration = timeToSeconds(later.range.duration);
  const maxDuration = Math.min(earlierDuration, laterDuration) * 0.45;
  const desired = Math.min(DEFAULT_TRANSITION_SECONDS, maxDuration);
  if (desired < MIN_TRANSITION_SECONDS) {
    return { commands: [], error: "Those clips are too short to hold a transition." };
  }

  const earlierEnd = itemEndSeconds(earlier);
  const laterStart = timeToSeconds(later.range.start);
  const outPad = Math.min(desired / 2, earlierDuration);
  const inPad = Math.min(desired - outPad, laterDuration);
  const start = Math.max(0, earlierEnd - outPad);
  const duration = outPad + Math.max(0, laterStart - earlierEnd) + inPad;
  return {
    commands: [
      {
        type: "item/add",
        sequenceId: sequence.id,
        trackId,
        item: createTransitionItem(definitionId, start, duration, automatic),
      },
    ],
  };
};

export const commandsForRemovingItems = (
  sequence: Sequence,
  removals: Array<{ trackId: TrackId; itemId: ItemId }>,
): ProjectCommand[] => {
  const deletedIds = new Set(removals.map((entry) => entry.itemId));
  const commands: ProjectCommand[] = removals.map((entry) => ({
    type: "item/remove",
    sequenceId: sequence.id,
    trackId: entry.trackId,
    itemId: entry.itemId,
  }));
  for (const track of sequence.tracks) {
    const remaining = transitionableItems(track).filter(
      (item) => !deletedIds.has(item.id),
    );
    for (const item of track.items) {
      if (item.kind !== "transition" || deletedIds.has(item.id)) continue;
      const covered = remaining.filter((clip) => overlapSeconds(clip, item) > 0);
      if (covered.length < 2)
        commands.push({
          type: "item/remove",
          sequenceId: sequence.id,
          trackId: track.id,
          itemId: item.id,
        });
    }
  }
  return commands;
};

export const autoTransitionCommands = (sequence: Sequence): ProjectCommand[] => {
  if (!TRANSITIONS_ENABLED) return stripAllTransitionCommands(sequence);
  const commands: ProjectCommand[] = [];
  for (const track of sequence.tracks) {
    for (const item of track.items) {
      if (item.kind === "transition") continue;
      if (item.transitionIn?.parameters.automatic === true)
        commands.push({
          type: "item/update",
          sequenceId: sequence.id,
          trackId: track.id,
          itemId: item.id,
          patch: { transitionIn: undefined },
        });
      if (item.transitionOut?.parameters.automatic === true)
        commands.push({
          type: "item/update",
          sequenceId: sequence.id,
          trackId: track.id,
          itemId: item.id,
          patch: { transitionOut: undefined },
        });
    }
    const clips = transitionableItems(track);
    const autos = track.items.filter(
      (item) =>
        item.kind === "transition" &&
        item.transitionOut?.parameters.automatic === true,
    );
    const manuals = track.items.filter(
      (item) =>
        item.kind === "transition" &&
        item.enabled &&
        item.transitionOut?.parameters.automatic !== true,
    );
    const used = new Set<string>();
    for (let index = 0; index < clips.length - 1; index += 1) {
      const first = clips[index]!;
      const second = clips[index + 1]!;
      const overlap = overlapSeconds(first, second);
      if (overlap < MIN_TRANSITION_SECONDS) continue;
      const start = overlapStartSeconds(first, second);
      const coveredByManual = manuals.some(
        (item) =>
          overlapSeconds(item, first) > 0 && overlapSeconds(item, second) > 0,
      );
      if (coveredByManual) continue;
      const existing = autos.find(
        (item) =>
          !used.has(item.id) &&
          overlapSeconds(item, first) > 0 &&
          overlapSeconds(item, second) > 0,
      );
      if (existing) {
        used.add(existing.id);
        const same =
          Math.abs(timeToSeconds(existing.range.start) - start) < 0.0005 &&
          Math.abs(timeToSeconds(existing.range.duration) - overlap) < 0.0005 &&
          existing.transitionOut?.definitionId === "cross-dissolve";
        if (!same)
          commands.push({
            type: "item/update",
            sequenceId: sequence.id,
            trackId: track.id,
            itemId: existing.id,
            patch: {
              range: {
                start: secondsToTime(start),
                duration: secondsToTime(overlap),
              },
              name: "Cross Dissolve",
              transitionOut: transitionFor("cross-dissolve", overlap, true),
            },
          });
      } else {
        commands.push({
          type: "item/add",
          sequenceId: sequence.id,
          trackId: track.id,
          item: createTransitionItem("cross-dissolve", start, overlap, true),
        });
      }
    }
    for (const item of autos) {
      if (!used.has(item.id))
        commands.push({
          type: "item/remove",
          sequenceId: sequence.id,
          trackId: track.id,
          itemId: item.id,
        });
    }
  }
  return commands;
};

export const overlayTransitionFor = (
  track: Track,
  item: TimelineItem,
  time: number,
): TimelineItem | undefined => {
  if (!TRANSITIONS_ENABLED) return undefined;
  if (item.kind === "transition") return undefined;
  let found: TimelineItem | undefined;
  for (const candidate of track.items) {
    if (candidate.kind !== "transition" || !candidate.enabled) continue;
    if (
      time < timeToSeconds(candidate.range.start) ||
      time >= itemEndSeconds(candidate)
    )
      continue;
    const pair = transitionPairAt(track, candidate, time);
    if (!pair) continue;
    if (item.id !== pair.outgoing.id && item.id !== pair.incoming.id) continue;
    found = candidate;
  }
  return found;
};

export const clipTransitionFades = (track: Track, item: TimelineItem) => {
  if (!TRANSITIONS_ENABLED) return { fadeIn: 0, fadeOut: 0 };
  let fadeIn = timeToSeconds(item.transitionIn?.duration ?? secondsToTime(0));
  let fadeOut = timeToSeconds(item.transitionOut?.duration ?? secondsToTime(0));
  for (const transition of track.items) {
    if (transition.kind !== "transition" || !transition.enabled) continue;
    const covered = clipsCoveredByTransition(track, transition);
    if (covered.length < 2) continue;
    const overlap = overlapSeconds(item, transition);
    if (item.id === covered[covered.length - 1]?.id)
      fadeIn = Math.max(fadeIn, overlap);
    if (item.id === covered[0]?.id) fadeOut = Math.max(fadeOut, overlap);
  }
  return { fadeIn, fadeOut };
};

export const transitionProgress = (
  item: TimelineItem,
  time: number,
  track?: Track,
) => {
  if (!TRANSITIONS_ENABLED) return { ...NEUTRAL_PROGRESS };
  const overlay = track ? overlayTransitionFor(track, item, time) : undefined;
  if (overlay && track) {
    const start = timeToSeconds(overlay.range.start);
    const duration = Math.max(
      MIN_TRANSITION_SECONDS,
      timeToSeconds(overlay.range.duration),
    );
    const amount = Math.max(0, Math.min(1, (time - start) / duration));
    const pair = transitionPairAt(track, overlay, time);
    return {
      incoming: item.id === pair?.incoming.id ? amount : 1,
      outgoing: item.id === pair?.outgoing.id ? 1 - amount : 1,
    };
  }
  const start = timeToSeconds(item.range.start);
  const end = start + timeToSeconds(item.range.duration);
  const inDuration = timeToSeconds(item.transitionIn?.duration ?? secondsToTime(0));
  const outDuration = timeToSeconds(item.transitionOut?.duration ?? secondsToTime(0));
  return {
    incoming:
      inDuration > 0 ? Math.max(0, Math.min(1, (time - start) / inDuration)) : 1,
    outgoing:
      outDuration > 0 ? Math.max(0, Math.min(1, (end - time) / outDuration)) : 1,
  };
};

export type TransitionLine = {
  d: string;
  fill?: string;
  fillOpacity?: number;
  strokeOpacity?: number;
};

export const transitionLineArt = (
  definitionId: string,
  side: "overlap" | "in" | "out" = "overlap",
): TransitionLine[] => {
  if (side === "in") return [{ d: "M 3 94 L 97 6" }];
  if (side === "out") return [{ d: "M 3 6 L 97 94" }];
  switch (definitionId) {
    case "dip-to-black":
      return [
        {
          d: "M 0 0 L 50 100 L 100 0 L 100 100 L 0 100 Z",
          fill: "currentColor",
          fillOpacity: 0.14,
          strokeOpacity: 0,
        },
        { d: "M 2 6 L 50 94 L 98 6" },
      ];
    case "dip-to-white":
      return [
        {
          d: "M 0 100 L 50 0 L 100 100 L 100 0 L 0 0 Z",
          fill: "currentColor",
          fillOpacity: 0.12,
          strokeOpacity: 0,
        },
        { d: "M 2 94 L 50 6 L 98 94" },
      ];
    case "wipe-left":
      return [
        { d: "M 2 6 L 98 6" },
        { d: "M 98 6 L 20 50 L 98 94" },
        { d: "M 2 94 L 98 94" },
      ];
    case "wipe-right":
      return [
        { d: "M 2 6 L 98 6" },
        { d: "M 2 6 L 80 50 L 2 94" },
        { d: "M 2 94 L 98 94" },
      ];
    case "slide-left":
      return [
        { d: "M 8 20 L 42 50 L 8 80" },
        { d: "M 38 20 L 72 50 L 38 80" },
        { d: "M 68 20 L 92 50 L 68 80", strokeOpacity: 0.55 },
      ];
    case "iris":
      return [
        { d: "M 2 6 L 98 94" },
        { d: "M 2 94 L 98 6" },
        { d: "M 50 18 A 28 28 0 1 1 49.9 18", strokeOpacity: 0.9 },
      ];
    case "clock-wipe":
      return [
        { d: "M 50 8 L 50 50 L 88 22" },
        { d: "M 50 50 L 86 70", strokeOpacity: 0.55 },
        { d: "M 50 8 A 42 42 0 1 1 49.9 8", strokeOpacity: 0.7 },
      ];
    case "zoom-dissolve":
      return [
        { d: "M 18 30 L 82 18" },
        { d: "M 18 70 L 82 82" },
        { d: "M 2 8 L 98 92", strokeOpacity: 0.55 },
        { d: "M 2 92 L 98 8", strokeOpacity: 0.55 },
      ];
    case "blur-dissolve":
      return [
        { d: "M 2 20 L 98 80", strokeOpacity: 0.4 },
        { d: "M 2 50 L 98 50" },
        { d: "M 2 80 L 98 20", strokeOpacity: 0.4 },
      ];
    case "film-dissolve":
      return [
        {
          d: "M 0 0 L 100 0 L 100 100 Z",
          fill: "currentColor",
          fillOpacity: 0.1,
          strokeOpacity: 0,
        },
        {
          d: "M 0 0 L 0 100 L 100 100 Z",
          fill: "currentColor",
          fillOpacity: 0.1,
          strokeOpacity: 0,
        },
        { d: "M 10 22 L 90 10" },
        { d: "M 10 78 L 90 90" },
        { d: "M 4 8 L 96 92" },
        { d: "M 4 92 L 96 8" },
      ];
    case "additive-dissolve":
      return [
        {
          d: "M 0 0 L 100 0 L 100 100 Z",
          fill: "currentColor",
          fillOpacity: 0.16,
          strokeOpacity: 0,
        },
        { d: "M 4 8 L 96 92" },
        { d: "M 4 92 L 96 8" },
      ];
    default:
      return [
        {
          d: "M 0 0 L 100 0 L 100 100 Z",
          fill: "currentColor",
          fillOpacity: 0.1,
          strokeOpacity: 0,
        },
        {
          d: "M 0 0 L 0 100 L 100 100 Z",
          fill: "currentColor",
          fillOpacity: 0.1,
          strokeOpacity: 0,
        },
        { d: "M 3 6 L 97 94" },
        { d: "M 3 94 L 97 6" },
      ];
  }
};

export type TransitionDrawState = {
  opacity: number;
  translateX: number;
  translateY: number;
  scale: number;
  filter?: string;
  composite?: GlobalCompositeOperation;
  clip?: (ctx: CanvasRenderingContext2D, width: number, height: number) => void;
  flash?: { color: string; alpha: number };
};

export const transitionDrawState = (
  item: TimelineItem,
  time: number,
  width: number,
  track?: Track,
): TransitionDrawState => {
  if (!TRANSITIONS_ENABLED) return { ...NEUTRAL_DRAW_STATE };
  const overlay = track ? overlayTransitionFor(track, item, time) : undefined;
  const progress = transitionProgress(item, time, track);
  const incoming = progress.incoming;
  const outgoing = progress.outgoing;
  let definitionId =
    (item.transitionIn ? item.transitionIn.definitionId : undefined) ??
    item.transitionOut?.definitionId ??
    "cross-dissolve";
  let isIncoming = Boolean(item.transitionIn);
  let isOutgoing = Boolean(item.transitionOut);
  if (overlay && track) {
    definitionId = transitionDefinitionOf(overlay) ?? "cross-dissolve";
    const pair = transitionPairAt(track, overlay, time);
    isIncoming = item.id === pair?.incoming.id;
    isOutgoing = item.id === pair?.outgoing.id;
  }
  const cross = Math.min(incoming, outgoing);
  const state: TransitionDrawState = {
    opacity: cross,
    translateX: 0,
    translateY: 0,
    scale: 1,
  };

  if (definitionId === "dip-to-black") {
    state.opacity = Math.min(
      isIncoming ? Math.max(0, incoming * 2 - 1) : 1,
      isOutgoing ? Math.max(0, outgoing * 2 - 1) : 1,
    );
    return state;
  }
  if (definitionId === "dip-to-white") {
    state.opacity = Math.min(
      isIncoming ? Math.max(0, incoming * 2 - 1) : 1,
      isOutgoing ? Math.max(0, outgoing * 2 - 1) : 1,
    );
    if (isOutgoing) {
      const p = 1 - outgoing;
      state.flash = { color: "#ffffff", alpha: 1 - Math.abs(2 * p - 1) };
    }
    return state;
  }
  if (definitionId === "wipe-left") {
    state.opacity = 1;
    if (isIncoming) {
      state.clip = (ctx, w, h) => {
        ctx.beginPath();
        ctx.rect(w * (1 - incoming), 0, w * incoming, h);
        ctx.clip();
      };
    }
    return state;
  }
  if (definitionId === "wipe-right") {
    state.opacity = 1;
    if (isIncoming) {
      state.clip = (ctx, w, h) => {
        ctx.beginPath();
        ctx.rect(0, 0, w * incoming, h);
        ctx.clip();
      };
    }
    return state;
  }
  if (definitionId === "slide-left") {
    state.opacity = 1;
    state.translateX = isIncoming
      ? width * (1 - incoming)
      : isOutgoing
        ? -width * (1 - outgoing)
        : 0;
    return state;
  }
  if (definitionId === "iris") {
    state.opacity = 1;
    if (isIncoming) {
      state.clip = (ctx, w, h) => {
        ctx.beginPath();
        ctx.arc(w / 2, h / 2, Math.hypot(w, h) * 0.5 * incoming, 0, Math.PI * 2);
        ctx.clip();
      };
    }
    return state;
  }
  if (definitionId === "clock-wipe") {
    state.opacity = 1;
    if (isIncoming) {
      state.clip = (ctx, w, h) => {
        ctx.beginPath();
        ctx.moveTo(w / 2, h / 2);
        ctx.arc(
          w / 2,
          h / 2,
          Math.hypot(w, h),
          -Math.PI / 2,
          -Math.PI / 2 + incoming * Math.PI * 2,
        );
        ctx.closePath();
        ctx.clip();
      };
    }
    return state;
  }
  if (definitionId === "zoom-dissolve") {
    state.scale = isOutgoing
      ? 1 + (1 - outgoing) * 0.28
      : isIncoming
        ? 0.72 + incoming * 0.28
        : 1;
    state.opacity = cross;
    return state;
  }
  if (definitionId === "film-dissolve") {
    state.scale = isOutgoing
      ? 1 + (1 - outgoing) * 0.08
      : isIncoming
        ? 1.08 - incoming * 0.08
        : 1;
    state.opacity = cross;
    return state;
  }
  if (definitionId === "blur-dissolve") {
    const amount = (1 - cross) * 14;
    if (amount > 0.2) state.filter = `blur(${amount}px)`;
    state.opacity = cross;
    return state;
  }
  if (definitionId === "additive-dissolve") {
    state.opacity = isIncoming ? incoming : outgoing;
    if (isIncoming) state.composite = "screen";
    return state;
  }
  return state;
};
