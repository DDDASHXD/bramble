"use client";

import React from "react";
import {
  collectDescendantAssetIds,
  compositionItemsReferencing,
  createId,
  defaultTransform,
  secondsToTime,
  selectDestinationTrack,
  selectOrderedTracks,
  selectRootSequence,
  sequenceDuration,
  timeToSeconds,
  validateProject,
  wouldCreateSequenceCycle,
  type AssetId,
  type AssetFolder,
  type AssetNode,
  type GraphicAsset,
  type MediaAsset,
  type EditorProject,
  type PenPath,
  type Sequence,
  type SequenceAsset,
  type SequenceId,
  type ShapeGeometry,
  type TextContent,
  type TrackId,
  type TimelineItem,
  type ProjectCommand,
  type ItemId,
} from "@workspace/editor-core";
import {
  makeEmptyTracks,
  makeSequence,
  sequenceSettingsFromProject,
  sequenceSettingsFromSequence,
} from "./project-utils";
import { useEditorSelector, useEditorStore } from "@workspace/editor-core/react";
import { FfmpegClient, fetchBytes, toBlobUrl } from "@/lib/ffmpeg-client";
import { VideoFrameSource } from "@/lib/video-frame-source";
import { VideoElementPreview } from "@/lib/video-element-preview";
import { AnimatedImageFrameSource } from "@/lib/animated-image-frame-source";
import { analyzeAudioWaveform, type AudioWaveform } from "@/lib/audio-waveform";
import {
  filesFromClipboardItems,
  mediaPasteFocusForAction,
  rememberMediaPasteFocus,
} from "@/lib/clipboard-media";
import { clipTransitionFades, commandsForRemovingItems } from "@/lib/transitions";
import { leftmostFitStart } from "@/lib/pack-clips";
import { strFromU8, strToU8, unzip, zip } from "fflate";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@workspace/ui/components/alert-dialog";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@workspace/ui/components/dialog";
import { Button } from "@workspace/ui/components/button";
import { Input } from "@workspace/ui/components/input";

export type RuntimeAsset = {
  file: File;
  url: string;
  duration: number;
  width: number;
  height: number;
  frameSource?: VideoFrameSource | AnimatedImageFrameSource;
  /** Browser video element for interactive scrub/play preview. */
  videoPreview?: VideoElementPreview;
  thumbnail?: string;
  waveform?: AudioWaveform;
};

export type ShapePreset =
  | "circle"
  | "square"
  | "rectangle"
  | "triangle"
  | "polygon"
  | "arrow";

export const defaultShapeSize = (preset: ShapePreset) =>
  preset === "rectangle" || preset === "arrow"
    ? { width: 480, height: 280 }
    : { width: 340, height: 340 };
type ExportAudioClip = {
  file: File;
  timelineStart: number;
  timelineDuration: number;
  sourceStart: number;
  playbackRate: number;
  volume: number;
  fadeIn: number;
  fadeOut: number;
};
export type PlayerTab = "timeline" | "preview" | "vector";

export type Workflow = {
  assets: Map<string, RuntimeAsset>;
  previewAssetId: AssetId | null;
  vectorAssetId: AssetId | null;
  playerTab: PlayerTab;
  setPlayerTab(tab: PlayerTab): void;
  previewAsset(assetId: AssetId): void;
  openVectorEditor(assetId: AssetId): void;
  getTimelineCanvas(): HTMLCanvasElement | null;
  /** Register a getter for the compositor snapshot (off-DOM last-good frame). */
  registerCompositeSnapshot(
    getter: (() => HTMLCanvasElement | null) | null,
  ): void;
  patchDrawing(
    assetId: AssetId,
    drawing: PenPath,
    options?: {
      mergeKey?: string;
      label?: string;
      /** Shift every linked instance's position (used after path recentering). */
      positionDelta?: { x: number; y: number };
    },
  ): void;
  renameAsset(assetId: AssetId, name: string): void;
  removeAsset(assetId: AssetId): void;
  removeAssets(assetIds: AssetId[]): void;
  createFolder(name: string, parentId?: AssetId | null): AssetId | null;
  /** Create an empty sequence + browser SequenceAsset. Returns the sequence id. */
  createSequence(parentId?: AssetId | null, name?: string): SequenceId | null;
  /** Nest the current timeline selection into a new subsequence. */
  nestSelectionIntoNewSequence(itemIds?: ItemId[]): SequenceId | null;
  /** Asset id waiting for a palette rename prompt (for example after nesting). */
  pendingRenameAssetId: AssetId | null;
  /** Ask the media browser to open a palette rename prompt for this asset. */
  requestAssetRename(assetId: AssetId): void;
  clearPendingRenameAsset(): void;
  moveAsset(assetId: AssetId, parentId: AssetId | null): void;
  moveAssets(assetIds: AssetId[], parentId: AssetId | null): void;
  browserClipboard: { mode: "copy" | "cut"; assetIds: AssetId[] } | null;
  /** In-memory timeline clip clipboard shared by the menu and command palette. */
  timelineClipboard: TimelineItem[];
  setTimelineClipboard(items: TimelineItem[]): void;
  registerBrowserSelection(handlers: {
    getSelection: () => AssetId[];
    getPasteParent: () => AssetId | null;
    setSelection: (ids: AssetId[]) => void;
    selectAll: () => void;
    /** Runs before assets are removed, so the browser can leave a deleted folder. */
    prepareDelete?: (ids: AssetId[]) => void;
  } | null): void;
  browserSelection(): AssetId[];
  prepareAssetDelete(assetIds: AssetId[]): void;
  copyBrowserAssets(assetIds?: AssetId[]): boolean;
  cutBrowserAssets(assetIds?: AssetId[]): boolean;
  pasteBrowserAssets(parentId?: AssetId | null): Promise<boolean>;
  duplicateBrowserAssets(assetIds?: AssetId[]): Promise<boolean>;
  /** When the media browser is focused, handle Edit cut/copy/paste/duplicate/selectAll. */
  handleBrowserEditShortcut(
    action: "cut" | "copy" | "paste" | "duplicate" | "selectAll",
  ): boolean | Promise<boolean>;
  registerCanvas(canvas: HTMLCanvasElement | null): void;
  registerFrameRenderer(renderer: ((time: number) => Promise<void>) | null): void;
  /**
   * Player registers sync hooks that lock the compositor to the main sequence for
   * the whole encode (avoids racing React `exporting` / store updates).
   */
  registerExportSetup(setup: (() => void) | null): void;
  registerExportTeardown(teardown: (() => void) | null): void;
  importFiles(
    files: FileList | File[],
    parentId?: AssetId | null,
  ): Promise<AssetId[]>;
  pasteClipboardMedia(files: File[]): Promise<boolean>;
  readClipboardMedia(): Promise<File[]>;
  addAssetToTimeline(
    assetId: AssetId,
    placement?: { trackId?: TrackId; start?: number },
  ): void;
  createProject(project: EditorProject, files?: File[]): Promise<void>;
  saveProjectPackage(): Promise<Blob>;
  openProjectPackage(file: File): Promise<void>;
  recentProjects: Array<Pick<EditorProject, "id" | "name" | "updatedAt">>;
  openRecentProject(projectId: string): Promise<void>;
  armTextTool(): void;
  armPenTool(): void;
  addText(placement?: {
    position: { x: number; y: number };
    width?: number;
    height?: number;
    sizing?: "auto" | "fixed";
    trackId?: TrackId;
    start?: number;
  }): void;
  shapeToolPreset: ShapePreset | null;
  armShapeTool(preset: ShapePreset): void;
  addShape(
    preset: ShapePreset,
    placement?: {
      position?: { x: number; y: number };
      width?: number;
      height?: number;
      trackId?: TrackId;
      start?: number;
    },
  ): void;
  addDrawing(placement?: {
    trackId?: TrackId;
    start?: number;
    position?: { x: number; y: number };
    drawing?: PenPath;
    name?: string;
  }): { itemId: ItemId; trackId: TrackId; assetId: AssetId } | undefined;
  /**
   * Patch a timeline item. Content fields on linked graphics
   * (`text` / `shape` / `drawing` / shared `name`) update the browser component
   * and every timeline instance that references it.
   */
  patchItem(
    sequenceId: SequenceId,
    trackId: TrackId,
    itemId: ItemId,
    patch: Partial<Omit<TimelineItem, "id">>,
    options?: { mergeKey?: string; label?: string },
  ): void;
  addTrack(order?: number): TrackId | undefined;
  removeSelected(): void;
  splitSelected(): void;
  /** Open the stagger-clips dialog when two or more clips are selected. */
  openStaggerClips(): void;
  /** Pack selected clips left to the first gap that fits on each track. */
  packSelectedToTrackStart(): void;
  duplicateSelected(itemIds?: ItemId[]): void;
  separateAudio(itemId?: string): Promise<void>;
  exportProject(options?: {
    format?: "mp4" | "gif";
    width?: number;
    height?: number;
    fps?: number;
    quality?: number;
    fileName?: string;
    gifColors?: number;
    gifDither?: "none" | "bayer" | "sierra2_4a";
  }): Promise<void>;
  exportFrame(): Promise<void>;
  cancelExport(): void;
  exporting: boolean;
  exportProgress: number;
  exportStatus: string;
};

