"use client";

import React from "react";
import {
  disablePathAnimation,
  drawingSize,
  vectorSceneSize,
  enablePathAnimation,
  evaluateTimelineItem,
  isPathAnimated,
  isTransitionItem,
  keyframePointId,
  secondsToTime,
  selectActiveSequence,
  selectFocusedItem,
  stripEffectKeyframes,
  timeToSeconds,
  upsertKeyframeAtTime,
  type FlipAxis,
  type JsonValue,
  type TimelineItem,
} from "@workspace/editor-core";
import { useEditorSelector, useEditorStore } from "@workspace/editor-core/react";
import { textItemSize } from "@workspace/renderer";
import {
  createEffectInstance,
  getEffectDefinition,
  isEffectDrag,
  parseEffectDrag,
  removeEffectInstance,
  setEffectEnabled,
} from "@workspace/renderer";
import { actions } from "@/lib/actions";
import { formatTimecode } from "@/lib/timecode";
import { useMediaWorkflow } from "../../media-workflow";
import { useShortcutLabel } from "../../shortcut-label";
import { patchSequenceSettings } from "../sequence-properties";
import { KeyframeEasingSelect, KeyframeLane } from "./keyframe-lane";
import { EffectPropertyRows } from "./property-rows";
import {
  RULER_HEIGHT,
  TREE_WIDTH,
  buildEffectTree,
  buildSequenceTree,
  flattenVisible,
  type EffectGroup,
  type EffectProperty,
  type EffectsPanelMode,
} from "./schema";
import { patchForPropertyValue, sequencePatchForPath } from "./values";

