"use client";
import React from "react";
import {
  secondsToTime,
  timeToSeconds,
  type EditorStore,
  type ItemId,
  type Sequence,
  type TimelineItem,
  type Track,
  type TrackId,
} from "@workspace/editor-core";
import { CLIP_DRAG_THRESHOLD, NEW_TRACK_HOVER_MS } from "./constants";
import type { TimelineClipDrag } from "./drop-ghosts";

type SnapStart = (
  raw: number,
  clipDuration: number,
  movingIds?: ItemId[],
  movingOffsets?: number[],
  options?: { ignoreSnap?: boolean },
) => { start: number; guide: number | null };

export const beginClipTrim = (
  e: React.PointerEvent,
  itemId: ItemId,
  trackId: TrackId,
  side: "left" | "right",
  {
    sequence,
    store,
    pixelsPerSecond,
    snapping,
    setActiveSnapGuide,
  }: {
    sequence: Sequence;
    store: EditorStore;
    pixelsPerSecond: number;
    snapping: boolean;
    setActiveSnapGuide: (guide: number | null) => void;
  },
) => {
  e.stopPropagation();
  const track = sequence.tracks.find((candidate) => candidate.id === trackId);
  if (!track || track.locked) return;
  const item = track.items.find((i) => i.id === itemId);
  if (!item) return;
  const startX = e.clientX,
    start = timeToSeconds(item.range.start),
    length = timeToSeconds(item.range.duration);
  const sourceStart = timeToSeconds(item.sourceRange?.start ?? secondsToTime(0));
  const sourceLength = timeToSeconds(
    item.sourceRange?.duration ?? item.range.duration,
  );
  const currentRate = item.playbackRate ?? 1;
  const asset = item.assetId
    ? store
        .getState()
        .project?.assets.find(
          (candidate) => candidate.id === item.assetId && candidate.kind === "media",
        )
    : undefined;
  // Stills and generated items have no real media window to trim against, so edge
  // drags freely retime duration. Video/audio/GIF stay source-bounded unless Shift.
  const freeStretch =
    item.kind === "text" ||
    item.kind === "shape" ||
    item.kind === "drawing" ||
    item.kind === "vector" ||
    (asset?.kind === "media" &&
      (asset.mediaKind === "image" || asset.mediaKind === "svg"));
  const stretch = e.shiftKey || freeStretch;
  const assetDuration =
    asset?.kind === "media"
      ? timeToSeconds(
          asset.metadata?.duration ?? secondsToTime(sourceStart + sourceLength),
        )
      : sourceStart + sourceLength;
  const snapPoints = [
    0,
    timeToSeconds(store.getState().session.playhead),
    ...sequence.markers.map((marker) => timeToSeconds(marker.time)),
    ...sequence.tracks.flatMap((candidateTrack) =>
      candidateTrack.items
        .filter((candidate) => candidate.id !== itemId)
        .flatMap((candidate) => {
          const candidateStart = timeToSeconds(candidate.range.start);
          return [
            candidateStart,
            candidateStart + timeToSeconds(candidate.range.duration),
          ];
        }),
    ),
  ];
  const snapEdge = (
    raw: number,
    ignoreSnap: boolean,
  ): { value: number; guide: number | null } => {
    if (!snapping || ignoreSnap) return { value: raw, guide: null };
    const threshold = 10 / pixelsPerSecond;
    let best = raw;
    let distance = threshold;
    let guide: number | null = null;
    for (const point of snapPoints) {
      const delta = Math.abs(point - raw);
      if (delta <= distance) {
        best = point;
        distance = delta;
        guide = point;
      }
    }
    return { value: best, guide };
  };
  const onMove = (event: PointerEvent) => {
    const delta = (event.clientX - startX) / pixelsPerSecond;
    let guide: number | null = null;
    let nextStart = start;
    let nextDuration = length;
    if (side === "left") {
      const snapped = snapEdge(start + delta, event.altKey);
      nextStart = Math.max(0, Math.min(start + length - 0.1, snapped.value));
      nextDuration = Math.max(0.1, length - (nextStart - start));
      if (nextStart === snapped.value) guide = snapped.guide;
    } else {
      const snapped = snapEdge(start + length + delta, event.altKey);
      nextDuration = Math.max(0.1, snapped.value - start);
      if (Math.abs(start + nextDuration - snapped.value) < 0.000001)
        guide = snapped.guide;
    }
    if (!stretch) {
      if (side === "left") {
        const consumed = (nextStart - start) * currentRate;
        if (sourceStart + consumed < 0) {
          nextStart = start - sourceStart / currentRate;
          guide = null;
        }
        nextDuration = length - (nextStart - start);
      } else {
        const capped = Math.min(
          nextDuration,
          Math.max(0.1, (assetDuration - sourceStart) / currentRate),
        );
        if (capped !== nextDuration) guide = null;
        nextDuration = capped;
      }
    }
    setActiveSnapGuide(guide);
    const nextSourceRange = stretch
      ? item.sourceRange
      : {
          start:
            side === "left"
              ? secondsToTime(sourceStart + (nextStart - start) * currentRate)
              : (item.sourceRange?.start ?? secondsToTime(sourceStart)),
          duration: secondsToTime(nextDuration * currentRate),
        };
    store.dispatch(
      {
        type: "item/update",
        sequenceId: sequence.id,
        trackId,
        itemId,
        patch: {
          range: {
            start: secondsToTime(nextStart),
            duration: secondsToTime(nextDuration),
          },
          sourceRange: nextSourceRange,
          playbackRate: stretch ? sourceLength / nextDuration : currentRate,
        },
      },
      { mergeKey: `trim:${itemId}:${startX}` },
    );
  };
  const done = () => {
    setActiveSnapGuide(null);
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", done);
  };
  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", done);
};

