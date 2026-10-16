import type { ShortcutId } from "@/lib/keyboard-shortcuts";

export type AppCommandCategory =
  | "File"
  | "Edit"
  | "Clip"
  | "Sequence"
  | "View"
  | "Tools"
  | "Playback"
  | "Help"
  | "Theme";

export type AppCommand = {
  id: string;
  label: string;
  category: AppCommandCategory;
  shortcutId?: ShortcutId;
  keywords?: string;
  enabled?: boolean;
  run: () => void;
};

const normalize = (value: string) => value.trim().toLowerCase();

/** Simple ranked filter: prefix matches rank above substring matches. */
export const filterAppCommands = (
  commands: readonly AppCommand[],
  query: string,
): AppCommand[] => {
  const needle = normalize(query);
  if (!needle) return commands.filter((command) => command.enabled !== false);

  const scored: { command: AppCommand; score: number }[] = [];
  for (const command of commands) {
    const haystack = normalize(
      `${command.label} ${command.category} ${command.keywords ?? ""} ${command.id}`,
    );
    if (!haystack.includes(needle)) continue;
    const label = normalize(command.label);
    let score = 0;
    if (label === needle) score = 100;
    else if (label.startsWith(needle)) score = 80;
    else if (haystack.startsWith(needle)) score = 60;
    else if (label.includes(needle)) score = 40;
    else score = 20;
    if (command.enabled === false) score -= 5;
    scored.push({ command, score });
  }
  return scored
    .sort((a, b) => b.score - a.score || a.command.label.localeCompare(b.command.label))
    .map((entry) => entry.command);
};
