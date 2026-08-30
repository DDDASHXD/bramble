import {
  secondsToTime,
  timeToSeconds,
  type ProjectCommand,
  type Sequence,
  type TimelineItem,
  type TrackId,
  type TransitionInstance,
} from "@workspace/editor-core";

export const TRANSITIONS = [
  {
    id: "cross-dissolve",
    name: "Cross Dissolve",
    description: "Blend evenly between clips.",
  },
  {
    id: "dip-to-black",
    name: "Dip to Black",
    description: "Fade through black at the cut.",
  },
  {
    id: "wipe-left",
    name: "Wipe Left",
    description: "Reveal the next clip from the right.",
  },
  {
    id: "slide-left",
    name: "Slide Left",
    description: "Push both pictures to the left.",
  },
] as const;

export type TransitionDefinitionId = (typeof TRANSITIONS)[number]["id"];

export const overlapSeconds = (first: TimelineItem, second: TimelineItem) => {
  const start = Math.max(
    timeToSeconds(first.range.start),
    timeToSeconds(second.range.start),
  );
  const end = Math.min(
    timeToSeconds(first.range.start) + timeToSeconds(first.range.duration),
    timeToSeconds(second.range.start) + timeToSeconds(second.range.duration),
  );
  return Math.max(0, end - start);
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

export const transitionPairCommands = (
  sequence: Sequence,
  trackId: TrackId,
  first: TimelineItem,
  second: TimelineItem,
  definitionId: TransitionDefinitionId,
  automatic = false,
): ProjectCommand[] => {
  const duration = overlapSeconds(first, second);
  if (duration <= 0) return [];
  const transition = transitionFor(definitionId, duration, automatic);
  const earlier =
    timeToSeconds(first.range.start) <= timeToSeconds(second.range.start)
      ? first
      : second;
  const later = earlier.id === first.id ? second : first;
  return [
    {
      type: "item/update",
      sequenceId: sequence.id,
      trackId,
      itemId: earlier.id,
      patch: { transitionOut: transition },
    },
    {
      type: "item/update",
      sequenceId: sequence.id,
      trackId,
      itemId: later.id,
      patch: { transitionIn: transition },
    },
  ];
};

export const transitionProgress = (item: TimelineItem, time: number) => {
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
