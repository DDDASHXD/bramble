import {
  createId,
  evaluateTimelineItem,
  isPathAnimated,
  secondsToTime,
  timeToSeconds,
  upsertKeyframeAtTime,
  type ItemId,
  type MarkerId,
  type SequenceId,
  type ProjectCommand,
  type TimelineItem,
  type TrackId,
} from "@workspace/editor-core";
import { getActionBridge } from "@/lib/actions/host";
import { defineAction } from "@/lib/actions/define";
import {
  activeSequence,
  alertError,
  itemIdsOrSelection,
  selectedItems,
} from "@/lib/actions/helpers";
import { canFlipTimelineItem, flippedScalePatch, type FlipAxis } from "@/lib/item-flip";
import { drawingSize } from "@/lib/drawing-path";
import { commandsForRemovingItems, isTransitionItem, overlapSeconds } from "@/lib/transitions";
import type { ActionContext } from "@/lib/actions/types";

const hasSelection = (ctx: ActionContext) => selectedItems(ctx).length > 0;

const trackFor = (ctx: ActionContext, trackId?: TrackId | null) => {
  const sequence = activeSequence(ctx);
  const id = trackId ?? ctx.store.getState().session.focusedTrackId;
  if (!sequence || !id) return null;
  const track = sequence.tracks.find((candidate) => candidate.id === id);
  return track ? { sequence, track } : null;
};

const clipsFor = (ctx: ActionContext, itemIds?: ItemId[]) => {
  const sequence = activeSequence(ctx);
  if (!sequence) return [];
  const ids = new Set(itemIdsOrSelection(ctx, itemIds));
  return sequence.tracks.flatMap((track) =>
    track.items
      .filter((item) => ids.has(item.id))
      .map((item) => ({ track, item })),
  );
};

const canFlip = (ctx: ActionContext) => {
  const project = ctx.store.getState().project;
  return clipsFor(ctx).some(({ track, item }) => {
    const asset = item.assetId
      ? project?.assets.find((candidate) => candidate.id === item.assetId)
      : undefined;
    return canFlipTimelineItem(item, {
      trackKind: track.kind,
      mediaKind: asset?.kind === "media" ? asset.mediaKind : undefined,
    });
  });
};

const flip = (ctx: ActionContext, axis: FlipAxis, itemIds?: ItemId[]) => {
  const sequence = activeSequence(ctx);
  const project = ctx.store.getState().project;
  if (!sequence || !project) return;
  const ids = new Set(itemIdsOrSelection(ctx, itemIds));
  const commands: ProjectCommand[] = sequence.tracks.flatMap((track) =>
    track.items
      .filter((item) => ids.has(item.id))
      .flatMap((item) => {
        const asset = item.assetId
          ? project.assets.find((candidate) => candidate.id === item.assetId)
          : undefined;
        if (
          !canFlipTimelineItem(item, {
            trackKind: track.kind,
            mediaKind: asset?.kind === "media" ? asset.mediaKind : undefined,
          })
        ) {
          return [];
        }
        return [
          {
            type: "item/update" as const,
            sequenceId: sequence.id,
            trackId: track.id,
            itemId: item.id,
            patch: flippedScalePatch(item, axis),
          },
        ];
      }),
  );
  if (commands.length) {
    ctx.store.transaction(commands, {
      label: axis === "x" ? "Flip horizontal" : "Flip vertical",
    });
  }
};

const canSeparate = (ctx: ActionContext, itemId?: string) => {
  const sequence = activeSequence(ctx);
  const project = ctx.store.getState().project;
  const item = itemId
    ? clipsFor(ctx, [itemId as ItemId])[0]?.item
    : selectedItems(ctx)[0];
  const assetId = item?.assetId;
  if (!item || !assetId || (!itemId && selectedItems(ctx).length !== 1)) return false;
  const asset = project?.assets.find((candidate) => candidate.id === assetId);
  const sourceTrack = sequence?.tracks.find((track) =>
    track.items.some((candidate) => candidate.id === item.id),
  );
  return (
    sourceTrack?.kind !== "audio" &&
    asset?.kind === "media" &&
    asset.mediaKind === "video" &&
    Boolean(ctx.workflow.assets.get(assetId)?.waveform)
  );
};

