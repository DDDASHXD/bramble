import type { TimelineItem } from "../model";
import type { ProjectCommand } from "../commands";
import { selectActiveSequence, selectDestinationTrack } from "../selectors";
import { createId, secondsToTime, timeToSeconds, type ItemId } from "../types";
import type { ActionContext } from "./types";

export const activeSequence = (ctx: ActionContext) =>
  selectActiveSequence(ctx.store.getState());

export const selectedItems = (ctx: ActionContext) => {
  const state = ctx.store.getState();
  const sequence = selectActiveSequence(state);
  const ids = new Set(state.session.selectedItemIds);
  if (!sequence) return [];
  return sequence.tracks.flatMap((track) =>
    track.items.filter((item) => ids.has(item.id)),
  );
};

export const sequenceDurationSeconds = (ctx: ActionContext) => {
  const sequence = activeSequence(ctx);
  return Math.max(
    0,
    ...(sequence?.tracks.flatMap((track) =>
      track.items.map(
        (item) =>
          timeToSeconds(item.range.start) + timeToSeconds(item.range.duration),
      ),
    ) ?? [0]),
  );
};

export const sequenceFps = (ctx: ActionContext) => {
  const sequence = activeSequence(ctx);
  return sequence
    ? sequence.frameRate.numerator / sequence.frameRate.denominator
    : 25;
};

export const seekPlayhead = (ctx: ActionContext, deltaSeconds: number) => {
  const duration = sequenceDurationSeconds(ctx);
  ctx.store.updateSession({
    playing: false,
    playhead: secondsToTime(
      Math.max(
        0,
        Math.min(
          duration,
          timeToSeconds(ctx.store.getState().session.playhead) + deltaSeconds,
        ),
      ),
    ),
  });
};

export const alertError = (error: unknown, fallback: string) => {
  window.alert(error instanceof Error ? error.message : fallback);
};

export const downloadBlob = (name: string, blob: Blob) => {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

export const pasteTimelineClips = (ctx: ActionContext) => {
  const current = ctx.store.getState();
  const sequence = selectActiveSequence(current);
  const clipboard = ctx.workflow.timelineClipboard;
  if (!sequence || clipboard.length === 0) return false;
  const target = selectDestinationTrack(current);
  if (!target) return false;
  const commands: ProjectCommand[] = clipboard.map((item, index) => ({
    type: "item/add",
    sequenceId: sequence.id,
    trackId: target.id,
    item: {
      ...structuredClone(item),
      id: createId("ItemId"),
      range: {
        ...item.range,
        start: secondsToTime(
          timeToSeconds(current.session.playhead) + index * 0.1,
        ),
      },
    },
  }));
  ctx.store.transaction(commands, { label: "Paste clips" });
  return true;
};

export const copyTimelineClips = (ctx: ActionContext, items?: TimelineItem[]) => {
  const source = items ?? selectedItems(ctx);
  ctx.workflow.setTimelineClipboard(source.map((item) => structuredClone(item)));
};

export const itemIdsOrSelection = (ctx: ActionContext, itemIds?: ItemId[]) =>
  itemIds ?? ctx.store.getState().session.selectedItemIds;