const rationalFrameRate = (frameRate: number) => ({
  numerator: Math.round(frameRate * 1000),
  denominator: 1000,
});

const Context = React.createContext<Workflow | null>(null);
const PROJECT_KEY = "bramble:recent-project:v1";
const RECENT_PROJECTS_KEY = "bramble:recent-projects:v1";
const RECENT_PROJECT_LIMIT = 10;
const MEDIA_DB = "bramble-media-v1";
const openMediaDb = () =>
  new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(MEDIA_DB, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains("files"))
        request.result.createObjectStore("files");
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
const storeMediaFile = async (id: string, file: File) => {
  const db = await openMediaDb();
  await new Promise<void>((resolve, reject) => {
    const request = db
      .transaction("files", "readwrite")
      .objectStore("files")
      .put(file, id);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
  db.close();
};
const readMediaFile = async (id: string) => {
  const db = await openMediaDb();
  const file = await new Promise<File | undefined>((resolve, reject) => {
    const request = db.transaction("files", "readonly").objectStore("files").get(id);
    request.onsuccess = () => resolve(request.result as File | undefined);
    request.onerror = () => reject(request.error);
  });
  db.close();
  return file;
};

type BrambleManifest = {
  format: "bramble";
  version: 1;
  project: EditorProject;
  media: Array<{
    assetId: AssetId;
    path: string;
    name: string;
    type: string;
    lastModified: number;
  }>;
};

const zipFiles = (files: Record<string, Uint8Array>) =>
  new Promise<Uint8Array>((resolve, reject) => {
    zip(files, { level: 0 }, (error, data) => (error ? reject(error) : resolve(data)));
  });

const unzipFiles = (data: Uint8Array) =>
  new Promise<Record<string, Uint8Array>>((resolve, reject) => {
    unzip(data, (error, files) => (error ? reject(error) : resolve(files)));
  });

const safeArchiveName = (name: string) =>
  name.replace(/[\\/\0]/g, "-").replace(/^\.+$/, "file") || "file";

const ffmpegRuntimeBase = "https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.10/dist/umd";

const atempoFilters = (playbackRate: number) => {
  const filters: string[] = [];
  let remaining = Math.max(0.05, Math.min(16, playbackRate));
  while (remaining < 0.5) {
    filters.push("atempo=0.5");
    remaining /= 0.5;
  }
  while (remaining > 2) {
    filters.push("atempo=2");
    remaining /= 2;
  }
  filters.push(`atempo=${remaining}`);
  return filters;
};

const frameSourceFor = async (file: File) => {
  if (file.type.startsWith("video/")) return VideoFrameSource.create(file);
  if (file.type === "image/gif") return AnimatedImageFrameSource.create(file);
  return undefined;
};

const videoPreviewFor = (file: File, url: string) =>
  file.type.startsWith("video/") ? VideoElementPreview.create(url) : undefined;

const disposeRuntimeAsset = (runtime: RuntimeAsset) => {
  URL.revokeObjectURL(runtime.url);
  runtime.frameSource?.dispose();
  runtime.videoPreview?.dispose();
};

const isSvgFile = (file: File) =>
  file.type === "image/svg+xml" || /\.svg$/i.test(file.name);

const isImageFile = (file: File) => file.type.startsWith("image/") || isSvgFile(file);

const loadImageFile = (file: File) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    const url = URL.createObjectURL(file);
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error(`Could not decode ${file.name}`));
    };
    image.src = url;
  });

const thumbnailFor = async (
  file: File,
  source?: VideoFrameSource | AnimatedImageFrameSource,
) => {
  const canvas = document.createElement("canvas");
  canvas.width = 320;
  canvas.height = 180;
  const context = canvas.getContext("2d");
  if (!context) return undefined;
  try {
    if (source) {
      const thumbnailScale = Math.min(1, canvas.width / Math.max(1, source.width));
      const frame = await source.requestFrame(
        Math.min(0.05, Math.max(0, source.duration - 0.001)),
        thumbnailScale,
      );
      if (!frame) return undefined;
      const scale = Math.max(canvas.width / frame.width, canvas.height / frame.height);
      const width = frame.width * scale;
      const height = frame.height * scale;
      context.drawImage(
        frame,
        (canvas.width - width) / 2,
        (canvas.height - height) / 2,
        width,
        height,
      );
    } else if (isImageFile(file)) {
      if (isSvgFile(file)) {
        const image = await loadImageFile(file);
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
      } else {
        const bitmap = await createImageBitmap(file);
        context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        bitmap.close();
      }
    } else return undefined;
    return canvas.toDataURL("image/jpeg", 0.75);
  } catch {
    return undefined;
  }
};
const inspectFile = (file: File) =>
  new Promise<Omit<RuntimeAsset, "file" | "url">>((resolve) => {
    if (!file.type.startsWith("audio/")) {
      const image = new Image();
      const url = URL.createObjectURL(file);
      image.onload = () => {
        resolve({
          duration: 5,
          width: image.naturalWidth,
          height: image.naturalHeight,
        });
        URL.revokeObjectURL(url);
      };
      image.onerror = () => {
        resolve({ duration: 5, width: 1920, height: 1080 });
        URL.revokeObjectURL(url);
      };
      image.src = url;
      return;
    }
    const media = document.createElement("audio");
    const url = URL.createObjectURL(file);
    media.preload = "metadata";
    media.onloadedmetadata = () => {
      resolve({
        duration: Number.isFinite(media.duration) ? media.duration : 5,
        width: 0,
        height: 0,
      });
      URL.revokeObjectURL(url);
    };
    media.onerror = () => {
      resolve({ duration: 5, width: 1920, height: 1080 });
      URL.revokeObjectURL(url);
    };
    media.src = url;
  });