const audible = (items: TimelineItem[]) => items.filter((item) => item.audio);

export const deleteClips = defineAction({
  id: "timeline.clips.delete",
  name: "Delete Clips",
  description: "remove selected clips",
  category: "Clip",
  enabled: hasSelection,
  run: (ctx, itemIds?: ItemId[]) => {
    if (!itemIds) {
      ctx.workflow.removeSelected();
      return;
    }
    const sequence = activeSequence(ctx);
    if (!sequence) return;
    const commands = commandsForRemovingItems(
      sequence,
      itemIds.flatMap((itemId) => {
        const located = clipsFor(ctx, [itemId])[0];
        return located ? [{ trackId: located.track.id, itemId }] : [];
      }),
    );
    if (!commands.length) return;
    const removed = new Set(
      commands.flatMap((command) =>
        command.type === "item/remove" ? [command.itemId] : [],
      ),
    );
    ctx.store.transaction(commands, { label: "Delete clips" });
    const session = ctx.store.getState().session;
    ctx.store.updateSession({
      selectedItemIds: session.selectedItemIds.filter((id) => !removed.has(id)),
      focusedItemId:
        session.focusedItemId && removed.has(session.focusedItemId)
          ? null
          : session.focusedItemId,
    });
  },
});

export const splitClip = defineAction({
  id: "timeline.clips.split",
  name: "Split at Playhead",
  description: "razor cut",
  category: "Clip",
  shortcut: [{ key: "k", primary: true }],
  enabled: hasSelection,
  run: (ctx, itemId?: ItemId) => {
    if (!itemId) {
      ctx.workflow.splitSelected();
      return;
    }
    const sequence = activeSequence(ctx);
    const located = clipsFor(ctx, [itemId])[0];
    if (!sequence || !located) return;
    const at = timeToSeconds(ctx.store.getState().session.playhead);
    const start = timeToSeconds(located.item.range.start);
    const end = start + timeToSeconds(located.item.range.duration);
    if (at <= start || at >= end) return;
    ctx.store.dispatch({
      type: "item/split",
      sequenceId: sequence.id,
      trackId: located.track.id,
      itemId,
      at: ctx.store.getState().session.playhead,
      rightItemId: createId("ItemId"),
    });
  },
});

export const staggerClips = defineAction({
  id: "timeline.clips.stagger",
  name: "Stagger Clips",
  description: "offset cascade",
  category: "Clip",
  shortcut: [{ key: "g", primary: true, shift: true }],
  enabled: (ctx) => selectedItems(ctx).length >= 2,
  run: (ctx) => ctx.workflow.openStaggerClips(),
});

export const moveToTrackStart = defineAction({
  id: "timeline.clips.moveToTrackStart",
  name: "Move to Start of Track",
  category: "Clip",
  shortcut: [{ key: "ArrowLeft", primary: true, shift: true }],
  enabled: hasSelection,
  run: (ctx) => ctx.workflow.packSelectedToTrackStart(),
});

