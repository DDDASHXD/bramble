export type ShortcutCategory =
  | "File"
  | "Edit"
  | "Tools"
  | "Sequence"
  | "View"
  | "Playback";

type ShortcutBinding = {
  key?: string;
  code?: string;
  primary?: boolean;
  shift?: boolean;
  alt?: boolean;
};

export type KeyboardShortcut = {
  id: string;
  label: string;
  category: ShortcutCategory;
  bindings: readonly ShortcutBinding[];
};

export const keyboardShortcuts = [
  {
    id: "project.new",
    label: "New project",
    category: "File",
    // Cmd/Ctrl+N is reserved by Chrome/Safari/Edge (new window) and never reaches the page.
    bindings: [{ key: "n", primary: true, alt: true }],
  },
  {
    id: "project.open",
    label: "Open project",
    category: "File",
    bindings: [{ key: "o", primary: true }],
  },
  {
    id: "project.save",
    label: "Save project",
    category: "File",
    bindings: [{ key: "s", primary: true }],
  },
  {
    id: "media.import",
    label: "Import media",
    category: "File",
    bindings: [{ key: "i", primary: true }],
  },
  {
    id: "project.export",
    label: "Export",
    category: "File",
    bindings: [{ key: "e", primary: true }],
  },
  {
    id: "edit.undo",
    label: "Undo",
    category: "Edit",
    bindings: [{ key: "z", primary: true }],
  },
  {
    id: "edit.redo",
    label: "Redo",
    category: "Edit",
    bindings: [{ key: "z", primary: true, shift: true }],
  },
  {
    id: "edit.cut",
    label: "Cut clips",
    category: "Edit",
    bindings: [{ key: "x", primary: true }],
  },
  {
    id: "edit.copy",
    label: "Copy clips",
    category: "Edit",
    bindings: [{ key: "c", primary: true }],
  },
  {
    id: "edit.paste",
    label: "Paste clips",
    category: "Edit",
    bindings: [{ key: "v", primary: true }],
  },
  {
    id: "edit.duplicate",
    label: "Duplicate clips",
    category: "Edit",
    bindings: [{ key: "d", primary: true }],
  },
  {
    id: "edit.delete",
    label: "Delete selected clips",
    category: "Edit",
    bindings: [{ key: "Delete" }, { key: "Backspace" }],
  },
  {
    id: "edit.selectAll",
    label: "Select all clips",
    category: "Edit",
    bindings: [{ key: "a", primary: true }],
  },
  {
    id: "edit.clearSelection",
    label: "Clear selection",
    category: "Edit",
    bindings: [{ key: "Escape" }],
  },
  {
    id: "tool.pointer",
    label: "Pointer tool",
    category: "Tools",
    bindings: [{ key: "v" }],
  },
  { id: "tool.text", label: "Text tool", category: "Tools", bindings: [{ key: "t" }] },
  {
    id: "tool.square",
    label: "Add square",
    category: "Tools",
    bindings: [{ key: "r" }],
  },
  {
    id: "tool.circle",
    label: "Add circle",
    category: "Tools",
    bindings: [{ key: "o" }],
  },
  { id: "tool.draw", label: "Draw tool", category: "Tools", bindings: [{ key: "d" }] },
  {
    id: "clip.split",
    label: "Split at playhead",
    category: "Edit",
    bindings: [{ key: "k", primary: true }],
  },
  {
    id: "clip.stagger",
    label: "Stagger clips",
    category: "Edit",
    bindings: [{ key: "g", primary: true, shift: true }],
  },
  {
    id: "clip.moveToTrackStart",
    label: "Move to start of track",
    category: "Edit",
    bindings: [{ key: "ArrowLeft", primary: true, shift: true }],
  },
  {
    id: "clip.flipHorizontal",
    label: "Flip horizontal",
    category: "Edit",
    bindings: [{ key: "h", shift: true }],
  },
  {
    id: "clip.flipVertical",
    label: "Flip vertical",
    category: "Edit",
    bindings: [{ key: "v", shift: true }],
  },
  {
    id: "track.addVideo",
    label: "Add video track",
    category: "Sequence",
    bindings: [{ key: "v", primary: true, shift: true }],
  },
  {
    id: "track.addAudio",
    label: "Add audio track",
    category: "Sequence",
    bindings: [{ key: "a", primary: true, shift: true }],
  },
  {
    id: "view.zoomIn",
    label: "Sequence zoom in",
    category: "View",
    bindings: [
      { key: "+", primary: true, shift: true },
      { key: "=", primary: true },
      { code: "Equal", primary: true },
      { code: "NumpadAdd", primary: true },
    ],
  },
  {
    id: "view.zoomOut",
    label: "Sequence zoom out",
    category: "View",
    bindings: [
      { key: "-", primary: true },
      { code: "Minus", primary: true },
      { code: "NumpadSubtract", primary: true },
    ],
  },
  {
    id: "view.canvasZoomIn",
    label: "Canvas zoom in",
    category: "View",
    bindings: [{ key: "=", primary: true, alt: true }],
  },
  {
    id: "view.canvasZoomOut",
    label: "Canvas zoom out",
    category: "View",
    bindings: [{ key: "-", primary: true, alt: true }],
  },
  {
    id: "view.canvasZoom100",
    label: "Canvas zoom to 100%",
    category: "View",
    bindings: [{ key: "0", primary: true, alt: true }],
  },
  {
    id: "view.canvasFit",
    label: "Fit canvas to view",
    category: "View",
    bindings: [{ key: "1", primary: true, alt: true }],
  },
  {
    id: "view.toggleRulers",
    label: "Toggle rulers",
    category: "View",
    bindings: [{ key: "r", primary: true, alt: true }],
  },
  {
    id: "command.palette",
    label: "Command palette",
    category: "View",
    bindings: [{ key: "p", primary: true, shift: true }],
  },
  {
    id: "playback.toggle",
    label: "Play / pause",
    category: "Playback",
    bindings: [{ code: "Space" }],
  },
  {
    id: "playback.loop",
    label: "Toggle playback looping",
    category: "Playback",
    bindings: [{ key: "l" }],
  },
  {
    id: "playback.seekBack",
    label: "Seek backward 10 seconds",
    category: "Playback",
    bindings: [{ key: "ArrowLeft" }],
  },
  {
    id: "playback.seekForward",
    label: "Seek forward 10 seconds",
    category: "Playback",
    bindings: [{ key: "ArrowRight" }],
  },
  {
    id: "playback.seekBackFine",
    label: "Seek backward 5 seconds",
    category: "Playback",
    bindings: [{ key: "ArrowLeft", shift: true }],
  },
  {
    id: "playback.seekForwardFine",
    label: "Seek forward 5 seconds",
    category: "Playback",
    bindings: [{ key: "ArrowRight", shift: true }],
  },
  {
    id: "playback.previousFrame",
    label: "Previous frame",
    category: "Playback",
    bindings: [{ key: "," }],
  },
  {
    id: "playback.nextFrame",
    label: "Next frame",
    category: "Playback",
    bindings: [{ key: "." }],
  },
] as const satisfies readonly KeyboardShortcut[];

