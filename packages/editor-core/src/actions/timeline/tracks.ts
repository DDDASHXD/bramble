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
import { colorForUnstoredTrack } from "../../track-color";
import { defineAction } from "../define";
import { activeSequence, alertError, itemIdsOrSelection, selectedItems } from "../helpers";
import { getActionBridge } from "../host";
import type { ActionContext } from "../types";

import { trackFor } from "./shared";

export const manageTracks = defineAction({
  id: "timeline.tracks.manage",
  name: "Manage Tracks…",
  description: "lock mute hide rename color delete",
  category: "Sequence",
  opensCategory: "Tracks",
  enabled: (ctx) => (activeSequence(ctx)?.tracks.length ?? 0) > 0,
  run: (ctx) => {
    ctx.ui.openCommandPalette({ kind: "category", category: "Tracks" });
  },
});

export const addTrack = defineAction({
  id: "timeline.tracks.add",
  name: "Add Track",
  category: "Sequence",
  shortcut: [
    { key: "v", primary: true, shift: true },
    { key: "a", primary: true, shift: true },
  ],
  run: (ctx) => {
    ctx.workflow.addTrack();
  },
});

export const deleteEmptyTracks = defineAction({
  id: "timeline.tracks.deleteEmpty",
  name: "Delete Empty Tracks",
  category: "Sequence",
  run: (ctx) => {
    const sequence = activeSequence(ctx);
    if (!sequence) return;
    const removable = sequence.tracks.filter(
      (track) =>
        track.items.length === 0 &&
        sequence.tracks.filter((candidate) => candidate.kind === track.kind).length > 1,
    );
    if (removable.length) {
      ctx.store.transaction(
        removable.map((track) => ({
          type: "track/remove" as const,
          sequenceId: sequence.id,
          trackId: track.id,
        })),
        { label: "Delete empty tracks" },
      );
    }
  },
});

const patchTrack = (
  ctx: ActionContext,
  patch: { visible?: boolean; muted?: boolean; locked?: boolean; name?: string; color?: string },
  trackId?: TrackId,
  label?: string,
) => {
  const located = trackFor(ctx, trackId);
  if (!located) return;
  ctx.store.dispatch({
    type: "track/update",
    sequenceId: located.sequence.id,
    trackId: located.track.id,
    patch,
  }, label ? { label } : undefined);
};

export const toggleTrackVisible = defineAction({
  id: "timeline.tracks.toggleVisible",
  name: "Show / Hide Track",
  category: "Sequence",
  run: (ctx, trackId?: TrackId) => {
    const located = trackFor(ctx, trackId);
    if (!located) return;
    patchTrack(ctx, { visible: !located.track.visible }, located.track.id, "Show track");
  },
});

export const toggleTrackMute = defineAction({
  id: "timeline.tracks.toggleMute",
  name: "Mute / Unmute Track",
  category: "Sequence",
  run: (ctx, trackId?: TrackId) => {
    const located = trackFor(ctx, trackId);
    if (!located) return;
    patchTrack(ctx, { muted: !located.track.muted }, located.track.id, "Mute track");
  },
});

export const toggleTrackLock = defineAction({
  id: "timeline.tracks.toggleLock",
  name: "Lock / Unlock Track",
  category: "Sequence",
  run: (ctx, trackId?: TrackId) => {
    const located = trackFor(ctx, trackId);
    if (!located) return;
    patchTrack(ctx, { locked: !located.track.locked }, located.track.id, "Lock track");
  },
});

export const renameTrack = defineAction({
  id: "timeline.tracks.rename",
  name: "Rename Track",
  category: "Sequence",
  prompt: {
    placeholder: "Track name",
    initialValue: (ctx) => trackFor(ctx)?.track.name ?? "",
    preview: (ctx) => {
      const name = trackFor(ctx)?.track.name;
      if (!name) return undefined;
      return { icon: "track", name, type: "Track" };
    },
  },
  enabled: (ctx) => Boolean(trackFor(ctx)),
  run: (ctx, name?: string, trackId?: TrackId) => {
    const next = name?.trim();
    if (!next) return;
    patchTrack(ctx, { name: next }, trackId, "Rename track");
  },
});

export const setTrackColor = defineAction({
  id: "timeline.tracks.setColor",
  name: "Set Track Color",
  category: "Sequence",
  palette: false,
  run: (ctx, color: string, trackId?: TrackId) => {
    patchTrack(ctx, { color }, trackId, "Track color");
  },
});

export const moveTrack = defineAction({
  id: "timeline.tracks.move",
  name: "Move Track",
  description: "reorder up down",
  category: "Sequence",
  enabled: (ctx) => Boolean(trackFor(ctx)),
  run: (ctx, direction: -1 | 1 = -1, trackId?: TrackId) => {
    const sequence = activeSequence(ctx);
    const located = trackFor(ctx, trackId);
    if (!sequence || !located) return;
    const ordered = [...sequence.tracks].sort((a, b) => a.order - b.order);
    const from = ordered.findIndex((track) => track.id === located.track.id);
    const to = Math.max(0, Math.min(ordered.length - 1, from + direction));
    if (from < 0 || from === to) return;
    const reordered = [...ordered];
    const [moved] = reordered.splice(from, 1);
    if (!moved) return;
    reordered.splice(to, 0, moved);
    ctx.store.transaction(
      reordered.map((track, order) => {
        const color = colorForUnstoredTrack(ordered, track.id);
        return {
          type: "track/update" as const,
          sequenceId: sequence.id,
          trackId: track.id,
          patch: color ? { order, color } : { order },
        };
      }),
      { label: "Reorder tracks" },
    );
  },
});

export const deleteTrack = defineAction({
  id: "timeline.tracks.delete",
  name: "Delete Track",
  category: "Sequence",
  enabled: (ctx) => {
    const sequence = activeSequence(ctx);
    return Boolean(sequence && sequence.tracks.length > 1 && trackFor(ctx));
  },
  run: (ctx, trackId?: TrackId, force = false) => {
    const sequence = activeSequence(ctx);
    const located = trackFor(ctx, trackId);
    if (!sequence || !located || sequence.tracks.length <= 1) return;
    if (located.track.items.length && !force) {
      const id = located.track.id;
      ctx.ui.confirm({
        title: `Are you sure you want to delete “${located.track.name}”?`,
        icon: "trash",
        message:
          "All clips on this track will also be deleted. This can be undone. Hold Shift to skip this confirmation.",
        choices: [
          { id: "cancel", label: "Cancel", run: () => {} },
          {
            id: "delete",
            label: "Delete",
            tone: "destructive",
            run: () => {
              deleteTrack(id, true);
            },
          },
        ],
      });
      return;
    }
    ctx.store.dispatch({
      type: "track/remove",
      sequenceId: sequence.id,
      trackId: located.track.id,
    });
  },
});