const trim = (ctx: ActionContext, side: "start" | "end", itemIds?: ItemId[]) => {
  const sequence = activeSequence(ctx);
  if (!sequence) return;
  const ids = new Set(itemIdsOrSelection(ctx, itemIds));
  const at = timeToSeconds(ctx.store.getState().session.playhead);
  const commands: ProjectCommand[] = sequence.tracks.flatMap((track) =>
    track.items
      .filter((item) => ids.has(item.id))
      .flatMap((item) => {
        const start = timeToSeconds(item.range.start);
        const end = start + timeToSeconds(item.range.duration);
        if (at <= start || at >= end) return [];
        return [
          {
            type: "item/trim" as const,
            sequenceId: sequence.id,
            trackId: track.id,
            itemId: item.id,
            range:
              side === "start"
                ? { start: secondsToTime(at), duration: secondsToTime(end - at) }
                : { start: item.range.start, duration: secondsToTime(at - start) },
            sourceRange:
              side === "start" && item.sourceRange
                ? {
                    start: secondsToTime(
                      timeToSeconds(item.sourceRange.start) + at - start,
                    ),
                    duration: secondsToTime(end - at),
                  }
                : item.sourceRange,
          },
        ];
      }),
  );
  if (commands.length) ctx.store.transaction(commands, { label: `Trim ${side}` });
};

export const trimStart = defineAction({
  id: "timeline.clips.trimStart",
  name: "Trim Start to Playhead",
  category: "Clip",
  enabled: hasSelection,
  run: (ctx, itemIds?: ItemId[]) => trim(ctx, "start", itemIds),
});

export const trimEnd = defineAction({
  id: "timeline.clips.trimEnd",
  name: "Trim End to Playhead",
  category: "Clip",
  enabled: hasSelection,
  run: (ctx, itemIds?: ItemId[]) => trim(ctx, "end", itemIds),
});

export const toggleEnabled = defineAction({
  id: "timeline.clips.toggleEnabled",
  name: "Enable / Disable Clip",
  category: "Clip",
  enabled: hasSelection,
  run: (ctx, itemIds?: ItemId[]) => {
    const sequence = activeSequence(ctx);
    if (!sequence) return;
    const ids = new Set(itemIdsOrSelection(ctx, itemIds));
    const commands: ProjectCommand[] = sequence.tracks.flatMap((track) =>
      track.items
        .filter((item) => ids.has(item.id))
        .map((item) => ({
          type: "item/update" as const,
          sequenceId: sequence.id,
          trackId: track.id,
          itemId: item.id,
          patch: { enabled: itemIds?.length === 1 ? !item.enabled : !item.enabled },
        })),
    );
    if (commands.length) ctx.store.transaction(commands, { label: "Toggle clips" });
  },
});

export const flipHorizontal = defineAction({
  id: "timeline.clips.flipHorizontal",
  name: "Flip Horizontal",
  category: "Clip",
  shortcut: [{ key: "h", shift: true }],
  enabled: canFlip,
  run: (ctx, itemIds?: ItemId[]) => flip(ctx, "x", itemIds),
});

export const flipVertical = defineAction({
  id: "timeline.clips.flipVertical",
  name: "Flip Vertical",
  category: "Clip",
  shortcut: [{ key: "v", shift: true }],
  enabled: canFlip,
  run: (ctx, itemIds?: ItemId[]) => flip(ctx, "y", itemIds),
});

export const separateAudio = defineAction({
  id: "timeline.clips.separateAudio",
  name: "Separate Audio",
  category: "Clip",
  enabled: (ctx) => canSeparate(ctx),
  run: (ctx, itemId?: string) => {
    void ctx.workflow.separateAudio(itemId).catch((error) => {
      alertError(error, "Could not separate audio.");
    });
  },
});

