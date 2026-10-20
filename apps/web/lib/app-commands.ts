import type { ShortcutBinding } from "@/lib/actions/types";
import {
  emptyCommandUsage,
  type CommandUsage,
} from "@/lib/command-usage";

export type AppCommandCategory =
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
  | "Media";

export const PALETTE_CATEGORIES: readonly AppCommandCategory[] = [
  "File",
  "Media",
  "Edit",
  "Clip",
  "Sequence",
  "Tools",
  "View",
  "Playback",
  "Help",
  "Theme",
];

/** Groups with at least this many commands become a nested submenu. */
export const PALETTE_GROUP_MIN = 2;

export type AppCommandArgument = {
  placeholder: string;
  initialValue?: string;
  preview?: PaletteItemPreview;
  icon?: PalettePromptIcon;
  submit: (value: string) => void;
};

export type PaletteChoice = {
  id: string;
  label: string;
  tone?: "destructive";
  run: () => void;
};

/** Glyph for a rename preview row. */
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

/** Non-interactive row shown while a name is being edited. */
export type PaletteItemPreview = {
  icon: PalettePreviewIcon;
  name: string;
  type: string;
};

/** Icon beside the name field. Rename defaults to a pencil when a preview is set. */
export type PalettePromptIcon = PalettePreviewIcon | "pencil" | "folder-plus";

/** Opens the palette with the search field as the value being edited. */
export type PalettePromptRequest = {
  title: string;
  placeholder: string;
  value?: string;
  select?: boolean;
  preview?: PaletteItemPreview;
  icon?: PalettePromptIcon;
  submit: (value: string) => void;
};

/** Icon shown in the palette header for a confirm. */
export type PaletteConfirmIcon = "search" | "trash";

export type PaletteConfirmRequest = {
  title: string;
  message: string;
  /** Header glyph. Destructive confirms default to the trash icon. */
  icon?: PaletteConfirmIcon;
  choices: PaletteChoice[];
};

export type PaletteSession =
  | { kind: "search"; location?: PaletteLocation }
  | ({ kind: "prompt" } & PalettePromptRequest)
  | ({ kind: "confirm" } & PaletteConfirmRequest)
  | { kind: "about" };

export type AppCommand = {
  id: string;
  label: string;
  category: AppCommandCategory;
  /** Nested submenu label inside `category` when several commands share it. */
  group?: string;
  bindings?: readonly ShortcutBinding[];
  keywords?: string;
  enabled?: boolean;
  /** Choosing the command asks for this value instead of running immediately. */
  argument?: AppCommandArgument;
  /** Opens this palette category instead of running and closing. */
  opensCategory?: AppCommandCategory;
  /** When set, highlighting this command previews the theme without saving it. */
  themePreview?: string;
  /** Dark or light grouping for theme commands. */
  themeScheme?: "dark" | "light";
  /** Short status shown on the row, such as the saved theme. */
  hint?: string;
  /** Opens an action menu for this file or subsequence. Ignored inside Open Subsequence. */
  itemMenu?: PaletteItemRef;
  /** Shown only inside the action menu for this file or subsequence. */
  itemAction?: PaletteItemRef;
  run: () => void;
};

export type PaletteItemRef = {
  subject: "file" | "sequence";
  id: string;
};

export type PaletteLocation =
  | { kind: "root" }
  | { kind: "category"; category: AppCommandCategory }
  | { kind: "group"; category: AppCommandCategory; group: string }
  | { kind: "item"; subject: "file" | "sequence"; id: string; label: string };

/** Root search opens the action menu. Inside Open Subsequence, a subsequence row just opens it. */
export const commandOpensItemMenu = (command: AppCommand, location: PaletteLocation) =>
  Boolean(command.itemMenu) &&
  !(
    location.kind === "category" &&
    location.category === "Subsequences" &&
    command.itemMenu?.subject === "sequence"
  );

