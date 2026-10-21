import type { EditorProject } from "./model";

/** Palette shared by the timeline header, clips, and track menus. */
export const TRACK_COLORS = [
  "#0ea5e9",
  "#6366f1",
  "#8b5cf6",
  "#d946ef",
  "#f43f5e",
  "#f97316",
  "#eab308",
  "#22c55e",
] as const;

export const trackColorAt = (index: number): string =>
  TRACK_COLORS[
    ((index % TRACK_COLORS.length) + TRACK_COLORS.length) % TRACK_COLORS.length
  ] ?? TRACK_COLORS[0];

/** Next palette color that is not already stored on a track. */
export const nextTrackColor = (used: readonly (string | undefined)[]): string => {
  const taken = new Set(used.filter((color): color is string => Boolean(color)));
  return TRACK_COLORS.find((color) => !taken.has(color)) ?? trackColorAt(used.length);
};

/**
 * Color to store for a track that still has none, using its index before a reorder.
 * Returns undefined when the track already has a color.
 */
export const colorForUnstoredTrack = (
  ordered: readonly { id: string; color?: string }[],
  trackId: string,
): string | undefined => {
  const index = ordered.findIndex((track) => track.id === trackId);
  const track = index < 0 ? undefined : ordered[index];
  if (!track || track.color) return undefined;
  return trackColorAt(index);
};

/** Give every track without a color the palette entry for its current order. */
export const assignMissingTrackColors = (project: EditorProject): EditorProject => {
  let changed = false;
  const sequences = project.sequences.map((sequence) => {
    const ordered = [...sequence.tracks].sort((a, b) => a.order - b.order);
    const assigned = new Map<string, string>();
    ordered.forEach((track, index) => {
      if (track.color) return;
      assigned.set(track.id, trackColorAt(index));
      changed = true;
    });
    if (!assigned.size) return sequence;
    return {
      ...sequence,
      tracks: sequence.tracks.map((track) =>
        track.color ? track : { ...track, color: assigned.get(track.id) },
      ),
    };
  });
  return changed ? { ...project, sequences } : project;
};
