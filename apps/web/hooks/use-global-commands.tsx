"use client";

import React from "react";
import {
  createId,
  secondsToTime,
  selectDestinationTrack,
  timeToSeconds,
  type ProjectCommand,
} from "@workspace/editor-core";
import { useEditorSelector, useEditorStore } from "@workspace/editor-core/react";
import { useTheme } from "next-themes";
import type { AppCommand } from "@/lib/app-commands";
import {
  canFlipTimelineItem,
  flippedScalePatch,
  type FlipAxis,
} from "@/lib/item-flip";
import {
  mediaPasteFocusForAction,
} from "@/lib/clipboard-media";
import { TRANSITIONS_ENABLED } from "@/lib/transitions";
import { APP_THEMES } from "@/components/theme-provider";
import { useMediaWorkflow } from "@/components/media-workflow";
import type { OverlayKind } from "@/components/editor-overlays";

const download = (name: string, blob: Blob) => {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

export const useGlobalCommands = ({
  openOverlay,
}: {
  openOverlay(kind: Exclude<OverlayKind, null>): void;
}) => {
  const store = useEditorStore();
  const project = useEditorSelector((snapshot) => snapshot.project);
  const canUndo = useEditorSelector((snapshot) => snapshot.canUndo);
  const canRedo = useEditorSelector((snapshot) => snapshot.canRedo);
  const activeSequenceId = useEditorSelector(
    (snapshot) => snapshot.session.activeSequenceId,
  );
  const selectedItemIds = useEditorSelector(
    (snapshot) => snapshot.session.selectedItemIds,
  );
  const rootSequenceId = useEditorSelector(
    (snapshot) => snapshot.project?.sequences[0]?.id ?? null,
  );
  const snapping = useEditorSelector((snapshot) => snapshot.session.snapping);
  const showRulers = useEditorSelector((snapshot) => snapshot.session.showRulers);
  const timelineZoom = useEditorSelector((snapshot) => snapshot.session.timelineZoom);
  const loopPlayback = useEditorSelector((snapshot) => snapshot.session.loopPlayback);
  const playing = useEditorSelector((snapshot) => snapshot.session.playing);
  const {
    importFiles,
    addTrack,
    removeSelected,
    splitSelected,
    packSelectedToTrackStart,
    duplicateSelected,
    pasteClipboardMedia,
    readClipboardMedia,
    exportProject,
    exportFrame,
    exporting,
    saveProjectPackage,
    openProjectPackage,
    assets,
    separateAudio,
    handleBrowserEditShortcut,
    browserClipboard,
    timelineClipboard,
    setTimelineClipboard,
    armTextTool,
    armPenTool,
    armShapeTool,
  } = useMediaWorkflow();
  const { theme = "classic", setTheme } = useTheme();
  const mediaInput = React.useRef<HTMLInputElement>(null);
  const projectInput = React.useRef<HTMLInputElement>(null);

  const sequence = project?.sequences.find(
    (item) => item.id === activeSequenceId,
  );
  const selected = React.useMemo(
    () =>
      sequence?.tracks.flatMap((track) =>
        track.items.filter((item) => selectedItemIds.includes(item.id)),
      ) ?? [],
    [sequence, selectedItemIds],
  );
  const sequenceDuration = React.useMemo(
    () =>
      Math.max(
        0,
        ...(sequence?.tracks.flatMap((track) =>
          track.items.map(
            (item) =>
              timeToSeconds(item.range.start) + timeToSeconds(item.range.duration),
          ),
        ) ?? [0]),
      ),
    [sequence],
  );
  const sequenceFps = sequence
    ? sequence.frameRate.numerator / sequence.frameRate.denominator
    : 25;

  const togglePlayback = React.useCallback(() => {
    const current = store.getState().session;
    if (!current.playing && timeToSeconds(current.playhead) >= sequenceDuration) {
      store.updateSession({ playhead: secondsToTime(0), playing: true });
      return;
    }
    store.updateSession({ playing: !current.playing });
  }, [sequenceDuration, store]);

  const seekPlayheadBy = React.useCallback(
    (deltaSeconds: number) => {
      store.updateSession({
        playing: false,
        playhead: secondsToTime(
          Math.max(
            0,
            Math.min(
              sequenceDuration,
              timeToSeconds(store.getState().session.playhead) + deltaSeconds,
            ),
          ),
        ),
      });
    },
    [sequenceDuration, store],
  );

  const canSeparateAudio = (() => {
    const item = selected[0];
    const assetId = item?.assetId;
    if (selected.length !== 1 || !item || !assetId) return false;
    const asset = project?.assets.find((candidate) => candidate.id === assetId);
    const sourceTrack = sequence?.tracks.find((track) =>
      track.items.some((candidate) => candidate.id === item.id),
    );
    return (
      sourceTrack?.kind !== "audio" &&
      asset?.kind === "media" &&
      asset.mediaKind === "video" &&
      Boolean(assets.get(assetId)?.waveform)
    );
  })();

  const reportMediaError = (fallback: string) => (error: unknown) =>
    window.alert(error instanceof Error ? error.message : fallback);

  const saveProject = React.useCallback(async () => {
    const current = store.getState().project;
    if (!current) return;
    try {
      download(
        `${current.name.replace(/[^a-z0-9-_]+/gi, "-") || "project"}.bramble`,
        await saveProjectPackage(),
      );
    } catch (error) {
      window.alert(error instanceof Error ? error.message : "Could not save project.");
    }
  }, [saveProjectPackage, store]);

  const openProject = async (file: File) => {
    try {
      await openProjectPackage(file);
    } catch (error) {
      window.alert(error instanceof Error ? error.message : "Could not open project.");
    }
  };

  const copy = React.useCallback(() => {
    if (handleBrowserEditShortcut("copy")) return;
    setTimelineClipboard(selected.map((item) => structuredClone(item)));
  }, [handleBrowserEditShortcut, selected, setTimelineClipboard]);

  const pasteClips = React.useCallback(() => {
    const current = store.getState();
    const active = current.project?.sequences.find(
      (item) => item.id === current.session.activeSequenceId,
    );
    if (!active || timelineClipboard.length === 0) return;
    const target = selectDestinationTrack(current);
    if (!target) return;
    const commands: ProjectCommand[] = timelineClipboard.map((item, index) => ({
      type: "item/add",
      sequenceId: active.id,
      trackId: target.id,
      item: {
        ...structuredClone(item),
        id: createId("ItemId"),
        range: {
          ...item.range,
          start: secondsToTime(timeToSeconds(current.session.playhead) + index * 0.1),
        },
      },
    }));
    store.transaction(commands, { label: "Paste clips" });
  }, [store, timelineClipboard]);

  const paste = React.useCallback(async () => {
    const browserPaste = handleBrowserEditShortcut("paste");
    if (browserPaste === true) return;
    if (browserPaste instanceof Promise && (await browserPaste)) return;
    const media = await readClipboardMedia();
    if (media.length && (await pasteClipboardMedia(media))) return;
    pasteClips();
  }, [
    handleBrowserEditShortcut,
    pasteClips,
    pasteClipboardMedia,
    readClipboardMedia,
  ]);

  const cut = React.useCallback(() => {
    if (handleBrowserEditShortcut("cut")) return;
    setTimelineClipboard(selected.map((item) => structuredClone(item)));
    removeSelected();
  }, [handleBrowserEditShortcut, removeSelected, selected, setTimelineClipboard]);

  const duplicate = React.useCallback(() => {
    const browserDuplicate = handleBrowserEditShortcut("duplicate");
    if (browserDuplicate === true) return;
    if (browserDuplicate instanceof Promise) {
      void browserDuplicate.then((handled) => {
        if (!handled) duplicateSelected();
      });
      return;
    }
    duplicateSelected();
  }, [duplicateSelected, handleBrowserEditShortcut]);

  const selectAll = React.useCallback(() => {
    if (handleBrowserEditShortcut("selectAll")) return;
    if (!sequence) return;
    const ids = sequence.tracks.flatMap((track) =>
      track.items
        .filter((item) => TRANSITIONS_ENABLED || item.kind !== "transition")
        .map((item) => item.id),
    );
    store.updateSession({
      selectedItemIds: ids,
      focusedItemId: ids[0] ?? null,
      selectedKeyframeIds: [],
    });
  }, [handleBrowserEditShortcut, sequence, store]);

  const clearSelection = React.useCallback(() => {
    const state = store.getState();
    if (state.session.selectedItemIds.length > 0) {
      store.updateSession({ selectedItemIds: [], focusedItemId: null });
      return;
    }
    if (
      state.session.activeSequenceId &&
      state.session.activeSequenceId !==
        state.project?.sequences[0]?.id &&
      mediaPasteFocusForAction().pane === "timeline"
    ) {
      store.popSequence();
    }
  }, [store]);

  const trim = React.useCallback(
    (side: "start" | "end") => {
      if (!sequence) return;
      const at = timeToSeconds(store.getState().session.playhead);
      const commands: ProjectCommand[] = sequence.tracks.flatMap((track) =>
        track.items
          .filter((item) => selectedItemIds.includes(item.id))
          .flatMap((item) => {
            const start = timeToSeconds(item.range.start);
            const end = start + timeToSeconds(item.range.duration);
            if (at <= start || at >= end) return [];
            return [
              {
                type: "item/trim",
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
              } satisfies ProjectCommand,
            ];
          }),
      );
      if (commands.length) store.transaction(commands, { label: `Trim ${side}` });
    },
    [selectedItemIds, sequence, store],
  );

  const toggleEnabled = React.useCallback(() => {
    if (!sequence) return;
    const commands: ProjectCommand[] = sequence.tracks.flatMap((track) =>
      track.items
        .filter((item) => selectedItemIds.includes(item.id))
        .map((item) => ({
          type: "item/update" as const,
          sequenceId: sequence.id,
          trackId: track.id,
          itemId: item.id,
          patch: { enabled: !item.enabled },
        })),
    );
    if (commands.length) store.transaction(commands, { label: "Toggle clips" });
  }, [selectedItemIds, sequence, store]);

  const flipSelected = React.useCallback(
    (axis: FlipAxis) => {
      if (!sequence || !project) return;
      const commands: ProjectCommand[] = sequence.tracks.flatMap((track) =>
        track.items
          .filter((item) => selectedItemIds.includes(item.id))
          .flatMap((item) => {
            const asset = item.assetId
              ? project.assets.find((candidate) => candidate.id === item.assetId)
              : undefined;
            if (
              !canFlipTimelineItem(item, {
                trackKind: track.kind,
                mediaKind:
                  asset?.kind === "media" ? asset.mediaKind : undefined,
              })
            )
              return [];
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
      if (commands.length)
        store.transaction(commands, {
          label: axis === "x" ? "Flip horizontal" : "Flip vertical",
        });
    },
    [project, selectedItemIds, sequence, store],
  );

  const canFlipSelected = selected.some((item) => {
    const track = sequence?.tracks.find((candidate) =>
      candidate.items.some((entry) => entry.id === item.id),
    );
    const asset = item.assetId
      ? project?.assets.find((candidate) => candidate.id === item.assetId)
      : undefined;
    return canFlipTimelineItem(item, {
      trackKind: track?.kind,
      mediaKind: asset?.kind === "media" ? asset.mediaKind : undefined,
    });
  });

  const deleteEmptyTracks = React.useCallback(() => {
    if (!sequence) return;
    const removable = sequence.tracks.filter(
      (track) =>
        track.items.length === 0 &&
        sequence.tracks.filter((candidate) => candidate.kind === track.kind).length >
          1,
    );
    if (removable.length)
      store.transaction(
        removable.map((track) => ({
          type: "track/remove",
          sequenceId: sequence.id,
          trackId: track.id,
        })),
        { label: "Delete empty tracks" },
      );
  }, [sequence, store]);

  const browserFocus = mediaPasteFocusForAction().pane === "browser";
  const hasClipboard =
    timelineClipboard.length > 0 || Boolean(browserClipboard) || browserFocus;

  const commands = React.useMemo((): AppCommand[] => {
    const list: AppCommand[] = [
      {
        id: "project.new",
        label: "New Project",
        category: "File",
        shortcutId: "project.new",
        keywords: "create",
        run: () => openOverlay("new"),
      },
      {
        id: "project.open",
        label: "Open Project…",
        category: "File",
        shortcutId: "project.open",
        run: () => projectInput.current?.click(),
      },
      {
        id: "project.save",
        label: "Save Project",
        category: "File",
        shortcutId: "project.save",
        enabled: Boolean(project),
        run: () => void saveProject(),
      },
      {
        id: "project.settings",
        label: "Project Settings…",
        category: "File",
        keywords: "preferences",
        enabled: Boolean(project),
        run: () => openOverlay("settings"),
      },
      {
        id: "media.import",
        label: "Import Media…",
        category: "File",
        shortcutId: "media.import",
        run: () => mediaInput.current?.click(),
      },
      {
        id: "project.export",
        label: "Export…",
        category: "File",
        shortcutId: "project.export",
        enabled: Boolean(sequence) && !exporting,
        run: () => openOverlay("export"),
      },
      {
        id: "project.exportMp4",
        label: "Quick Export MP4",
        category: "File",
        enabled: Boolean(sequence) && !exporting,
        run: () => void exportProject(),
      },
      {
        id: "project.exportGif",
        label: "Quick Export Animated GIF",
        category: "File",
        enabled: Boolean(sequence) && !exporting,
        run: () => void exportProject({ format: "gif" }),
      },
      {
        id: "project.exportFrame",
        label: "Export Current Frame (PNG)",
        category: "File",
        enabled: Boolean(sequence) && !exporting,
        run: () => void exportFrame(),
      },
      {
        id: "edit.undo",
        label: "Undo",
        category: "Edit",
        shortcutId: "edit.undo",
        enabled: canUndo,
        run: () => store.undo(),
      },
      {
        id: "edit.redo",
        label: "Redo",
        category: "Edit",
        shortcutId: "edit.redo",
        enabled: canRedo,
        run: () => store.redo(),
      },
      {
        id: "edit.cut",
        label: "Cut",
        category: "Edit",
        shortcutId: "edit.cut",
        enabled: selected.length > 0 || browserFocus,
        run: cut,
      },
      {
        id: "edit.copy",
        label: "Copy",
        category: "Edit",
        shortcutId: "edit.copy",
        enabled: selected.length > 0 || browserFocus,
        run: copy,
      },
      {
        id: "edit.paste",
        label: "Paste",
        category: "Edit",
        shortcutId: "edit.paste",
        enabled: hasClipboard,
        run: () => void paste(),
      },
      {
        id: "edit.duplicate",
        label: "Duplicate",
        category: "Edit",
        shortcutId: "edit.duplicate",
        enabled: selected.length > 0 || browserFocus,
        run: duplicate,
      },
      {
        id: "edit.delete",
        label: "Delete",
        category: "Edit",
        shortcutId: "edit.delete",
        enabled: selected.length > 0,
        run: removeSelected,
      },
      {
        id: "edit.selectAll",
        label: "Select All",
        category: "Edit",
        shortcutId: "edit.selectAll",
        enabled: Boolean(sequence),
        run: selectAll,
      },
      {
        id: "edit.clearSelection",
        label: "Clear Selection",
        category: "Edit",
        shortcutId: "edit.clearSelection",
        enabled:
          selectedItemIds.length > 0 ||
          (Boolean(activeSequenceId) &&
            activeSequenceId !== rootSequenceId &&
            mediaPasteFocusForAction().pane === "timeline"),
        run: clearSelection,
      },
      {
        id: "clip.split",
        label: "Split at Playhead",
        category: "Clip",
        shortcutId: "clip.split",
        enabled: selected.length > 0,
        run: splitSelected,
      },
      {
        id: "clip.moveToTrackStart",
        label: "Move to Start of Track",
        category: "Clip",
        shortcutId: "clip.moveToTrackStart",
        enabled: selected.length > 0,
        run: packSelectedToTrackStart,
      },
      {
        id: "clip.trimStart",
        label: "Trim Start to Playhead",
        category: "Clip",
        enabled: selected.length > 0,
        run: () => trim("start"),
      },
      {
        id: "clip.trimEnd",
        label: "Trim End to Playhead",
        category: "Clip",
        enabled: selected.length > 0,
        run: () => trim("end"),
      },
      {
        id: "clip.toggleEnabled",
        label: "Enable / Disable Clip",
        category: "Clip",
        enabled: selected.length > 0,
        run: toggleEnabled,
      },
      {
        id: "clip.flipHorizontal",
        label: "Flip Horizontal",
        category: "Clip",
        shortcutId: "clip.flipHorizontal",
        enabled: canFlipSelected,
        run: () => flipSelected("x"),
      },
      {
        id: "clip.flipVertical",
        label: "Flip Vertical",
        category: "Clip",
        shortcutId: "clip.flipVertical",
        enabled: canFlipSelected,
        run: () => flipSelected("y"),
      },
      {
        id: "clip.separateAudio",
        label: "Separate Audio",
        category: "Clip",
        enabled: canSeparateAudio,
        run: () =>
          separateAudio().catch(reportMediaError("Could not separate audio.")),
      },
      {
        id: "track.add",
        label: "Add Track",
        category: "Sequence",
        shortcutId: "track.addVideo",
        run: () => addTrack(),
      },
      {
        id: "track.deleteEmpty",
        label: "Delete Empty Tracks",
        category: "Sequence",
        run: deleteEmptyTracks,
      },
      {
        id: "tool.pointer",
        label: "Pointer Tool",
        category: "Tools",
        shortcutId: "tool.pointer",
        run: () => store.updateSession({ activeTool: "select" }),
      },
      {
        id: "tool.text",
        label: "Text Tool",
        category: "Tools",
        shortcutId: "tool.text",
        run: armTextTool,
      },
      {
        id: "tool.square",
        label: "Add Square",
        category: "Tools",
        shortcutId: "tool.square",
        run: () => armShapeTool("square"),
      },
      {
        id: "tool.circle",
        label: "Add Circle",
        category: "Tools",
        shortcutId: "tool.circle",
        run: () => armShapeTool("circle"),
      },
      {
        id: "tool.draw",
        label: "Draw Tool",
        category: "Tools",
        shortcutId: "tool.draw",
        run: armPenTool,
      },
      {
        id: "view.snapping",
        label: snapping ? "Disable Snapping" : "Enable Snapping",
        category: "View",
        keywords: "snap",
        run: () => store.updateSession({ snapping: !snapping }),
      },
      {
        id: "view.toggleRulers",
        label: showRulers ? "Hide Rulers" : "Show Rulers",
        category: "View",
        shortcutId: "view.toggleRulers",
        run: () => {
          const next = !store.getState().session.showRulers;
          store.dispatch({ type: "project/settings", patch: { showRulers: next } });
          store.updateSession({ showRulers: next });
        },
      },
      {
        id: "view.zoomIn",
        label: "Sequence Zoom In",
        category: "View",
        shortcutId: "view.zoomIn",
        run: () =>
          store.updateSession({
            timelineZoom: Math.min(4, timelineZoom + 0.25),
          }),
      },
      {
        id: "view.zoomOut",
        label: "Sequence Zoom Out",
        category: "View",
        shortcutId: "view.zoomOut",
        run: () =>
          store.updateSession({
            timelineZoom: Math.max(0.5, timelineZoom - 0.25),
          }),
      },
      {
        id: "view.fitSequence",
        label: "Fit Sequence to View",
        category: "View",
        run: () =>
          store.updateSession({ timelineZoom: 1, timelineScroll: { x: 0, y: 0 } }),
      },
      {
        id: "view.canvasZoomIn",
        label: "Canvas Zoom In",
        category: "View",
        shortcutId: "view.canvasZoomIn",
        run: () => {
          const zoom = store.getState().session.canvasZoom;
          store.updateSession({
            canvasFit: false,
            canvasZoom: Math.min(16, Math.max(0.05, zoom * 1.25)),
          });
        },
      },
      {
        id: "view.canvasZoomOut",
        label: "Canvas Zoom Out",
        category: "View",
        shortcutId: "view.canvasZoomOut",
        run: () => {
          const zoom = store.getState().session.canvasZoom;
          store.updateSession({
            canvasFit: false,
            canvasZoom: Math.min(16, Math.max(0.05, zoom / 1.25)),
          });
        },
      },
      {
        id: "view.canvasZoom100",
        label: "Canvas Zoom to 100%",
        category: "View",
        shortcutId: "view.canvasZoom100",
        run: () =>
          store.updateSession({
            canvasFit: false,
            canvasZoom: 1,
            canvasPan: { x: 0, y: 0 },
          }),
      },
      {
        id: "view.canvasFit",
        label: "Fit Canvas to View",
        category: "View",
        shortcutId: "view.canvasFit",
        run: () =>
          store.updateSession({
            canvasFit: true,
            canvasPan: { x: 0, y: 0 },
          }),
      },
      {
        id: "playback.toggle",
        label: playing ? "Pause" : "Play",
        category: "Playback",
        shortcutId: "playback.toggle",
        keywords: "play pause toggle",
        run: togglePlayback,
      },
      {
        id: "playback.goToStart",
        label: "Go to Start",
        category: "Playback",
        run: () =>
          store.updateSession({
            playing: false,
            playhead: secondsToTime(0),
          }),
      },
      {
        id: "playback.goToEnd",
        label: "Go to End",
        category: "Playback",
        run: () =>
          store.updateSession({
            playing: false,
            playhead: secondsToTime(sequenceDuration),
          }),
      },
      {
        id: "playback.previousFrame",
        label: "Previous Frame",
        category: "Playback",
        shortcutId: "playback.previousFrame",
        run: () => seekPlayheadBy(-1 / sequenceFps),
      },
      {
        id: "playback.nextFrame",
        label: "Next Frame",
        category: "Playback",
        shortcutId: "playback.nextFrame",
        run: () => seekPlayheadBy(1 / sequenceFps),
      },
      {
        id: "playback.seekBack",
        label: "Seek Backward 10s",
        category: "Playback",
        shortcutId: "playback.seekBack",
        run: () => seekPlayheadBy(-10),
      },
      {
        id: "playback.seekForward",
        label: "Seek Forward 10s",
        category: "Playback",
        shortcutId: "playback.seekForward",
        run: () => seekPlayheadBy(10),
      },
      {
        id: "playback.seekBackFine",
        label: "Seek Backward 5s",
        category: "Playback",
        shortcutId: "playback.seekBackFine",
        run: () => seekPlayheadBy(-5),
      },
      {
        id: "playback.seekForwardFine",
        label: "Seek Forward 5s",
        category: "Playback",
        shortcutId: "playback.seekForwardFine",
        run: () => seekPlayheadBy(5),
      },
      {
        id: "playback.loop",
        label: loopPlayback ? "Disable Loop Playback" : "Enable Loop Playback",
        category: "Playback",
        shortcutId: "playback.loop",
        run: () => store.updateSession({ loopPlayback: !loopPlayback }),
      },
      {
        id: "help.shortcuts",
        label: "Keyboard Shortcuts…",
        category: "Help",
        run: () => openOverlay("shortcuts"),
      },
      {
        id: "help.about",
        label: "About Bramble",
        category: "Help",
        run: () => openOverlay("about"),
      },
    ];

    for (const option of APP_THEMES) {
      list.push({
        id: `theme.${option.value}`,
        label: `Theme: ${option.label}`,
        category: "Theme",
        keywords: `${option.label} ${option.value.replaceAll("-", " ")} appearance`,
        enabled: theme !== option.value,
        run: () => setTheme(option.value),
      });
    }

    return list;
  }, [
    addTrack,
    armPenTool,
    armShapeTool,
    armTextTool,
    browserFocus,
    canFlipSelected,
    canRedo,
    canSeparateAudio,
    canUndo,
    clearSelection,
    copy,
    cut,
    deleteEmptyTracks,
    duplicate,
    exportFrame,
    exportProject,
    exporting,
    flipSelected,
    hasClipboard,
    loopPlayback,
    openOverlay,
    paste,
    playing,
    project,
    removeSelected,
    saveProject,
    selectAll,
    selected.length,
    selectedItemIds.length,
    sequence,
    activeSequenceId,
    rootSequenceId,
    sequenceDuration,
    sequenceFps,
    seekPlayheadBy,
    separateAudio,
    setTheme,
    showRulers,
    snapping,
    splitSelected,
    store,
    theme,
    timelineZoom,
    toggleEnabled,
    togglePlayback,
    trim,
  ]);

  const fileInputs = (
    <>
      <input
        ref={mediaInput}
        hidden
        multiple
        type="file"
        accept="video/*,audio/*,image/*,.svg"
        onChange={(event) => {
          if (event.target.files) void importFiles(event.target.files);
          event.target.value = "";
        }}
      />
      <input
        ref={projectInput}
        hidden
        type="file"
        accept=".bramble,.skx,application/json"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void openProject(file);
          event.target.value = "";
        }}
      />
    </>
  );

  return { commands, fileInputs };
};
