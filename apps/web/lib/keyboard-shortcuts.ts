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
    bindings: [{ key: "n", primary: true }],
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
  { id: "tool.text", label: "Add text", category: "Tools", bindings: [{ key: "t" }] },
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
    label: "Zoom in",
    category: "View",
    bindings: [
      { key: "+", primary: true, shift: true },
      { key: "=", primary: true },
    ],
  },
  {
    id: "view.zoomOut",
    label: "Zoom out",
    category: "View",
    bindings: [{ key: "-", primary: true }],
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

export const matchesShortcut = (event: KeyboardEvent, id: ShortcutId) => {
  const shortcut = shortcutById.get(id);
  if (!shortcut || event.altKey) return false;
  return shortcut.bindings.some((binding) => {
    const primary = event.metaKey || event.ctrlKey;
    return (
      (binding.key === undefined ||
        event.key.toLowerCase() === binding.key.toLowerCase()) &&
      (binding.code === undefined || event.code === binding.code) &&
      primary === (binding.primary ?? false) &&
      event.shiftKey === (binding.shift ?? false)
    );
  });
};

const keyLabel = (binding: ShortcutBinding) => {
  if (binding.code === "Space") return "Space";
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

export const shortcutLabel = (id: ShortcutId) => {
  const binding = shortcutById.get(id)?.bindings[0];
  if (!binding) return "";
  const modifiers = [binding.shift ? "⇧" : "", binding.primary ? "⌘" : ""].join("");
  return `${modifiers}${keyLabel(binding)}`;
};

export const shortcutCategories: readonly ShortcutCategory[] = [
  "File",
  "Edit",
  "Tools",
  "Sequence",
  "View",
  "Playback",
];
