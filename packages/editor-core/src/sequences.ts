import type { EditorProject, Sequence, TimelineItem } from "./model";
import { normalizePaint, solidColor, type Paint } from "./paint";
import type { MediaTime, SequenceId, TrackId } from "./types";
import { secondsToTime, timeEnd, timeToSeconds } from "./types";

/**
 * CSS clear color for DOM / solid-only fills (transparent when requested).
 * Gradients fall back to the first stop color; GPU compositor should use
 * `sequenceBackgroundPaint` instead.
 */
export const sequenceClearColor = (
  sequence: Pick<Sequence, "background" | "transparentBackground">,
): string =>
  sequence.transparentBackground
    ? "rgba(0, 0, 0, 0)"
    : solidColor(sequence.background, "#000000");

/**
 * Full paint for the sequence compositor (preserves gradients).
 * Transparent sequences return `rgba(0, 0, 0, 0)`.
 */
export const sequenceBackgroundPaint = (
  sequence: Pick<Sequence, "background" | "transparentBackground">,
  fallback = "#000000",
): Paint | string =>
  sequence.transparentBackground
    ? "rgba(0, 0, 0, 0)"
    : normalizePaint(sequence.background, fallback);

/** End time (seconds) of the last item in a sequence, or 0 when empty. */
export const sequenceDurationSeconds = (sequence: Sequence): number =>
  Math.max(
    0,
    ...sequence.tracks.flatMap((track) => track.items.map((item) => timeEnd(item.range))),
  );

export const sequenceDuration = (sequence: Sequence): MediaTime =>
  secondsToTime(sequenceDurationSeconds(sequence));

/** Sequence IDs that contain a composition item pointing at `sequenceId`. */
export const sequencesReferencing = (
  project: EditorProject,
  sequenceId: SequenceId,
): SequenceId[] => {
  const hosts: SequenceId[] = [];
  for (const sequence of project.sequences) {
    const references = sequence.tracks.some((track) =>
      track.items.some(
        (item) =>
          item.kind === "composition" && item.sequenceId === sequenceId,
      ),
    );
    if (references) hosts.push(sequence.id);
  }
  return hosts;
};

/**
 * True if placing `placedSequenceId` onto `hostSequenceId` would create a cycle
 * (host is reachable from the placed sequence via composition items).
 */
export const wouldCreateSequenceCycle = (
  project: EditorProject,
  hostSequenceId: SequenceId,
  placedSequenceId: SequenceId,
): boolean => {
  if (hostSequenceId === placedSequenceId) return true;
  const byId = new Map(project.sequences.map((sequence) => [sequence.id, sequence]));
  const visited = new Set<SequenceId>();
  const stack: SequenceId[] = [placedSequenceId];
  while (stack.length) {
    const current = stack.pop()!;
    if (current === hostSequenceId) return true;
    if (visited.has(current)) continue;
    visited.add(current);
    const sequence = byId.get(current);
    if (!sequence) continue;
    for (const track of sequence.tracks) {
      for (const item of track.items) {
        if (item.kind === "composition" && item.sequenceId) {
          stack.push(item.sequenceId);
        }
      }
    }
  }
  return false;
};

/** All composition items across the project that reference `sequenceId`. */
export const compositionItemsReferencing = (
  project: EditorProject,
  sequenceId: SequenceId,
): Array<{ sequenceId: SequenceId; trackId: TrackId; item: TimelineItem }> => {
  const found: Array<{
    sequenceId: SequenceId;
    trackId: TrackId;
    item: TimelineItem;
  }> = [];
  for (const sequence of project.sequences) {
    for (const track of sequence.tracks) {
      for (const item of track.items) {
        if (item.kind === "composition" && item.sequenceId === sequenceId) {
          found.push({ sequenceId: sequence.id, trackId: track.id, item });
        }
      }
    }
  }
  return found;
};

export const sourceTimeForComposition = (
  item: TimelineItem,
  sequenceSeconds: number,
): number =>
  timeToSeconds(item.sourceRange?.start ?? secondsToTime(0)) +
  (sequenceSeconds - timeToSeconds(item.range.start)) * (item.playbackRate ?? 1);
