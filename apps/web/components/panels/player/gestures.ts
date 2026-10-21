"use client";

import React from "react";
import {
  drawingSize,
  evaluateTimelineItem,
  isPathAnimated,
  selectActiveSequence,
  selectFocusedItem,
  setActionBridge,
  timeToSeconds,
  upsertKeyframeAtTime,
  type EditorProject,
  type EditorStore,
  type ItemId,
  type ProjectCommand,
  type Sequence,
  type SequenceId,
  type TimelineItem,
  type TrackId,
  type Transform2D,
} from "@workspace/editor-core";
import { textItemSize } from "@workspace/renderer";
import {
  boundsFromCenterSize,
  collectFrameGuides,
  guidesFromCanvasGuides,
  guidesFromItemBounds,
  mergeGuideSets,
  snapMovePosition,
  snapResize,
  type ActiveSnapLines,
} from "@/lib/canvas-snapping";
import {
  alignColumnPositions,
  alignRowPositions,
  boxCenterX,
  boxCenterY,
  boxFromCenterSize,
  boxHeight,
  boxWidth,
  boxesIntersect,
  distributeSpacing,
  normalizeMarquee,
  spacingBands,
  unionBoxes,
  type CanvasLayoutItem,
} from "@/lib/canvas-align";
import type { RuntimeAsset, Workflow } from "../../media-workflow";
import {
  activeAt,
  itemBounds,
  itemCenter,
  resizeHandles,
  type ResizeHandle,
} from "./geometry";

export type MarqueeBox = {
  left: number;
  top: number;
  right: number;
  bottom: number;
};

type Gesture = {
  itemId: ItemId;
  sequenceId: SequenceId;
  trackId: TrackId;
  sequenceSize: { width: number; height: number };
  x: number;
  y: number;
  position: { x: number; y: number };
  scale: { x: number; y: number };
  size: { width: number; height: number };
  rotation: number;
  transform: Transform2D;
  handle: ResizeHandle | null;
  historyKey: string;
};

type GroupGesture = {
  handle: ResizeHandle | null;
  x: number;
  y: number;
  sequenceSize: { width: number; height: number };
  box: { left: number; top: number; right: number; bottom: number };
  members: Array<{
    itemId: ItemId;
    sequenceId: SequenceId;
    trackId: TrackId;
    position: { x: number; y: number };
    scale: { x: number; y: number };
    size: { width: number; height: number };
    rotation: number;
    transform: Transform2D;
    source: TimelineItem;
  }>;
  historyKey: string;
};

