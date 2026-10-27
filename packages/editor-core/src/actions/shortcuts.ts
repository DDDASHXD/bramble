import { listActions } from "./define";
import type { Action, ShortcutBinding, ShortcutOverlayCategory } from "./types";

export const SHORTCUT_OVERRIDE_KEY = "bramble:shortcut-overrides:v1";

export type ShortcutOverrides = Record<string, readonly ShortcutBinding[] | null>;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isBinding = (value: unknown): value is ShortcutBinding =>
  isRecord(value) &&
  (value.key === undefined || typeof value.key === "string") &&
  (value.code === undefined || typeof value.code === "string") &&
  (value.primary === undefined || typeof value.primary === "boolean") &&
  (value.shift === undefined || typeof value.shift === "boolean") &&
  (value.alt === undefined || typeof value.alt === "boolean");

export const loadShortcutOverrides = (): ShortcutOverrides => {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(SHORTCUT_OVERRIDE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return {};
    const overrides: ShortcutOverrides = {};
    for (const [id, value] of Object.entries(parsed)) {
      if (value === null) {
        overrides[id] = null;
        continue;
      }
      if (!Array.isArray(value) || !value.every(isBinding)) continue;
      overrides[id] = value;
    }
    return overrides;
  } catch {
    return {};
  }
};

let overrides: ShortcutOverrides | null = null;

export const shortcutOverrides = () => {
  if (!overrides) overrides = loadShortcutOverrides();
  return overrides;
};

/** Future shortcut settings write here. `null` unbinds the default chord. */
export const setShortcutOverride = (
  id: string,
  binding: readonly ShortcutBinding[] | null,
) => {
  const next = { ...shortcutOverrides(), [id]: binding };
  overrides = next;
  if (typeof window === "undefined") return;
  window.localStorage.setItem(SHORTCUT_OVERRIDE_KEY, JSON.stringify(next));
};

export const effectiveBindings = (action: {
  id: string;
  shortcut?: readonly ShortcutBinding[];
}) => {
  const override = shortcutOverrides()[action.id];
  if (override === null) return [];
  if (override) return override;
  return action.shortcut ?? [];
};

/** Chord drawn in menus, the search field, and the shortcuts overlay. */
export const primaryBinding = (bindings: readonly ShortcutBinding[]) => bindings[0];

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

export const bindingMatches = (event: KeyboardEvent, binding: ShortcutBinding) => {
  if (isWindowsPlatform() && event.metaKey && !event.ctrlKey) return false;
  const primary = event.metaKey || event.ctrlKey;
  return (
    bindingKeyMatches(event, binding) &&
    primary === (binding.primary ?? false) &&
    event.shiftKey === (binding.shift ?? false) &&
    event.altKey === (binding.alt ?? false)
  );
};

const specificity = (binding: ShortcutBinding) =>
  (binding.primary ? 4 : 0) + (binding.shift ? 2 : 0) + (binding.alt ? 1 : 0);

export const matchingShortcutActions = (event: KeyboardEvent) => {
  const matches: { action: Action; rank: number }[] = [];
  for (const action of listActions()) {
    if (!action.shortcutActive) continue;
    let rank = -1;
    for (const binding of effectiveBindings(action)) {
      if (!bindingMatches(event, binding)) continue;
      rank = Math.max(rank, specificity(binding));
    }
    if (rank >= 0) matches.push({ action, rank });
  }
  matches.sort((a, b) => b.rank - a.rank);
  return matches.map((entry) => entry.action);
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

export type ShortcutPart =
  | { type: "command" | "shift" | "option" | "ctrl" | "alt" }
  | { type: "arrow"; direction: "left" | "right" | "up" | "down" }
  | { type: "key"; label: string };

const arrowDirection = (
  binding: ShortcutBinding,
): "left" | "right" | "up" | "down" | null => {
  const key = binding.key ?? "";
  if (key === "ArrowLeft") return "left";
  if (key === "ArrowRight") return "right";
  if (key === "ArrowUp") return "up";
  if (key === "ArrowDown") return "down";
  return null;
};

export const shortcutParts = (
  binding: ShortcutBinding | undefined,
  applePlatform = isApplePlatform(),
): ShortcutPart[] => {
  if (!binding) return [];
  const parts: ShortcutPart[] = [];
  if (applePlatform) {
    if (binding.alt) parts.push({ type: "option" });
    if (binding.shift) parts.push({ type: "shift" });
    if (binding.primary) parts.push({ type: "command" });
  } else {
    if (binding.primary) parts.push({ type: "ctrl" });
    if (binding.alt) parts.push({ type: "alt" });
    if (binding.shift) parts.push({ type: "shift" });
  }
  const direction = arrowDirection(binding);
  if (direction) parts.push({ type: "arrow", direction });
  else parts.push({ type: "key", label: keyLabel(binding) });
  return parts;
};

export const shortcutLabel = (
  binding: ShortcutBinding | undefined,
  applePlatform = isApplePlatform(),
) =>
  shortcutParts(binding, applePlatform)
    .map((part) => {
      if (part.type === "key") return part.label;
      if (part.type === "arrow") {
        if (part.direction === "left") return "←";
        if (part.direction === "right") return "→";
        if (part.direction === "up") return "↑";
        return "↓";
      }
      if (part.type === "command") return "⌘";
      if (part.type === "shift") return "⇧";
      if (part.type === "option") return "⌥";
      if (part.type === "ctrl") return "Ctrl";
      return "Alt";
    })
    .join(applePlatform ? "" : "+");

export const shortcutOverlayCategories: readonly ShortcutOverlayCategory[] = [
  "File",
  "Edit",
  "Tools",
  "Sequence",
  "View",
  "Playback",
];

export const shortcutOverlayCategory = (
  action: Action,
): ShortcutOverlayCategory | null => {
  if (!effectiveBindings(action).length) return null;
  if (action.category === "File") return "File";
  if (action.category === "Edit" || action.category === "Clip") return "Edit";
  if (action.category === "Tools") return "Tools";
  if (action.category === "Vector") return action.group === "Tools" ? "Tools" : "Edit";
  if (action.category === "Sequence") return "Sequence";
  if (action.category === "View") return "View";
  if (action.category === "Playback") return "Playback";
  return null;
};