export const muteClip = defineAction({
  id: "timeline.clips.mute",
  name: "Mute Clip",
  description: "mute unmute audio volume",
  category: "Clip",
  enabled: (ctx) => audible(selectedItems(ctx)).length > 0,
  label: (ctx) => {
    const items = audible(selectedItems(ctx));
    const muteNext = items.some((item) => !item.audio?.muted);
    return items.length > 0 && !muteNext ? "Unmute Clip" : "Mute Clip";
  },
  run: (ctx, itemIds?: ItemId[]) => {
    const sequence = activeSequence(ctx);
    if (!sequence) return;
    const ids = new Set(itemIdsOrSelection(ctx, itemIds));
    const targets = sequence.tracks.flatMap((track) =>
      track.items.filter((item) => ids.has(item.id) && item.audio),
    );
    if (!targets.length) return;
    const muteNext = targets.some((item) => !item.audio?.muted);
    const commands: ProjectCommand[] = sequence.tracks.flatMap((track) =>
      track.items
        .filter((item) => ids.has(item.id) && item.audio)
        .map((item) => ({
          type: "item/update" as const,
          sequenceId: sequence.id,
          trackId: track.id,
          itemId: item.id,
          patch: { audio: { ...item.audio!, muted: itemIds?.length === 1 ? !item.audio!.muted : muteNext } },
        })),
    );
    if (commands.length) {
      ctx.store.transaction(commands, {
        label: muteNext ? "Mute clips" : "Unmute clips",
      });
    }
  },
});

export const removeTransition = defineAction({
  id: "timeline.clips.removeTransition",
  name: "Remove Transition",
  description: "fade dissolve",
  category: "Clip",
  enabled: (ctx) => selectedItems(ctx).some((item) => item.transitionIn || item.transitionOut),
  run: (ctx, itemIds?: ItemId[]) => {
    const sequence = activeSequence(ctx);
    if (!sequence) return;
    const ids = new Set(itemIdsOrSelection(ctx, itemIds));
    const patches = new Map<
      string,
      {
        trackId: (typeof sequence.tracks)[number]["id"];
        itemId: ItemId;
        patch: { transitionIn?: undefined; transitionOut?: undefined };
      }
    >();
    const merge = (
      trackId: (typeof sequence.tracks)[number]["id"],
      itemId: ItemId,
      patch: { transitionIn?: undefined; transitionOut?: undefined },
    ) => {
      const existing = patches.get(itemId);
      patches.set(itemId, { trackId, itemId, patch: { ...existing?.patch, ...patch } });
    };
    for (const track of sequence.tracks) {
      const ordered = track.items.filter((item) => !isTransitionItem(item));
      for (const item of ordered) {
        if (!ids.has(item.id)) continue;
        if (!item.transitionIn && !item.transitionOut) continue;
        const index = ordered.findIndex((candidate) => candidate.id === item.id);
        const previous = ordered[index - 1];
        const next = ordered[index + 1];
        merge(track.id, item.id, { transitionIn: undefined, transitionOut: undefined });
        if (previous && item.transitionIn && overlapSeconds(previous, item) > 0) {
          merge(track.id, previous.id, { transitionOut: undefined });
        }
        if (next && item.transitionOut && overlapSeconds(item, next) > 0) {
          merge(track.id, next.id, { transitionIn: undefined });
        }
      }
    }
    const commands: ProjectCommand[] = [...patches.values()].map((entry) => ({
      type: "item/update",
      sequenceId: sequence.id,
      trackId: entry.trackId,
      itemId: entry.itemId,
      patch: entry.patch,
    }));
    if (commands.length) ctx.store.transaction(commands, { label: "Remove transition" });
  },
});

export const openNested = defineAction({
  id: "timeline.clips.openNested",
  name: "Open Nested Sequence",
  description: "subsequence composition precompose",
  category: "Clip",
  enabled: (ctx) => {
    const selected = selectedItems(ctx);
    return selected.length === 1 && selected[0]?.kind === "composition" && Boolean(selected[0].sequenceId);
  },
  run: (ctx, sequenceId?: string) => {
    const id =
      sequenceId ??
      (selectedItems(ctx)[0]?.kind === "composition"
        ? selectedItems(ctx)[0]?.sequenceId
        : undefined);
    if (id) ctx.store.openSequence(id as SequenceId);
  },
});

type AlignAxis = "horizontal" | "vertical";
type AlignEdge = "start" | "center" | "end";

