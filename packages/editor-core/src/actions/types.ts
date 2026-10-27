import type { EditorProject, TimelineItem } from "../model";
import type { ShapePreset } from "../shapes";
import type { EditorStore } from "../store";
import type { AssetId, ItemId, SequenceId, TrackId } from "../types";

export type PaletteCategory =
  | "File"
  | "Edit"
  | "Clip"
  | "Sequence"
  | "View"
  | "Tools"
  | "Playback"
  | "Help"
  | "Theme"
  | "Subsequences"
  | "Media"
  | "Tracks"
  | "Vector";

export type PaletteChoice = {
  id: string;
  label: string;
  tone?: "destructive";
  run: () => void;
};

export type PalettePreviewIcon =
  | "folder"
  | "sequence"
  | "video"
  | "audio"
  | "image"
  | "text"
  | "drawing"
  | "shape"
  | "track"
  | "marker";

export type PaletteItemPreview = {
  icon: PalettePreviewIcon;
  name: string;
  type: string;
};

export type PalettePromptIcon = PalettePreviewIcon | "pencil" | "folder-plus";

export type PalettePromptRequest = {
  title: string;
  placeholder: string;
  value?: string;
  select?: boolean;
  preview?: PaletteItemPreview;
  icon?: PalettePromptIcon;
  submit: (value: string) => void;
};

export type PaletteConfirmIcon = "search" | "trash";

export type PaletteConfirmRequest = {
  title: string;
  message: string;
  icon?: PaletteConfirmIcon;
  choices: PaletteChoice[];
};

export type PaletteLocation =
  | { kind: "root" }
  | { kind: "category"; category: PaletteCategory }
  | { kind: "group"; category: PaletteCategory; group: string }
  | {
      kind: "item";
      subject: "file" | "sequence" | "track";
      id: string;
      label: string;
    }
  | {
      kind: "item";
      subject: "track-color";
      id: string;
      label: string;
      trackLabel: string;
    };

export type ActionOverlayKind = "new" | "settings" | "export" | "shortcuts";

export type ActionRuntimeAsset = {
  waveform?: unknown;
  width?: number;
  height?: number;
};

export type ExportProjectOptions = {
  format?: "mp4" | "gif";
  width?: number;
  height?: number;
  fps?: number;
  quality?: number;
  fileName?: string;
  gifColors?: number;
  gifDither?: "none" | "bayer" | "sierra2_4a";
};

export type VectorToolName =
  | "select"
  | "node"
  | "pen"
  | "rectangle"
  | "ellipse"
  | "line"
  | "polygon"
  | "text";

export type VectorBooleanOp = "union" | "subtract" | "intersect";

/** Layer edits for the open vector document. Empty selection methods no-op. */
export type VectorLayerApi = {
  selection(): string[];
  layerName(): string;
  deleteSelection(): boolean;
  deletePoint(): boolean;
  cancelDraft(): boolean;
  duplicate(): boolean;
  selectAll(): boolean;
  clearSelection(): boolean;
  rename(name: string, id?: string): void;
  group(): void;
  ungroup(): void;
  combine(op: VectorBooleanOp): void;
  setTool(tool: VectorToolName): void;
  toggleVisible(ids?: string[]): void;
  toggleLocked(ids?: string[]): void;
  canGroup(): boolean;
  canUngroup(): boolean;
  canCombine(): boolean;
};