export const useCanvasGestures = ({
  store,
  canvasRef,
  sequence,
  playhead,
  assets,
  projectAssets,
  projectSequences,
  focusedAtPlayhead,
  selectedItemIds,
  patchItem,
  setActiveSnap,
  setMarquee,
}: {
  store: EditorStore;
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  sequence: Sequence | null;
  playhead: number;
  assets: Map<string, RuntimeAsset>;
  projectAssets: EditorProject["assets"] | undefined;
  projectSequences: Sequence[];
  focusedAtPlayhead: TimelineItem | undefined;
  selectedItemIds: readonly ItemId[];
  patchItem: Workflow["patchItem"];
  setActiveSnap: (snap: ActiveSnapLines | null) => void;
  setMarquee: (marquee: MarqueeBox | null) => void;
}) => {
  const gesture = React.useRef<Gesture | null>(null);
  const groupGesture = React.useRef<GroupGesture | null>(null);
  const isAudioOnly = React.useCallback(
    (item: TimelineItem) => {
      if (item.kind !== "clip" || !item.assetId) return false;
      const onAudioTrack = sequence?.tracks.some(
        (track) =>
          track.kind === "audio" &&
          track.items.some((candidate) => candidate.id === item.id),
      );
      if (onAudioTrack) return true;
      const asset = projectAssets?.find((candidate) => candidate.id === item.assetId);
      return (
        (asset?.kind === "media" && asset.mediaKind === "audio") ||
        assets.get(item.assetId)?.file.type.startsWith("audio/") === true
      );
    },
    [assets, projectAssets, sequence],
  );
  const itemSize = React.useCallback(
    (item: TimelineItem) => {
      const asset = item.assetId ? assets.get(item.assetId) : undefined;
      const shapeData = item.shape?.data as
        | { width?: number; height?: number }
        | undefined;
      const drawn = item.kind === "drawing" ? drawingSize(item.drawing) : null;
      if (item.kind === "composition" && item.sequenceId) {
        const nested = projectSequences.find(
          (candidate) => candidate.id === item.sequenceId,
        );
        return {
          width: nested?.width ?? sequence?.width ?? 1920,
          height: nested?.height ?? sequence?.height ?? 1080,
        };
      }
      return {
        width:
          item.kind === "text"
            ? textItemSize(item).width
            : item.kind === "shape"
              ? (shapeData?.width ?? 340)
              : item.kind === "drawing"
                ? drawn!.width
                : asset?.width || 400,
        height:
          item.kind === "text"
            ? textItemSize(item).height
            : item.kind === "shape"
              ? (shapeData?.height ?? 340)
              : item.kind === "drawing"
                ? drawn!.height
                : asset?.height || 225,
      };
    },
    [assets, projectSequences, sequence?.height, sequence?.width],
  );
  const layoutItem = React.useCallback(
    (
      sourceItem: TimelineItem,
      trackId: TrackId,
      currentPlayhead: number,
      width: number,
      height: number,
    ): CanvasLayoutItem => {
      const evaluated = evaluateTimelineItem(sourceItem, currentPlayhead);
      const center = itemCenter(evaluated, width, height);
      const size = itemSize(evaluated);
      const aabb = itemBounds(
        size,
        evaluated.transform.scale,
        evaluated.transform.rotation,
      );
      return {
        id: sourceItem.id,
        trackId,
        position: { x: center.x, y: center.y },
        scale: { ...evaluated.transform.scale },
        rotation: evaluated.transform.rotation,
        size,
        box: boxFromCenterSize(center.x, center.y, aabb.width, aabb.height),
      };
    },
    [itemSize],
  );
  const collectCanvasItems = React.useCallback(
    (onlyIds?: Iterable<string> | null) => {
      const state = store.getState();
      const currentSequence = selectActiveSequence(state);
      if (!currentSequence) return [] as CanvasLayoutItem[];
      const currentPlayhead = timeToSeconds(state.session.playhead);
      const filter = onlyIds ? new Set(Array.from(onlyIds)) : null;
      const items: CanvasLayoutItem[] = [];
      for (const track of currentSequence.tracks) {
        if (!track.visible || track.locked || track.kind === "audio") continue;
        for (const sourceItem of track.items) {
          if (
            (filter && !filter.has(sourceItem.id)) ||
            sourceItem.kind === "transition" ||
            !sourceItem.enabled ||
            isAudioOnly(sourceItem) ||
            !activeAt(sourceItem, currentPlayhead)
          )
            continue;
          items.push(
            layoutItem(
              sourceItem,
              track.id,
              currentPlayhead,
              currentSequence.width,
              currentSequence.height,
            ),
          );
        }
      }
      return items;
    },
    [isAudioOnly, layoutItem, store],
  );
  const selectedCanvasItems = React.useMemo(() => {
    if (!sequence) return [] as CanvasLayoutItem[];
    const ids = new Set(selectedItemIds);
    const items: CanvasLayoutItem[] = [];
    for (const track of sequence.tracks) {
      if (!track.visible || track.locked || track.kind === "audio") continue;
      for (const sourceItem of track.items) {
        if (
          !ids.has(sourceItem.id) ||
          sourceItem.kind === "transition" ||
          !sourceItem.enabled ||
          isAudioOnly(sourceItem) ||
          !activeAt(sourceItem, playhead)
        )
          continue;
        items.push(
          layoutItem(sourceItem, track.id, playhead, sequence.width, sequence.height),
        );
      }
    }
    return items;
  }, [isAudioOnly, layoutItem, playhead, sequence, selectedItemIds]);
  const selectedCanvasBox = React.useMemo(
    () => unionBoxes(selectedCanvasItems.map((item) => item.box)),
    [selectedCanvasItems],
  );
  const canvasSpacingBands = React.useMemo(
    () => spacingBands(selectedCanvasItems),
    [selectedCanvasItems],
  );
  const collectSnapGuides = React.useCallback(
    (excludeItemId?: ItemId | null | Set<string>, excludeGuideId?: string | null) => {
      const state = store.getState();
      const currentSequence = selectActiveSequence(state);
      if (!currentSequence) return collectFrameGuides(0, 0);
      const currentPlayhead = timeToSeconds(state.session.playhead);
      const excluded =
        excludeItemId instanceof Set
          ? excludeItemId
          : excludeItemId
            ? new Set([excludeItemId])
            : new Set<string>();
      const itemSets = [];
      for (const track of currentSequence.tracks) {
        if (!track.visible || track.kind === "audio") continue;
        for (const item of track.items) {
          if (
            excluded.has(item.id) ||
            item.kind === "transition" ||
            !item.enabled ||
            isAudioOnly(item) ||
            !activeAt(item, currentPlayhead)
          )
            continue;
          const evaluatedItem = evaluateTimelineItem(item, currentPlayhead);
          const center = itemCenter(
            evaluatedItem,
            currentSequence.width,
            currentSequence.height,
          );
          const size = itemSize(evaluatedItem);
          const aabb = itemBounds(
            size,
            evaluatedItem.transform.scale,
            evaluatedItem.transform.rotation,
          );
          itemSets.push(
            guidesFromItemBounds(
              boundsFromCenterSize(center.x, center.y, aabb.width, aabb.height),
            ),
          );
        }
      }
      const otherGuides = excludeGuideId
        ? state.session.canvasGuides.filter((guide) => guide.id !== excludeGuideId)
        : state.session.canvasGuides;
      return mergeGuideSets(
        collectFrameGuides(currentSequence.width, currentSequence.height),
        guidesFromCanvasGuides(otherGuides),
        ...itemSets,
      );
    },
    [isAudioOnly, itemSize, store],
  );
  const resizeHandleAt = (clientX: number, clientY: number) => {
    if (
      !focusedAtPlayhead ||
      isAudioOnly(focusedAtPlayhead) ||
      focusedAtPlayhead.kind === "transition" ||
      !canvasRef.current ||
      !sequence
    )
      return null;
    const rect = canvasRef.current.getBoundingClientRect();
    const x = ((clientX - rect.left) * sequence.width) / rect.width,
      y = ((clientY - rect.top) * sequence.height) / rect.height,
      px = focusedAtPlayhead.transform.position.x || sequence.width / 2,
      py = focusedAtPlayhead.transform.position.y || sequence.height / 2,
      { width, height } = itemSize(focusedAtPlayhead),
      angle = (focusedAtPlayhead.transform.rotation * Math.PI) / 180,
      cos = Math.cos(angle),
      sin = Math.sin(angle),
      radius = (12 * sequence.width) / rect.width;
    for (const handle of resizeHandles) {
      const localX =
          (handle.x * width * Math.abs(focusedAtPlayhead.transform.scale.x)) / 2,
        localY =
          (handle.y * height * Math.abs(focusedAtPlayhead.transform.scale.y)) / 2,
        handleX = px + localX * cos - localY * sin,
        handleY = py + localX * sin + localY * cos;
      if (Math.hypot(x - handleX, y - handleY) <= radius) return handle;
    }
    return null;
  };
  const itemAt = (clientX: number, clientY: number) => {
    if (!canvasRef.current || !sequence) return null;
    const rect = canvasRef.current.getBoundingClientRect();
    const x = ((clientX - rect.left) * sequence.width) / rect.width;
    const y = ((clientY - rect.top) * sequence.height) / rect.height;
    const tracks = [...sequence.tracks]
      .sort((a, b) => a.order - b.order)
      .filter((track) => track.visible && track.kind !== "audio");

    for (const track of tracks) {
      for (let index = track.items.length - 1; index >= 0; index -= 1) {
        const sourceItem = track.items[index];
        if (
          !sourceItem ||
          !sourceItem.enabled ||
          isAudioOnly(sourceItem) ||
          sourceItem.kind === "transition" ||
          !activeAt(sourceItem, playhead)
        )
          continue;
        const item = evaluateTimelineItem(sourceItem, playhead);
        const center = itemCenter(item, sequence.width, sequence.height);
        const angle = (-item.transform.rotation * Math.PI) / 180;
        const cos = Math.cos(angle);
        const sin = Math.sin(angle);
        const dx = x - center.x;
        const dy = y - center.y;
        const localX = dx * cos - dy * sin;
        const localY = dx * sin + dy * cos;
        const size = itemSize(item);
        if (
          Math.abs(localX) <= (size.width * Math.abs(item.transform.scale.x)) / 2 &&
          Math.abs(localY) <= (size.height * Math.abs(item.transform.scale.y)) / 2
        )
          return item;
      }
    }
    return null;
  };
  const trackIdForItem = (itemId: ItemId) =>
    sequence?.tracks.find((track) =>
      track.items.some((candidate) => candidate.id === itemId),
    )?.id;
  const focusItemAt = (clientX: number, clientY: number, additive = false) => {
    const item = itemAt(clientX, clientY);
    const selected = store.getState().session.selectedItemIds;
    if (!item) {
      if (!additive) store.updateSession({ selectedItemIds: [], focusedItemId: null });
      return item;
    }
    const trackId = trackIdForItem(item.id);
    if (additive) {
      const next = selected.includes(item.id)
        ? selected.filter((id) => id !== item.id)
        : [...selected, item.id];
      store.updateSession({
        selectedItemIds: next,
        focusedItemId: next.includes(item.id) ? item.id : (next.at(-1) ?? null),
        ...(trackId ? { focusedTrackId: trackId } : {}),
      });
      return item;
    }
    if (selected.length > 1 && selected.includes(item.id)) return item;
    store.updateSession({
      selectedItemIds: [item.id],
      focusedItemId: item.id,
      ...(trackId ? { focusedTrackId: trackId } : {}),
    });
    return item;
  };
  const applyLayoutPositions = (
    positions: Map<string, { x: number; y: number }>,
    label: string,
  ) => {
    const state = store.getState();
    const currentSequence = selectActiveSequence(state);
    if (!currentSequence) return;
    const currentPlayhead = timeToSeconds(state.session.playhead);
    const commands: ProjectCommand[] = [];
    for (const track of currentSequence.tracks) {
      for (const sourceItem of track.items) {
        const position = positions.get(sourceItem.id);
        if (!position) continue;
        const localTime = Math.max(
          0,
          currentPlayhead - timeToSeconds(sourceItem.range.start),
        );
        let keyframes = sourceItem.keyframes;
        let keyed = false;
        const transform = { ...sourceItem.transform, position };
        for (const [path, value] of [
          ["transform.position.x", position.x],
          ["transform.position.y", position.y],
        ] as Array<[string, number]>) {
          if (!isPathAnimated(sourceItem, path)) continue;
          keyframes = upsertKeyframeAtTime(
            { ...sourceItem, keyframes },
            path,
            localTime,
            value,
          );
          keyed = true;
        }
        commands.push({
          type: "item/update",
          sequenceId: currentSequence.id,
          trackId: track.id,
          itemId: sourceItem.id,
          patch: {
            transform,
            ...(keyed ? { keyframes } : {}),
          },
        });
      }
    }
    if (commands.length) store.transaction(commands, { label });
  };
  React.useEffect(() => {
    setActionBridge({
      alignCanvas: (mode) => {
        if (mode === "column") {
          applyLayoutPositions(
            alignColumnPositions(selectedCanvasItems),
            "Align in column",
          );
        } else if (mode === "row") {
          applyLayoutPositions(alignRowPositions(selectedCanvasItems), "Align in row");
        } else {
          applyLayoutPositions(
            distributeSpacing(selectedCanvasItems).positions,
            "Equalize spacing",
          );
        }
      },
    });
    return () => setActionBridge({ alignCanvas: null });
  });
  const beginGesture = (
    clientX: number,
    clientY: number,
    forcedHandle: ResizeHandle | null,
  ) => {
    const state = store.getState();
    const currentSequence = selectActiveSequence(state);
    const sourceItem = selectFocusedItem(state);
    if (
      !sourceItem ||
      sourceItem.kind === "transition" ||
      isAudioOnly(sourceItem) ||
      !canvasRef.current ||
      !currentSequence
    )
      return;
    const currentPlayhead = timeToSeconds(state.session.playhead);
    const currentItem = evaluateTimelineItem(sourceItem, currentPlayhead);
    const track = currentSequence.tracks.find((candidate) =>
      candidate.items.some((item) => item.id === currentItem.id),
    );
    if (!track) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const cx = ((clientX - rect.left) * currentSequence.width) / rect.width,
      cy = ((clientY - rect.top) * currentSequence.height) / rect.height;
    const { x: px, y: py } = itemCenter(
      currentItem,
      currentSequence.width,
      currentSequence.height,
    );
    gesture.current = {
      itemId: currentItem.id,
      sequenceId: currentSequence.id,
      trackId: track.id,
      sequenceSize: {
        width: currentSequence.width,
        height: currentSequence.height,
      },
      x: cx,
      y: cy,
      position: { x: px, y: py },
      scale: { ...currentItem.transform.scale },
      size: itemSize(currentItem),
      rotation: currentItem.transform.rotation,
      transform: currentItem.transform,
      handle: forcedHandle ?? resizeHandleAt(clientX, clientY)?.id ?? null,
      historyKey: `canvas:${currentItem.id}:${crypto.randomUUID()}`,
    };
    return true;
  };
  const beginGroupGesture = (
    clientX: number,
    clientY: number,
    forcedHandle: ResizeHandle | null,
  ) => {
    const state = store.getState();
    const currentSequence = selectActiveSequence(state);
    if (!canvasRef.current || !currentSequence) return false;
    const members = collectCanvasItems(state.session.selectedItemIds);
    const box = unionBoxes(members.map((item) => item.box));
    if (members.length < 2 || !box) return false;
    const rect = canvasRef.current.getBoundingClientRect();
    groupGesture.current = {
      handle: forcedHandle,
      x: ((clientX - rect.left) * currentSequence.width) / rect.width,
      y: ((clientY - rect.top) * currentSequence.height) / rect.height,
      sequenceSize: {
        width: currentSequence.width,
        height: currentSequence.height,
      },
      box,
      members: members.flatMap((member) => {
        const track = currentSequence.tracks.find(
          (candidate) => candidate.id === member.trackId,
        );
        const source = track?.items.find((item) => item.id === member.id);
        if (!source) return [];
        return [
          {
            itemId: member.id as ItemId,
            sequenceId: currentSequence.id,
            trackId: member.trackId as TrackId,
            position: { ...member.position },
            scale: { ...member.scale },
            size: member.size,
            rotation: member.rotation,
            transform: source.transform,
            source,
          },
        ];
      }),
      historyKey: `canvas-group:${crypto.randomUUID()}`,
    };
    return true;
  };
  const canvasPoint = (clientX: number, clientY: number) => {
    if (!canvasRef.current || !sequence) return { x: 0, y: 0 };
    const rect = canvasRef.current.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) * sequence.width) / rect.width,
      y: ((clientY - rect.top) * sequence.height) / rect.height,
    };
  };
  const applyGesture = (
    clientX: number,
    clientY: number,
    freeAspect = false,
    fromCenter = false,
  ) => {
    if (!gesture.current) return;
    if (!canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const g = gesture.current;
    const x = ((clientX - rect.left) * g.sequenceSize.width) / rect.width;
    const y = ((clientY - rect.top) * g.sequenceSize.height) / rect.height;
    const state = store.getState();
    const currentSequence = state.project?.sequences.find(
      (candidate) => candidate.id === g.sequenceId,
    );
    const currentTrack = currentSequence?.tracks.find(
      (candidate) => candidate.id === g.trackId,
    );
    const currentItem = currentTrack?.items.find(
      (candidate) => candidate.id === g.itemId,
    );
    const textBoxMode = currentItem?.kind === "text";
    const allowFreeAspect = freeAspect || textBoxMode;
    let transform = {
      ...g.transform,
      position: { x: g.position.x + x - g.x, y: g.position.y + y - g.y },
    };
    let snapLines: ActiveSnapLines | null = null;
    const snappingEnabled = state.session.snapping;
    const thresholdX = (8 * g.sequenceSize.width) / rect.width;
    const thresholdY = (8 * g.sequenceSize.height) / rect.height;

    if (!g.handle && snappingEnabled) {
      const aabb = itemBounds(g.size, g.scale, g.rotation);
      const snapped = snapMovePosition(
        transform.position,
        { width: aabb.width, height: aabb.height },
        collectSnapGuides(g.itemId),
        thresholdX,
        thresholdY,
      );
      transform = {
        ...transform,
        position: snapped.position,
      };
      snapLines = snapped.lines;
    }
    let resizedBox: { width: number; height: number } | null = null;
    if (g.handle) {
      const handle = resizeHandles.find((candidate) => candidate.id === g.handle)!;
      const angle = (g.rotation * Math.PI) / 180,
        cos = Math.cos(angle),
        sin = Math.sin(angle),
        worldDx = x - g.x,
        worldDy = y - g.y,
        localDx = (worldDx * cos + worldDy * sin) * (fromCenter ? 2 : 1),
        localDy = (-worldDx * sin + worldDy * cos) * (fromCenter ? 2 : 1),
        scaleSignX = Math.sign(g.scale.x) || 1,
        scaleSignY = Math.sign(g.scale.y) || 1,
        oldWidth = g.size.width * Math.abs(g.scale.x),
        oldHeight = g.size.height * Math.abs(g.scale.y),
        minWidth = g.size.width * 0.05,
        minHeight = g.size.height * 0.05,
        unconstrainedWidth =
          handle.x === 0 ? oldWidth : Math.max(minWidth, oldWidth + handle.x * localDx),
        unconstrainedHeight =
          handle.y === 0
            ? oldHeight
            : Math.max(minHeight, oldHeight + handle.y * localDy),
        widthFactor = unconstrainedWidth / oldWidth,
        heightFactor = unconstrainedHeight / oldHeight,
        factor =
          handle.x === 0
            ? heightFactor
            : handle.y === 0
              ? widthFactor
              : Math.abs(widthFactor - 1) >= Math.abs(heightFactor - 1)
                ? widthFactor
                : heightFactor;
      let newWidth = allowFreeAspect ? unconstrainedWidth : oldWidth * factor;
      let newHeight = allowFreeAspect ? unconstrainedHeight : oldHeight * factor;
      const centerLocalX = handle.x === 0 ? 0 : (handle.x * (newWidth - oldWidth)) / 2;
      const centerLocalY =
        handle.y === 0 ? 0 : (handle.y * (newHeight - oldHeight)) / 2;
      let nextPosition = {
        x: g.position.x + (fromCenter ? 0 : centerLocalX * cos - centerLocalY * sin),
        y: g.position.y + (fromCenter ? 0 : centerLocalX * sin + centerLocalY * cos),
      };

      if (snappingEnabled) {
        const snapped = snapResize({
          handleX: handle.x,
          handleY: handle.y,
          position: nextPosition,
          width: newWidth,
          height: newHeight,
          minWidth,
          minHeight,
          rotation: g.rotation,
          freeAspect: allowFreeAspect,
          fromCenter,
          aspectWidth: oldWidth,
          aspectHeight: oldHeight,
          guides: collectSnapGuides(g.itemId),
          thresholdX: (10 * g.sequenceSize.width) / rect.width,
          thresholdY: (10 * g.sequenceSize.height) / rect.height,
          pointer: { x, y },
        });
        nextPosition = snapped.position;
        newWidth = snapped.width;
        newHeight = snapped.height;
        snapLines = snapped.lines;
      }

      if (textBoxMode) {
        resizedBox = {
          width: Math.max(8, newWidth / (Math.abs(g.scale.x) || 1)),
          height: Math.max(8, newHeight / (Math.abs(g.scale.y) || 1)),
        };
        transform = {
          ...g.transform,
          position: nextPosition,
          scale: { ...g.scale },
        };
      } else {
        transform = {
          ...g.transform,
          position: nextPosition,
          scale: {
            x: (newWidth / g.size.width) * scaleSignX,
            y: (newHeight / g.size.height) * scaleSignY,
          },
        };
      }
    }
    setActiveSnap(
      snapLines && (snapLines.vertical !== null || snapLines.horizontal !== null)
        ? snapLines
        : null,
    );
    const textBoxResize =
      resizedBox && currentItem?.kind === "text" && currentItem.text
        ? {
            ...currentItem.text,
            sizing: "fixed" as const,
            boxWidth: resizedBox.width,
            boxHeight: resizedBox.height,
          }
        : null;
    let keyframes = currentItem?.keyframes;
    let keyed = false;
    if (currentItem) {
      const localTime = Math.max(
        0,
        timeToSeconds(state.session.playhead) - timeToSeconds(currentItem.range.start),
      );
      const values: Array<[string, number]> = [
        ["transform.position.x", transform.position.x],
        ["transform.position.y", transform.position.y],
      ];
      if (g.handle && !textBoxResize) {
        values.push(
          ["transform.scale.x", transform.scale.x],
          ["transform.scale.y", transform.scale.y],
        );
      }
      for (const [path, value] of values) {
        if (!isPathAnimated(currentItem, path)) continue;
        keyframes = upsertKeyframeAtTime(
          { ...currentItem, keyframes },
          path,
          localTime,
          value,
        );
        keyed = true;
      }
    }
    patchItem(
      g.sequenceId,
      g.trackId,
      g.itemId,
      {
        transform,
        ...(textBoxResize ? { text: textBoxResize } : {}),
        ...(keyed ? { keyframes } : {}),
      },
      { mergeKey: g.historyKey },
    );
  };
  const applyGroupGesture = (
    clientX: number,
    clientY: number,
    freeAspect = false,
    fromCenter = false,
  ) => {
    if (!groupGesture.current || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const g = groupGesture.current;
    const x = ((clientX - rect.left) * g.sequenceSize.width) / rect.width;
    const y = ((clientY - rect.top) * g.sequenceSize.height) / rect.height;
    const state = store.getState();
    const snappingEnabled = state.session.snapping;
    const thresholdX = (8 * g.sequenceSize.width) / rect.width;
    const thresholdY = (8 * g.sequenceSize.height) / rect.height;
    const excludeIds = new Set(g.members.map((member) => member.itemId));
    let dx = x - g.x;
    let dy = y - g.y;
    let scaleX = 1;
    let scaleY = 1;
    let originX = boxCenterX(g.box);
    let originY = boxCenterY(g.box);
    let snapLines: ActiveSnapLines | null = null;

    if (g.handle) {
      const handle = resizeHandles.find((candidate) => candidate.id === g.handle)!;
      originX = fromCenter
        ? boxCenterX(g.box)
        : handle.x === -1
          ? g.box.right
          : handle.x === 1
            ? g.box.left
            : boxCenterX(g.box);
      originY = fromCenter
        ? boxCenterY(g.box)
        : handle.y === -1
          ? g.box.bottom
          : handle.y === 1
            ? g.box.top
            : boxCenterY(g.box);
      const startWidth = Math.max(1, boxWidth(g.box));
      const startHeight = Math.max(1, boxHeight(g.box));
      let newWidth = startWidth;
      let newHeight = startHeight;
      if (handle.x !== 0)
        newWidth = Math.max(8, Math.abs(x - originX) * (fromCenter ? 2 : 1));
      if (handle.y !== 0)
        newHeight = Math.max(8, Math.abs(y - originY) * (fromCenter ? 2 : 1));
      const widthFactor = newWidth / startWidth;
      const heightFactor = newHeight / startHeight;
      if (!freeAspect && handle.x !== 0 && handle.y !== 0) {
        const factor =
          Math.abs(widthFactor - 1) >= Math.abs(heightFactor - 1)
            ? widthFactor
            : heightFactor;
        scaleX = factor;
        scaleY = factor;
      } else {
        scaleX = handle.x === 0 ? 1 : widthFactor;
        scaleY = handle.y === 0 ? 1 : heightFactor;
      }
      dx = 0;
      dy = 0;
    } else if (snappingEnabled) {
      const snapped = snapMovePosition(
        {
          x: boxCenterX(g.box) + dx,
          y: boxCenterY(g.box) + dy,
        },
        { width: boxWidth(g.box), height: boxHeight(g.box) },
        collectSnapGuides(excludeIds),
        thresholdX,
        thresholdY,
      );
      dx = snapped.position.x - boxCenterX(g.box);
      dy = snapped.position.y - boxCenterY(g.box);
      snapLines = snapped.lines;
    }

    setActiveSnap(
      snapLines && (snapLines.vertical !== null || snapLines.horizontal !== null)
        ? snapLines
        : null,
    );

    const commands: ProjectCommand[] = [];
    for (const member of g.members) {
      const nextPosition = g.handle
        ? {
            x: originX + (member.position.x - originX) * scaleX,
            y: originY + (member.position.y - originY) * scaleY,
          }
        : {
            x: member.position.x + dx,
            y: member.position.y + dy,
          };
      const nextScale = g.handle
        ? {
            x: member.scale.x * scaleX,
            y: member.scale.y * scaleY,
          }
        : member.scale;
      const transform = {
        ...member.transform,
        position: nextPosition,
        scale: nextScale,
      };
      const currentPlayhead = timeToSeconds(state.session.playhead);
      const localTime = Math.max(
        0,
        currentPlayhead - timeToSeconds(member.source.range.start),
      );
      let keyframes = member.source.keyframes;
      let keyed = false;
      const values: Array<[string, number]> = [
        ["transform.position.x", transform.position.x],
        ["transform.position.y", transform.position.y],
      ];
      if (g.handle) {
        values.push(
          ["transform.scale.x", transform.scale.x],
          ["transform.scale.y", transform.scale.y],
        );
      }
      for (const [path, value] of values) {
        if (!isPathAnimated(member.source, path)) continue;
        keyframes = upsertKeyframeAtTime(
          { ...member.source, keyframes },
          path,
          localTime,
          value,
        );
        keyed = true;
      }
      commands.push({
        type: "item/update",
        sequenceId: member.sequenceId,
        trackId: member.trackId,
        itemId: member.itemId,
        patch: {
          transform,
          ...(keyed ? { keyframes } : {}),
        },
      });
    }
    if (commands.length)
      store.transaction(commands, {
        mergeKey: g.historyKey,
        label: g.handle ? "Resize items" : "Move items",
      });
  };
  const beginMarquee = (
    clientX: number,
    clientY: number,
    additive: boolean,
    pointerId?: number,
  ) => {
    if (!canvasRef.current || !sequence) return;
    const origin = canvasPoint(clientX, clientY);
    const prior = additive ? [...store.getState().session.selectedItemIds] : [];
    let current = origin;
    let dragged = false;
    const move = (moveEvent: MouseEvent | PointerEvent) => {
      if (
        pointerId !== undefined &&
        "pointerId" in moveEvent &&
        moveEvent.pointerId !== pointerId
      )
        return;
      current = canvasPoint(moveEvent.clientX, moveEvent.clientY);
      if (Math.hypot(current.x - origin.x, current.y - origin.y) >= 4) dragged = true;
      if (dragged)
        setMarquee(normalizeMarquee(origin.x, origin.y, current.x, current.y));
    };
    const end = (endEvent?: MouseEvent | PointerEvent) => {
      if (
        pointerId !== undefined &&
        endEvent &&
        "pointerId" in endEvent &&
        endEvent.pointerId !== pointerId
      )
        return;
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", end);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      setMarquee(null);
      if (!dragged) {
        if (!additive)
          store.updateSession({ selectedItemIds: [], focusedItemId: null });
        return;
      }
      const rect = normalizeMarquee(origin.x, origin.y, current.x, current.y);
      const hits = collectCanvasItems()
        .filter((item) => boxesIntersect(item.box, rect))
        .map((item) => item.id as ItemId);
      const next = additive ? [...new Set([...prior, ...hits])] : hits;
      store.updateSession({
        selectedItemIds: next,
        focusedItemId: next.at(-1) ?? null,
      });
    };
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", end);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
  };
  const mouseDown = (
    event: React.MouseEvent<HTMLElement>,
    forcedHandle: ResizeHandle | null,
    forceGroup = false,
  ) => {
    if (event.button !== 0) return;
    if (
      store.getState().session.activeTool === "pen" ||
      store.getState().session.activeTool === "shape" ||
      store.getState().session.activeTool === "text"
    )
      return;
    const additive = event.shiftKey || event.metaKey || event.ctrlKey;
    const useGroup =
      forceGroup ||
      (forcedHandle !== null &&
        collectCanvasItems(store.getState().session.selectedItemIds).length > 1);
    if (!forcedHandle && !forceGroup) {
      const hit = itemAt(event.clientX, event.clientY);
      if (!hit) {
        beginMarquee(event.clientX, event.clientY, additive);
        return;
      }
      if (additive) {
        focusItemAt(event.clientX, event.clientY, true);
        return;
      }
      const selected = store.getState().session.selectedItemIds;
      const keepGroup = selected.length > 1 && selected.includes(hit.id);
      if (!keepGroup) focusItemAt(event.clientX, event.clientY);
      if (
        keepGroup ||
        collectCanvasItems(store.getState().session.selectedItemIds).length > 1
      ) {
        if (!beginGroupGesture(event.clientX, event.clientY, null)) return;
        event.preventDefault();
        const move = (moveEvent: MouseEvent) =>
          applyGroupGesture(
            moveEvent.clientX,
            moveEvent.clientY,
            moveEvent.shiftKey,
            moveEvent.altKey,
          );
        const end = () => {
          groupGesture.current = null;
          setActiveSnap(null);
          window.removeEventListener("mousemove", move);
          window.removeEventListener("mouseup", end);
        };
        window.addEventListener("mousemove", move);
        window.addEventListener("mouseup", end, { once: true });
        return;
      }
    }
    if (useGroup) {
      if (!beginGroupGesture(event.clientX, event.clientY, forcedHandle)) return;
      event.preventDefault();
      const move = (moveEvent: MouseEvent) =>
        applyGroupGesture(
          moveEvent.clientX,
          moveEvent.clientY,
          moveEvent.shiftKey,
          moveEvent.altKey,
        );
      const end = () => {
        groupGesture.current = null;
        setActiveSnap(null);
        window.removeEventListener("mousemove", move);
        window.removeEventListener("mouseup", end);
      };
      window.addEventListener("mousemove", move);
      window.addEventListener("mouseup", end, { once: true });
      return;
    }
    if (!forcedHandle && !focusItemAt(event.clientX, event.clientY)) return;
    if (!beginGesture(event.clientX, event.clientY, forcedHandle)) return;
    event.preventDefault();
    const move = (moveEvent: MouseEvent) =>
      applyGesture(
        moveEvent.clientX,
        moveEvent.clientY,
        moveEvent.shiftKey,
        moveEvent.altKey,
      );
    const end = () => {
      gesture.current = null;
      setActiveSnap(null);
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", end);
    };
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", end, { once: true });
  };
  const pointerDown = (
    event: React.PointerEvent<HTMLElement>,
    forcedHandle: ResizeHandle | null,
    forceGroup = false,
  ) => {
    if (event.pointerType === "mouse") return;
    if (
      store.getState().session.activeTool === "pen" ||
      store.getState().session.activeTool === "shape" ||
      store.getState().session.activeTool === "text"
    )
      return;
    const additive = event.shiftKey || event.metaKey || event.ctrlKey;
    const useGroup =
      forceGroup ||
      (forcedHandle !== null &&
        collectCanvasItems(store.getState().session.selectedItemIds).length > 1);
    if (!forcedHandle && !forceGroup) {
      const hit = itemAt(event.clientX, event.clientY);
      if (!hit) {
        beginMarquee(event.clientX, event.clientY, additive, event.pointerId);
        return;
      }
      if (additive) {
        focusItemAt(event.clientX, event.clientY, true);
        return;
      }
      const selected = store.getState().session.selectedItemIds;
      const keepGroup = selected.length > 1 && selected.includes(hit.id);
      if (!keepGroup) focusItemAt(event.clientX, event.clientY);
      if (
        keepGroup ||
        collectCanvasItems(store.getState().session.selectedItemIds).length > 1
      ) {
        if (!beginGroupGesture(event.clientX, event.clientY, null)) return;
        event.preventDefault();
        const move = (moveEvent: PointerEvent) => {
          if (moveEvent.pointerId === event.pointerId)
            applyGroupGesture(
              moveEvent.clientX,
              moveEvent.clientY,
              moveEvent.shiftKey,
              moveEvent.altKey,
            );
        };
        const end = (endEvent: PointerEvent) => {
          if (endEvent.pointerId !== event.pointerId) return;
          groupGesture.current = null;
          setActiveSnap(null);
          window.removeEventListener("pointermove", move);
          window.removeEventListener("pointerup", end);
          window.removeEventListener("pointercancel", end);
        };
        window.addEventListener("pointermove", move);
        window.addEventListener("pointerup", end);
        window.addEventListener("pointercancel", end);
        return;
      }
    }
    if (useGroup) {
      if (!beginGroupGesture(event.clientX, event.clientY, forcedHandle)) return;
      event.preventDefault();
      const move = (moveEvent: PointerEvent) => {
        if (moveEvent.pointerId === event.pointerId)
          applyGroupGesture(
            moveEvent.clientX,
            moveEvent.clientY,
            moveEvent.shiftKey,
            moveEvent.altKey,
          );
      };
      const end = (endEvent: PointerEvent) => {
        if (endEvent.pointerId !== event.pointerId) return;
        groupGesture.current = null;
        setActiveSnap(null);
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", end);
        window.removeEventListener("pointercancel", end);
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", end);
      window.addEventListener("pointercancel", end);
      return;
    }
    if (!forcedHandle && !focusItemAt(event.clientX, event.clientY)) return;
    if (!beginGesture(event.clientX, event.clientY, forcedHandle)) return;
    event.preventDefault();
    const move = (moveEvent: PointerEvent) => {
      if (moveEvent.pointerId === event.pointerId)
        applyGesture(
          moveEvent.clientX,
          moveEvent.clientY,
          moveEvent.shiftKey,
          moveEvent.altKey,
        );
    };
    const end = (endEvent: PointerEvent) => {
      if (endEvent.pointerId !== event.pointerId) return;
      gesture.current = null;
      setActiveSnap(null);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
  };
  return {
    mouseDown,
    pointerDown,
    itemSize,
    isAudioOnly,
    selectedCanvasItems,
    selectedCanvasBox,
    canvasSpacingBands,
    applyLayoutPositions,
    collectSnapGuides,
  };
};

export type CanvasGestures = ReturnType<typeof useCanvasGestures>;
