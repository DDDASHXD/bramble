export const COMMAND_USAGE_STORAGE_KEY = "bramble:command-palette:v1";

/** Previous palette ids, kept so recents survive the action catalog. */
const LEGACY_ACTION_IDS: Record<string, string> = {
  "media.import": "files.import",
  "media.newFolder": "files.createFolder",
  "clip.split": "timeline.clips.split",
  "clip.moveToTrackStart": "timeline.clips.moveToTrackStart",
  "clip.trimStart": "timeline.clips.trimStart",
  "clip.trimEnd": "timeline.clips.trimEnd",
  "clip.toggleEnabled": "timeline.clips.toggleEnabled",
  "clip.flipHorizontal": "timeline.clips.flipHorizontal",
  "clip.flipVertical": "timeline.clips.flipVertical",
  "clip.separateAudio": "timeline.clips.separateAudio",
  "clip.stagger": "timeline.clips.stagger",
  "clip.mute": "timeline.clips.mute",
  "clip.removeTransition": "timeline.clips.removeTransition",
  "clip.openNested": "timeline.clips.openNested",
  "track.add": "timeline.tracks.add",
  "track.deleteEmpty": "timeline.tracks.deleteEmpty",
  "tool.pointer": "tools.pointer",
  "tool.text": "tools.text",
  "tool.square": "tools.square",
  "tool.circle": "tools.circle",
  "tool.addText": "tools.addText",
  "tool.addDrawing": "tools.addDrawing",
  "tool.draw": "tools.draw",
  "playback.toggle": "player.toggle",
  "playback.goToStart": "player.goToStart",
  "playback.goToEnd": "player.goToEnd",
  "playback.previousFrame": "player.previousFrame",
  "playback.nextFrame": "player.nextFrame",
  "playback.seekBack": "player.seekBack",
  "playback.seekForward": "player.seekForward",
  "playback.seekBackFine": "player.seekBackFine",
  "playback.seekForwardFine": "player.seekForwardFine",
  "playback.loop": "player.loop",
  "theme.choose": "view.chooseTheme",
  "command.palette": "view.commandPalette",
};

const remapActionId = (id: string) => {
  if (LEGACY_ACTION_IDS[id]) return LEGACY_ACTION_IDS[id];
  if (id.startsWith("tool.addShape.")) return `tools.addShape.${id.slice("tool.addShape.".length)}`;
  if (id.startsWith("theme.") && id !== "theme.choose") return `view.theme.${id.slice("theme.".length)}`;
  return id;
};
export const COMMAND_RECENT_LIMIT = 8;

export type CommandUsage = {
  counts: Record<string, number>;
  /** Newest first. Duplicates are moved to the front. */
  recent: string[];
  lastUsed: Record<string, number>;
};

export const emptyCommandUsage = (): CommandUsage => ({
  counts: {},
  recent: [],
  lastUsed: {},
});

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export const loadCommandUsage = (): CommandUsage => {
  if (typeof window === "undefined") return emptyCommandUsage();
  try {
    const raw = window.localStorage.getItem(COMMAND_USAGE_STORAGE_KEY);
    if (!raw) return emptyCommandUsage();
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return emptyCommandUsage();

    const counts: Record<string, number> = {};
    if (isRecord(parsed.counts)) {
      for (const [id, count] of Object.entries(parsed.counts)) {
        if (typeof count === "number" && Number.isFinite(count) && count > 0) {
          const key = remapActionId(id);
          counts[key] = (counts[key] ?? 0) + Math.floor(count);
        }
      }
    }

    const lastUsed: Record<string, number> = {};
    if (isRecord(parsed.lastUsed)) {
      for (const [id, at] of Object.entries(parsed.lastUsed)) {
        if (typeof at === "number" && Number.isFinite(at) && at > 0) {
          const key = remapActionId(id);
          lastUsed[key] = Math.max(lastUsed[key] ?? 0, at);
        }
      }
    }

    const recent = Array.isArray(parsed.recent)
      ? parsed.recent
          .filter((id): id is string => typeof id === "string" && id.length > 0)
          .map(remapActionId)
          .filter((id, index, ids) => ids.indexOf(id) === index)
          .slice(0, COMMAND_RECENT_LIMIT)
      : [];

    return { counts, recent, lastUsed };
  } catch {
    return emptyCommandUsage();
  }
};

export const saveCommandUsage = (usage: CommandUsage) => {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(COMMAND_USAGE_STORAGE_KEY, JSON.stringify(usage));
};

export const recordCommandUsage = (
  usage: CommandUsage,
  id: string,
  at = Date.now(),
): CommandUsage => ({
  counts: { ...usage.counts, [id]: (usage.counts[id] ?? 0) + 1 },
  recent: [id, ...usage.recent.filter((entry) => entry !== id)].slice(
    0,
    COMMAND_RECENT_LIMIT,
  ),
  lastUsed: { ...usage.lastUsed, [id]: at },
});

/** About one text-match band, so frequent commands can pass a slightly weaker match. */
export const commandFrequencyBonus = (count: number) =>
  Math.min(20, Math.log2(count + 1) * 8);