const itemFrameSize = (
  ctx: ActionContext,
  item: TimelineItem,
  size?: { width: number; height: number },
) => {
  if (size) return size;
  const shapeData = item.shape?.data as { width?: number; height?: number } | undefined;
  const drawn = item.kind === "drawing" ? drawingSize(item.drawing) : null;
  const asset = item.assetId ? ctx.workflow.assets.get(item.assetId) : undefined;
  const width =
    item.kind === "text"
      ? 400
      : item.kind === "shape"
        ? (shapeData?.width ?? 340)
        : item.kind === "drawing"
          ? (drawn?.width ?? 340)
          : (asset?.width ?? 400);
  const height =
    item.kind === "text"
      ? 225
      : item.kind === "shape"
        ? (shapeData?.height ?? 340)
        : item.kind === "drawing"
          ? (drawn?.height ?? 225)
          : (asset?.height ?? 225);
  return { width, height };
};

const alignToFrame = (
  ctx: ActionContext,
  axis: AlignAxis,
  alignment: AlignEdge,
  size?: { width: number; height: number },
  itemId?: ItemId,
) => {
  const sequence = activeSequence(ctx);
  const targetId = itemId ?? ctx.store.getState().session.focusedItemId ?? selectedItems(ctx)[0]?.id;
  const located = targetId ? clipsFor(ctx, [targetId])[0] : undefined;
  if (!sequence || !located) return;
  const playhead = timeToSeconds(ctx.store.getState().session.playhead);
  const displayed = evaluateTimelineItem(located.item, playhead);
  const transform = displayed.transform;
  const frame = itemFrameSize(ctx, displayed, size);
  const rotation = (transform.rotation * Math.PI) / 180;
  const scaledWidth = frame.width * Math.abs(transform.scale.x);
  const scaledHeight = frame.height * Math.abs(transform.scale.y);
  const boundsWidth =
    scaledWidth * Math.abs(Math.cos(rotation)) +
    scaledHeight * Math.abs(Math.sin(rotation));
  const boundsHeight =
    scaledWidth * Math.abs(Math.sin(rotation)) +
    scaledHeight * Math.abs(Math.cos(rotation));
  const extent = axis === "horizontal" ? boundsWidth : boundsHeight;
  const canvasExtent = axis === "horizontal" ? sequence.width : sequence.height;
  const value =
    alignment === "start"
      ? extent / 2
      : alignment === "center"
        ? canvasExtent / 2
        : canvasExtent - extent / 2;
  const position = {
    ...located.item.transform.position,
    [axis === "horizontal" ? "x" : "y"]: value,
  };
  const localTime = Math.max(0, playhead - timeToSeconds(located.item.range.start));
  const path = axis === "horizontal" ? "transform.position.x" : "transform.position.y";
  const keyframes = isPathAnimated(located.item, path)
    ? upsertKeyframeAtTime(located.item, path, localTime, value)
    : located.item.keyframes;
  ctx.workflow.patchItem(sequence.id, located.track.id, located.item.id, {
    transform: { ...located.item.transform, position },
    ...(keyframes ? { keyframes } : {}),
  }, { label: "Align clip" });
};

const alignAction = (
  id: string,
  name: string,
  axis: AlignAxis,
  alignment: AlignEdge,
) =>
  defineAction({
    id,
    name,
    description: "align frame canvas",
    category: "Clip",
    group: "Align",
    enabled: (ctx) => Boolean(ctx.store.getState().session.focusedItemId) || hasSelection(ctx),
    run: (ctx, size?: { width: number; height: number }, itemId?: ItemId) =>
      alignToFrame(ctx, axis, alignment, size, itemId),
  });

