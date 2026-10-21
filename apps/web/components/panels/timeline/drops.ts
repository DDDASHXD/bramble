"use client";
import {
  createTransitionItem,
  DEFAULT_TRANSITION_SECONDS,
  sequenceDuration,
  secondsToTime,
  timeToSeconds,
  TRANSITIONS_ENABLED,
  type AssetNode,
  type ItemId,
  type ProjectCommand,
  type Sequence,
  type TimelineItem,
  type TrackId,
  type TransitionDefinitionId,
} from "@workspace/editor-core";
import {
  createEffectInstance,
  getEffectDefinition,
  isEffectDrag,
  parseEffectDrag,
} from "@workspace/renderer";

export const placementDurationForAsset = (
  asset: AssetNode | undefined,
  sequences: Sequence[] | undefined,
) => {
  if (!asset) return 5;
  if (asset.kind === "media")
    return timeToSeconds(asset.metadata?.duration ?? secondsToTime(5));
  if (asset.kind === "sequence") {
    const nested = sequences?.find((candidate) => candidate.id === asset.sequenceId);
    if (!nested) return 5;
    const seconds = timeToSeconds(sequenceDuration(nested));
    return seconds > 0 ? seconds : 5;
  }
  return 5;
};

export const isExternalMediaDrag = (types: readonly string[]) =>
  !isEffectDrag(types) &&
  !types.includes("application/x-skx-track") &&
  (types.includes("application/x-skx-asset") || types.includes("Files"));

export const externalInsertionIndex = (
  root: HTMLElement | null,
  newTrackIndex: number | null,
  clientY: number,
) => {
  if (!root) return null;
  if (newTrackIndex !== null) {
    const open = root.querySelector<HTMLElement>(
      `[data-new-track-index="${newTrackIndex}"]`,
    );
    const bounds = open?.getBoundingClientRect();
    if (bounds && clientY >= bounds.top - 8 && clientY <= bounds.bottom + 8)
      return newTrackIndex;
  }
  const trackRows = Array.from(
    root.querySelectorAll<HTMLElement>("[data-timeline-track]"),
  );
  if (!trackRows.length) return null;
  const firstBounds = trackRows[0]!.getBoundingClientRect();
  if (Math.abs(clientY - firstBounds.top) <= 10) return 0;
  const boundaryIndex = trackRows.findIndex(
    (row) => Math.abs(clientY - row.getBoundingClientRect().bottom) <= 10,
  );
  if (boundaryIndex >= 0) return boundaryIndex + 1;
  const lastBounds = trackRows[trackRows.length - 1]!.getBoundingClientRect();
  if (clientY >= lastBounds.bottom - 4) return trackRows.length;
  return null;
};

export const transitionPlacementCommand = (
  sequenceId: Sequence["id"],
  trackId: TrackId,
  start: number,
  definitionId: TransitionDefinitionId | null | undefined,
): { item: TimelineItem; commands: ProjectCommand[]; label: string } | null => {
  if (!TRANSITIONS_ENABLED || !definitionId) return null;
  const item = createTransitionItem(definitionId, start, DEFAULT_TRANSITION_SECONDS);
  const commands: ProjectCommand[] = [
    {
      type: "item/add",
      sequenceId,
      trackId,
      item,
    },
  ];
  return { item, commands, label: `Place ${item.name}` };
};

export const effectDropCommand = (
  definitionId: NonNullable<ReturnType<typeof parseEffectDrag>>,
  sequenceId: Sequence["id"],
  trackId: TrackId,
  itemId: ItemId,
): { command: ProjectCommand; label: string } | null => {
  const effect = createEffectInstance(definitionId);
  if (!effect) return null;
  const definition = getEffectDefinition(definitionId);
  const command: ProjectCommand = {
    type: "effect/add",
    sequenceId,
    trackId,
    itemId,
    effect,
  };
  return { command, label: `Add ${definition?.name ?? "effect"}` };
};
