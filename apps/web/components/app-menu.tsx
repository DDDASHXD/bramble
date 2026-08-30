"use client";

import React from "react";
import {
  createId,
  secondsToTime,
  timeToSeconds,
  type ProjectCommand,
  type TimelineItem,
} from "@workspace/editor-core";
import { useEditorSelector, useEditorStore } from "@workspace/editor-core/react";
import {
  Menubar,
  MenubarCheckboxItem,
  MenubarContent,
  MenubarGroup,
  MenubarItem,
  MenubarMenu,
  MenubarRadioGroup,
  MenubarRadioItem,
  MenubarSeparator,
  MenubarShortcut,
  MenubarSub,
  MenubarSubContent,
  MenubarSubTrigger,
  MenubarTrigger,
} from "@workspace/ui/components/menubar";
import AppPane from "./app-pane";
import { useMediaWorkflow } from "./media-workflow";
import type { OverlayKind } from "./editor-overlays";
import { matchesShortcut, shortcutLabel } from "@/lib/keyboard-shortcuts";
import { useTheme } from "next-themes";
import { APP_THEMES } from "./theme-provider";

const AUTO_TRANSITION_KEY = "bramble:auto-transition:v1";

const download = (name: string, blob: Blob) => {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

export default function AppMenu({
  openOverlay,
}: {
  openOverlay(kind: Exclude<OverlayKind, null>): void;
}) {
  const store = useEditorStore();
  const { theme = "classic", setTheme } = useTheme();
  const state = useEditorSelector((snapshot) => snapshot);
  const {
    importFiles,
    addTrack,
    removeSelected,
    splitSelected,
    exportProject,
    exportFrame,
    exporting,
    exportProgress,
    saveProjectPackage,
    openProjectPackage,
    recentProjects,
    openRecentProject,
    assets,
    separateAudio,
    mergeAudioAndVideo,
  } = useMediaWorkflow();
  const mediaInput = React.useRef<HTMLInputElement>(null);
  const projectInput = React.useRef<HTMLInputElement>(null);
  const [clipboard, setClipboard] = React.useState<TimelineItem[]>([]);
  React.useEffect(() => {
    const saved = localStorage.getItem(AUTO_TRANSITION_KEY);
    if (saved !== null) store.updatePreferences({ autoTransition: saved === "true" });
  }, [store]);
  const project = state.project;
  const sequence = project?.sequences.find(
    (item) => item.id === state.session.activeSequenceId,
  );
  const selected = React.useMemo(
    () =>
      sequence?.tracks.flatMap((track) =>
        track.items.filter((item) => state.session.selectedItemIds.includes(item.id)),
      ) ?? [],
    [sequence, state.session.selectedItemIds],
  );
  const selectedMediaKinds = selected.map((item) => {
    const asset = item.assetId
      ? project?.assets.find((candidate) => candidate.id === item.assetId)
      : undefined;
    return asset?.kind === "media" ? asset.mediaKind : undefined;
  });
  const canSeparateAudio =
    selected.length === 1 &&
    selectedMediaKinds[0] === "video" &&
    Boolean(selected[0]?.assetId && assets.get(selected[0].assetId)?.waveform);
  const canMergeAudioAndVideo =
    selected.length === 2 &&
    selectedMediaKinds.includes("video") &&
    selectedMediaKinds.includes("audio");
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
  const openRecent = async (projectId: string) => {
    try {
      await openRecentProject(projectId);
    } catch (error) {
      window.alert(
        error instanceof Error ? error.message : "Could not open recent project.",
      );
    }
  };
  const copy = React.useCallback(() => {
    setClipboard(selected.map((item) => structuredClone(item)));
  }, [selected]);
  const paste = React.useCallback(() => {
    const current = store.getState();
    const active = current.project?.sequences.find(
      (item) => item.id === current.session.activeSequenceId,
    );
    if (!active || clipboard.length === 0) return;
    const target = active.tracks.find((track) => track.kind !== "audio");
    if (!target) return;
    const commands: ProjectCommand[] = clipboard.map((item, index) => ({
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
  }, [clipboard, store]);
  const cut = React.useCallback(() => {
    copy();
    removeSelected();
  }, [copy, removeSelected]);
  const duplicate = React.useCallback(() => {
    const current = store.getState();
    const active = current.project?.sequences.find(
      (item) => item.id === current.session.activeSequenceId,
    );
    if (!active || selected.length === 0) return;
    const target = active.tracks.find((track) => track.kind !== "audio");
    if (!target) return;
    store.transaction(
      selected.map((item, index) => ({
        type: "item/add" as const,
        sequenceId: active.id,
        trackId: target.id,
        item: {
          ...structuredClone(item),
          id: createId("ItemId"),
          range: {
            ...item.range,
            start: secondsToTime(
              timeToSeconds(item.range.start) +
                timeToSeconds(item.range.duration) +
                index * 0.1,
            ),
          },
        },
      })),
      { label: "Duplicate clips" },
    );
  }, [selected, store]);
  const selectAll = React.useCallback(() => {
    if (!sequence) return;
    const ids = sequence.tracks.flatMap((track) => track.items.map((item) => item.id));
    store.updateSession({ selectedItemIds: ids, focusedItemId: ids[0] ?? null });
  }, [sequence, store]);
  const trim = (side: "start" | "end") => {
    if (!sequence) return;
    const at = timeToSeconds(state.session.playhead);
    const commands: ProjectCommand[] = sequence.tracks.flatMap((track) =>
      track.items
        .filter((item) => state.session.selectedItemIds.includes(item.id))
        .flatMap((item) => {
          const start = timeToSeconds(item.range.start),
            end = start + timeToSeconds(item.range.duration);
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
  };
  const toggleEnabled = () => {
    if (!sequence) return;
    const commands: ProjectCommand[] = sequence.tracks.flatMap((track) =>
      track.items
        .filter((item) => state.session.selectedItemIds.includes(item.id))
        .map((item) => ({
          type: "item/update" as const,
          sequenceId: sequence.id,
          trackId: track.id,
          itemId: item.id,
          patch: { enabled: !item.enabled },
        })),
    );
    if (commands.length) store.transaction(commands, { label: "Toggle clips" });
  };
  const deleteEmptyTracks = () => {
    if (!sequence) return;
    const removable = sequence.tracks.filter(
      (track) =>
        track.items.length === 0 &&
        sequence.tracks.filter((candidate) => candidate.kind === track.kind).length > 1,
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
  };

  React.useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      if (
        event.target instanceof HTMLInputElement ||
        event.target instanceof HTMLTextAreaElement ||
        event.target instanceof HTMLSelectElement
      )
        return;
      if (matchesShortcut(event, "project.save")) {
        event.preventDefault();
        void saveProject();
      } else if (matchesShortcut(event, "project.open")) {
        event.preventDefault();
        projectInput.current?.click();
      } else if (matchesShortcut(event, "media.import")) {
        event.preventDefault();
        mediaInput.current?.click();
      } else if (matchesShortcut(event, "project.export")) {
        event.preventDefault();
        openOverlay("export");
      } else if (matchesShortcut(event, "project.new")) {
        event.preventDefault();
        openOverlay("new");
      } else if (matchesShortcut(event, "edit.undo")) {
        event.preventDefault();
        store.undo();
      } else if (matchesShortcut(event, "edit.redo")) {
        event.preventDefault();
        store.redo();
      } else if (matchesShortcut(event, "edit.cut")) {
        event.preventDefault();
        cut();
      } else if (matchesShortcut(event, "edit.copy")) {
        event.preventDefault();
        copy();
      } else if (matchesShortcut(event, "edit.paste")) {
        event.preventDefault();
        paste();
      } else if (matchesShortcut(event, "edit.duplicate")) {
        event.preventDefault();
        duplicate();
      } else if (matchesShortcut(event, "edit.selectAll")) {
        event.preventDefault();
        selectAll();
      } else if (matchesShortcut(event, "clip.split")) {
        event.preventDefault();
        splitSelected();
      } else if (matchesShortcut(event, "track.addVideo")) {
        event.preventDefault();
        addTrack();
      } else if (matchesShortcut(event, "track.addAudio")) {
        event.preventDefault();
        addTrack();
      } else if (matchesShortcut(event, "view.zoomIn")) {
        event.preventDefault();
        store.updateSession({
          timelineZoom: Math.min(4, store.getState().session.timelineZoom + 0.25),
        });
      } else if (matchesShortcut(event, "view.zoomOut")) {
        event.preventDefault();
        store.updateSession({
          timelineZoom: Math.max(0.5, store.getState().session.timelineZoom - 0.25),
        });
      }
    };
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, [
    addTrack,
    copy,
    cut,
    duplicate,
    openOverlay,
    paste,
    saveProject,
    selectAll,
    splitSelected,
    store,
  ]);

  return (
    <AppPane className="p-0">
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
      <Menubar className="border-0">
        <MenubarMenu>
          <MenubarTrigger>File</MenubarTrigger>
          <MenubarContent className="w-64">
            <MenubarGroup>
              <MenubarItem onClick={() => openOverlay("new")}>
                New Project
                <MenubarShortcut>{shortcutLabel("project.new")}</MenubarShortcut>
              </MenubarItem>
              <MenubarItem onClick={() => projectInput.current?.click()}>
                Open Project…
                <MenubarShortcut>{shortcutLabel("project.open")}</MenubarShortcut>
              </MenubarItem>
              <MenubarSub>
                <MenubarSubTrigger disabled={!recentProjects.length}>
                  Recent Projects
                </MenubarSubTrigger>
                <MenubarSubContent className="w-64">
                  {recentProjects.map((recent) => (
                    <MenubarItem
                      key={recent.id}
                      disabled={recent.id === project?.id}
                      onClick={() => void openRecent(recent.id)}
                    >
                      <span className="truncate">{recent.name}</span>
                    </MenubarItem>
                  ))}
                </MenubarSubContent>
              </MenubarSub>
              <MenubarItem disabled={!project} onClick={() => void saveProject()}>
                Save Project
                <MenubarShortcut>{shortcutLabel("project.save")}</MenubarShortcut>
              </MenubarItem>
            </MenubarGroup>
            <MenubarItem disabled={!project} onClick={() => openOverlay("settings")}>
              Project Settings…
            </MenubarItem>
            <MenubarSeparator />
            <MenubarGroup>
              <MenubarItem onClick={() => mediaInput.current?.click()}>
                Import Media…
                <MenubarShortcut>{shortcutLabel("media.import")}</MenubarShortcut>
              </MenubarItem>
              <MenubarItem
                disabled={!sequence || exporting}
                onClick={() => openOverlay("export")}
              >
                Export…
                <MenubarShortcut>{shortcutLabel("project.export")}</MenubarShortcut>
              </MenubarItem>
              <MenubarSub>
                <MenubarSubTrigger disabled={!sequence || exporting}>
                  Quick Export
                  {exporting ? ` (${Math.round(exportProgress * 100)}%)` : ""}
                </MenubarSubTrigger>
                <MenubarSubContent className="w-52">
                  <MenubarItem onClick={() => void exportProject()}>MP4</MenubarItem>
                  <MenubarItem onClick={() => void exportProject({ format: "gif" })}>
                    Animated GIF
                  </MenubarItem>
                  <MenubarItem onClick={() => void exportFrame()}>
                    Current Frame (PNG)
                  </MenubarItem>
                </MenubarSubContent>
              </MenubarSub>
            </MenubarGroup>
          </MenubarContent>
        </MenubarMenu>
        <MenubarMenu>
          <MenubarTrigger>Edit</MenubarTrigger>
          <MenubarContent className="w-56">
            <MenubarGroup>
              <MenubarItem disabled={!state.canUndo} onClick={() => store.undo()}>
                Undo<MenubarShortcut>{shortcutLabel("edit.undo")}</MenubarShortcut>
              </MenubarItem>
              <MenubarItem disabled={!state.canRedo} onClick={() => store.redo()}>
                Redo<MenubarShortcut>{shortcutLabel("edit.redo")}</MenubarShortcut>
              </MenubarItem>
            </MenubarGroup>
            <MenubarSeparator />
            <MenubarGroup>
              <MenubarItem disabled={!selected.length} onClick={cut}>
                Cut<MenubarShortcut>{shortcutLabel("edit.cut")}</MenubarShortcut>
              </MenubarItem>
              <MenubarItem disabled={!selected.length} onClick={copy}>
                Copy<MenubarShortcut>{shortcutLabel("edit.copy")}</MenubarShortcut>
              </MenubarItem>
              <MenubarItem disabled={!clipboard.length} onClick={paste}>
                Paste<MenubarShortcut>{shortcutLabel("edit.paste")}</MenubarShortcut>
              </MenubarItem>
              <MenubarItem disabled={!selected.length} onClick={duplicate}>
                Duplicate
                <MenubarShortcut>{shortcutLabel("edit.duplicate")}</MenubarShortcut>
              </MenubarItem>
              <MenubarItem disabled={!selected.length} onClick={removeSelected}>
                Delete<MenubarShortcut>{shortcutLabel("edit.delete")}</MenubarShortcut>
              </MenubarItem>
            </MenubarGroup>
            <MenubarSeparator />
            <MenubarItem disabled={!sequence} onClick={selectAll}>
              Select All
              <MenubarShortcut>{shortcutLabel("edit.selectAll")}</MenubarShortcut>
            </MenubarItem>
          </MenubarContent>
        </MenubarMenu>
        <MenubarMenu>
          <MenubarTrigger>Clip</MenubarTrigger>
          <MenubarContent className="w-60">
            <MenubarItem disabled={!selected.length} onClick={splitSelected}>
              Split at Playhead
              <MenubarShortcut>{shortcutLabel("clip.split")}</MenubarShortcut>
            </MenubarItem>
            <MenubarItem disabled={!selected.length} onClick={() => trim("start")}>
              Trim Start to Playhead
            </MenubarItem>
            <MenubarItem disabled={!selected.length} onClick={() => trim("end")}>
              Trim End to Playhead
            </MenubarItem>
            <MenubarSeparator />
            <MenubarItem disabled={!selected.length} onClick={toggleEnabled}>
              Enable / Disable Clip
            </MenubarItem>
            <MenubarSeparator />
            <MenubarItem
              disabled={!canSeparateAudio}
              onClick={() =>
                separateAudio().catch(reportMediaError("Could not separate audio."))
              }
            >
              Separate Audio
            </MenubarItem>
            <MenubarItem
              disabled={!canMergeAudioAndVideo}
              onClick={() =>
                mergeAudioAndVideo().catch(
                  reportMediaError("Could not merge audio and video."),
                )
              }
            >
              Merge Audio and Video
            </MenubarItem>
          </MenubarContent>
        </MenubarMenu>
        <MenubarMenu>
          <MenubarTrigger>Sequence</MenubarTrigger>
          <MenubarContent className="w-60">
            <MenubarItem onClick={() => addTrack()}>
              Add Track
              <MenubarShortcut>{shortcutLabel("track.addVideo")}</MenubarShortcut>
            </MenubarItem>
            <MenubarItem onClick={deleteEmptyTracks}>Delete Empty Tracks</MenubarItem>
            <MenubarSeparator />
            <MenubarCheckboxItem
              checked={state.preferences.autoTransition}
              onCheckedChange={(checked) => {
                store.updatePreferences({ autoTransition: checked });
                localStorage.setItem(AUTO_TRANSITION_KEY, String(checked));
              }}
            >
              Auto Transition
            </MenubarCheckboxItem>
          </MenubarContent>
        </MenubarMenu>
        <MenubarMenu>
          <MenubarTrigger>View</MenubarTrigger>
          <MenubarContent className="w-52">
            <MenubarSub>
              <MenubarSubTrigger>Themes</MenubarSubTrigger>
              <MenubarSubContent className="w-48">
                <MenubarRadioGroup value={theme} onValueChange={setTheme}>
                  {APP_THEMES.map((option) => (
                    <MenubarRadioItem key={option.value} value={option.value}>
                      {option.label}
                    </MenubarRadioItem>
                  ))}
                </MenubarRadioGroup>
              </MenubarSubContent>
            </MenubarSub>
            <MenubarSeparator />
            <MenubarCheckboxItem
              checked={state.session.snapping}
              onCheckedChange={(checked) => store.updateSession({ snapping: checked })}
            >
              Snapping
            </MenubarCheckboxItem>
            <MenubarSeparator />
            <MenubarItem
              onClick={() =>
                store.updateSession({
                  timelineZoom: Math.min(4, state.session.timelineZoom + 0.25),
                })
              }
            >
              Zoom In<MenubarShortcut>{shortcutLabel("view.zoomIn")}</MenubarShortcut>
            </MenubarItem>
            <MenubarItem
              onClick={() =>
                store.updateSession({
                  timelineZoom: Math.max(0.5, state.session.timelineZoom - 0.25),
                })
              }
            >
              Zoom Out<MenubarShortcut>{shortcutLabel("view.zoomOut")}</MenubarShortcut>
            </MenubarItem>
            <MenubarItem
              onClick={() =>
                store.updateSession({ timelineZoom: 1, timelineScroll: { x: 0, y: 0 } })
              }
            >
              Fit Sequence to View
            </MenubarItem>
          </MenubarContent>
        </MenubarMenu>
        <MenubarMenu>
          <MenubarTrigger>Playback</MenubarTrigger>
          <MenubarContent className="w-52">
            <MenubarCheckboxItem
              checked={state.session.loopPlayback}
              onCheckedChange={(checked) =>
                store.updateSession({ loopPlayback: checked })
              }
            >
              Loop Playback
            </MenubarCheckboxItem>
          </MenubarContent>
        </MenubarMenu>
        <MenubarMenu>
          <MenubarTrigger>Help</MenubarTrigger>
          <MenubarContent className="w-52">
            <MenubarItem onClick={() => openOverlay("shortcuts")}>
              Keyboard Shortcuts…
            </MenubarItem>
            <MenubarSeparator />
            <MenubarItem onClick={() => openOverlay("about")}>
              About Bramble
            </MenubarItem>
          </MenubarContent>
        </MenubarMenu>
      </Menubar>
    </AppPane>
  );
}