export const EffectsPanel = ({
  mode = "animated",
}: {
  mode?: EffectsPanelMode;
}) => {
  const store = useEditorStore();
  const { assets, separateAudio, patchItem } = useMediaWorkflow();
  const item = useEditorSelector(selectFocusedItem);
  const sequence = useEditorSelector(selectActiveSequence);
  const nestedSequence = useEditorSelector((state) => {
    if (item?.kind !== "composition" || !item.sequenceId) return null;
    return (
      state.project?.sequences.find(
        (candidate) => candidate.id === item.sequenceId,
      ) ?? null
    );
  });
  const projectAssets = useEditorSelector((state) => state.project?.assets);
  const track = sequence?.tracks.find((candidate) =>
    candidate.items.some((entry) => entry.id === item?.id),
  );
  const playhead = useEditorSelector((state) =>
    timeToSeconds(state.session.playhead),
  );
  const selectedKeyframeIds = useEditorSelector(
    (state) => state.session.selectedKeyframeIds,
  );
  const [expanded, setExpanded] = React.useState<Set<string>>(
    () =>
      new Set([
        "motion",
        "crop",
        "audio",
        "text",
        "shape",
        "drawing",
        "alignment",
        "sequence",
        "transitions",
      ]),
  );
  const [collapsedEffects, setCollapsedEffects] = React.useState<Set<string>>(
    () => new Set(),
  );
  const treeScrollRef = React.useRef<HTMLDivElement>(null);
  const keyframeScrollRef = React.useRef<HTMLDivElement>(null);
  const syncingVerticalScroll = React.useRef(false);
  const [effectDropActive, setEffectDropActive] = React.useState(false);
  const flipHorizontalShortcut = useShortcutLabel(actions.timeline.clips.flipHorizontal);
  const flipVerticalShortcut = useShortcutLabel(actions.timeline.clips.flipVertical);
  const animated = mode === "animated";

  const acceptEffectDrop = React.useCallback(
    (event: React.DragEvent) => {
      if (!isEffectDrag(event.dataTransfer.types)) return false;
      event.preventDefault();
      event.dataTransfer.dropEffect = "copy";
      return true;
    },
    [],
  );

  const addDroppedEffect = React.useCallback(
    (event: React.DragEvent) => {
      event.preventDefault();
      event.stopPropagation();
      setEffectDropActive(false);
      if (!item || !sequence || !track || isTransitionItem(item)) return;
      const definitionId = parseEffectDrag(event.dataTransfer);
      if (!definitionId) return;
      const effect = createEffectInstance(definitionId);
      if (!effect) return;
      const definition = getEffectDefinition(definitionId);
      store.dispatch(
        {
          type: "effect/add",
          sequenceId: sequence.id,
          trackId: track.id,
          itemId: item.id,
          effect,
        },
        { label: `Add ${definition?.name ?? "effect"}` },
      );
      setCollapsedEffects((current) => {
        const next = new Set(current);
        next.delete(`applied-effect:${effect.id}`);
        return next;
      });
    },
    [item, sequence, store, track],
  );

  const itemEffects = item?.effects;
  const treeExpanded = React.useMemo(() => {
    const next = new Set(expanded);
    for (const effect of itemEffects ?? []) {
      const id = `applied-effect:${effect.id}`;
      if (!collapsedEffects.has(id)) next.add(id);
    }
    return next;
  }, [collapsedEffects, expanded, itemEffects]);

  const settingsSequence =
    item?.kind === "composition" && nestedSequence
      ? nestedSequence
      : !item
        ? sequence
        : null;

  const duration = item
    ? Math.max(0.001, timeToSeconds(item.range.duration))
    : 1;
  const sequenceFps = sequence
    ? sequence.frameRate.numerator / Math.max(1, sequence.frameRate.denominator)
    : 25;
  const formatClipTime = (seconds: number) =>
    formatTimecode(seconds, sequenceFps);
  const syncVerticalScroll = React.useCallback(
    (source: "tree" | "keyframe", scrollTop: number) => {
      if (syncingVerticalScroll.current) return;
      syncingVerticalScroll.current = true;
      if (source === "tree") {
        const pane = keyframeScrollRef.current;
        if (pane) pane.scrollTop = scrollTop;
      } else {
        const pane = treeScrollRef.current;
        if (pane) pane.scrollTop = scrollTop;
      }
      requestAnimationFrame(() => {
        syncingVerticalScroll.current = false;
      });
    },
    [],
  );
  if (!item && animated)
    return (
      <div className="flex flex-1 items-center justify-center p-4 text-center text-[11px] text-muted-foreground">
        Select a clip to edit controls. Drop effects onto a timeline clip or
        here when a clip is open.
      </div>
    );

  if (!item && !sequence)
    return (
      <div className="flex flex-1 items-center justify-center p-4 text-center text-[11px] text-muted-foreground">
        Select a timeline or canvas element to edit it.
      </div>
    );

  const focusedAsset = item?.assetId
    ? projectAssets?.find((asset) => asset.id === item.assetId)
    : undefined;
  const isAudioOnly = Boolean(
    item &&
      item.kind === "clip" &&
      (track?.kind === "audio" ||
        (focusedAsset?.kind === "media" && focusedAsset.mediaKind === "audio")),
  );
  const canSeparateAudio = Boolean(
    item &&
      item.kind === "clip" &&
      track?.kind !== "audio" &&
      focusedAsset?.kind === "media" &&
      focusedAsset.mediaKind === "video" &&
      item.assetId &&
      assets.get(item.assetId)?.waveform,
  );

  const clipStart = item ? timeToSeconds(item.range.start) : 0;
  const localTime = item
    ? Math.max(0, Math.min(duration, playhead - clipStart))
    : 0;
  const displayedItem =
    item && sequence
      ? evaluateTimelineItem(item, clipStart + localTime)
      : null;
  const textSize =
    displayedItem?.kind === "text"
      ? textItemSize(displayedItem)
      : { width: 0, height: 0 };

  const tree = item
    ? buildEffectTree(item, {
        isAudioOnly,
        canSeparateAudio,
        textSizingFixed: (item.text?.sizing ?? "auto") === "fixed",
        includeNestedSequence: Boolean(nestedSequence),
      })
    : buildSequenceTree();
  const rows = flattenVisible(tree, treeExpanded);
  const playheadLocal = localTime;
  const playheadInClip =
    Boolean(item) && playhead >= clipStart && playhead <= clipStart + duration;

  const patch = (next: Partial<Omit<TimelineItem, "id">>) => {
    if (!item || !sequence || !track) return;
    patchItem(sequence.id, track.id, item.id, next, {
      mergeKey: `effects:${item.id}`,
    });
  };

  const putKeyframe = (path: string, value: JsonValue) => {
    if (!item) return;
    const selectedTarget = [...selectedKeyframeIds]
      .reverse()
      .map((key) => key.split("|"))
      .find(
        ([selectedItemId, selectedPath]) =>
          selectedItemId === item.id && selectedPath === path,
      );
    const selectedTime = selectedTarget ? Number(selectedTarget[2]) : Number.NaN;
    const targetTime = Number.isFinite(selectedTime) ? selectedTime : localTime;
    patch({
      keyframes: upsertKeyframeAtTime(item, path, targetTime, value),
    });
  };

  const removeKeyframeAtPlayhead = (path: string) => {
    if (!item) return;
    const frames = (item.keyframes?.[path] ?? []).filter(
      (frame) => Math.abs(timeToSeconds(frame.time) - localTime) >= 0.0005,
    );
    const next = { ...item.keyframes };
    if (frames.length) next[path] = frames;
    else delete next[path];
    patch({ keyframes: Object.keys(next).length ? next : undefined });
    store.updateSession({
      selectedKeyframeIds: selectedKeyframeIds.filter(
        (key) =>
          key !== keyframePointId(item.id, path, secondsToTime(localTime)),
      ),
    });
  };

  const toggleAnimation = (path: string) => {
    if (!item) return;
    if (isPathAnimated(item, path)) {
      const next = disablePathAnimation(item, path, localTime);
      patch(next);
      store.updateSession({
        selectedKeyframeIds: selectedKeyframeIds.filter(
          (key) => !key.startsWith(`${item.id}|${path}|`),
        ),
      });
      return;
    }
    patch(enablePathAnimation(item, path, localTime));
  };

  const setSequencePropertyValue = (property: EffectProperty, raw: JsonValue) => {
    if (!settingsSequence) return;
    const value =
      property.displayScale && typeof raw === "number"
        ? raw / property.displayScale
        : raw;
    const next = sequencePatchForPath(property.path, value);
    if (!next) return;
    const labels: Record<string, string> = {
      name: "Rename sequence",
      width: "Sequence width",
      height: "Sequence height",
      frameRate: "Sequence frame rate",
      sampleRate: "Sequence sample rate",
      background: "Sequence background",
      transparentBackground: "Sequence transparency",
    };
    const key = property.path.replace("sequence.", "");
    patchSequenceSettings(store, settingsSequence, next, labels[key] ?? "Update sequence");
  };

  const setPropertyValue = (property: EffectProperty, raw: JsonValue) => {
    if (property.path.startsWith("sequence.")) {
      setSequencePropertyValue(property, raw);
      return;
    }
    if (!item) return;
    const value =
      property.displayScale && typeof raw === "number"
        ? raw / property.displayScale
        : raw;
    const next = patchForPropertyValue(item, property.path, value);
    if (isPathAnimated(item, property.path) && property.animatable !== false) {
      patch({
        ...next,
        keyframes: upsertKeyframeAtTime(item, property.path, localTime, value),
      });
      return;
    }
    patch(next);
  };

  const alignClip = (
    axis: "horizontal" | "vertical",
    alignment: "start" | "center" | "end",
  ) => {
    if (!item || !displayedItem) return;
    const shapeData = displayedItem.shape?.data as
      | { width?: number; height?: number }
      | undefined;
    const drawnSize =
      item.kind === "drawing" ? drawingSize(displayedItem.drawing) : null;
    const vectorSize = item.kind === "vector" ? vectorSceneSize(displayedItem.vector) : null;
    const clipWidth =
      item.kind === "vector"
        ? vectorSize!.width
        : item.kind === "text"
          ? textSize.width
          : item.kind === "shape"
            ? (shapeData?.width ?? 340)
            : item.kind === "drawing"
              ? drawnSize!.width
              : focusedAsset?.kind === "media"
                ? (focusedAsset.metadata?.width ?? 400)
                : 400;
    const clipHeight =
      item.kind === "vector"
        ? vectorSize!.height
        : item.kind === "text"
          ? textSize.height
          : item.kind === "shape"
            ? (shapeData?.height ?? 340)
            : item.kind === "drawing"
              ? drawnSize!.height
              : focusedAsset?.kind === "media"
                ? (focusedAsset.metadata?.height ?? 225)
                : 225;
    const align =
      axis === "horizontal"
        ? alignment === "start"
          ? actions.timeline.clips.alignLeft
          : alignment === "center"
            ? actions.timeline.clips.alignCenter
            : actions.timeline.clips.alignRight
        : alignment === "start"
          ? actions.timeline.clips.alignTop
          : alignment === "center"
            ? actions.timeline.clips.alignMiddle
            : actions.timeline.clips.alignBottom;
    align({ width: clipWidth, height: clipHeight }, item.id);
  };

  const flipClip = (axis: FlipAxis) => {
    if (!item) return;
    if (axis === "x") actions.timeline.clips.flipHorizontal([item.id]);
    else actions.timeline.clips.flipVertical([item.id]);
  };
  const removeAppliedEffect = (effectId: string) => {
    if (!item) return;
    patch({
      effects: removeEffectInstance(item.effects ?? [], effectId),
      keyframes: stripEffectKeyframes(item.keyframes, effectId),
    });
  };

  const toggleAppliedEffect = (effectId: string, enabled: boolean) => {
    if (!item) return;
    patch({ effects: setEffectEnabled(item.effects ?? [], effectId, enabled) });
  };

  const toggleGroup = (node: EffectGroup) => {
    if (node.appliedEffectId) {
      setCollapsedEffects((current) => {
        const next = new Set(current);
        if (next.has(node.id)) next.delete(node.id);
        else next.add(node.id);
        return next;
      });
      return;
    }
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(node.id)) next.delete(node.id);
      else next.add(node.id);
      return next;
    });
  };
  const headerTitle = item
    ? item.name
    : (sequence?.name ?? "Sequence");
  const headerSubtitle = item
    ? animated
      ? `${formatClipTime(0)} – ${formatClipTime(duration)}`
      : item.kind
    : "Sequence settings";

  const canDropEffects = Boolean(
    item && sequence && track && !isTransitionItem(item),
  );

  return (
    <div
      className={`flex h-full min-h-0 flex-col ${effectDropActive ? "ring-2 ring-inset ring-primary" : ""}`}
      onDragEnter={(event) => {
        if (canDropEffects && acceptEffectDrop(event)) setEffectDropActive(true);
      }}
      onDragOver={(event) => {
        if (canDropEffects) acceptEffectDrop(event);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node))
          setEffectDropActive(false);
      }}
      onDrop={canDropEffects ? addDroppedEffect : undefined}
    >
      <div className="flex items-center justify-between gap-2 border-b border-border px-3 py-1.5">
        <div className="min-w-0">
          <p className="truncate text-xs font-semibold text-foreground">
            {headerTitle}
          </p>
          <p
            className={`text-[10px] text-muted-foreground ${!animated && item ? "uppercase" : ""}`}
          >
            {headerSubtitle}
          </p>
        </div>
        <KeyframeEasingSelect
          animated={animated}
          item={item}
          sequence={sequence}
          selectedKeyframeIds={selectedKeyframeIds}
          store={store}
        />
      </div>
      <div className="flex min-h-0 min-w-0 flex-1 overflow-hidden">
        <div
          ref={treeScrollRef}
          className={`min-h-0 overflow-y-auto ${animated ? "shrink-0 border-r border-border" : "min-w-0 flex-1"}`}
          style={animated ? { width: TREE_WIDTH } : undefined}
          onScroll={
            animated
              ? (event) =>
                  syncVerticalScroll("tree", event.currentTarget.scrollTop)
              : undefined
          }
        >
          {animated ? (
            <div
              style={{ height: RULER_HEIGHT }}
              className="sticky top-0 z-20 border-b border-border bg-card"
            />
          ) : null}
          <EffectPropertyRows
            rows={rows}
            animated={animated}
            treeExpanded={treeExpanded}
            toggleGroup={toggleGroup}
            toggleAppliedEffect={toggleAppliedEffect}
            removeAppliedEffect={removeAppliedEffect}
            item={item}
            settingsSequence={settingsSequence}
            displayedItem={displayedItem}
            textSize={textSize}
            localTime={localTime}
            toggleAnimation={toggleAnimation}
            removeKeyframeAtPlayhead={removeKeyframeAtPlayhead}
            putKeyframe={putKeyframe}
            sequence={sequence}
            track={track}
            store={store}
            setPropertyValue={setPropertyValue}
            separateAudio={separateAudio}
            flipHorizontalShortcut={flipHorizontalShortcut}
            flipVerticalShortcut={flipVerticalShortcut}
            flipClip={flipClip}
            alignClip={alignClip}
          />
        </div>
        <KeyframeLane
          animated={animated}
          item={item}
          duration={duration}
          clipStart={clipStart}
          playheadLocal={playheadLocal}
          playheadInClip={playheadInClip}
          sequenceFps={sequenceFps}
          rows={rows}
          selectedKeyframeIds={selectedKeyframeIds}
          store={store}
          patch={patch}
          treeScrollRef={treeScrollRef}
          keyframeScrollRef={keyframeScrollRef}
          syncVerticalScroll={syncVerticalScroll}
        />
      </div>
    </div>
  );
};