export const alignLeft = alignAction(
  "timeline.clips.alignLeft",
  "Align Left",
  "horizontal",
  "start",
);
export const alignCenter = alignAction(
  "timeline.clips.alignCenter",
  "Align Center",
  "horizontal",
  "center",
);
export const alignRight = alignAction(
  "timeline.clips.alignRight",
  "Align Right",
  "horizontal",
  "end",
);
export const alignTop = alignAction(
  "timeline.clips.alignTop",
  "Align Top",
  "vertical",
  "start",
);
export const alignMiddle = alignAction(
  "timeline.clips.alignMiddle",
  "Align Middle",
  "vertical",
  "center",
);
export const alignBottom = alignAction(
  "timeline.clips.alignBottom",
  "Align Bottom",
  "vertical",
  "end",
);

export const alignColumn = defineAction({
  id: "timeline.clips.alignColumn",
  name: "Align in Column",
  description: "stack vertically",
  category: "Clip",
  group: "Align",
  run: () => getActionBridge().alignCanvas?.("column"),
});

export const alignRow = defineAction({
  id: "timeline.clips.alignRow",
  name: "Align in Row",
  description: "line horizontally",
  category: "Clip",
  group: "Align",
  run: () => getActionBridge().alignCanvas?.("row"),
});

export const distributeSpacing = defineAction({
  id: "timeline.clips.distribute",
  name: "Equalize Spacing",
  description: "distribute gaps",
  category: "Clip",
  group: "Align",
  run: () => getActionBridge().alignCanvas?.("distribute"),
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
      reordered.map((track, order) => ({
        type: "track/update" as const,
        sequenceId: sequence.id,
        trackId: track.id,
        patch: { order },
      })),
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

export const placeMarker = defineAction({
  id: "timeline.markers.place",
  name: "Place Marker",
  description: "flag marker",
  category: "Sequence",
  enabled: (ctx) => Boolean(activeSequence(ctx)),
  run: (ctx) => {
    const sequence = activeSequence(ctx);
    if (!sequence) return;
    ctx.store.dispatch({
      type: "marker/add",
      sequenceId: sequence.id,
      marker: {
        id: createId("MarkerId"),
        time: ctx.store.getState().session.playhead,
        name: `Marker ${sequence.markers.length + 1}`,
        color: "#eab308",
      },
    });
  },
});

export const renameMarker = defineAction({
  id: "timeline.markers.rename",
  name: "Rename Marker",
  category: "Sequence",
  prompt: {
    placeholder: "Marker name",
    initialValue: (ctx) => activeSequence(ctx)?.markers[0]?.name ?? "",
    preview: (ctx) => {
      const name = activeSequence(ctx)?.markers[0]?.name;
      if (!name) return undefined;
      return { icon: "marker", name, type: "Marker" };
    },
  },
  enabled: (ctx) => Boolean(activeSequence(ctx)?.markers.length),
  run: (ctx, name?: string, markerId?: MarkerId) => {
    const sequence = activeSequence(ctx);
    const next = name?.trim();
    const id = markerId ?? sequence?.markers[0]?.id;
    if (!sequence || !next || !id) return;
    ctx.store.dispatch({
      type: "marker/update",
      sequenceId: sequence.id,
      markerId: id,
      patch: { name: next },
    });
  },
});

export const deleteMarker = defineAction({
  id: "timeline.markers.delete",
  name: "Delete Marker",
  category: "Sequence",
  enabled: (ctx) => Boolean(activeSequence(ctx)?.markers.length),
  run: (ctx, markerId?: MarkerId) => {
    const sequence = activeSequence(ctx);
    const id = markerId ?? sequence?.markers[0]?.id;
    if (!sequence || !id) return;
    ctx.store.dispatch({
      type: "marker/remove",
      sequenceId: sequence.id,
      markerId: id,
    });
  },
});

export const setMarkerColor = defineAction({
  id: "timeline.markers.setColor",
  name: "Set Marker Color",
  category: "Sequence",
  palette: false,
  run: (ctx, color: string, markerId: MarkerId) => {
    const sequence = activeSequence(ctx);
    if (!sequence) return;
    ctx.store.dispatch({
      type: "marker/update",
      sequenceId: sequence.id,
      markerId,
      patch: { color },
    });
  },
});