export type ShortcutId = (typeof keyboardShortcuts)[number]["id"];

const shortcutById: ReadonlyMap<string, KeyboardShortcut> = new Map(
  keyboardShortcuts.map((shortcut) => [shortcut.id, shortcut]),
);

/** True on macOS / iOS. False on Windows, Linux, and other desktops. */
export const isApplePlatform = () => {
  if (typeof navigator === "undefined") return true;
  const platform =
    (
      navigator as Navigator & {
        userAgentData?: { platform?: string };
      }
    ).userAgentData?.platform ??
    navigator.platform ??
    "";
  if (/Mac|iPhone|iPad|iPod|macOS/i.test(platform)) return true;
  if (/Win|Linux|Android/i.test(platform)) return false;
  return /Mac OS X|Macintosh|iPhone|iPad|iPod/i.test(navigator.userAgent);
};

const isWindowsPlatform = () => {
  if (typeof navigator === "undefined") return false;
  const platform =
    (
      navigator as Navigator & {
        userAgentData?: { platform?: string };
      }
    ).userAgentData?.platform ??
    navigator.platform ??
    "";
  return /Win/i.test(platform) || /Windows/i.test(navigator.userAgent);
};

const bindingKeyMatches = (event: KeyboardEvent, binding: ShortcutBinding) => {
  if (binding.code !== undefined) return event.code === binding.code;
  if (binding.key === undefined) return true;
  if (event.key.toLowerCase() === binding.key.toLowerCase()) return true;
  // Under modifiers, some layouts report odd `key` values; `code` stays stable.
  if (/^[a-z]$/i.test(binding.key) && event.code === `Key${binding.key.toUpperCase()}`)
    return true;
  if (/^[0-9]$/.test(binding.key) && event.code === `Digit${binding.key}`) return true;
  if (binding.key === "+" && (event.code === "Equal" || event.code === "NumpadAdd"))
    return true;
  if (binding.key === "-" && (event.code === "Minus" || event.code === "NumpadSubtract"))
    return true;
  if (binding.key === "=" && event.code === "Equal") return true;
  return false;
};

export const matchesShortcut = (event: KeyboardEvent, id: ShortcutId) => {
  const shortcut = shortcutById.get(id);
  if (!shortcut) return false;
  // Windows key is metaKey without ctrl; never treat it as the app primary modifier.
  if (isWindowsPlatform() && event.metaKey && !event.ctrlKey) return false;
  return shortcut.bindings.some((binding) => {
    const primary = event.metaKey || event.ctrlKey;
    return (
      bindingKeyMatches(event, binding) &&
      primary === (binding.primary ?? false) &&
      event.shiftKey === (binding.shift ?? false) &&
      event.altKey === (binding.alt ?? false)
    );
  });
};

const keyLabel = (binding: ShortcutBinding) => {
  if (binding.code === "Space") return "Space";
  if (binding.code === "Equal" || binding.code === "NumpadAdd") return "+";
  if (binding.code === "Minus" || binding.code === "NumpadSubtract") return "-";
  const key = binding.key ?? binding.code ?? "";
  return (
    (
      {
        ArrowLeft: "←",
        ArrowRight: "→",
        Backspace: "⌫",
        Delete: "Del",
        Escape: "Esc",
      } as Record<string, string>
    )[key] ?? key.toUpperCase()
  );
};

export const shortcutLabel = (id: ShortcutId, applePlatform = isApplePlatform()) => {
  const binding = shortcutById.get(id)?.bindings[0];
  if (!binding) return "";
  const key = keyLabel(binding);
  if (applePlatform) {
    return `${binding.alt ? "⌥" : ""}${binding.shift ? "⇧" : ""}${binding.primary ? "⌘" : ""}${key}`;
  }
  return [
    binding.primary ? "Ctrl" : "",
    binding.alt ? "Alt" : "",
    binding.shift ? "Shift" : "",
    key,
  ]
    .filter(Boolean)
    .join("+");
};

export const shortcutCategories: readonly ShortcutCategory[] = [
  "File",
  "Edit",
  "Tools",
  "Sequence",
  "View",
  "Playback",
];