export const beginClipDrag = (
  e: React.PointerEvent<HTMLElement>,
  {
    item,
    track,
    selected,
    selectedItemIds,
    sequence,
    store,
    setDrag,
  }: {
    item: TimelineItem;
    track: Track;
    selected: boolean;
    selectedItemIds: ItemId[];
    sequence: Sequence;
    store: EditorStore;
    setDrag: (drag: TimelineClipDrag) => void;
  },
) => {
  if (e.button !== 0) return;
  if ((e.target as HTMLElement).dataset.trim) return;
  if ((e.target as HTMLElement).closest("[data-keyframe-ids]")) return;
  e.stopPropagation();
  const selectedIds = selected
    ? selectedItemIds
    : e.shiftKey
      ? [...new Set([...selectedItemIds, item.id])]
      : [item.id];
  store.updateSession({
    selectedItemIds: selectedIds,
    focusedItemId: item.id,
    selectedKeyframeIds: [],
  });
  if (track.locked) return;
  const draggedItems = sequence.tracks.flatMap((candidateTrack) => {
    if (candidateTrack.locked) return [];
    return candidateTrack.items
      .filter((candidate) => selectedIds.includes(candidate.id))
      .map((candidate) => ({
        itemId: candidate.id,
        trackId: candidateTrack.id,
        start: timeToSeconds(candidate.range.start),
        duration: timeToSeconds(candidate.range.duration),
        kind: candidate.kind,
      }));
  });
  if (!draggedItems.length) return;
  const originX = e.clientX;
  const originY = e.clientY;
  const offset = e.clientX - e.currentTarget.getBoundingClientRect().left;
  const start = timeToSeconds(item.range.start);
  const move = (event: PointerEvent) => {
    if (
      Math.hypot(event.clientX - originX, event.clientY - originY) <
      CLIP_DRAG_THRESHOLD
    )
      return;
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", stop);
    setDrag({
      anchorItemId: item.id,
      anchorTrackId: track.id,
      anchorStart: start,
      items: draggedItems,
      offset,
      targetTrackId: track.id,
      previewStart: start,
    });
  };
  const stop = () => {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", stop);
  };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", stop, {
    once: true,
  });
};

