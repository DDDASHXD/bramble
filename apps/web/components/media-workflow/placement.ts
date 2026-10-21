"use client";

import React from "react";
import {
  createId,
  defaultShapeSize,
  defaultTransform,
  secondsToTime,
  selectDestinationTrack,
  sequenceDuration,
  nextTrackColor,
  timeToSeconds,
  wouldCreateSequenceCycle,
  type AssetId,
  type EditorStore,
  type GraphicAsset,
  type ItemId,
  type PenPath,
  type ProjectCommand,
  type Sequence,
  type SequenceId,
  type ShapeGeometry,
  type ShapePreset,
  type TextContent,
  type TimelineItem,
  type TrackId,
} from "@workspace/editor-core";
import type { PlayerTab } from "./types";

export const usePlacement = ({
  store,
  setShapeToolPreset,
  setVectorAssetId,
  setPlayerTab,
}: {
  store: EditorStore;
  setShapeToolPreset: React.Dispatch<React.SetStateAction<ShapePreset | null>>;
  setVectorAssetId: React.Dispatch<React.SetStateAction<AssetId | null>>;
  setPlayerTab: React.Dispatch<React.SetStateAction<PlayerTab>>;
}) => {
  const resolveOverlayDestination = React.useCallback(
    (sequence: Sequence) => {
      const state = store.getState();
      const playhead = timeToSeconds(state.session.playhead);
      const ordered = [...sequence.tracks].sort((a, b) => a.order - b.order);
      const occupiesPlayhead = (entry: (typeof ordered)[number]["items"][number]) => {
        if (!entry.enabled || entry.kind === "transition") return false;
        const start = timeToSeconds(entry.range.start);
        const end = start + timeToSeconds(entry.range.duration);
        return playhead >= start && playhead < end;
      };
      const coveredIndex = ordered.findIndex(
        (candidate) =>
          candidate.kind !== "audio" && candidate.items.some(occupiesPlayhead),
      );
      const covered = coveredIndex >= 0 ? ordered[coveredIndex] : undefined;
      const freeAbove =
        coveredIndex > 0
          ? [...ordered.slice(0, coveredIndex)].reverse().find(
              (candidate) =>
                candidate.kind !== "audio" &&
                !candidate.locked &&
                !candidate.items.some(occupiesPlayhead),
            )
          : undefined;
      const destination = selectDestinationTrack(state);
      const commands: ProjectCommand[] = [];
      let trackId: TrackId | undefined;
      if (freeAbove) {
        trackId = freeAbove.id;
      } else if (covered) {
        const insertionOrder = coveredIndex;
        trackId = createId("TrackId");
        commands.push(
          ...ordered.map((track, index) => ({
            type: "track/update" as const,
            sequenceId: sequence.id,
            trackId: track.id,
            patch: { order: index >= insertionOrder ? index + 1 : index },
          })),
          {
            type: "track/add",
            sequenceId: sequence.id,
            track: {
              id: trackId,
              name: `Track ${ordered.length + 1}`,
              kind: "mixed" as const,
              order: insertionOrder,
              visible: true,
              muted: false,
              solo: false,
              locked: false,
              height: 72,
              color: nextTrackColor(ordered.map((track) => track.color)),
              items: [],
            },
          },
        );
      } else if (destination) {
        trackId = destination.id;
      }
      return trackId ? { trackId, commands } : null;
    },
    [store],
  );

  const patchDrawing = React.useCallback(
    (
      assetId: AssetId,
      drawing: PenPath,
      options?: {
        mergeKey?: string;
        label?: string;
        positionDelta?: { x: number; y: number };
      },
    ) => {
      const project = store.getState().project;
      if (!project) return;
      const graphic = project.assets.find(
        (asset): asset is GraphicAsset =>
          asset.id === assetId &&
          asset.kind === "graphic" &&
          asset.graphicKind === "drawing",
      );
      if (!graphic) return;
      const delta = options?.positionDelta;
      const commands: ProjectCommand[] = [
        { type: "asset/update-graphic", assetId, patch: { drawing } },
      ];
      for (const sequence of project.sequences) {
        for (const track of sequence.tracks) {
          for (const item of track.items) {
            if (item.assetId !== assetId) continue;
            const patch: Partial<Omit<TimelineItem, "id">> = { drawing };
            if (delta && (delta.x !== 0 || delta.y !== 0)) {
              patch.transform = {
                ...item.transform,
                position: {
                  x: item.transform.position.x + delta.x,
                  y: item.transform.position.y + delta.y,
                },
              };
            }
            commands.push({
              type: "item/update",
              sequenceId: sequence.id,
              trackId: track.id,
              itemId: item.id,
              patch,
            });
          }
        }
      }
      store.transaction(commands, {
        mergeKey: options?.mergeKey,
        label: options?.label ?? "Edit drawing",
      });
    },
    [store],
  );

  const addAssetToTimeline = React.useCallback(
    (assetId: AssetId, placement?: { trackId?: TrackId; start?: number }) => {
      const state = store.getState();
      const sequence = state.project?.sequences.find(
        (s) => s.id === state.session.activeSequenceId,
      );
      const asset = state.project?.assets.find((a) => a.id === assetId);
      if (!sequence || !asset) return;
      const target = placement?.trackId
        ? sequence.tracks.find(
            (track) => track.id === placement.trackId && !track.locked,
          )
        : selectDestinationTrack(state);
      if (!target) return;
      const end =
        placement?.start ??
        Math.max(
          0,
          ...target.items.map(
            (i) => timeToSeconds(i.range.start) + timeToSeconds(i.range.duration),
          ),
        );

      if (asset.kind === "graphic") {
        const item: TimelineItem = {
          id: createId("ItemId"),
          kind: asset.graphicKind,
          name: asset.name,
          assetId,
          range: { start: secondsToTime(end), duration: secondsToTime(5) },
          enabled: true,
          transform: {
            ...defaultTransform(),
            position: { x: sequence.width / 2, y: sequence.height / 2 },
          },
          opacity: 1,
          blendMode: "source-over",
          effects: [],
          masks: [],
          text: asset.text,
          shape: asset.shape,
          drawing: asset.drawing,
        };
        store.dispatch({
          type: "item/add",
          sequenceId: sequence.id,
          trackId: target.id,
          item,
        });
        store.updateSession({
          selectedItemIds: [item.id],
          focusedItemId: item.id,
          focusedTrackId: target.id,
        });
        return;
      }

      if (asset.kind === "sequence") {
        const nested = state.project?.sequences.find(
          (candidate) => candidate.id === asset.sequenceId,
        );
        if (!nested) return;
        if (wouldCreateSequenceCycle(state.project!, sequence.id, nested.id)) {
          window.alert("Cannot place a sequence inside itself.");
          return;
        }
        const duration = sequenceDuration(nested);
        const durationSeconds = timeToSeconds(duration);
        const item: TimelineItem = {
          id: createId("ItemId"),
          kind: "composition",
          name: asset.name,
          assetId,
          sequenceId: nested.id,
          range: {
            start: secondsToTime(end),
            duration:
              durationSeconds > 0 ? duration : secondsToTime(5),
          },
          sourceRange: {
            start: secondsToTime(0),
            duration:
              durationSeconds > 0 ? duration : secondsToTime(5),
          },
          enabled: true,
          transform: {
            ...defaultTransform(),
            position: { x: sequence.width / 2, y: sequence.height / 2 },
          },
          opacity: 1,
          blendMode: "source-over",
          effects: [],
          masks: [],
          audio: { volume: 1, muted: false, pan: 0 },
          playbackRate: 1,
        };
        store.dispatch({
          type: "item/add",
          sequenceId: sequence.id,
          trackId: target.id,
          item,
        });
        store.updateSession({
          selectedItemIds: [item.id],
          focusedItemId: item.id,
          focusedTrackId: target.id,
        });
        return;
      }

      if (asset.kind !== "media") return;
      const duration = asset.metadata?.duration ?? secondsToTime(5);
      const item: TimelineItem = {
        id: createId("ItemId"),
        kind: "clip",
        name: asset.name,
        assetId,
        range: { start: secondsToTime(end), duration },
        sourceRange: { start: secondsToTime(0), duration },
        enabled: true,
        transform: {
          ...defaultTransform(),
          position: { x: sequence.width / 2, y: sequence.height / 2 },
        },
        opacity: 1,
        blendMode: "source-over",
        effects: [],
        masks: [],
        audio: { volume: 1, muted: false, pan: 0 },
        playbackRate: 1,
      };
      store.dispatch({
        type: "item/add",
        sequenceId: sequence.id,
        trackId: target.id,
        item,
      });
      store.updateSession({
        selectedItemIds: [item.id],
        focusedItemId: item.id,
        focusedTrackId: target.id,
      });
    },
    [store],
  );

  const patchItem = React.useCallback(
    (
      sequenceId: SequenceId,
      trackId: TrackId,
      itemId: ItemId,
      patch: Partial<Omit<TimelineItem, "id">>,
      options?: { mergeKey?: string; label?: string },
    ) => {
      const project = store.getState().project;
      if (!project) return;
      const sequence = project.sequences.find((entry) => entry.id === sequenceId);
      const track = sequence?.tracks.find((entry) => entry.id === trackId);
      const item = track?.items.find((entry) => entry.id === itemId);
      if (!sequence || !track || !item) return;

      const contentPatch = {
        ...(patch.text !== undefined ? { text: patch.text } : {}),
        ...(patch.shape !== undefined ? { shape: patch.shape } : {}),
        ...(patch.drawing !== undefined ? { drawing: patch.drawing } : {}),
        ...(patch.name !== undefined ? { name: patch.name } : {}),
      };
      const graphic =
        item.assetId &&
        project.assets.find(
          (asset) => asset.id === item.assetId && asset.kind === "graphic",
        );
      const shouldSync =
        graphic &&
        (contentPatch.text !== undefined ||
          contentPatch.shape !== undefined ||
          contentPatch.drawing !== undefined ||
          contentPatch.name !== undefined);

      if (!shouldSync || !graphic) {
        store.dispatch(
          {
            type: "item/update",
            sequenceId,
            trackId,
            itemId,
            patch,
          },
          options?.mergeKey
            ? { mergeKey: options.mergeKey, label: options.label }
            : { label: options?.label },
        );
        return;
      }

      const commands: ProjectCommand[] = [
        {
          type: "asset/update-graphic",
          assetId: graphic.id,
          patch: {
            ...(contentPatch.name !== undefined ? { name: contentPatch.name } : {}),
            ...(contentPatch.text !== undefined ? { text: contentPatch.text } : {}),
            ...(contentPatch.shape !== undefined ? { shape: contentPatch.shape } : {}),
            ...(contentPatch.drawing !== undefined
              ? { drawing: contentPatch.drawing }
              : {}),
          },
        },
      ];
      for (const candidateSequence of project.sequences) {
        for (const candidateTrack of candidateSequence.tracks) {
          for (const candidateItem of candidateTrack.items) {
            if (candidateItem.assetId !== graphic.id) continue;
            const linkedPatch: Partial<Omit<TimelineItem, "id">> =
              candidateItem.id === itemId
                ? patch
                : {
                    ...contentPatch,
                  };
            commands.push({
              type: "item/update",
              sequenceId: candidateSequence.id,
              trackId: candidateTrack.id,
              itemId: candidateItem.id,
              patch: linkedPatch,
            });
          }
        }
      }
      store.transaction(commands, {
        mergeKey: options?.mergeKey,
        label: options?.label ?? "Edit graphic",
      });
    },
    [store],
  );

  const nextAssetOrder = React.useCallback((parentId: AssetId | null = null) => {
    const siblings =
      store.getState().project?.assets.filter((asset) => asset.parentId === parentId) ??
      [];
    return siblings.reduce((max, asset) => Math.max(max, asset.order), -1) + 1;
  }, [store]);

  const addText = React.useCallback(
    (placement?: {
      position: { x: number; y: number };
      width?: number;
      height?: number;
      sizing?: "auto" | "fixed";
      trackId?: TrackId;
      start?: number;
    }) => {
      const state = store.getState();
      const sequence = state.project?.sequences.find(
        (candidate) => candidate.id === state.session.activeSequenceId,
      );
      if (!sequence) return;
      const explicitTrack = placement?.trackId
        ? sequence.tracks.find(
            (track) => track.id === placement.trackId && !track.locked,
          )
        : undefined;
      const destination = explicitTrack
        ? { trackId: explicitTrack.id, commands: [] as ProjectCommand[] }
        : resolveOverlayDestination(sequence);
      if (!destination) return;
      const sizing =
        placement?.sizing ??
        (placement?.width !== undefined && placement?.height !== undefined
          ? "fixed"
          : "auto");
      const position = placement?.position ?? {
        x: sequence.width / 2,
        y: sequence.height / 2,
      };
      const text: TextContent = {
        content: "Your title",
        sizing,
        ...(sizing === "fixed"
          ? {
              boxWidth: Math.max(8, placement?.width ?? 320),
              boxHeight: Math.max(8, placement?.height ?? 120),
            }
          : {}),
        style: {
          fontFamily: "Arial",
          fontSize: 96,
          fontWeight: 700,
          color: "#ffffff",
          align: "center",
          verticalAlign: sizing === "fixed" ? "top" : "middle",
        },
      };
      const assetId = createId("AssetId");
      const graphic: GraphicAsset = {
        id: assetId,
        kind: "graphic",
        parentId: null,
        name: "Title",
        order: nextAssetOrder(null),
        graphicKind: "text",
        text,
      };
      const item: TimelineItem = {
        id: createId("ItemId"),
        kind: "text",
        name: graphic.name,
        assetId,
        range: {
          start:
            placement?.start !== undefined
              ? secondsToTime(placement.start)
              : state.session.playhead,
          duration: secondsToTime(5),
        },
        enabled: true,
        transform: {
          ...defaultTransform(),
          position,
        },
        opacity: 1,
        blendMode: "source-over",
        effects: [],
        masks: [],
        text,
      };
      store.transaction(
        [
          ...destination.commands,
          { type: "asset/add", asset: graphic },
          {
            type: "item/add",
            sequenceId: sequence.id,
            trackId: destination.trackId,
            item,
          },
        ],
        { label: "Add text" },
      );
      store.updateSession({
        selectedItemIds: [item.id],
        focusedItemId: item.id,
        focusedTrackId: destination.trackId,
        activeTool: "select",
      });
    },
    [nextAssetOrder, resolveOverlayDestination, store],
  );

  const addShape = React.useCallback(
    (
      preset: ShapePreset,
      placement?: {
        position?: { x: number; y: number };
        width?: number;
        height?: number;
        trackId?: TrackId;
        start?: number;
      },
    ) => {
      const state = store.getState();
      const sequence = state.project?.sequences.find(
        (candidate) => candidate.id === state.session.activeSequenceId,
      );
      if (!sequence) return;
      const explicitTrack = placement?.trackId
        ? sequence.tracks.find(
            (track) => track.id === placement.trackId && !track.locked,
          )
        : undefined;
      const destination = explicitTrack
        ? { trackId: explicitTrack.id, commands: [] as ProjectCommand[] }
        : resolveOverlayDestination(sequence);
      if (!destination) return;
      const dimensions =
        placement?.width !== undefined && placement?.height !== undefined
          ? {
              width: Math.max(8, placement.width),
              height: Math.max(8, placement.height),
            }
          : defaultShapeSize(preset);
      const position = placement?.position ?? {
        x: sequence.width / 2,
        y: sequence.height / 2,
      };
      const names = {
        circle: "Circle",
        square: "Square",
        rectangle: "Rectangle",
        triangle: "Triangle",
        polygon: "Polygon",
        arrow: "Arrow",
      };
      const shape: ShapeGeometry = {
        kind:
          preset === "circle"
            ? "ellipse"
            : preset === "arrow"
              ? "line"
              : preset === "triangle" || preset === "polygon"
                ? "polygon"
                : "rectangle",
        data: {
          ...dimensions,
          fill: "#ffffff",
          stroke: preset === "arrow" ? "#ffffff" : "#000000",
          strokeWidth: preset === "arrow" ? 8 : 0,
          ...(preset === "arrow" ? { arrowEnd: true } : {}),
          ...(preset === "triangle"
            ? { sides: 3 }
            : preset === "polygon"
              ? { sides: 5 }
              : {}),
        },
      };
      const assetId = createId("AssetId");
      const graphic: GraphicAsset = {
        id: assetId,
        kind: "graphic",
        parentId: null,
        name: names[preset],
        order: nextAssetOrder(null),
        graphicKind: "shape",
        shape,
      };
      const item: TimelineItem = {
        id: createId("ItemId"),
        kind: "shape",
        name: graphic.name,
        assetId,
        range: {
          start:
            placement?.start !== undefined
              ? secondsToTime(placement.start)
              : state.session.playhead,
          duration: secondsToTime(5),
        },
        enabled: true,
        transform: {
          ...defaultTransform(),
          position,
        },
        opacity: 1,
        blendMode: "source-over",
        effects: [],
        masks: [],
        shape,
      };
      store.transaction(
        [
          ...destination.commands,
          { type: "asset/add", asset: graphic },
          {
            type: "item/add",
            sequenceId: sequence.id,
            trackId: destination.trackId,
            item,
          },
        ],
        { label: "Add shape" },
      );
      setShapeToolPreset(null);
      store.updateSession({
        selectedItemIds: [item.id],
        focusedItemId: item.id,
        focusedTrackId: destination.trackId,
        activeTool: "select",
      });
    },
    [nextAssetOrder, resolveOverlayDestination, setShapeToolPreset, store],
  );

  const addDrawing = React.useCallback(
    (
      placement?: {
        trackId?: TrackId;
        start?: number;
        position?: { x: number; y: number };
        drawing?: PenPath;
        name?: string;
      },
    ) => {
      const state = store.getState();
      const sequence = state.project?.sequences.find(
        (candidate) => candidate.id === state.session.activeSequenceId,
      );
      if (!sequence) return;
      const explicitTrack = placement?.trackId
        ? sequence.tracks.find(
            (track) => track.id === placement.trackId && !track.locked,
          )
        : undefined;
      const destination = explicitTrack
        ? { trackId: explicitTrack.id, commands: [] as ProjectCommand[] }
        : resolveOverlayDestination(sequence);
      if (!destination) return;
      const drawing: PenPath = placement?.drawing ?? {
        points: [],
        closed: false,
        color: "#ffffff",
        width: 8,
      };
      const assetId = createId("AssetId");
      const graphic: GraphicAsset = {
        id: assetId,
        kind: "graphic",
        parentId: null,
        name: placement?.name ?? "Drawing",
        order: nextAssetOrder(null),
        graphicKind: "drawing",
        drawing,
      };
      const item: TimelineItem = {
        id: createId("ItemId"),
        kind: "drawing",
        name: graphic.name,
        assetId,
        range: {
          start:
            placement?.start !== undefined
              ? secondsToTime(placement.start)
              : state.session.playhead,
          duration: secondsToTime(5),
        },
        enabled: true,
        transform: {
          ...defaultTransform(),
          position: placement?.position ?? {
            x: sequence.width / 2,
            y: sequence.height / 2,
          },
        },
        opacity: 1,
        blendMode: "source-over",
        effects: [],
        masks: [],
        drawing,
      };
      store.transaction(
        [
          ...destination.commands,
          { type: "asset/add", asset: graphic },
          {
            type: "item/add",
            sequenceId: sequence.id,
            trackId: destination.trackId,
            item,
          },
        ],
        { label: "Add drawing" },
      );
      store.updateSession({
        selectedItemIds: [item.id],
        focusedItemId: item.id,
        focusedTrackId: destination.trackId,
        activeTool: "select",
      });
      setVectorAssetId(assetId);
      setPlayerTab("vector");
      return { itemId: item.id, trackId: destination.trackId, assetId };
    },
    [nextAssetOrder, resolveOverlayDestination, setPlayerTab, setVectorAssetId, store],
  );

  const addTrack = React.useCallback(
    (requestedOrder?: number) => {
      const state = store.getState();
      const sequence = state.project?.sequences.find(
        (s) => s.id === state.session.activeSequenceId,
      );
      if (!sequence) return undefined;
      const ordered = [...sequence.tracks].sort((a, b) => a.order - b.order);
      const order = Math.max(
        0,
        Math.min(requestedOrder ?? ordered.length, ordered.length),
      );
      const id = createId("TrackId");
      const commands: ProjectCommand[] = [
        ...ordered.map((track, index) => ({
          type: "track/update" as const,
          sequenceId: sequence.id,
          trackId: track.id,
          patch: { order: index >= order ? index + 1 : index },
        })),
        {
          type: "track/add",
          sequenceId: sequence.id,
          track: {
            id,
            name: `Track ${ordered.length + 1}`,
            kind: "mixed" as const,
            order,
            visible: true,
            muted: false,
            solo: false,
            locked: false,
            height: 72,
            color: nextTrackColor(ordered.map((track) => track.color)),
            items: [],
          },
        },
      ];
      store.transaction(commands, { label: "Add track" });
      store.updateSession({ focusedTrackId: id });
      return id;
    },
    [store],
  );

  return {
    patchDrawing,
    addAssetToTimeline,
    patchItem,
    addText,
    addShape,
    addDrawing,
    addTrack,
  };
};