export const MediaWorkflowProvider = ({ children }: { children: React.ReactNode }) => {
  const store = useEditorStore();
  const projectSnapshot = useEditorSelector((state) => state.project);
  const [assets, setAssets] = React.useState<Map<string, RuntimeAsset>>(new Map());
  const [previewAssetId, setPreviewAssetId] = React.useState<AssetId | null>(null);
  const [vectorAssetId, setVectorAssetId] = React.useState<AssetId | null>(null);
  const [playerTab, setPlayerTab] = React.useState<PlayerTab>("timeline");
  const [recentProjectSnapshots, setRecentProjectSnapshots] = React.useState<
    EditorProject[]
  >([]);
  const assetsRef = React.useRef(assets);
  const [exporting, setExporting] = React.useState(false);
  const [exportProgress, setExportProgress] = React.useState(0);
  const [exportStatus, setExportStatus] = React.useState("");
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const compositeSnapshotRef = React.useRef<
    (() => HTMLCanvasElement | null) | null
  >(null);
  const frameRendererRef = React.useRef<((time: number) => Promise<void>) | null>(null);
  const exportSetupRef = React.useRef<(() => void) | null>(null);
  const exportTeardownRef = React.useRef<(() => void) | null>(null);
  const exportAbortRef = React.useRef<AbortController | null>(null);
  const ffmpegRef = React.useRef<FfmpegClient | null>(null);
  const [settingsMatch, setSettingsMatch] = React.useState<{
    fileName: string;
    width: number;
    height: number;
    frameRateLabel: string;
    resolve: (match: boolean) => void;
  } | null>(null);
  const [shapeToolPreset, setShapeToolPreset] = React.useState<ShapePreset | null>(
    null,
  );
  const [pendingRenameAssetId, setPendingRenameAssetId] =
    React.useState<AssetId | null>(null);
  const requestAssetRename = React.useCallback((assetId: AssetId) => {
    setPendingRenameAssetId(assetId);
  }, []);
  const clearPendingRenameAsset = React.useCallback(() => {
    setPendingRenameAssetId(null);
  }, []);
  const activeTool = useEditorSelector((state) => state.session.activeTool);
  React.useEffect(() => {
    if (activeTool !== "shape" && shapeToolPreset) setShapeToolPreset(null);
  }, [activeTool, shapeToolPreset]);

  const armShapeTool = React.useCallback(
    (preset: ShapePreset) => {
      setShapeToolPreset(preset);
      store.updateSession({ activeTool: "shape" });
      setPlayerTab("timeline");
    },
    [store],
  );

  const armTextTool = React.useCallback(() => {
    store.updateSession({ activeTool: "text" });
    setPlayerTab("timeline");
  }, [store]);

  const armPenTool = React.useCallback(() => {
    store.updateSession({ activeTool: "pen" });
    setPlayerTab("timeline");
  }, [store]);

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

  const askToMatchSettings = React.useCallback(
    (details: {
      fileName: string;
      width: number;
      height: number;
      frameRateLabel: string;
    }) => new Promise<boolean>((resolve) => setSettingsMatch({ ...details, resolve })),
    [],
  );

  const resolveSettingsMatch = React.useCallback((match: boolean) => {
    setSettingsMatch((current) => {
      current?.resolve(match);
      return null;
    });
  }, []);

  React.useEffect(() => {
    assetsRef.current = assets;
  }, [assets]);

  const previewAsset = React.useCallback((assetId: AssetId) => {
    setPreviewAssetId(assetId);
    setPlayerTab("preview");
  }, []);

  const openVectorEditor = React.useCallback((assetId: AssetId) => {
    setVectorAssetId(assetId);
    setPlayerTab("vector");
  }, []);

  const getTimelineCanvas = React.useCallback(() => {
    // Prefer the compositor's off-DOM snapshot — the Timeline display canvas is
    // often empty while its tab panel is `hidden` (Vector / Preview).
    const snapshot = compositeSnapshotRef.current?.() ?? null;
    if (snapshot && snapshot.width > 0 && snapshot.height > 0) return snapshot;
    return canvasRef.current;
  }, []);

  const registerCompositeSnapshot = React.useCallback(
    (getter: (() => HTMLCanvasElement | null) | null) => {
      compositeSnapshotRef.current = getter;
    },
    [],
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

  const renameAsset = React.useCallback(
    (assetId: AssetId, name: string) => {
      const nextName = name.trim();
      if (!nextName) return;
      const project = store.getState().project;
      if (!project) return;
      const asset = project.assets.find((candidate) => candidate.id === assetId);
      const commands: ProjectCommand[] = [
        { type: "asset/rename", assetId, name: nextName },
      ];
      if (asset?.kind === "graphic") {
        for (const sequence of project.sequences) {
          for (const track of sequence.tracks) {
            for (const item of track.items) {
              if (item.assetId !== assetId) continue;
              commands.push({
                type: "item/update",
                sequenceId: sequence.id,
                trackId: track.id,
                itemId: item.id,
                patch: { name: nextName },
              });
            }
          }
        }
      }
      if (asset?.kind === "sequence") {
        commands.push({
          type: "sequence/update",
          sequenceId: asset.sequenceId,
          patch: { name: nextName },
        });
        for (const ref of compositionItemsReferencing(project, asset.sequenceId)) {
          commands.push({
            type: "item/update",
            sequenceId: ref.sequenceId,
            trackId: ref.trackId,
            itemId: ref.item.id,
            patch: { name: nextName },
          });
        }
      }
      const result = store.transaction(commands, { label: "Rename asset" });
      if (!result.ok) window.alert(result.error.message);
    },
    [store],
  );

  const removeAssets = React.useCallback(
    (assetIds: AssetId[]) => {
      const project = store.getState().project;
      if (!project || !assetIds.length) return;
      const roots = assetIds.filter((id, index) => {
        if (assetIds.indexOf(id) !== index) return false;
        const path = project.assets.find((asset) => asset.id === id);
        if (!path) return false;
        return !assetIds.some(
          (other) =>
            other !== id &&
            collectDescendantAssetIds(project.assets, other).includes(id),
        );
      });
      if (!roots.length) return;
      const removedIds = new Set(
        roots.flatMap((id) => collectDescendantAssetIds(project.assets, id)),
      );
      const removedSequenceIds = new Set(
        project.assets
          .filter(
            (asset): asset is SequenceAsset =>
              asset.kind === "sequence" && removedIds.has(asset.id),
          )
          .map((asset) => asset.sequenceId),
      );
      const commands: ProjectCommand[] = [
        ...project.sequences.flatMap((sequence) =>
          commandsForRemovingItems(
            sequence,
            sequence.tracks.flatMap((track) =>
              track.items
                .filter(
                  (item) =>
                    (item.assetId && removedIds.has(item.assetId)) ||
                    (item.kind === "composition" &&
                      item.sequenceId &&
                      removedSequenceIds.has(item.sequenceId)),
                )
                .map((item) => ({ trackId: track.id, itemId: item.id })),
            ),
          ),
        ),
        ...roots.map(
          (assetId): ProjectCommand => ({ type: "asset/remove", assetId }),
        ),
        ...[...removedSequenceIds].map(
          (sequenceId): ProjectCommand => ({
            type: "sequence/remove",
            sequenceId,
          }),
        ),
      ];
      const label =
        roots.length > 1
          ? "Delete items"
          : project.assets.find((asset) => asset.id === roots[0])?.kind ===
              "folder"
            ? "Delete folder"
            : project.assets.find((asset) => asset.id === roots[0])?.kind ===
                "sequence"
              ? "Delete sequence"
              : "Delete media";
      const result = store.transaction(commands, { label });
      if (!result.ok) return window.alert(result.error.message);
      const session = store.getState().session;
      if (
        session.activeSequenceId &&
        removedSequenceIds.has(session.activeSequenceId)
      ) {
        const rootId = store.getState().project?.sequences[0]?.id ?? null;
        if (rootId) store.openSequence(rootId);
        else
          store.updateSession({
            activeSequenceId: null,
            sequenceOpenTabs: [],
          });
      } else if (removedSequenceIds.size > 0) {
        store.updateSession({
          sequenceOpenTabs: session.sequenceOpenTabs.filter(
            (id) => !removedSequenceIds.has(id),
          ),
        });
      }
      if (previewAssetId && removedIds.has(previewAssetId)) {
        setPreviewAssetId(null);
        if (playerTab === "preview") setPlayerTab("timeline");
      }
      if (vectorAssetId && removedIds.has(vectorAssetId)) {
        setVectorAssetId(null);
        if (playerTab === "vector") setPlayerTab("timeline");
      }
    },
    [playerTab, previewAssetId, store, vectorAssetId],
  );

  const removeAsset = React.useCallback(
    (assetId: AssetId) => removeAssets([assetId]),
    [removeAssets],
  );

  const nextSequenceName = React.useCallback(() => {
    const project = store.getState().project;
    const used = new Set(
      (project?.sequences ?? []).map((sequence) => sequence.name),
    );
    let index = 1;
    while (used.has(`Sequence ${index}`)) index += 1;
    return `Sequence ${index}`;
  }, [store]);

  const createSequence = React.useCallback(
    (parentId: AssetId | null = null, name?: string): SequenceId | null => {
      const state = store.getState();
      const project = state.project;
      if (!project) return null;
      if (parentId !== null) {
        const parent = project.assets.find((asset) => asset.id === parentId);
        if (!parent || parent.kind !== "folder") return null;
      }
      const nextName = name?.trim() || nextSequenceName();
      const active = project.sequences.find(
        (candidate) => candidate.id === state.session.activeSequenceId,
      );
      const settings = active
        ? sequenceSettingsFromSequence(active)
        : sequenceSettingsFromProject(project.settings, true);
      // Match active/original sequence output; default new bins to transparent for nesting.
      const sequence = makeSequence(nextName, {
        ...settings,
        transparentBackground: true,
      });
      const siblings = project.assets.filter(
        (asset) => asset.parentId === parentId,
      );
      const order =
        siblings.reduce((max, asset) => Math.max(max, asset.order), -1) + 1;
      const asset: SequenceAsset = {
        id: createId("AssetId"),
        kind: "sequence",
        parentId,
        name: nextName,
        order,
        sequenceId: sequence.id,
      };
      const result = store.transaction(
        [
          { type: "sequence/add", sequence },
          { type: "asset/add", asset },
        ],
        { label: "New sequence" },
      );
      if (!result.ok) {
        window.alert(result.error.message);
        return null;
      }
      if (!name?.trim()) requestAssetRename(asset.id);
      return sequence.id;
    },
    [nextSequenceName, requestAssetRename, store],
  );

  const nestSelectionIntoNewSequence = React.useCallback(
    (itemIds?: ItemId[]): SequenceId | null => {
      const state = store.getState();
      const project = state.project;
      const hostId = state.session.activeSequenceId;
      if (!project || !hostId) return null;
      const host = project.sequences.find((sequence) => sequence.id === hostId);
      if (!host) return null;

      const selectedIds = new Set(
        itemIds?.length ? itemIds : state.session.selectedItemIds,
      );
      if (!selectedIds.size) return null;

      type Located = {
        track: (typeof host.tracks)[number];
        item: TimelineItem;
        trackOrder: number;
      };
      const located: Located[] = [];
      for (const track of host.tracks) {
        for (const item of track.items) {
          if (!selectedIds.has(item.id)) continue;
          if (item.kind === "transition") continue;
          located.push({ track, item, trackOrder: track.order });
        }
      }
      if (!located.length) return null;

      const minStart = Math.min(
        ...located.map((entry) => timeToSeconds(entry.item.range.start)),
      );
      const maxEnd = Math.max(
        ...located.map(
          (entry) =>
            timeToSeconds(entry.item.range.start) +
            timeToSeconds(entry.item.range.duration),
        ),
      );
      const span = Math.max(0.001, maxEnd - minStart);

      const trackOrders = [...new Set(located.map((entry) => entry.trackOrder))].sort(
        (a, b) => a - b,
      );
      const orderToIndex = new Map(
        trackOrders.map((order, index) => [order, index]),
      );

      const nextName = nextSequenceName();
      const nested = makeSequence(nextName, {
        ...sequenceSettingsFromSequence(host),
        transparentBackground: true,
      });
      nested.tracks = makeEmptyTracks(Math.max(2, trackOrders.length));
      for (let index = 0; index < trackOrders.length; index += 1) {
        const track = nested.tracks[index];
        if (!track) continue;
        const sourceOrder = trackOrders[index]!;
        const sourceTrack = located.find(
          (entry) => entry.trackOrder === sourceOrder,
        )?.track;
        if (sourceTrack) {
          track.name = sourceTrack.name;
          track.kind = sourceTrack.kind;
          track.height = sourceTrack.height;
          track.color = sourceTrack.color;
        }
      }

      for (const entry of located) {
        const targetIndex = orderToIndex.get(entry.trackOrder) ?? 0;
        const targetTrack = nested.tracks[targetIndex];
        if (!targetTrack) continue;
        targetTrack.items.push({
          ...entry.item,
          id: createId("ItemId"),
          range: {
            start: secondsToTime(
              timeToSeconds(entry.item.range.start) - minStart,
            ),
            duration: entry.item.range.duration,
          },
        });
      }

      const rootSiblings = project.assets.filter(
        (candidate) => candidate.parentId === null,
      );
      const asset: SequenceAsset = {
        id: createId("AssetId"),
        kind: "sequence",
        parentId: null,
        name: nextName,
        order:
          rootSiblings.reduce((max, candidate) => Math.max(max, candidate.order), -1) +
          1,
        sequenceId: nested.id,
      };

      const compositionId = createId("ItemId");
      const compositionTrack =
        located[0]?.track ??
        host.tracks.find((track) => !track.locked) ??
        host.tracks[0];
      if (!compositionTrack) return null;

      const duration = secondsToTime(span);
      const composition: TimelineItem = {
        id: compositionId,
        kind: "composition",
        name: nextName,
        assetId: asset.id,
        sequenceId: nested.id,
        range: { start: secondsToTime(minStart), duration },
        sourceRange: { start: secondsToTime(0), duration },
        enabled: true,
        transform: {
          ...defaultTransform(),
          position: { x: host.width / 2, y: host.height / 2 },
        },
        opacity: 1,
        blendMode: "source-over",
        effects: [],
        masks: [],
        audio: { volume: 1, muted: false, pan: 0 },
        playbackRate: 1,
      };

      const removeCommands = commandsForRemovingItems(
        host,
        located.map((entry) => ({
          trackId: entry.track.id,
          itemId: entry.item.id,
        })),
      );

      const commands: ProjectCommand[] = [
        { type: "sequence/add", sequence: nested },
        { type: "asset/add", asset },
        ...removeCommands,
        {
          type: "item/add",
          sequenceId: host.id,
          trackId: compositionTrack.id,
          item: composition,
        },
      ];

      const result = store.transaction(commands, {
        label: "Add to new sequence",
      });
      if (!result.ok) {
        window.alert(result.error.message);
        return null;
      }
      store.updateSession({
        selectedItemIds: [compositionId],
        focusedItemId: compositionId,
        focusedTrackId: compositionTrack.id,
      });
      requestAssetRename(asset.id);
      return nested.id;
    },
    [nextSequenceName, requestAssetRename, store],
  );

  const createFolder = React.useCallback(
    (name: string, parentId: AssetId | null = null): AssetId | null => {
      const nextName = name.trim() || "Untitled Folder";
      const assets = store.getState().project?.assets ?? [];
      if (parentId !== null) {
        const parent = assets.find((asset) => asset.id === parentId);
        if (!parent || parent.kind !== "folder") return null;
      }
      const siblings = assets.filter((asset) => asset.parentId === parentId);
      const order =
        siblings.reduce((max, asset) => Math.max(max, asset.order), -1) + 1;
      const id = createId("AssetId");
      const folder: AssetFolder = {
        id,
        kind: "folder",
        parentId,
        name: nextName,
        order,
      };
      const result = store.dispatch(
        { type: "asset/add", asset: folder },        { label: "New folder" },
      );
      if (!result.ok) {
        window.alert(result.error.message);
        return null;
      }
      return id;
    },
    [store],
  );

  const moveAssets = React.useCallback(
    (assetIds: AssetId[], parentId: AssetId | null) => {
      const assets = store.getState().project?.assets ?? [];
      if (parentId !== null) {
        const parent = assets.find((candidate) => candidate.id === parentId);
        if (!parent || parent.kind !== "folder") return;
      }
      const unique = assetIds.filter(
        (id, index) => assetIds.indexOf(id) === index,
      );
      const movable = unique.filter((assetId) => {
        const asset = assets.find((candidate) => candidate.id === assetId);
        if (!asset || asset.parentId === parentId) return false;
        if (parentId === null) return true;
        let cursor: AssetId | null = parentId;
        while (cursor) {
          if (cursor === assetId) return false;
          cursor =
            assets.find((candidate) => candidate.id === cursor)?.parentId ??
            null;
        }
        return true;
      });
      if (!movable.length) return;
      const siblingMax = assets
        .filter(
          (candidate) =>
            candidate.parentId === parentId && !movable.includes(candidate.id),
        )
        .reduce((max, candidate) => Math.max(max, candidate.order), -1);
      const commands: ProjectCommand[] = movable.map((assetId, index) => ({
        type: "asset/move",
        assetId,
        parentId,
        order: siblingMax + 1 + index,
      }));
      const result = store.transaction(commands, {
        label: movable.length > 1 ? "Move items" : "Move asset",
      });
      if (!result.ok) window.alert(result.error.message);
    },
    [store],
  );

  const moveAsset = React.useCallback(
    (assetId: AssetId, parentId: AssetId | null) =>
      moveAssets([assetId], parentId),
    [moveAssets],
  );

  const [browserClipboard, setBrowserClipboard] = React.useState<{
    mode: "copy" | "cut";
    assetIds: AssetId[];
  } | null>(null);
  const [timelineClipboard, setTimelineClipboard] = React.useState<TimelineItem[]>(
    [],
  );
  const browserSelectionRef = React.useRef<{
    getSelection: () => AssetId[];
    getPasteParent: () => AssetId | null;
    setSelection: (ids: AssetId[]) => void;
    selectAll: () => void;
    prepareDelete?: (ids: AssetId[]) => void;
  } | null>(null);

  const browserSelection = React.useCallback(
    () => browserSelectionRef.current?.getSelection() ?? [],
    [],
  );

  const registerBrowserSelection = React.useCallback(
    (
      handlers: {
        getSelection: () => AssetId[];
        getPasteParent: () => AssetId | null;
        setSelection: (ids: AssetId[]) => void;
        selectAll: () => void;
        prepareDelete?: (ids: AssetId[]) => void;
      } | null,
    ) => {
      browserSelectionRef.current = handlers;
    },
    [],
  );

  const prepareAssetDelete = React.useCallback((assetIds: AssetId[]) => {
    browserSelectionRef.current?.prepareDelete?.(assetIds);
  }, []);

  const browserSelectionRoots = React.useCallback(
    (assetIds: AssetId[]) => {
      const assets = store.getState().project?.assets ?? [];
      const selected = new Set(
        assetIds.filter((id, index) => assetIds.indexOf(id) === index),
      );
      const isUnderSelectedAncestor = (id: AssetId) => {
        let parent = assets.find((asset) => asset.id === id)?.parentId ?? null;
        while (parent) {
          if (selected.has(parent)) return true;
          parent =
            assets.find((asset) => asset.id === parent)?.parentId ?? null;
        }
        return false;
      };
      return [...selected].filter((id) => !isUnderSelectedAncestor(id));
    },
    [store],
  );

  const collectBrowserSubtree = React.useCallback(
    (rootId: AssetId): AssetNode[] => {
      const assets = store.getState().project?.assets ?? [];
      const nodes: AssetNode[] = [];
      const walk = (id: AssetId) => {
        const node = assets.find((asset) => asset.id === id);
        if (!node) return;
        nodes.push(node);
        if (node.kind !== "folder") return;
        for (const child of assets) {
          if (child.parentId === id) walk(child.id);
        }
      };
      walk(rootId);
      return nodes;
    },
    [store],
  );

  const cloneBrowserAssetsInto = React.useCallback(
    async (rootIds: AssetId[], parentId: AssetId | null, label: string) => {
      const project = store.getState().project;
      if (!project || !rootIds.length) return [] as AssetId[];
      if (parentId !== null) {
        const parent = project.assets.find((asset) => asset.id === parentId);
        if (!parent || parent.kind !== "folder") return [];
      }
      const roots = browserSelectionRoots(rootIds);
      const commands: ProjectCommand[] = [];
      const runtimeAdditions = new Map<string, RuntimeAsset>();
      const newRootIds: AssetId[] = [];
      let nextOrder =
        project.assets
          .filter((asset) => asset.parentId === parentId)
          .reduce((max, asset) => Math.max(max, asset.order), -1) + 1;

      for (const rootId of roots) {
        const subtree = collectBrowserSubtree(rootId);
        if (!subtree.length) continue;
        const idMap = new Map<AssetId, AssetId>();
        for (const node of subtree) idMap.set(node.id, createId("AssetId"));
        for (const node of subtree) {
          const newId = idMap.get(node.id)!;
          const isRoot = node.id === rootId;
          if (isRoot) newRootIds.push(newId);
          const nextParent = isRoot
            ? parentId
            : node.parentId
              ? (idMap.get(node.parentId) ?? null)
              : null;
          const nextName = isRoot ? `${node.name} copy` : node.name;
          const order = isRoot ? nextOrder++ : node.order;
          if (node.kind === "folder") {
            commands.push({
              type: "asset/add",
              asset: {
                id: newId,
                kind: "folder",
                parentId: nextParent,
                name: nextName,
                order,
              },
            });
            continue;
          }
          if (node.kind === "graphic") {
            commands.push({
              type: "asset/add",
              asset: {
                ...structuredClone(node),
                id: newId,
                parentId: nextParent,
                name: nextName,
                order,
              },
            });
            continue;
          }
          if (node.kind === "sequence") {
            commands.push({
              type: "asset/add",
              asset: {
                id: newId,
                kind: "sequence",
                parentId: nextParent,
                name: nextName,
                order,
                sequenceId: node.sequenceId,
              },
            });
            continue;
          }
          const file =
            assetsRef.current.get(node.id)?.file ??
            (await readMediaFile(node.id).catch(() => undefined));
          if (!file) continue;
          await storeMediaFile(newId, file).catch(() => undefined);
          const runtime = assetsRef.current.get(node.id);
          const url = URL.createObjectURL(file);
          runtimeAdditions.set(newId, {
            file,
            url,
            duration: runtime?.duration ?? 0,
            width: runtime?.width ?? 0,
            height: runtime?.height ?? 0,
            thumbnail: runtime?.thumbnail,
            waveform: runtime?.waveform,
            frameSource: undefined,
            videoPreview: videoPreviewFor(file, url),
          });
          commands.push({
            type: "asset/add",
            asset: {
              ...node,
              id: newId,
              parentId: nextParent,
              name: nextName,
              order,
              source: {
                ...node.source,
                id: createId("StorageId"),
              },
            },
          });
        }
      }

      if (!commands.length) return [];
      const result = store.transaction(commands, { label });
      if (!result.ok) {
        window.alert(result.error.message);
        return [];
      }
      if (runtimeAdditions.size) {
        setAssets((current) => new Map([...current, ...runtimeAdditions]));
      }
      return newRootIds;
    },
    [browserSelectionRoots, collectBrowserSubtree, store],
  );

  const copyBrowserAssets = React.useCallback(
    (assetIds?: AssetId[]) => {
      const ids =
        assetIds ?? browserSelectionRef.current?.getSelection() ?? [];
      const roots = browserSelectionRoots(ids);
      if (!roots.length) return false;
      setBrowserClipboard({ mode: "copy", assetIds: roots });
      return true;
    },
    [browserSelectionRoots],
  );

  const cutBrowserAssets = React.useCallback(
    (assetIds?: AssetId[]) => {
      const ids =
        assetIds ?? browserSelectionRef.current?.getSelection() ?? [];
      const roots = browserSelectionRoots(ids);
      if (!roots.length) return false;
      setBrowserClipboard({ mode: "cut", assetIds: roots });
      return true;
    },
    [browserSelectionRoots],
  );

  const pasteBrowserAssets = React.useCallback(
    async (parentId?: AssetId | null) => {
      if (!browserClipboard?.assetIds.length) return false;
      const targetParent =
        parentId !== undefined
          ? parentId
          : (browserSelectionRef.current?.getPasteParent() ?? null);
      if (browserClipboard.mode === "cut") {
        moveAssets(browserClipboard.assetIds, targetParent);
        browserSelectionRef.current?.setSelection(browserClipboard.assetIds);
        setBrowserClipboard(null);
        return true;
      }
      const created = await cloneBrowserAssetsInto(
        browserClipboard.assetIds,
        targetParent,
        "Paste assets",
      );
      if (!created.length) return false;
      browserSelectionRef.current?.setSelection(created);
      return true;
    },
    [browserClipboard, cloneBrowserAssetsInto, moveAssets],
  );

  const duplicateBrowserAssets = React.useCallback(
    async (assetIds?: AssetId[]) => {
      const ids =
        assetIds ?? browserSelectionRef.current?.getSelection() ?? [];
      const roots = browserSelectionRoots(ids);
      if (!roots.length) return false;
      const projectAssets = store.getState().project?.assets ?? [];
      const parentId =
        projectAssets.find((asset) => asset.id === roots[0])?.parentId ?? null;
      const created = await cloneBrowserAssetsInto(
        roots,
        parentId,
        "Duplicate assets",
      );
      if (!created.length) return false;
      browserSelectionRef.current?.setSelection(created);
      return true;
    },
    [browserSelectionRoots, cloneBrowserAssetsInto, store],
  );

  const handleBrowserEditShortcut = React.useCallback(
    (action: "cut" | "copy" | "paste" | "duplicate" | "selectAll") => {
      if (mediaPasteFocusForAction().pane !== "browser") return false;
      if (action === "selectAll") {
        browserSelectionRef.current?.selectAll();
        return true;
      }
      if (action === "cut") return cutBrowserAssets();
      if (action === "copy") return copyBrowserAssets();
      if (action === "paste") return pasteBrowserAssets();
      return duplicateBrowserAssets();
    },
    [
      copyBrowserAssets,
      cutBrowserAssets,
      duplicateBrowserAssets,
      pasteBrowserAssets,
    ],
  );

  const cancelExport = React.useCallback(() => {
    const controller = exportAbortRef.current;
    if (!controller) {
      if (!ffmpegRef.current) return;
      setExportStatus("Cancelling media operation…");
      ffmpegRef.current.terminate();
      ffmpegRef.current = null;
      setExporting(false);
      return;
    }
    if (controller.signal.aborted) return;
    setExportStatus("Cancelling export…");
    controller.abort();
    ffmpegRef.current?.terminate();
    ffmpegRef.current = null;
  }, []);

  React.useEffect(() => {
    if (store.getState().project) return;
    try {
      const saved = window.localStorage.getItem(PROJECT_KEY);
      if (saved) store.loadProject(JSON.parse(saved) as EditorProject);
    } catch {
      window.localStorage.removeItem(PROJECT_KEY);
    }
  }, [store]);

  React.useEffect(() => {
    const timeout = window.setTimeout(() => {
      try {
        const savedCurrent = window.localStorage.getItem(PROJECT_KEY);
        const savedRecent = window.localStorage.getItem(RECENT_PROJECTS_KEY);
        const parsedRecent = savedRecent
          ? (JSON.parse(savedRecent) as EditorProject[])
          : [];
        const current = savedCurrent
          ? (JSON.parse(savedCurrent) as EditorProject)
          : undefined;
        const projects = [
          ...(current ? [current] : []),
          ...parsedRecent.filter((project) => project.id !== current?.id),
        ]
          .filter(validateProject)
          .slice(0, RECENT_PROJECT_LIMIT);
        setRecentProjectSnapshots(projects);
        window.localStorage.setItem(RECENT_PROJECTS_KEY, JSON.stringify(projects));
      } catch {
        window.localStorage.removeItem(RECENT_PROJECTS_KEY);
        setRecentProjectSnapshots([]);
      }
    }, 0);
    return () => window.clearTimeout(timeout);
  }, []);

  React.useEffect(
    () =>
      store.subscribe(
        (state) => state.project,
        (project) => {
          if (project) {
            window.localStorage.setItem(PROJECT_KEY, JSON.stringify(project));
            setRecentProjectSnapshots((current) => {
              const next = [
                project,
                ...current.filter((candidate) => candidate.id !== project.id),
              ].slice(0, RECENT_PROJECT_LIMIT);
              window.localStorage.setItem(RECENT_PROJECTS_KEY, JSON.stringify(next));
              return next;
            });
          }
        },
      ),
    [askToMatchSettings, store],
  );

  React.useEffect(() => {
    const project = projectSnapshot;
    if (!project || assets.size) return;
    let cancelled = false;
    void (async () => {
      const recovered = new Map<string, RuntimeAsset>();
      for (const asset of project.assets) {
        if (asset.kind !== "media") continue;
        const file = await readMediaFile(asset.id).catch(() => undefined);
        if (!file || cancelled) continue;
        const frameSource = await frameSourceFor(file).catch(() => undefined);
        const details = frameSource
          ? {
              duration: frameSource.duration,
              width: frameSource.width,
              height: frameSource.height,
            }
          : await inspectFile(file);
        const url = URL.createObjectURL(file);
        recovered.set(asset.id, {
          file,
          url,
          frameSource,
          videoPreview: videoPreviewFor(file, url),
          thumbnail: await thumbnailFor(file, frameSource),
          waveform: await analyzeAudioWaveform(file),
          ...details,
        });
      }
      if (!cancelled && recovered.size) setAssets(recovered);
    })();
    return () => {
      cancelled = true;
    };
  }, [assets.size, projectSnapshot]);

  React.useEffect(
    () => () => assetsRef.current.forEach(disposeRuntimeAsset),
    [],
  );

  const importFiles = React.useCallback(
    async (input: FileList | File[], parentId: AssetId | null = null) => {
      const files = Array.from(input);
      const additions = new Map<string, RuntimeAsset>();
      const ids: AssetId[] = [];
      const projectAssets = store.getState().project?.assets ?? [];
      const resolvedParentId =
        parentId !== null &&
        projectAssets.some(
          (asset) => asset.id === parentId && asset.kind === "folder",
        )
          ? parentId
          : null;
      let offeredProjectMatch =
        projectAssets.some((asset) => asset.kind === "media") ?? true;
      for (const [order, file] of files.entries()) {
        const frameSource =
          file.type === "image/gif"
            ? await frameSourceFor(file).catch(() => undefined)
            : await frameSourceFor(file);
        const details = frameSource
          ? {
              duration: frameSource.duration,
              width: frameSource.width,
              height: frameSource.height,
            }
          : await inspectFile(file);
        if (!offeredProjectMatch && details.width > 0 && details.height > 0) {
          offeredProjectMatch = true;
          const sourceFrameRate = frameSource?.frameRate;
          const frameRateLabel = sourceFrameRate
            ? ` at ${sourceFrameRate.toFixed(3).replace(/\.0+$/, "")} fps`
            : "";
          const shouldMatch = await askToMatchSettings({
            fileName: file.name,
            width: details.width,
            height: details.height,
            frameRateLabel,
          });
          if (shouldMatch) {
            const patch = {
              width: details.width,
              height: details.height,
              ...(sourceFrameRate && Number.isFinite(sourceFrameRate)
                ? { frameRate: rationalFrameRate(sourceFrameRate) }
                : {}),
            };
            store.dispatch({ type: "project/settings", patch });
          }
        }
        const id = createId("AssetId");
        ids.push(id);
        await storeMediaFile(id, file).catch(() => undefined);
        const url = URL.createObjectURL(file);
        const thumbnail = await thumbnailFor(file, frameSource);
        additions.set(id, {
          file,
          url,
          frameSource,
          videoPreview: videoPreviewFor(file, url),
          thumbnail,
          waveform: await analyzeAudioWaveform(file),
          ...details,
        });
        const mediaKind: MediaAsset["mediaKind"] = file.type.startsWith("video/")
          ? "video"
          : file.type.startsWith("audio/")
            ? "audio"
            : file.type === "image/gif"
              ? "gif"
              : isSvgFile(file)
                ? "svg"
                : "image";
        const siblings =
          store
            .getState()
            .project?.assets.filter(
              (asset) => asset.parentId === resolvedParentId,
            ) ?? [];
        store.dispatch({
          type: "asset/add",
          asset: {
            id,
            kind: "media",
            parentId: resolvedParentId,
            name: file.name,
            order:
              siblings.reduce((max, asset) => Math.max(max, asset.order), -1) +
              1 +
              order,
            mediaKind,
            source: {
              id: createId("StorageId"),
              namespace: "source",
              path: file.name,
              size: file.size,
            },
            metadata: {
              duration: secondsToTime(details.duration),
              width: details.width,
              height: details.height,
              mimeType: file.type,
            },
            artifacts: [],
            status: "ready",
          },
        });
      }
      setAssets((current) => new Map([...current, ...additions]));
      return ids;
    },
    [askToMatchSettings, store],
  );

  const nextAssetOrder = React.useCallback((parentId: AssetId | null = null) => {
    const siblings =
      store.getState().project?.assets.filter((asset) => asset.parentId === parentId) ??
      [];
    return siblings.reduce((max, asset) => Math.max(max, asset.order), -1) + 1;
  }, [store]);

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

  const createProject = React.useCallback(
    async (project: EditorProject, files: File[] = []) => {
      store.loadProject(project);
      setAssets((current) => {
        current.forEach(disposeRuntimeAsset);
        return new Map();
      });
      if (files.length) {
        const ids = await importFiles(files);
        ids.forEach((id, index) => addAssetToTimeline(id, { start: index * 0.25 }));
      }
    },
    [addAssetToTimeline, importFiles, store],
  );

  const saveProjectPackage = React.useCallback(async () => {
    const project = store.getState().project;
    if (!project) throw new Error("There is no project to save.");
    const entries: Record<string, Uint8Array> = {};
    const media: BrambleManifest["media"] = [];
    for (const asset of project.assets) {
      if (asset.kind !== "media") continue;
      const file =
        assetsRef.current.get(asset.id)?.file ?? (await readMediaFile(asset.id));
      if (!file)
        throw new Error(
          `The media file “${asset.name}” is missing and the project cannot be packaged.`,
        );
      const path = `media/${asset.id}/${safeArchiveName(file.name || asset.name)}`;
      entries[path] = new Uint8Array(await file.arrayBuffer());
      media.push({
        assetId: asset.id,
        path,
        name: file.name || asset.name,
        type: file.type || asset.metadata?.mimeType || "application/octet-stream",
        lastModified: file.lastModified,
      });
    }
    const manifest: BrambleManifest = { format: "bramble", version: 1, project, media };
    entries["project.json"] = strToU8(JSON.stringify(manifest, null, 2));
    const archive = await zipFiles(entries);
    return new Blob([archive as BlobPart], { type: "application/zip" });
  }, [store]);

  const openProjectPackage = React.useCallback(
    async (file: File) => {
      const bytes = new Uint8Array(await file.arrayBuffer());
      let project: EditorProject;
      let packagedMedia: Array<{ assetId: AssetId; file: File }> = [];
      const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b;
      if (isZip) {
        const entries = await unzipFiles(bytes);
        const manifestBytes = entries["project.json"];
        if (!manifestBytes)
          throw new Error("This Bramble archive does not contain project.json.");
        const manifest = JSON.parse(
          strFromU8(manifestBytes),
        ) as Partial<BrambleManifest>;
        if (
          manifest.format !== "bramble" ||
          manifest.version !== 1 ||
          !validateProject(manifest.project)
        ) {
          throw new Error("This is not a valid Bramble project archive.");
        }
        project = manifest.project;
        const projectAssetIds = new Set(
          project.assets
            .filter((asset) => asset.kind === "media")
            .map((asset) => asset.id),
        );
        packagedMedia = (manifest.media ?? []).map((entry) => {
          if (!projectAssetIds.has(entry.assetId) || !entry.path.startsWith("media/")) {
            throw new Error("The Bramble archive contains an invalid media entry.");
          }
          const data = entries[entry.path];
          if (!data)
            throw new Error(`The packaged media file “${entry.name}” is missing.`);
          return {
            assetId: entry.assetId,
            file: new File([data as BlobPart], entry.name, {
              type: entry.type,
              lastModified: entry.lastModified,
            }),
          };
        });
        if (packagedMedia.length !== projectAssetIds.size) {
          throw new Error("The Bramble archive is missing one or more media files.");
        }
      } else {
        const value: unknown = JSON.parse(strFromU8(bytes));
        if (!validateProject(value))
          throw new Error("This is not a valid Bramble project.");
        project = value;
      }

      assetsRef.current.forEach(disposeRuntimeAsset);
      const restored = new Map<string, RuntimeAsset>();
      for (const entry of packagedMedia) {
        await storeMediaFile(entry.assetId, entry.file);
        const frameSource = await frameSourceFor(entry.file).catch(() => undefined);
        const details = frameSource
          ? {
              duration: frameSource.duration,
              width: frameSource.width,
              height: frameSource.height,
            }
          : await inspectFile(entry.file);
        const url = URL.createObjectURL(entry.file);
        restored.set(entry.assetId, {
          file: entry.file,
          url,
          frameSource,
          videoPreview: videoPreviewFor(entry.file, url),
          thumbnail: await thumbnailFor(entry.file, frameSource),
          waveform: await analyzeAudioWaveform(entry.file),
          ...details,
        });
      }
      store.loadProject(project);
      setAssets(restored);
    },
    [store],
  );

  const openRecentProject = React.useCallback(
    async (projectId: string) => {
      const project = recentProjectSnapshots.find(
        (candidate) => candidate.id === projectId,
      );
      if (!project) throw new Error("This recent project is no longer available.");

      assetsRef.current.forEach(disposeRuntimeAsset);
      const restored = new Map<string, RuntimeAsset>();
      for (const asset of project.assets) {
        if (asset.kind !== "media") continue;
        const file = await readMediaFile(asset.id).catch(() => undefined);
        if (!file) continue;
        const frameSource = await frameSourceFor(file).catch(() => undefined);
        const details = frameSource
          ? {
              duration: frameSource.duration,
              width: frameSource.width,
              height: frameSource.height,
            }
          : await inspectFile(file);
        const url = URL.createObjectURL(file);
        restored.set(asset.id, {
          file,
          url,
          frameSource,
          videoPreview: videoPreviewFor(file, url),
          thumbnail: await thumbnailFor(file, frameSource),
          waveform: await analyzeAudioWaveform(file),
          ...details,
        });
      }
      store.loadProject(project);
      setAssets(restored);
      setPlayerTab("timeline");
      setPreviewAssetId(null);
    },
    [recentProjectSnapshots, store],
  );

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
    [nextAssetOrder, resolveOverlayDestination, store],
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
    [nextAssetOrder, resolveOverlayDestination, store],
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

  const readClipboardMedia = React.useCallback(async () => {
    if (!navigator.clipboard?.read) return [];
    try {
      return await filesFromClipboardItems(await navigator.clipboard.read());
    } catch {
      return [];
    }
  }, []);

  React.useEffect(() => {
    const onFocusIn = (event: FocusEvent) => {
      if (event.target instanceof Element) rememberMediaPasteFocus(event.target);
    };
    window.addEventListener("focusin", onFocusIn);
    return () => window.removeEventListener("focusin", onFocusIn);
  }, []);

  const pasteClipboardMedia = React.useCallback(
    async (files: File[]) => {
      if (!files.length) return false;
      const focus = mediaPasteFocusForAction();
      const ids = await importFiles(files);
      if (!ids.length) return true;
      if (focus.pane === "browser") return true;

      // Track-row focus pastes onto that track; otherwise use the first empty
      // unlocked track, or create one when the timeline pane itself is focused.
      let trackId = focus.trackId;
      if (trackId) {
        const state = store.getState();
        const sequence = state.project?.sequences.find(
          (s) => s.id === state.session.activeSequenceId,
        );
        const track = sequence?.tracks.find(
          (candidate) => candidate.id === trackId && !candidate.locked,
        );
        if (!track) trackId = undefined;
      }
      if (!trackId) {
        const empty = selectOrderedTracks(store.getState()).find(
          (track) => !track.locked && track.items.length === 0,
        );
        trackId = empty?.id ?? addTrack();
      }
      if (!trackId) return true;
      const start = timeToSeconds(store.getState().session.playhead);
      ids.forEach((assetId, index) =>
        addAssetToTimeline(assetId, {
          trackId,
          start: start + index * 0.25,
        }),
      );
      return true;
    },
    [addAssetToTimeline, addTrack, importFiles, store],
  );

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
    [store],
  );

  const encodeCanvas = React.useCallback(
    async (
      canvas: HTMLCanvasElement,
      duration: number,
      frameRate: number,
      signal: AbortSignal,
      options?: {
        format?: "mp4" | "gif";
        width?: number;
        height?: number;
        quality?: number;
        fileName?: string;
        gifColors?: number;
        gifDither?: "none" | "bayer" | "sierra2_4a";
        audioClips?: ExportAudioClip[];
      },
    ) => {
      const format = options?.format ?? "mp4";
      setExporting(true);
      setExportProgress(0);
      setExportStatus("Loading video encoder…");
      const ffmpeg = new FfmpegClient();
      ffmpegRef.current = ffmpeg;
      let coreURL = "";
      let wasmURL = "";
      try {
        ffmpeg.onProgress((progress) => {
          const percent = Math.max(0, Math.min(1, progress));
          setExportProgress(0.75 + percent * 0.23);
          setExportStatus(
            `${format === "gif" ? "Encoding animated GIF" : "Encoding video"}… ${Math.round(percent * 100)}%`,
          );
        });
        coreURL = await toBlobUrl(
          `${ffmpegRuntimeBase}/ffmpeg-core.js`,
          "text/javascript",
        );
        signal.throwIfAborted();
        wasmURL = await toBlobUrl(
          `${ffmpegRuntimeBase}/ffmpeg-core.wasm`,
          "application/wasm",
        );
        signal.throwIfAborted();
        await ffmpeg.load({ coreURL, wasmURL });
        signal.throwIfAborted();
        setExportProgress(0.1);
        // Lock compositor to Main after async FFmpeg load — React may have
        // reconfigured for the nested edit context while we were waiting.
        exportSetupRef.current?.();
        const frameCount = Math.max(1, Math.ceil(duration * frameRate));
        for (let frame = 0; frame < frameCount; frame += 1) {
          signal.throwIfAborted();
          setExportStatus(`Rendering frame ${frame + 1}/${frameCount}`);
          await frameRendererRef.current?.(frame / frameRate);
          signal.throwIfAborted();
          const blob = await new Promise<Blob | null>((resolve) =>
            canvas.toBlob(resolve, "image/jpeg", 0.95),
          );
          if (!blob) throw new Error(`Could not render frame ${frame}.`);
          signal.throwIfAborted();
          await ffmpeg.writeFile(
            `frame-${String(frame).padStart(6, "0")}.jpg`,
            await fetchBytes(blob),
          );
          setExportProgress(0.1 + ((frame + 1) / frameCount) * 0.65);
        }
        const requestedWidth = Math.max(16, Math.round(options?.width ?? canvas.width));
        const requestedHeight = Math.max(
          16,
          Math.round(options?.height ?? canvas.height),
        );
        const outputWidth =
          format === "mp4" ? requestedWidth - (requestedWidth % 2) : requestedWidth;
        const outputHeight =
          format === "mp4" ? requestedHeight - (requestedHeight % 2) : requestedHeight;
        const scale = `scale=${outputWidth}:${outputHeight}:flags=lanczos`;
        setExportStatus(
          format === "gif" ? "Encoding animated GIF…" : "Encoding video… 0%",
        );
        if (format === "gif") {
          const colors = Math.max(
            2,
            Math.min(256, Math.round(options?.gifColors ?? 128)),
          );
          const dither = options?.gifDither ?? "sierra2_4a";
          await ffmpeg.exec([
            "-framerate",
            String(frameRate),
            "-start_number",
            "0",
            "-i",
            "frame-%06d.jpg",
            "-vf",
            `${scale},palettegen=stats_mode=diff:max_colors=${colors}`,
            "palette.png",
          ]);
          signal.throwIfAborted();
          await ffmpeg.exec([
            "-framerate",
            String(frameRate),
            "-start_number",
            "0",
            "-i",
            "frame-%06d.jpg",
            "-i",
            "palette.png",
            "-lavfi",
            `${scale}[frames];[frames][1:v]paletteuse=dither=${dither}`,
            "-loop",
            "0",
            "bramble-export.gif",
          ]);
        } else {
          const audioClips = options?.audioClips ?? [];
          const audioInputArgs: string[] = [];
          for (const [index, clip] of audioClips.entries()) {
            const path = `audio-${index}-${safeArchiveName(clip.file.name)}`;
            await ffmpeg.writeFile(path, await fetchBytes(clip.file));
            audioInputArgs.push("-i", path);
          }
          const audioFilters = audioClips.flatMap((clip, index) => {
            const sourceDuration = clip.timelineDuration * clip.playbackRate;
            const delay = Math.max(0, Math.round(clip.timelineStart * 1000));
            const fades = [
              clip.fadeIn > 0 ? `afade=t=in:st=0:d=${clip.fadeIn}` : "",
              clip.fadeOut > 0
                ? `afade=t=out:st=${Math.max(0, clip.timelineDuration - clip.fadeOut)}:d=${clip.fadeOut}`
                : "",
            ].filter(Boolean);
            return [
              `[${index + 1}:a]atrim=start=${clip.sourceStart}:duration=${sourceDuration},asetpts=PTS-STARTPTS,${atempoFilters(clip.playbackRate).join(",")},volume=${clip.volume}${fades.length ? `,${fades.join(",")}` : ""},adelay=delays=${delay}:all=1[a${index}]`,
            ];
          });
          const filterComplex = audioClips.length
            ? `${audioFilters.join(";")};${audioClips.map((_, index) => `[a${index}]`).join("")}amix=inputs=${audioClips.length}:duration=longest:dropout_transition=0:normalize=0,atrim=duration=${duration}[aout]`
            : undefined;
          await ffmpeg.exec([
            "-framerate",
            String(frameRate),
            "-start_number",
            "0",
            "-i",
            "frame-%06d.jpg",
            ...audioInputArgs,
            ...(filterComplex ? ["-filter_complex", filterComplex] : []),
            "-map",
            "0:v:0",
            ...(filterComplex ? ["-map", "[aout]"] : []),
            "-vf",
            scale,
            "-c:v",
            "libx264",
            "-preset",
            "veryfast",
            "-crf",
            String(options?.quality ?? 18),
            "-r",
            String(frameRate),
            "-pix_fmt",
            "yuv420p",
            ...(filterComplex ? ["-c:a", "aac", "-b:a", "192k"] : []),
            "-movflags",
            "+faststart",
            "bramble-export.mp4",
          ]);
        }
        signal.throwIfAborted();
        setExportProgress(0.98);
        setExportStatus(
          format === "gif" ? "Preparing GIF download…" : "Preparing video download…",
        );
        const outputName = `bramble-export.${format}`;
        const data = await ffmpeg.readFile(outputName);
        signal.throwIfAborted();
        const blob = new Blob([new Uint8Array(data as Uint8Array)], {
          type: format === "gif" ? "image/gif" : "video/mp4",
        });
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement("a");
        anchor.href = url;
        anchor.download = `${(options?.fileName || "bramble-export").replace(/[^a-z0-9-_]+/gi, "-")}.${format}`;
        anchor.click();
        setExportStatus("Download started");
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        setExportProgress(1);
      } finally {
        if (coreURL) URL.revokeObjectURL(coreURL);
        if (wasmURL) URL.revokeObjectURL(wasmURL);
        if (ffmpegRef.current === ffmpeg) {
          ffmpeg.terminate();
          ffmpegRef.current = null;
        }
        exportTeardownRef.current?.();
        setExporting(false);
      }
    },
    [],
  );

  const registerCanvas = React.useCallback((canvas: HTMLCanvasElement | null) => {
    canvasRef.current = canvas;
  }, []);

  const registerFrameRenderer = React.useCallback(
    (renderer: ((time: number) => Promise<void>) | null) => {
      frameRendererRef.current = renderer;
    },
    [],
  );

  const registerExportSetup = React.useCallback((setup: (() => void) | null) => {
    exportSetupRef.current = setup;
  }, []);

  const registerExportTeardown = React.useCallback(
    (teardown: (() => void) | null) => {
      exportTeardownRef.current = teardown;
    },
    [],
  );

  const collectExportAudioClips = React.useCallback(
    (
      host: Sequence,
      options: {
        gain?: number;
        muted?: boolean;
        visited?: Set<SequenceId>;
        rateScale?: number;
        /** Map a time on `host` onto the export (root) timeline. */
        mapTime?: (hostSeconds: number) => number;
      } = {},
    ): ExportAudioClip[] => {
      const gain = options.gain ?? 1;
      const muted = options.muted ?? false;
      const visited = options.visited ?? new Set<SequenceId>();
      const rateScale = options.rateScale ?? 1;
      const mapTime = options.mapTime ?? ((time: number) => time);
      if (visited.has(host.id)) return [];
      visited.add(host.id);
      const project = store.getState().project;
      const clips: ExportAudioClip[] = [];
      for (const track of host.tracks) {
        if (track.muted) continue;
        for (const item of track.items) {
          if (!item.enabled) continue;
          if (item.kind === "composition" && item.sequenceId) {
            const nested = project?.sequences.find(
              (candidate) => candidate.id === item.sequenceId,
            );
            if (!nested) continue;
            const nestedGain = gain * Math.max(0, item.audio?.volume ?? 1);
            const nestedMuted = muted || (item.audio?.muted ?? false);
            if (nestedMuted) continue;
            const itemStart = timeToSeconds(item.range.start);
            const itemRate = Math.max(0.05, item.playbackRate ?? 1);
            const sourceStart = timeToSeconds(
              item.sourceRange?.start ?? secondsToTime(0),
            );
            clips.push(
              ...collectExportAudioClips(nested, {
                gain: nestedGain,
                muted: nestedMuted,
                visited: new Set(visited),
                rateScale: rateScale * itemRate,
                mapTime: (nestedSeconds) => {
                  const local = (nestedSeconds - sourceStart) / itemRate;
                  return mapTime(itemStart + local);
                },
              }),
            );
            continue;
          }
          if (!item.assetId || item.audio?.muted || muted) continue;
          const runtime = assetsRef.current.get(item.assetId);
          if (!runtime?.waveform) continue;
          const fades = clipTransitionFades(track, item);
          const start = timeToSeconds(item.range.start);
          const end = start + timeToSeconds(item.range.duration);
          const timelineStart = mapTime(start);
          const timelineEnd = mapTime(end);
          clips.push({
            file: runtime.file,
            timelineStart,
            timelineDuration: Math.max(0.001, timelineEnd - timelineStart),
            sourceStart: timeToSeconds(
              item.sourceRange?.start ?? secondsToTime(0),
            ),
            playbackRate: (item.playbackRate ?? 1) * rateScale,
            volume: Math.max(0, (item.audio?.volume ?? 1) * gain),
            fadeIn: fades.fadeIn,
            fadeOut: fades.fadeOut,
          });
        }
      }
      return clips;
    },
    [store],
  );

  const exportProject = React.useCallback(
    async (options?: {
      format?: "mp4" | "gif";
      width?: number;
      height?: number;
      fps?: number;
      quality?: number;
      fileName?: string;
      gifColors?: number;
      gifDither?: "none" | "bayer" | "sierra2_4a";
    }) => {
      const canvas = canvasRef.current;
      const state = store.getState();
      // Always encode the root/main sequence, not a nested editing context.
      const sequence = selectRootSequence(state);
      if (!canvas || !sequence || exporting) return;
      const duration = Math.max(
        0,
        ...sequence.tracks.flatMap((track) =>
          track.items.map(
            (item) =>
              timeToSeconds(item.range.start) + timeToSeconds(item.range.duration),
          ),
        ),
      );
      if (duration <= 0) return;
      const controller = new AbortController();
      exportAbortRef.current = controller;
      setExporting(true);
      const sequenceFrameRate =
        sequence.frameRate.numerator / sequence.frameRate.denominator;
      const gifScale = Math.min(1, 640 / sequence.width);
      const effectiveOptions =
        options?.format === "gif"
          ? {
              width: Math.round(sequence.width * gifScale),
              height: Math.round(sequence.height * gifScale),
              fps: Math.min(15, sequenceFrameRate),
              gifColors: 128,
              gifDither: "sierra2_4a" as const,
              ...options,
            }
          : {
              ...options,
              audioClips: collectExportAudioClips(sequence),
            };
      const frameRate = effectiveOptions?.fps ?? sequenceFrameRate;
      store.updateSession({ playhead: secondsToTime(0), playing: false });
      try {
        // Synchronously point the compositor at Main before any frames encode.
        // Do not rely on React `exporting` re-renders — those race FFmpeg startup.
        exportSetupRef.current?.();
        await encodeCanvas(
          canvas,
          duration,
          frameRate,
          controller.signal,
          effectiveOptions,
        );
      } catch (error) {
        if (!controller.signal.aborted) throw error;
      } finally {
        if (exportAbortRef.current === controller) exportAbortRef.current = null;
        store.updateSession({ playing: false });
      }
    },
    [collectExportAudioClips, encodeCanvas, exporting, store],
  );

  const exportFrame = React.useCallback(async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const controller = new AbortController();
    exportAbortRef.current = controller;
    setExporting(true);
    setExportProgress(0.1);
    setExportStatus("Rendering current frame…");
    try {
      await frameRendererRef.current?.(
        timeToSeconds(store.getState().session.playhead),
      );
      controller.signal.throwIfAborted();
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/png"),
      );
      controller.signal.throwIfAborted();
      if (!blob) return;
      setExportProgress(0.9);
      setExportStatus("Preparing image download…");
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = "bramble-frame.png";
      anchor.click();
      setExportProgress(1);
      setExportStatus("Download started");
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      if (!controller.signal.aborted) throw error;
    } finally {
      if (exportAbortRef.current === controller) exportAbortRef.current = null;
      setExporting(false);
    }
  }, [store]);

  return (
    <Context.Provider
      value={{
        assets,
        previewAssetId,
        vectorAssetId,
        playerTab,
        setPlayerTab,
        previewAsset,
        openVectorEditor,
        getTimelineCanvas,
        registerCompositeSnapshot,
        patchDrawing,
        renameAsset,
        removeAsset,
        removeAssets,
        createFolder,
        createSequence,
        nestSelectionIntoNewSequence,
        pendingRenameAssetId,
        requestAssetRename,
        clearPendingRenameAsset,
        moveAsset,
        moveAssets,
        browserClipboard,
        timelineClipboard,
        setTimelineClipboard,
        registerBrowserSelection,
        browserSelection,
        prepareAssetDelete,
        copyBrowserAssets,
        cutBrowserAssets,
        pasteBrowserAssets,
        duplicateBrowserAssets,
        handleBrowserEditShortcut,
        registerCanvas,
        registerFrameRenderer,
        registerExportSetup,
        registerExportTeardown,
        importFiles,
        pasteClipboardMedia,
        readClipboardMedia,
        addAssetToTimeline,
        createProject,
        saveProjectPackage,
        openProjectPackage,
        recentProjects: recentProjectSnapshots.map(({ id, name, updatedAt }) => ({
          id,
          name,
          updatedAt,
        })),
        openRecentProject,
        armTextTool,
        armPenTool,
        addText,
        shapeToolPreset,
        armShapeTool,
        addShape,
        addDrawing,
        patchItem,
        addTrack,
        removeSelected,
        splitSelected,
        openStaggerClips,
        packSelectedToTrackStart,
        duplicateSelected,
        separateAudio,
        exportProject,
        exportFrame,
        cancelExport,
        exporting,
        exportProgress,
        exportStatus,
      }}
    >
      {children}
      <Dialog open={staggerOpen} onOpenChange={setStaggerOpen}>
        <DialogContent>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              applyStaggerClips();
            }}
          >
            <DialogHeader>
              <DialogTitle>Stagger clips</DialogTitle>
              <DialogDescription>
                Offset each selected clip by a fixed amount, top track first,
                then down by line (and left-to-right on the same track).
              </DialogDescription>
            </DialogHeader>
            <div className="my-4 flex flex-col gap-3">
              <label className="flex flex-col gap-1.5 text-sm">
                <span className="text-muted-foreground">Offset (seconds)</span>
                <Input
                  type="number"
                  min={0.01}
                  step={0.01}
                  autoFocus
                  aria-label="Stagger offset in seconds"
                  value={staggerSeconds}
                  onChange={(event) => setStaggerSeconds(event.target.value)}
                />
              </label>
              <fieldset className="flex flex-col gap-1.5">
                <legend className="text-sm text-muted-foreground">Direction</legend>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant={staggerDirection === "forward" ? "secondary" : "outline"}
                    aria-pressed={staggerDirection === "forward"}
                    onClick={() => setStaggerDirection("forward")}
                  >
                    Forwards
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={staggerDirection === "backward" ? "secondary" : "outline"}
                    aria-pressed={staggerDirection === "backward"}
                    onClick={() => setStaggerDirection("backward")}
                  >
                    Backwards
                  </Button>
                </div>
              </fieldset>
            </div>
            <DialogFooter>
              <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
              <Button
                type="submit"
                disabled={
                  !Number.isFinite(Number.parseFloat(staggerSeconds.replace(",", "."))) ||
                  Number.parseFloat(staggerSeconds.replace(",", ".")) <= 0
                }
              >
                Stagger
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <AlertDialog
        open={settingsMatch !== null}
        onOpenChange={(open) => {
          if (!open) resolveSettingsMatch(false);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Match project settings?</AlertDialogTitle>
            <AlertDialogDescription>
              Set the project to {settingsMatch?.width} × {settingsMatch?.height}
              {settingsMatch?.frameRateLabel} to match “{settingsMatch?.fileName}”.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep current settings</AlertDialogCancel>
            <AlertDialogAction onClick={() => resolveSettingsMatch(true)}>
              Match settings
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Context.Provider>
  );
};

export const useMediaWorkflow = () => {
  const value = React.useContext(Context);
  if (!value)
    throw new Error("useMediaWorkflow must be used inside MediaWorkflowProvider");
  return value;
};