export const bindClipDragSession = ({
  drag,
  sequence,
  pps,
  store,
  addTrack,
  refreshAutoTransitions,
  snapStart,
  setDrag,
  setActiveSnapGuide,
  setNewTrackIndex,
  newTrackTimer,
  internalNewTrackIndex,
  pendingNewTrackIndex,
  lastPointerRef,
}: {
  drag: TimelineClipDrag;
  sequence: Sequence;
  pps: number;
  store: EditorStore;
  addTrack: (insertionIndex: number) => TrackId | undefined;
  refreshAutoTransitions: () => void;
  snapStart: SnapStart;
  setDrag: React.Dispatch<React.SetStateAction<TimelineClipDrag | null>>;
  setActiveSnapGuide: React.Dispatch<React.SetStateAction<number | null>>;
  setNewTrackIndex: React.Dispatch<React.SetStateAction<number | null>>;
  newTrackTimer: React.RefObject<ReturnType<typeof setTimeout> | null>;
  internalNewTrackIndex: React.RefObject<number | null>;
  pendingNewTrackIndex: React.RefObject<number | null>;
  lastPointerRef: React.RefObject<{ x: number; y: number }>;
}) => {
  const pointerMove = (event: PointerEvent) => {
    lastPointerRef.current = { x: event.clientX, y: event.clientY };
    const pointedElement = document.elementFromPoint(
      event.clientX,
      event.clientY,
    ) as HTMLElement | null;
    const activeHotTarget = pointedElement?.closest<HTMLElement>(
      "[data-new-track-index]",
    );
    const trackRows = Array.from(
      document.querySelectorAll<HTMLElement>("[data-timeline-track]"),
    );
    const trackCount = trackRows.length;
    const laneLeft = () => {
      const lane =
        pointedElement?.closest<HTMLElement>("[data-timeline-lane]") ??
        trackRows[0]?.querySelector<HTMLElement>("[data-timeline-lane]") ??
        null;
      return (
        lane?.getBoundingClientRect().left ??
        trackRows[0]?.getBoundingClientRect().left ??
        0
      );
    };
    let insertionIndex = activeHotTarget
      ? Number(activeHotTarget.dataset.newTrackIndex)
      : null;
    if (insertionIndex === null && trackCount) {
      const firstBounds = trackRows[0]!.getBoundingClientRect();
      if (Math.abs(event.clientY - firstBounds.top) <= 10) insertionIndex = 0;
      else {
        const boundaryIndex = trackRows.findIndex(
          (trackRow) =>
            Math.abs(event.clientY - trackRow.getBoundingClientRect().bottom) <= 10,
        );
        if (boundaryIndex >= 0) insertionIndex = boundaryIndex + 1;
      }
    }
    const updateGapPreview = () => {
      const anchor = drag.items.find((item) => item.itemId === drag.anchorItemId);
      if (!anchor) return;
      const movingOffsets = drag.items.flatMap((item) => {
        const relativeStart = item.start - drag.anchorStart;
        return [relativeStart, relativeStart + item.duration];
      });
      const { start: snappedStart, guide } = snapStart(
        (event.clientX - laneLeft() - drag.offset) / pps,
        anchor.duration,
        drag.items.map((item) => item.itemId),
        movingOffsets,
        { ignoreSnap: event.altKey },
      );
      const earliestStart = Math.min(...drag.items.map((item) => item.start));
      const previewStart = Math.max(snappedStart, drag.anchorStart - earliestStart);
      setActiveSnapGuide(previewStart === snappedStart ? guide : null);
      setDrag((current) => (current ? { ...current, previewStart } : null));
    };
    const clearPendingNewTrack = () => {
      if (newTrackTimer.current) {
        clearTimeout(newTrackTimer.current);
        newTrackTimer.current = null;
      }
      pendingNewTrackIndex.current = null;
    };
    const isBetweenTracks =
      insertionIndex !== null &&
      Number.isFinite(insertionIndex) &&
      insertionIndex > 0 &&
      insertionIndex < trackCount;
    if (isBetweenTracks) {
      updateGapPreview();
      if (pendingNewTrackIndex.current !== insertionIndex) {
        clearPendingNewTrack();
        pendingNewTrackIndex.current = insertionIndex;
        internalNewTrackIndex.current = null;
        setNewTrackIndex(null);
        newTrackTimer.current = setTimeout(() => {
          internalNewTrackIndex.current = insertionIndex;
          setNewTrackIndex(insertionIndex);
        }, NEW_TRACK_HOVER_MS);
      }
      return;
    }
    clearPendingNewTrack();
    if (insertionIndex !== null && Number.isFinite(insertionIndex)) {
      internalNewTrackIndex.current = insertionIndex;
      setNewTrackIndex(insertionIndex);
      updateGapPreview();
      return;
    }
    if (internalNewTrackIndex.current !== null) {
      internalNewTrackIndex.current = null;
      setNewTrackIndex(null);
    }
    const row = pointedElement?.closest<HTMLElement>("[data-timeline-track]");
    const targetTrackId =
      (row?.dataset.timelineTrack as TrackId | undefined) ?? drag.targetTrackId;
    const lane =
      pointedElement?.closest<HTMLElement>("[data-timeline-lane]") ??
      row?.querySelector<HTMLElement>("[data-timeline-lane]") ??
      null;
    const bounds = lane?.getBoundingClientRect() ?? row?.getBoundingClientRect();
    if (!bounds) return;
    const anchor = drag.items.find((item) => item.itemId === drag.anchorItemId);
    if (!anchor) return;
    const targetIndex = sequence.tracks.findIndex(
      (track) => track.id === targetTrackId,
    );
    const anchorIndex = sequence.tracks.findIndex(
      (track) => track.id === drag.anchorTrackId,
    );
    const trackDelta = targetIndex - anchorIndex;
    const destinationsAreValid = drag.items.every((item) => {
      const sourceIndex = sequence.tracks.findIndex(
        (track) => track.id === item.trackId,
      );
      const source = sequence.tracks[sourceIndex];
      const destination = sequence.tracks[sourceIndex + trackDelta];
      return source && !source.locked && destination && !destination.locked;
    });
    if (!destinationsAreValid) return;
    const rawStart = (event.clientX - bounds.left - drag.offset) / pps;
    const movingOffsets = drag.items.flatMap((item) => {
      const relativeStart = item.start - drag.anchorStart;
      return [relativeStart, relativeStart + item.duration];
    });
    const { start: snappedStart, guide } = snapStart(
      rawStart,
      anchor.duration,
      drag.items.map((item) => item.itemId),
      movingOffsets,
      { ignoreSnap: event.altKey },
    );
    const earliestStart = Math.min(...drag.items.map((item) => item.start));
    const previewStart = Math.max(snappedStart, drag.anchorStart - earliestStart);
    setActiveSnapGuide(previewStart === snappedStart ? guide : null);
    setDrag((current) =>
      current ? { ...current, targetTrackId, previewStart } : null,
    );
  };
  const pointerUp = () => {
    if (newTrackTimer.current) {
      clearTimeout(newTrackTimer.current);
      newTrackTimer.current = null;
    }
    pendingNewTrackIndex.current = null;
    let insertionIndex = internalNewTrackIndex.current;
    if (insertionIndex === null) {
      const pointed = document.elementFromPoint(
        lastPointerRef.current.x,
        lastPointerRef.current.y,
      ) as HTMLElement | null;
      const hot = pointed?.closest<HTMLElement>("[data-new-track-index]");
      if (hot) {
        const fromHot = Number(hot.dataset.newTrackIndex);
        if (Number.isFinite(fromHot)) insertionIndex = fromHot;
      }
    }
    if (insertionIndex !== null) {
      const activeSequenceId =
        store.getState().session.activeSequenceId ?? sequence.id;
      const trackId = addTrack(insertionIndex);
      if (trackId) {
        store.transaction(
          drag.items.map((item) => ({
            type: "item/move" as const,
            sequenceId: activeSequenceId,
            fromTrackId: item.trackId,
            toTrackId: trackId,
            itemId: item.itemId,
            start: secondsToTime(
              Math.max(0, item.start + (drag.previewStart - drag.anchorStart)),
            ),
          })),
          {
            label:
              drag.items.length > 1
                ? `Move ${drag.items.length} clips to new track`
                : "Move clip to new track",
          },
        );
        refreshAutoTransitions();
      }
      internalNewTrackIndex.current = null;
      setNewTrackIndex(null);
      setActiveSnapGuide(null);
      setDrag(null);
      return;
    }
    const targetIndex = sequence.tracks.findIndex(
      (track) => track.id === drag.targetTrackId,
    );
    const anchorIndex = sequence.tracks.findIndex(
      (track) => track.id === drag.anchorTrackId,
    );
    const trackDelta = targetIndex - anchorIndex;
    const timeDelta = drag.previewStart - drag.anchorStart;
    store.transaction(
      drag.items.map((item) => {
        const sourceIndex = sequence.tracks.findIndex(
          (track) => track.id === item.trackId,
        );
        const destination = sequence.tracks[sourceIndex + trackDelta];
        return {
          type: "item/move" as const,
          sequenceId: sequence.id,
          fromTrackId: item.trackId,
          toTrackId: destination?.id ?? item.trackId,
          itemId: item.itemId,
          start: secondsToTime(Math.max(0, item.start + timeDelta)),
        };
      }),
      {
        label:
          drag.items.length > 1 ? `Move ${drag.items.length} clips` : "Move clip",
      },
    );
    refreshAutoTransitions();
    setActiveSnapGuide(null);
    setDrag(null);
  };
  window.addEventListener("pointermove", pointerMove);
  window.addEventListener("pointerup", pointerUp, { once: true });
  return () => {
    window.removeEventListener("pointermove", pointerMove);
    window.removeEventListener("pointerup", pointerUp);
  };
};