export type PaletteEntry =
  | { kind: "heading"; id: string; label: string }
  | { kind: "notice"; id: string; title: string; message: string }
  | { kind: "menu"; id: string; label: string; location: PaletteLocation }
  | { kind: "command"; command: AppCommand }
  | { kind: "choice"; choice: PaletteChoice };

export const paletteCategoryLabel = (category: AppCommandCategory) => {
  if (category === "Theme") return "Choose theme";
  if (category === "Subsequences") return "Open subsequence";
  return category;
};

const normalize = (value: string) => value.trim().toLowerCase();

const usageCount = (usage: CommandUsage, id: string) => usage.counts[id] ?? 0;

const usageTime = (usage: CommandUsage, id: string) => usage.lastUsed[id] ?? 0;

const compareUsage = (
  usage: CommandUsage,
  a: { id: string; label: string },
  b: { id: string; label: string },
) =>
  usageCount(usage, b.id) - usageCount(usage, a.id) ||
  usageTime(usage, b.id) - usageTime(usage, a.id) ||
  a.label.localeCompare(b.label);

/** How tightly `query` sits inside `target` when its letters appear in order. 0 means they do not. */
const subsequenceScore = (query: string, target: string, inLabel: boolean) => {
  if (!query || !target) return 0;
  let queryIndex = 0;
  let start = -1;
  let last = -1;
  let consecutive = 0;
  let wordStarts = 0;
  for (let index = 0; index < target.length && queryIndex < query.length; index += 1) {
    if (target.charAt(index) !== query.charAt(queryIndex)) continue;
    if (start < 0) start = index;
    if (index === last + 1) consecutive += 1;
    const previous = index === 0 ? "" : target.charAt(index - 1);
    if (index === 0 || /[^a-z0-9]/.test(previous)) wordStarts += 1;
    last = index;
    queryIndex += 1;
  }
  if (queryIndex < query.length || start < 0) return 0;
  const gaps = last - start + 1 - query.length;
  const compactness = query.length / (query.length + gaps);
  let score = Math.round(compactness * 14);
  if (start === 0) score += 6;
  score += Math.min(4, consecutive);
  if (wordStarts > 0) score += 2;
  if (inLabel) score += 4;
  return score;
};

const wordsFrom = (value: string) =>
  value.split(/[^a-z0-9]+/).filter((word) => word.length > 1);

/** Best in-order letter match of one query word against the label, then the rest of the command. */
const letterScore = (token: string, label: string, haystack: string) => {
  const folded = label.replace(/[^a-z0-9]+/g, "");
  let best = Math.max(
    subsequenceScore(token, label, true),
    subsequenceScore(token, folded, true),
  );
  for (const word of wordsFrom(label)) {
    if (word === token) best = Math.max(best, 19);
    else if (token.length >= 2 && word.startsWith(token)) best = Math.max(best, 18);
    else best = Math.max(best, subsequenceScore(token, word, true));
  }
  return Math.max(best, subsequenceScore(token, haystack, false));
};

/** Ranked filter. Usage reorders a match band and can lift a command by one band. */
export const filterAppCommands = (
  commands: readonly AppCommand[],
  query: string,
  usage: CommandUsage = emptyCommandUsage(),
  options?: { includeThemePreview?: boolean },
): AppCommand[] => {
  const needle = normalize(query);
  const enabled = commands.filter((command) => command.enabled !== false);
  if (!needle) return [...enabled].sort((a, b) => compareUsage(usage, a, b));

  const scored: { command: AppCommand; score: number }[] = [];
  const seen = new Set<string>();
  for (const command of commands) {
    if (seen.has(command.id)) continue;
    const haystack = normalize(
      `${command.label} ${command.category} ${command.group ?? ""} ${command.keywords ?? ""} ${command.id}`,
    );
    if (command.themePreview && !options?.includeThemePreview) continue;
    const label = normalize(command.label);
    let score = 0;
    if (haystack.includes(needle)) {
      if (label === needle) score = 100;
      else if (label.startsWith(needle)) score = 80;
      else if (haystack.startsWith(needle)) score = 60;
      else if (label.includes(needle)) score = 40;
      else score = 20;
    } else {
      const tokens = needle.split(/\s+/).filter((token) => token.length > 0);
      score = 0;
      for (const token of tokens) {
        const rank = letterScore(token, label, haystack);
        if (rank === 0) {
          score = 0;
          break;
        }
        score = score === 0 ? rank : Math.min(score, rank);
      }
      if (score === 0) continue;
    }
    if (command.enabled === false) score -= 5;
    seen.add(command.id);
    scored.push({ command, score });
  }
  return scored
    .sort(
      (a, b) =>
        b.score - a.score || compareUsage(usage, a.command, b.command),
    )
    .map((entry) => entry.command);
};

