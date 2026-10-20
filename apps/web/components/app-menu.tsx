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
import {
  Menubar,
  MenubarCheckboxItem,
  MenubarContent,
  MenubarGroup,
  MenubarItem,
  MenubarLabel,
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
import { Input } from "@workspace/ui/components/input";
import AppPane from "./app-pane";
import { useMediaWorkflow } from "./media-workflow";
import type { OverlayKind } from "./editor-overlays";
import { BrambleMark } from "./bramble-mark";
import { matchesShortcut } from "@/lib/keyboard-shortcuts";
import {
  canFlipTimelineItem,
  flippedScalePatch,
  type FlipAxis,
} from "@/lib/item-flip";
import { ShortcutLabel } from "./shortcut-label";
import {
  filesFromDataTransfer,
  isEditableEventTarget,
  mediaPasteFocusForAction,
} from "@/lib/clipboard-media";
import { TRANSITIONS_ENABLED } from "@/lib/transitions";
import { useTheme } from "next-themes";
import { APP_THEMES, type AppThemeOption } from "./theme-provider";

const themeMatchesQuery = (option: AppThemeOption, normalized: string) => {
  if (!normalized) return true;
  const haystack =
    `${option.label} ${option.value.replaceAll("-", " ")} ${option.scheme}`.toLowerCase();
  return haystack.includes(normalized);
};

const applyThemeClass = (value: string) => {
  const root = document.documentElement;
  const option = APP_THEMES.find((theme) => theme.value === value);
  for (const theme of APP_THEMES) {
    root.classList.remove(theme.value);
  }
  root.classList.add(value);
  if (option) root.style.colorScheme = option.scheme;
};

const ThemeSubmenu = () => {
  const { theme = "classic", setTheme } = useTheme();
  const [query, setQuery] = React.useState("");
  const selectedThemeRef = React.useRef(theme);
  React.useEffect(() => {
    selectedThemeRef.current = theme;
  }, [theme]);
  const normalized = query.trim().toLowerCase();
  const darkThemes = APP_THEMES.filter(
    (option) => option.scheme === "dark" && themeMatchesQuery(option, normalized),
  );
  const lightThemes = APP_THEMES.filter(
    (option) => option.scheme === "light" && themeMatchesQuery(option, normalized),
  );
  const hasMatches = darkThemes.length > 0 || lightThemes.length > 0;
  const restoreSelectedTheme = () => applyThemeClass(selectedThemeRef.current);
  const previewTheme = (value: string) => {
    applyThemeClass(value);
  };
  const commitTheme = (value: string) => {
    selectedThemeRef.current = value;
    setTheme(value);
  };
  const handleThemeListBlur = (event: React.FocusEvent<HTMLDivElement>) => {
    const next = event.relatedTarget;
    if (next instanceof Node && event.currentTarget.contains(next)) return;
    restoreSelectedTheme();
  };
  return (
    <MenubarSub
      onOpenChange={(open) => {
        if (!open) {
          setQuery("");
          restoreSelectedTheme();
        }
      }}
    >
      <MenubarSubTrigger>Themes</MenubarSubTrigger>
      <MenubarSubContent className="w-max min-w-56">
        <div
          className="px-1 pb-1"
          onKeyDown={(event) => {
            if (
              event.key === "ArrowDown" ||
              event.key === "ArrowUp" ||
              event.key === "Enter" ||
              event.key === "Escape" ||
              event.key === "Tab"
            )
              return;
            event.stopPropagation();
          }}
        >
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search themes"
            aria-label="Search themes"
            autoComplete="off"
            autoFocus
            className="h-7 w-full text-xs"
          />
        </div>
        <MenubarSeparator />
        <MenubarRadioGroup value={theme} onValueChange={commitTheme}>
          <div
            className="max-h-64 overflow-x-hidden overflow-y-auto"
            onBlur={handleThemeListBlur}
          >
            {hasMatches ? (
              <>
                {darkThemes.length > 0 ? (
                  <>
                    <MenubarLabel className="text-[10px] uppercase tracking-wide text-muted-foreground">
                      Dark
                    </MenubarLabel>
                    {darkThemes.map((option) => (
                      <MenubarRadioItem
                        key={option.value}
                        value={option.value}
                        onFocus={() => previewTheme(option.value)}
                      >
                        {option.label}
                      </MenubarRadioItem>
                    ))}
                  </>
                ) : null}
                {darkThemes.length > 0 && lightThemes.length > 0 ? (
                  <MenubarSeparator />
                ) : null}
                {lightThemes.length > 0 ? (
                  <>
                    <MenubarLabel className="text-[10px] uppercase tracking-wide text-muted-foreground">
                      Light
                    </MenubarLabel>
                    {lightThemes.map((option) => (
                      <MenubarRadioItem
                        key={option.value}
                        value={option.value}
                        onFocus={() => previewTheme(option.value)}
                      >
                        {option.label}
                      </MenubarRadioItem>
                    ))}
                  </>
                ) : null}
              </>
            ) : (
              <p className="px-2 py-1.5 text-xs text-muted-foreground">
                No themes match
              </p>
            )}
          </div>
        </MenubarRadioGroup>
      </MenubarSubContent>
    </MenubarSub>
  );
};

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
  openCommandPalette,
}: {
  openOverlay(kind: Exclude<OverlayKind, null>): void;
  openCommandPalette(): void;
}) {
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
    openStaggerClips,
    packSelectedToTrackStart,
    duplicateSelected,
    pasteClipboardMedia,
    readClipboardMedia,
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
    handleBrowserEditShortcut,
    browserClipboard,
    timelineClipboard,
    setTimelineClipboard,
  } = useMediaWorkflow();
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
  const trim = (side: "start" | "end") => {
    if (!sequence) return;
    const at = timeToSeconds(store.getState().session.playhead);
    const commands: ProjectCommand[] = sequence.tracks.flatMap((track) =>
      track.items
        .filter((item) => selectedItemIds.includes(item.id))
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
  };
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
      if (isEditableEventTarget(event.target)) return;
      const run = (action: () => void) => {
        event.preventDefault();
        event.stopPropagation();
        action();
      };
      if (matchesShortcut(event, "project.save")) {
        run(() => void saveProject());
      } else if (matchesShortcut(event, "project.open")) {
        run(() => projectInput.current?.click());
      } else if (matchesShortcut(event, "media.import")) {
        run(() => mediaInput.current?.click());
      } else if (matchesShortcut(event, "project.export")) {
        run(() => openOverlay("export"));
      } else if (matchesShortcut(event, "project.new")) {
        run(() => openOverlay("new"));
      } else if (matchesShortcut(event, "edit.undo")) {
        run(() => store.undo());
      } else if (matchesShortcut(event, "edit.redo")) {
        run(() => store.redo());
      } else if (matchesShortcut(event, "edit.cut")) {
        run(cut);
      } else if (matchesShortcut(event, "edit.copy")) {
        run(copy);
      } else if (matchesShortcut(event, "edit.duplicate")) {
        run(duplicate);
      } else if (matchesShortcut(event, "edit.selectAll")) {
        run(selectAll);
      } else if (matchesShortcut(event, "clip.split")) {
        run(splitSelected);
      } else if (matchesShortcut(event, "clip.stagger")) {
        run(openStaggerClips);
      } else if (matchesShortcut(event, "clip.moveToTrackStart")) {
        run(packSelectedToTrackStart);
      } else if (matchesShortcut(event, "clip.flipHorizontal")) {
        run(() => flipSelected("x"));
      } else if (matchesShortcut(event, "clip.flipVertical")) {
        run(() => flipSelected("y"));
      } else if (matchesShortcut(event, "track.addVideo")) {
        run(() => addTrack());
      } else if (matchesShortcut(event, "track.addAudio")) {
        run(() => addTrack());
      } else if (matchesShortcut(event, "view.zoomIn")) {
        run(() =>
          store.updateSession({
            timelineZoom: Math.min(4, store.getState().session.timelineZoom + 0.25),
          }),
        );
      } else if (matchesShortcut(event, "view.zoomOut")) {
        run(() =>
          store.updateSession({
            timelineZoom: Math.max(0.5, store.getState().session.timelineZoom - 0.25),
          }),
        );
      } else if (matchesShortcut(event, "view.canvasZoomIn")) {
        run(() => {
          const zoom = store.getState().session.canvasZoom;
          store.updateSession({
            canvasFit: false,
            canvasZoom: Math.min(16, Math.max(0.05, zoom * 1.25)),
          });
        });
      } else if (matchesShortcut(event, "view.canvasZoomOut")) {
        run(() => {
          const zoom = store.getState().session.canvasZoom;
          store.updateSession({
            canvasFit: false,
            canvasZoom: Math.min(16, Math.max(0.05, zoom / 1.25)),
          });
        });
      } else if (matchesShortcut(event, "view.canvasZoom100")) {
        run(() =>
          store.updateSession({
            canvasFit: false,
            canvasZoom: 1,
            canvasPan: { x: 0, y: 0 },
          }),
        );
      } else if (matchesShortcut(event, "view.canvasFit")) {
        run(() =>
          store.updateSession({
            canvasFit: true,
            canvasPan: { x: 0, y: 0 },
          }),
        );
      } else if (matchesShortcut(event, "view.toggleRulers")) {
        run(() => {
          const next = !store.getState().session.showRulers;
          store.dispatch({ type: "project/settings", patch: { showRulers: next } });
          store.updateSession({ showRulers: next });
        });
      }
    };
    const onPaste = (event: ClipboardEvent) => {
      if (isEditableEventTarget(event.target)) return;
      const media = filesFromDataTransfer(event.clipboardData);
      if (media.length) {
        event.preventDefault();
        event.stopPropagation();
        void pasteClipboardMedia(media).then((handled) => {
          if (!handled) pasteClips();
        });
        return;
      }
      const browserPaste = handleBrowserEditShortcut("paste");
      if (browserPaste === true) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      if (browserPaste instanceof Promise) {
        event.preventDefault();
        event.stopPropagation();
        void browserPaste.then((handled) => {
          if (!handled) pasteClips();
        });
        return;
      }
      if (!timelineClipboard.length) return;
      event.preventDefault();
      event.stopPropagation();
      pasteClips();
    };
    // Capture phase so we beat browser UI for overridable chords (Save, Open, …).
    window.addEventListener("keydown", shortcut, true);
    window.addEventListener("paste", onPaste, true);
    return () => {
      window.removeEventListener("keydown", shortcut, true);
      window.removeEventListener("paste", onPaste, true);
    };
  }, [
    addTrack,
    timelineClipboard.length,
    copy,
    cut,
    duplicate,
    flipSelected,
    handleBrowserEditShortcut,
    openOverlay,
    paste,
    pasteClips,
    pasteClipboardMedia,
    saveProject,
    selectAll,
    splitSelected,
    openStaggerClips,
    packSelectedToTrackStart,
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
          <MenubarTrigger
            aria-label="Bramble"
            className="px-1.5 text-primary"
          >
            <BrambleMark className="h-5 w-auto" />
          </MenubarTrigger>
          <MenubarContent className="w-52">
            <MenubarItem onClick={() => openOverlay("about")}>
              About Bramble
            </MenubarItem>
          </MenubarContent>
        </MenubarMenu>
        <MenubarMenu>
          <MenubarTrigger>File</MenubarTrigger>
          <MenubarContent className="w-64">
            <MenubarGroup>
              <MenubarItem onClick={() => openOverlay("new")}>
                New Project
                <MenubarShortcut><ShortcutLabel id="project.new" /></MenubarShortcut>
              </MenubarItem>
              <MenubarItem onClick={() => projectInput.current?.click()}>
                Open Project…
                <MenubarShortcut><ShortcutLabel id="project.open" /></MenubarShortcut>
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
                <MenubarShortcut><ShortcutLabel id="project.save" /></MenubarShortcut>
              </MenubarItem>
            </MenubarGroup>
            <MenubarItem disabled={!project} onClick={() => openOverlay("settings")}>
              Project Settings…
            </MenubarItem>
            <MenubarSeparator />
            <MenubarGroup>
              <MenubarItem onClick={() => mediaInput.current?.click()}>
                Import Media…
                <MenubarShortcut><ShortcutLabel id="media.import" /></MenubarShortcut>
              </MenubarItem>
              <MenubarItem
                disabled={!sequence || exporting}
                onClick={() => openOverlay("export")}
              >
                Export…
                <MenubarShortcut><ShortcutLabel id="project.export" /></MenubarShortcut>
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
              <MenubarItem disabled={!canUndo} onClick={() => store.undo()}>
                Undo<MenubarShortcut><ShortcutLabel id="edit.undo" /></MenubarShortcut>
              </MenubarItem>
              <MenubarItem disabled={!canRedo} onClick={() => store.redo()}>
                Redo<MenubarShortcut><ShortcutLabel id="edit.redo" /></MenubarShortcut>
              </MenubarItem>
            </MenubarGroup>
            <MenubarSeparator />
            <MenubarGroup>
              <MenubarItem
                disabled={!selected.length && mediaPasteFocusForAction().pane !== "browser"}
                onClick={cut}
              >
                Cut<MenubarShortcut><ShortcutLabel id="edit.cut" /></MenubarShortcut>
              </MenubarItem>
              <MenubarItem
                disabled={!selected.length && mediaPasteFocusForAction().pane !== "browser"}
                onClick={copy}
              >
                Copy<MenubarShortcut><ShortcutLabel id="edit.copy" /></MenubarShortcut>
              </MenubarItem>
              <MenubarItem
                disabled={
                  !timelineClipboard.length &&
                  !browserClipboard &&
                  mediaPasteFocusForAction().pane !== "browser"
                }
                onClick={() => void paste()}
              >
                Paste<MenubarShortcut><ShortcutLabel id="edit.paste" /></MenubarShortcut>
              </MenubarItem>
              <MenubarItem
                disabled={!selected.length && mediaPasteFocusForAction().pane !== "browser"}
                onClick={duplicate}
              >
                Duplicate
                <MenubarShortcut><ShortcutLabel id="edit.duplicate" /></MenubarShortcut>
              </MenubarItem>
              <MenubarItem disabled={!selected.length} onClick={removeSelected}>
                Delete<MenubarShortcut><ShortcutLabel id="edit.delete" /></MenubarShortcut>
              </MenubarItem>
            </MenubarGroup>
            <MenubarSeparator />
            <MenubarItem disabled={!sequence} onClick={selectAll}>
              Select All
              <MenubarShortcut><ShortcutLabel id="edit.selectAll" /></MenubarShortcut>
            </MenubarItem>
          </MenubarContent>
        </MenubarMenu>
        <MenubarMenu>
          <MenubarTrigger>Clip</MenubarTrigger>
          <MenubarContent className="w-60">
            <MenubarItem disabled={!selected.length} onClick={splitSelected}>
              {selected.length > 1
                ? "Split All Clips at Playhead"
                : "Split at Playhead"}
              <MenubarShortcut><ShortcutLabel id="clip.split" /></MenubarShortcut>
            </MenubarItem>
            <MenubarItem
              disabled={selected.length < 2}
              onClick={openStaggerClips}
            >
              Stagger Clips…
              <MenubarShortcut><ShortcutLabel id="clip.stagger" /></MenubarShortcut>
            </MenubarItem>
            <MenubarItem
              disabled={!selected.length}
              onClick={packSelectedToTrackStart}
            >
              Move to Start of Track
              <MenubarShortcut>
                <ShortcutLabel id="clip.moveToTrackStart" />
              </MenubarShortcut>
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
            <MenubarItem
              disabled={!canFlipSelected}
              onClick={() => flipSelected("x")}
            >
              Flip Horizontal
              <MenubarShortcut><ShortcutLabel id="clip.flipHorizontal" /></MenubarShortcut>
            </MenubarItem>
            <MenubarItem
              disabled={!canFlipSelected}
              onClick={() => flipSelected("y")}
            >
              Flip Vertical
              <MenubarShortcut><ShortcutLabel id="clip.flipVertical" /></MenubarShortcut>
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
          </MenubarContent>
        </MenubarMenu>
        <MenubarMenu>
          <MenubarTrigger>Sequence</MenubarTrigger>
          <MenubarContent className="w-60">
            <MenubarItem onClick={() => addTrack()}>
              Add Track
              <MenubarShortcut><ShortcutLabel id="track.addVideo" /></MenubarShortcut>
            </MenubarItem>
            <MenubarItem onClick={deleteEmptyTracks}>Delete Empty Tracks</MenubarItem>
          </MenubarContent>
        </MenubarMenu>
        <MenubarMenu>
          <MenubarTrigger>View</MenubarTrigger>
          <MenubarContent className="w-64">
            <ThemeSubmenu />
            <MenubarSeparator />
            <MenubarCheckboxItem
              checked={snapping}
              onCheckedChange={(checked) => store.updateSession({ snapping: checked })}
            >
              Snapping
            </MenubarCheckboxItem>
            <MenubarCheckboxItem
              checked={showRulers}
              onCheckedChange={(checked) => {
                store.dispatch({
                  type: "project/settings",
                  patch: { showRulers: checked },
                });
                store.updateSession({ showRulers: checked });
              }}
            >
              Rulers
              <MenubarShortcut>
                <ShortcutLabel id="view.toggleRulers" />
              </MenubarShortcut>
            </MenubarCheckboxItem>
            <MenubarSeparator />
            <MenubarItem
              onClick={() =>
                store.updateSession({
                  timelineZoom: Math.min(4, timelineZoom + 0.25),
                })
              }
            >
              Sequence Zoom In
              <MenubarShortcut>
                <ShortcutLabel id="view.zoomIn" />
              </MenubarShortcut>
            </MenubarItem>
            <MenubarItem
              onClick={() =>
                store.updateSession({
                  timelineZoom: Math.max(0.5, timelineZoom - 0.25),
                })
              }
            >
              Sequence Zoom Out
              <MenubarShortcut>
                <ShortcutLabel id="view.zoomOut" />
              </MenubarShortcut>
            </MenubarItem>
            <MenubarItem
              onClick={() =>
                store.updateSession({ timelineZoom: 1, timelineScroll: { x: 0, y: 0 } })
              }
            >
              Fit Sequence to View
            </MenubarItem>
            <MenubarSeparator />
            <MenubarItem
              onClick={() => {
                const zoom = store.getState().session.canvasZoom;
                store.updateSession({
                  canvasFit: false,
                  canvasZoom: Math.min(16, Math.max(0.05, zoom * 1.25)),
                });
              }}
            >
              Canvas Zoom In
              <MenubarShortcut>
                <ShortcutLabel id="view.canvasZoomIn" />
              </MenubarShortcut>
            </MenubarItem>
            <MenubarItem
              onClick={() => {
                const zoom = store.getState().session.canvasZoom;
                store.updateSession({
                  canvasFit: false,
                  canvasZoom: Math.min(16, Math.max(0.05, zoom / 1.25)),
                });
              }}
            >
              Canvas Zoom Out
              <MenubarShortcut>
                <ShortcutLabel id="view.canvasZoomOut" />
              </MenubarShortcut>
            </MenubarItem>
            <MenubarItem
              onClick={() =>
                store.updateSession({
                  canvasFit: false,
                  canvasZoom: 1,
                  canvasPan: { x: 0, y: 0 },
                })
              }
            >
              Canvas Zoom to 100%
              <MenubarShortcut>
                <ShortcutLabel id="view.canvasZoom100" />
              </MenubarShortcut>
            </MenubarItem>
            <MenubarItem
              onClick={() =>
                store.updateSession({
                  canvasFit: true,
                  canvasPan: { x: 0, y: 0 },
                })
              }
            >
              Fit Canvas to View
              <MenubarShortcut>
                <ShortcutLabel id="view.canvasFit" />
              </MenubarShortcut>
            </MenubarItem>
          </MenubarContent>
        </MenubarMenu>
        <MenubarMenu>
          <MenubarTrigger>Playback</MenubarTrigger>
          <MenubarContent className="w-64">
            <MenubarGroup>
              <MenubarItem onClick={togglePlayback}>
                {playing ? "Pause" : "Play"}
                <MenubarShortcut>
                  <ShortcutLabel id="playback.toggle" />
                </MenubarShortcut>
              </MenubarItem>
              <MenubarItem
                onClick={() =>
                  store.updateSession({
                    playing: false,
                    playhead: secondsToTime(0),
                  })
                }
              >
                Go to Start
              </MenubarItem>
              <MenubarItem
                onClick={() =>
                  store.updateSession({
                    playing: false,
                    playhead: secondsToTime(sequenceDuration),
                  })
                }
              >
                Go to End
              </MenubarItem>
            </MenubarGroup>
            <MenubarSeparator />
            <MenubarGroup>
              <MenubarItem onClick={() => seekPlayheadBy(-1 / sequenceFps)}>
                Previous Frame
                <MenubarShortcut>
                  <ShortcutLabel id="playback.previousFrame" />
                </MenubarShortcut>
              </MenubarItem>
              <MenubarItem onClick={() => seekPlayheadBy(1 / sequenceFps)}>
                Next Frame
                <MenubarShortcut>
                  <ShortcutLabel id="playback.nextFrame" />
                </MenubarShortcut>
              </MenubarItem>
              <MenubarItem onClick={() => seekPlayheadBy(-10)}>
                Seek Backward 10s
                <MenubarShortcut>
                  <ShortcutLabel id="playback.seekBack" />
                </MenubarShortcut>
              </MenubarItem>
              <MenubarItem onClick={() => seekPlayheadBy(10)}>
                Seek Forward 10s
                <MenubarShortcut>
                  <ShortcutLabel id="playback.seekForward" />
                </MenubarShortcut>
              </MenubarItem>
              <MenubarItem onClick={() => seekPlayheadBy(-5)}>
                Seek Backward 5s
                <MenubarShortcut>
                  <ShortcutLabel id="playback.seekBackFine" />
                </MenubarShortcut>
              </MenubarItem>
              <MenubarItem onClick={() => seekPlayheadBy(5)}>
                Seek Forward 5s
                <MenubarShortcut>
                  <ShortcutLabel id="playback.seekForwardFine" />
                </MenubarShortcut>
              </MenubarItem>
            </MenubarGroup>
            <MenubarSeparator />
            <MenubarCheckboxItem
              checked={loopPlayback}
              onCheckedChange={(checked) =>
                store.updateSession({ loopPlayback: checked })
              }
            >
              Loop Playback
              <MenubarShortcut>
                <ShortcutLabel id="playback.loop" />
              </MenubarShortcut>
            </MenubarCheckboxItem>
          </MenubarContent>
        </MenubarMenu>
        <MenubarMenu>
          <MenubarTrigger>Help</MenubarTrigger>
          <MenubarContent className="w-52">
            <MenubarItem onClick={openCommandPalette}>
              Command Palette…
              <MenubarShortcut>
                <ShortcutLabel id="command.palette" />
              </MenubarShortcut>
            </MenubarItem>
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
