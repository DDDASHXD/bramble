"use client";

import React from "react";
import type {
  AssetId,
  EditorProject,
  ItemId,
  PenPath,
  SequenceId,
  VectorScene,
  VectorLayerApi,
  VectorToolName,
  ShapePreset,
  TimelineItem,
  TrackId,
} from "@workspace/editor-core";
import type { VectorLayerHandlers } from "./vector-layers";
import type { AudioWaveform } from "@/lib/audio-waveform";
import type { AnimatedImageFrameSource, VideoElementPreview, VideoFrameSource } from "@workspace/renderer";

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

export type PlayerTab = "timeline" | "preview";

export type WorkspaceMode = "edit" | "vector";

export type VectorTool = VectorToolName;

export type BrowserSelectionHandlers = {
  getSelection: () => AssetId[];
  getPasteParent: () => AssetId | null;
  setSelection: (ids: AssetId[]) => void;
  selectAll: () => void;
  /** Runs before assets are removed, so the browser can leave a deleted folder. */
  prepareDelete?: (ids: AssetId[]) => void;
};

export type SettingsMatchPrompt = {
  fileName: string;
  width: number;
  height: number;
  frameRateLabel: string;
  resolve: (match: boolean) => void;
};

export type Workflow = {
  assets: Map<string, RuntimeAsset>;
  previewAssetId: AssetId | null;
  vectorAssetId: AssetId | null;
  playerTab: PlayerTab;
  workspace: WorkspaceMode;
  setWorkspace(mode: WorkspaceMode): void;
  vectorLayers: VectorLayerApi;
  registerVectorLayers(handlers: VectorLayerHandlers | null): void;
  registerVectorPointDelete(fn: (() => boolean) | null): void;
  registerVectorDraftCancel(fn: (() => boolean) | null): void;
  /** Bumped when the vector layer selection changes so menus re-read action.enabled(). */
  vectorSelectionVersion: number;
  bumpVectorSelection(): void;
  vectorBootTool: VectorTool | null;
  peekVectorBootTool(): VectorTool | null;
  takeVectorBootTool(): VectorTool | null;
  setPlayerTab(tab: PlayerTab): void;
  previewAsset(assetId: AssetId): void;
  openVectorEditor(assetId: AssetId): void;
  createVectorDocument(): void;
  patchVectorScene(
    assetId: AssetId,
    scene: VectorScene,
    options?: { mergeKey?: string; label?: string },
  ): void;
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
  registerBrowserSelection(handlers: BrowserSelectionHandlers | null): void;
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
  addText(
    placement?: {
      position: { x: number; y: number };
      width?: number;
      height?: number;
      sizing?: "auto" | "fixed";
      trackId?: TrackId;
      start?: number;
    },
    options?: { mergeKey?: string },
  ): { sequenceId: SequenceId; trackId: TrackId; itemId: ItemId } | undefined;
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
    options?: { mergeKey?: string },
  ): { sequenceId: SequenceId; trackId: TrackId; itemId: ItemId } | undefined;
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
  resumeAudio(): void;
  exporting: boolean;
  exportProgress: number;
  exportStatus: string;
};

export const MediaWorkflowContext = React.createContext<Workflow | null>(null);