const enabledIn = (
  commands: readonly AppCommand[],
  category: AppCommandCategory,
) =>
  commands.filter(
    (command) =>
      command.category === category &&
      command.enabled !== false &&
      !command.itemAction,
  );

const groupMenus = (
  commands: readonly AppCommand[],
  category: AppCommandCategory,
  usage: CommandUsage,
): { menu: PaletteEntry; count: number; lastUsed: number }[] => {
  const names = [
    ...new Set(
      commands
        .filter((command) => command.category === category && command.group)
        .map((command) => command.group as string),
    ),
  ];
  const menus: { menu: Extract<PaletteEntry, { kind: "menu" }>; count: number; lastUsed: number }[] =
    [];
  for (const group of names) {
    const members = commands.filter(
      (command) => command.category === category && command.group === group,
    );
    const visible = members.filter((command) => command.enabled !== false);
    if (members.length < PALETTE_GROUP_MIN || visible.length === 0) continue;
    const count = Math.max(...visible.map((command) => usageCount(usage, command.id)));
    const lastUsed = Math.max(...visible.map((command) => usageTime(usage, command.id)));
    menus.push({
      count,
      lastUsed,
      menu: {
        kind: "menu",
        id: `group:${category}:${group}`,
        label: group,
        location: { kind: "group", category, group },
      },
    });
  }
  return menus;
};

const commandEntries = (commands: readonly AppCommand[]): PaletteEntry[] =>
  commands.map((command) => ({ kind: "command", command }));

const byLabel = (a: AppCommand, b: AppCommand) => a.label.localeCompare(b.label);

/** Theme rows stay in Dark, then Light, each alphabetical, with section labels. */
const themeSectionEntries = (commands: readonly AppCommand[]): PaletteEntry[] | null => {
  if (!commands.length || commands.some((command) => !command.themePreview)) return null;
  const entries: PaletteEntry[] = [];
  for (const scheme of ["dark", "light"] as const) {
    const section = commands
      .filter((command) => command.themeScheme === scheme)
      .sort(byLabel);
    if (!section.length) continue;
    entries.push({
      kind: "heading",
      id: `heading:theme-${scheme}`,
      label: scheme === "dark" ? "Dark" : "Light",
    });
    entries.push(...commandEntries(section));
  }
  return entries;
};

const commandsInLocation = (
  commands: readonly AppCommand[],
  location: PaletteLocation,
) =>
  commands.filter((command) => {
    if (location.kind === "item") {
      return (
        command.itemAction?.subject === location.subject &&
        command.itemAction.id === location.id
      );
    }
    if (command.itemAction) return false;
    if (location.kind === "root") return !command.themePreview;
    if (command.opensCategory) return false;
    if (command.category !== location.category) return false;
    if (location.kind === "group") return command.group === location.group;
    if (location.category === "Theme") return Boolean(command.themePreview);
    return !command.themePreview;
  });

