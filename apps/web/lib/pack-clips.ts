export type OccupiedRange = { start: number; duration: number };

const EPSILON = 1e-9;

/** Leftmost start in `[0, currentStart]` that fits `duration` without overlapping. */
export const leftmostFitStart = (
  duration: number,
  currentStart: number,
  occupied: readonly OccupiedRange[],
) => {
  if (duration <= 0) return Math.max(0, currentStart);
  const merged: Array<{ start: number; end: number }> = [];
  [...occupied]
    .map((range) => ({
      start: range.start,
      end: range.start + Math.max(0, range.duration),
    }))
    .filter((range) => range.end > range.start + EPSILON)
    .sort((a, b) => a.start - b.start || a.end - b.end)
    .forEach((range) => {
      const last = merged.at(-1);
      if (last && range.start <= last.end + EPSILON) {
        last.end = Math.max(last.end, range.end);
        return;
      }
      merged.push({ start: range.start, end: range.end });
    });
  let cursor = 0;
  for (const block of merged) {
    if (block.start >= currentStart - EPSILON) break;
    if (block.start - cursor >= duration - EPSILON) return Math.max(0, cursor);
    cursor = Math.max(cursor, block.end);
  }
  return Math.min(currentStart, Math.max(0, cursor));
};