export type ActionWorkflow = {
  assets: { get(id: string): ActionRuntimeAsset | undefined };
  timelineClipboard: TimelineItem[];
  setTimelineClipboard(items: TimelineItem[]): void;
  browserClipboard: { mode: "copy" | "cut"; assetIds: AssetId[] } | null;
  browserSelection(): AssetId[];
  prepareAssetDelete(assetIds: AssetId[]): void;
  copyBrowserAssets(assetIds?: AssetId[]): boolean;
  cutBrowserAssets(assetIds?: AssetId[]): boolean;
  pasteBrowserAssets(parentId?: AssetId | null): Promise<boolean>;
  duplicateBrowserAssets(assetIds?: AssetId[]): Promise<boolean>;
  handleBrowserEditShortcut(
    action: "cut" | "copy" | "paste" | "duplicate" | "selectAll",
  ): boolean | Promise<boolean>;
  importFiles(files: FileList | File[], parentId?: AssetId | null): Promise<AssetId[]>;
  pasteClipboardMedia(files: File[]): Promise<boolean>;
  readClipboardMedia(): Promise<File[]>;
  addAssetToTimeline(
    assetId: AssetId,
    placement?: { trackId?: TrackId; start?: number },
  ): void;
  createFolder(name: string, parentId?: AssetId | null): AssetId | null;
  createSequence(parentId?: AssetId | null, name?: string): SequenceId | null;
  nestSelectionIntoNewSequence(itemIds?: ItemId[]): SequenceId | null;
  renameAsset(assetId: AssetId, name: string): void;
  removeAssets(assetIds: AssetId[]): void;
  removeSelected(): void;
  moveAssets(assetIds: AssetId[], parentId: AssetId | null): void;
  previewAsset(assetId: AssetId): void;
  openVectorEditor(assetId: AssetId): void;
  createVectorDocument(): void;
  workspace: "edit" | "vector";
  setWorkspace(mode: "edit" | "vector"): void;
  vectorLayers: VectorLayerApi;
  splitSelected(): void;
  openStaggerClips(): void;
  packSelectedToTrackStart(): void;
  separateAudio(itemId?: string): Promise<void>;
  patchItem(
    sequenceId: SequenceId,
    trackId: TrackId,
    itemId: ItemId,
    patch: Partial<Omit<TimelineItem, "id">>,
    options?: { mergeKey?: string; label?: string },
  ): void;
  addTrack(order?: number): TrackId | undefined;
  duplicateSelected(itemIds?: ItemId[]): void;
  armTextTool(): void;
  armPenTool(): void;
  armShapeTool(preset: ShapePreset): void;
  addText(): void;
  addDrawing(): void;
  addShape(preset: ShapePreset): void;
  recentProjects: Array<Pick<EditorProject, "id" | "name" | "updatedAt">>;
  openProjectPackage(file: File): Promise<void>;
  openRecentProject(projectId: string): Promise<void>;
  saveProjectPackage(): Promise<Blob>;
  exportProject(options?: ExportProjectOptions): Promise<void>;
  exportFrame(): Promise<void>;
  cancelExport(): void;
  exporting: boolean;
  resumeAudio(): void;
};

export type ActionCategory =
  | "File"
  | "Edit"
  | "Clip"
  | "Sequence"
  | "View"
  | "Tools"
  | "Playback"
  | "Help"
  | "Theme"
  | "Subsequences"
  | "Tracks"
  | "Vector";

export type ShortcutBinding = {
  key?: string;
  code?: string;
  primary?: boolean;
  shift?: boolean;
  alt?: boolean;
};

/** Shown in the keyboard-shortcuts overlay. Clip chords sit under Edit. */
export type ShortcutOverlayCategory =
  | "File"
  | "Edit"
  | "Tools"
  | "Sequence"
  | "View"
  | "Playback";

export type ActionPrompt = {
  placeholder: string;
  /** Prefills the palette field when the command is chosen from search. */
  initialValue?: (ctx: ActionContext) => string;
  /** Item row shown under the field while the name is edited. */
  preview?: (ctx: ActionContext) => PaletteItemPreview | undefined;
  /** Glyph beside the field. Rename with a preview uses a pencil when this is omitted. */
  icon?: PalettePromptIcon;
};

export type ActionUi = {
  openOverlay(kind: ActionOverlayKind): void;
  overlayOpen: boolean;
  commandPaletteOpen: boolean;
  toggleCommandPalette(): void;
  openCommandPalette(location?: PaletteLocation): void;
  prompt(request: PalettePromptRequest): void;
  confirm(request: PaletteConfirmRequest): void;
  openAbout(): void;
  pickMediaFiles(): void;
  pickProjectFile(): void;
  setTheme(theme: string): void;
  getTheme(): string;
};

export type ActionContext = {
  store: EditorStore;
  workflow: ActionWorkflow;
  ui: ActionUi;
};

// Default type parameters stay open so each action can declare its own arguments.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Action<Args extends unknown[] = any[], Result = any> = {
  (...args: Args): Result;
  id: string;
  name: string;
  description?: string;
  shortcut?: readonly ShortcutBinding[];
  category: ActionCategory;
  group?: string;
  prompt?: ActionPrompt;
  opensCategory?: ActionCategory;
  themePreview?: string;
  themeScheme?: "dark" | "light";
  palette: boolean;
  /** False keeps the chord visible but leaves the key to another listener (paste). */
  shortcutActive: boolean;
  enabled(): boolean;
  displayName(): string;
  hint(): string | undefined;
};

export type ActionSpec<Args extends unknown[], Result = void> = {
  id: string;
  name: string;
  description?: string;
  /** Every chord runs the action. The first is the label in menus and the search field. */
  shortcut?: readonly ShortcutBinding[];
  category: ActionCategory;
  group?: string;
  prompt?: ActionPrompt;
  opensCategory?: ActionCategory;
  themePreview?: string;
  themeScheme?: "dark" | "light";
  palette?: boolean;
  shortcutActive?: boolean;
  enabled?: (ctx: ActionContext) => boolean;
  label?: (ctx: ActionContext) => string;
  hint?: (ctx: ActionContext) => string | undefined;
  run: (ctx: ActionContext, ...args: Args) => Result;
};

export type CanvasAlignMode = "column" | "row" | "distribute";
