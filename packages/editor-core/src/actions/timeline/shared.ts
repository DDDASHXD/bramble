import type { ProjectCommand } from "../../commands";
import { drawingSize } from "../../drawing-path";
import { canFlipTimelineItem, flippedScalePatch, type FlipAxis } from "../../item-flip";
import { evaluateTimelineItem, isPathAnimated, upsertKeyframeAtTime } from "../../keyframes";
import type { TimelineItem } from "../../model";
import { commandsForRemovingItems, isTransitionItem, overlapSeconds } from "../../transitions";
import {
  createId,
  secondsToTime,
  timeToSeconds,
  type ItemId,
  type MarkerId,
  type SequenceId,
  type TrackId,
} from "../../types";
import { defineAction } from "../define";
import { activeSequence, alertError, itemIdsOrSelection, selectedItems } from "../helpers";
import { getActionBridge } from "../host";
import type { ActionContext } from "../types";


export const hasSelection = (ctx: ActionContext) => selectedItems(ctx).length > 0;

export const trackFor = (ctx: ActionContext, trackId?: TrackId | null) => {
  const sequence = activeSequence(ctx);
  const id = trackId ?? ctx.store.getState().session.focusedTrackId;
  if (!sequence || !id) return null;
  const track = sequence.tracks.find((candidate) => candidate.id === id);
  return track ? { sequence, track } : null;
};

export const clipsFor = (ctx: ActionContext, itemIds?: ItemId[]) => {
  const sequence = activeSequence(ctx);
  if (!sequence) return [];
  const ids = new Set(itemIdsOrSelection(ctx, itemIds));
  return sequence.tracks.flatMap((track) =>
    track.items
      .filter((item) => ids.has(item.id))
      .map((item) => ({ track, item })),
  );
};