export const buildPaletteEntries = (
  commands: readonly AppCommand[],
  query: string,
  usage: CommandUsage,
  location: PaletteLocation,
): PaletteEntry[] => {
  const needle = normalize(query);
  if (needle) {
    const themeSearch = location.kind === "category" && location.category === "Theme";
    const matched = filterAppCommands(
      commandsInLocation(commands, location),
      query,
      usage,
      { includeThemePreview: themeSearch },
    );
    if (themeSearch) return themeSectionEntries(matched) ?? [];
    return commandEntries(matched);
  }

  if (location.kind === "item") {
    const visible = commands.filter(
      (command) =>
        command.itemAction?.subject === location.subject &&
        command.itemAction.id === location.id &&
        command.enabled !== false,
    );
    return [
      { kind: "heading", id: `heading:item:${location.id}`, label: location.label },
      ...commandEntries(visible),
    ];
  }

  if (location.kind === "group") {
    const visible = commands.filter(
      (command) =>
        command.category === location.category &&
        command.group === location.group &&
        command.enabled !== false,
    );
    return [
      { kind: "heading", id: `heading:${location.group}`, label: location.group },
      ...commandEntries([...visible].sort((a, b) => compareUsage(usage, a, b))),
    ];
  }

  if (location.kind === "category") {
    const visible = enabledIn(commands, location.category);
    if (location.category === "Theme") {
      return (
        themeSectionEntries(visible.filter((command) => command.themePreview)) ?? []
      );
    }
    if (location.category === "Subsequences" || location.category === "Media") {
      return [
        {
          kind: "heading",
          id: `heading:${location.category}`,
          label: paletteCategoryLabel(location.category),
        },
        ...commandEntries([...visible].sort(byLabel)),
      ];
    }
    const menus = groupMenus(commands, location.category, usage);
    const grouped = new Set(
      menus.flatMap((entry) =>
        entry.menu.kind === "menu" && entry.menu.location.kind === "group"
          ? [entry.menu.location.group]
          : [],
      ),
    );
    const loose = visible.filter(
      (command) => !command.group || !grouped.has(command.group),
    );
    const mixed: {
      count: number;
      lastUsed: number;
      label: string;
      entry: PaletteEntry;
    }[] = [
      ...menus.map((entry) => ({
        count: entry.count,
        lastUsed: entry.lastUsed,
        label: entry.menu.kind === "menu" ? entry.menu.label : "",
        entry: entry.menu,
      })),
      ...loose.map((command) => ({
        count: usageCount(usage, command.id),
        lastUsed: usageTime(usage, command.id),
        label: command.label,
        entry: { kind: "command" as const, command },
      })),
    ];
    mixed.sort(
      (a, b) =>
        b.count - a.count || b.lastUsed - a.lastUsed || a.label.localeCompare(b.label),
    );
    return [
      {
        kind: "heading",
        id: `heading:${location.category}`,
        label: paletteCategoryLabel(location.category),
      },
      ...mixed.map((entry) => entry.entry),
    ];
  }

  const entries: PaletteEntry[] = [];
  const recent = usage.recent.flatMap((id) => {
    const command = commands.find((candidate) => candidate.id === id);
    return command &&
      command.enabled !== false &&
      !command.themePreview &&
      !command.opensCategory &&
      !command.itemAction
      ? [command]
      : [];
  });
  if (recent.length) {
    entries.push({ kind: "heading", id: "heading:recent", label: "Recent" });
    entries.push(...commandEntries(recent));
  }
  const categories = PALETTE_CATEGORIES.filter(
    (category) => enabledIn(commands, category).length > 0,
  );
  for (const category of categories) {
    entries.push({
      kind: "menu",
      id: `category:${category}`,
      label: paletteCategoryLabel(category),
      location: { kind: "category", category },
    });
  }
  return entries;
};

export const paletteEntryKey = (entry: PaletteEntry) => {
  if (entry.kind === "command") return entry.command.id;
  if (entry.kind === "choice") return `choice:${entry.choice.id}`;
  return entry.id;
};

export const isPaletteEntrySelectable = (entry: PaletteEntry) =>
  entry.kind === "menu" ||
  entry.kind === "choice" ||
  (entry.kind === "command" && entry.command.enabled !== false);
