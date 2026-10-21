"use client";

import React from "react";
import {
  commandsForRemovingItems,
  createId,
  defaultTransform,
  secondsToTime,
  timeToSeconds,
  nextTrackColor,
  type EditorStore,
  type ItemId,
  type ProjectCommand,
} from "@workspace/editor-core";
import { leftmostFitStart } from "@/lib/pack-clips";
import type { RuntimeAsset } from "./types";

export const useTimelineEdit = ({
  store,
  assetsRef,
}: {
  store: EditorStore;
  assetsRef: React.RefObject<Map<string, RuntimeAsset>>;
}) => {
  const removeSelected = React.useCallback(() => {
    const state = store.getState();
    const sequence = state.project?.sequences.find(
      (s) => s.id === state.session.activeSequenceId,
    );
    if (!sequence) return;
    const commands = commandsForRemovingItems(
      sequence,
      sequence.tracks.flatMap((t) =>
        t.items
          .filter((i) => state.session.selectedItemIds.includes(i.id))
          .map((i) => ({ trackId: t.id, itemId: i.id })),
      ),
    );
    store.transaction(commands, { label: "Delete clips" });
    store.updateSession({ selectedItemIds: [], focusedItemId: null });
  }, [store]);

  const splitSelected = React.useCallback(() => {
    const state = store.getState();
    const sequence = state.project?.sequences.find(
      (s) => s.id === state.session.activeSequenceId,
    );
    if (!sequence) return;
    const at = timeToSeconds(state.session.playhead);
    const commands = sequence.tracks.flatMap((t) =>
      t.items
        .filter((i) => {
          if (!state.session.selectedItemIds.includes(i.id)) return false;
          const start = timeToSeconds(i.range.start);
          const end = start + timeToSeconds(i.range.duration);
          return at > start && at < end;
        })
        .map((i) => ({
          type: "item/split" as const,
          sequenceId: sequence.id,
          trackId: t.id,
          itemId: i.id,
          at: state.session.playhead,
          rightItemId: createId("ItemId"),
        })),
    );
    if (commands.length)
      store.transaction(commands, {
        label: commands.length > 1 ? "Split clips" : "Split clip",
      });
  }, [store]);

  const [staggerOpen, setStaggerOpen] = React.useState(false);
  const [staggerSeconds, setStaggerSeconds] = React.useState("1");
  const [staggerDirection, setStaggerDirection] = React.useState<
    "forward" | "backward"
  >("forward");

  const openStaggerClips = React.useCallback(() => {
    if (store.getState().session.selectedItemIds.length < 2) return;
    setStaggerSeconds("1");
    setStaggerDirection("forward");
    setStaggerOpen(true);
  }, [store]);

  const applyStaggerClips = React.useCallback(() => {
    const offsetSeconds = Number.parseFloat(staggerSeconds.replace(",", "."));
    if (!Number.isFinite(offsetSeconds) || offsetSeconds <= 0) return;
    const state = store.getState();
    const sequence = state.project?.sequences.find(
      (s) => s.id === state.session.activeSequenceId,
    );
    if (!sequence) return;
    const selected = new Set(state.session.selectedItemIds);
    if (selected.size < 2) return;
    const ordered = [...sequence.tracks]
      .sort((a, b) => a.order - b.order)
      .flatMap((track) => {
        if (track.locked) return [];
        return track.items
          .filter(
            (item) =>
              selected.has(item.id) &&
              item.kind !== "transition",
          )
          .map((item) => ({
            trackId: track.id,
            itemId: item.id,
            start: timeToSeconds(item.range.start),
          }))
          .sort((a, b) => a.start - b.start);
      });
    if (ordered.length < 2) return;
    const sign = staggerDirection === "forward" ? 1 : -1;
    const commands = ordered.flatMap((entry, index) => {
      if (index === 0) return [];
      const nextStart = Math.max(0, entry.start + sign * index * offsetSeconds);
      if (Math.abs(nextStart - entry.start) < 1e-9) return [];
      return [
        {
          type: "item/move" as const,
          sequenceId: sequence.id,
          fromTrackId: entry.trackId,
          toTrackId: entry.trackId,
          itemId: entry.itemId,
          start: secondsToTime(nextStart),
        },
      ];
    });
    if (!commands.length) return;
    store.transaction(commands, { label: "Stagger clips" });
    setStaggerOpen(false);
  }, [staggerDirection, staggerSeconds, store]);

  const packSelectedToTrackStart = React.useCallback(() => {
    const state = store.getState();
    const sequence = state.project?.sequences.find(
      (candidate) => candidate.id === state.session.activeSequenceId,
    );
    if (!sequence) return;
    const selected = new Set(state.session.selectedItemIds);
    if (!selected.size) return;
    const commands: ProjectCommand[] = [];
    for (const track of sequence.tracks) {
      if (track.locked) continue;
      const movers = track.items
        .filter((item) => selected.has(item.id) && item.kind !== "transition")
        .map((item) => ({
          itemId: item.id,
          start: timeToSeconds(item.range.start),
          duration: timeToSeconds(item.range.duration),
        }))
        .sort((a, b) => a.start - b.start);
      if (!movers.length) continue;
      const moverIds = new Set(movers.map((mover) => mover.itemId));
      const occupied = track.items
        .filter((item) => !moverIds.has(item.id))
        .map((item) => ({
          start: timeToSeconds(item.range.start),
          duration: timeToSeconds(item.range.duration),
        }));
      for (const mover of movers) {
        const nextStart = leftmostFitStart(mover.duration, mover.start, occupied);
        if (Math.abs(nextStart - mover.start) > 1e-9) {
          commands.push({
            type: "item/move",
            sequenceId: sequence.id,
            fromTrackId: track.id,
            toTrackId: track.id,
            itemId: mover.itemId,
            start: secondsToTime(nextStart),
          });
        }
        occupied.push({ start: nextStart, duration: mover.duration });
      }
    }
    if (!commands.length) return;
    store.transaction(commands, { label: "Move to start of track" });
  }, [store]);

  const duplicateSelected = React.useCallback(
    (itemIds?: ItemId[]) => {
      const state = store.getState();
      const sequence = state.project?.sequences.find(
        (candidate) => candidate.id === state.session.activeSequenceId,
      );
      if (!sequence) return;
      const ids = itemIds ?? state.session.selectedItemIds;
      const copies = sequence.tracks.flatMap((track) => {
        if (track.locked) return [];
        return track.items
          .filter((item) => ids.includes(item.id))
          .map((item) => {
            const start = secondsToTime(
              timeToSeconds(item.range.start) + timeToSeconds(item.range.duration),
            );
            return {
              sequenceId: sequence.id,
              trackId: track.id,
              item: {
                ...structuredClone(item),
                id: createId("ItemId"),
                range: { ...item.range, start },
              },
            };
          });
      });
      if (!copies.length) return;
      const last = copies[copies.length - 1]!;
      store.transaction(
        copies.map((copy) => ({ type: "item/add" as const, ...copy })),
        { label: "Duplicate clips" },
      );
      store.updateSession({
        selectedItemIds: copies.map((copy) => copy.item.id),
        focusedItemId: last.item.id,
        focusedTrackId: last.trackId,
        playhead: last.item.range.start,
        selectedKeyframeIds: [],
      });
    },
    [store],
  );

  const separateAudio = React.useCallback(
    async (itemId?: string) => {
      const state = store.getState();
      const sequence = state.project?.sequences.find(
        (candidate) => candidate.id === state.session.activeSequenceId,
      );
      const selectedId = itemId ?? state.session.focusedItemId;
      const sourceTrack = sequence?.tracks.find((track) =>
        track.items.some((item) => item.id === selectedId),
      );
      const item = sourceTrack?.items.find((candidate) => candidate.id === selectedId);
      const asset = item?.assetId
        ? state.project?.assets.find((candidate) => candidate.id === item.assetId)
        : undefined;
      const runtime = item?.assetId ? assetsRef.current.get(item.assetId) : undefined;
      if (
        !sequence ||
        !sourceTrack ||
        sourceTrack.kind === "audio" ||
        !item ||
        item.kind !== "clip" ||
        asset?.kind !== "media" ||
        asset.mediaKind !== "video" ||
        !runtime?.waveform
      )
        throw new Error("Select a video clip that contains audio.");

      const ordered = [...sequence.tracks].sort((a, b) => a.order - b.order);
      const sourceIndex = ordered.findIndex((track) => track.id === sourceTrack.id);
      const audioTrackId = createId("TrackId");
      const audioItemId = createId("ItemId");
      const commands: ProjectCommand[] = [
        ...ordered.slice(sourceIndex + 1).map((track) => ({
          type: "track/update" as const,
          sequenceId: sequence.id,
          trackId: track.id,
          patch: { order: track.order + 1 },
        })),
        {
          type: "track/add",
          sequenceId: sequence.id,
          track: {
            id: audioTrackId,
            name: `${item.name} Audio`,
            kind: "audio",
            order: sourceTrack.order + 1,
            visible: true,
            muted: false,
            solo: false,
            locked: false,
            height: sourceTrack.height,
            color: nextTrackColor(ordered.map((track) => track.color)),
            items: [],
          },
        },
        {
          type: "item/add",
          sequenceId: sequence.id,
          trackId: audioTrackId,
          item: {
            ...structuredClone(item),
            id: audioItemId,
            name: `${item.name} Audio`,
            transform: defaultTransform(),
            transitionIn: undefined,
            transitionOut: undefined,
            audio: {
              ...(item.audio ?? { volume: 1, muted: false, pan: 0 }),
              muted: false,
            },
          },
        },
        {
          type: "item/update",
          sequenceId: sequence.id,
          trackId: sourceTrack.id,
          itemId: item.id,
          patch: {
            audio: {
              ...(item.audio ?? { volume: 1, muted: false, pan: 0 }),
              muted: true,
            },
          },
        },
      ];
      const result = store.transaction(commands, { label: "Separate audio" });
      if (!result.ok) throw new Error(result.error.message);
      store.updateSession({
        selectedItemIds: [audioItemId],
        focusedItemId: audioItemId,
      });
    },
    [assetsRef, store],
  );

  return {
    removeSelected,
    splitSelected,
    staggerOpen,
    setStaggerOpen,
    staggerSeconds,
    setStaggerSeconds,
    staggerDirection,
    setStaggerDirection,
    openStaggerClips,
    applyStaggerClips,
    packSelectedToTrackStart,
    duplicateSelected,
    separateAudio,
  };
};
