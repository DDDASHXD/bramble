import type {
  PaletteConfirmRequest,
  PaletteItemPreview,
  PaletteLocation,
  PalettePromptIcon,
  PalettePromptRequest,
} from "@/lib/app-commands";
import type { OverlayKind } from "@/components/editor-overlays";
import type { EditorStore } from "@workspace/editor-core";
import type { Workflow } from "@/components/media-workflow";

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
  | "Subsequences";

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
  openOverlay(kind: Exclude<OverlayKind, null>): void;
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
  workflow: Workflow;
  ui: ActionUi;
};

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
