import {
  timeToSeconds,
  type ItemId,
  type MarkerId,
  type Sequence,
} from "@workspace/editor-core";

export const snapStart = ({
  raw,
  clipDuration,
  movingIds = [],
  movingOffsets = [0, clipDuration],
  ignoreSnap,
  snapping,
  hasSequence,
  playheadSeconds,
  markers,
  tracks,
  pixelsPerSecond,
}: {
  raw: number;
  clipDuration: number;
  movingIds?: ItemId[];
  movingOffsets?: number[];
  ignoreSnap?: boolean;
  snapping: boolean;
  hasSequence: boolean;
  playheadSeconds: number;
  markers: Sequence["markers"];
  tracks: Sequence["tracks"];
  pixelsPerSecond: number;
}): { start: number; guide: number | null } => {
  const clamped = Math.max(0, raw);
  if (!snapping || !hasSequence || ignoreSnap) return { start: clamped, guide: null };
  const threshold = 10 / pixelsPerSecond;
  const points = [
    0,
    playheadSeconds,
    ...markers.map((marker) => timeToSeconds(marker.time)),
    ...tracks.flatMap((track) =>
      track.items
        .filter((item) => !movingIds.includes(item.id))
        .flatMap((item) => {
          const start = timeToSeconds(item.range.start);
          return [start, start + timeToSeconds(item.range.duration)];
        }),
    ),
  ];
  let best = clamped;
  let distance = threshold;
  let guide: number | null = null;
  for (const point of points)
    for (const offset of movingOffsets) {
      const candidate = point - offset;
      const delta = Math.abs(candidate - raw);
      if (delta <= distance) {
        best = Math.max(0, candidate);
        distance = delta;
        guide = point;
      }
    }
  return { start: best, guide };
};

export const snapPlayhead = ({
  raw,
  excludedMarkerId,
  snapping,
  frameRate,
  duration,
  markers,
  tracks,
  pixelsPerSecond,
}: {
  raw: number;
  excludedMarkerId?: MarkerId;
  snapping: boolean;
  frameRate: number;
  duration: number;
  markers: Sequence["markers"];
  tracks: Sequence["tracks"];
  pixelsPerSecond: number;
}): number => {
  const quantized =
    Math.round(Math.max(0, Math.min(duration, raw)) * frameRate) / frameRate;
  if (!snapping) return quantized;
  const points = [
    0,
    ...markers
      .filter((marker) => marker.id !== excludedMarkerId)
      .map((marker) => timeToSeconds(marker.time)),
    ...tracks.flatMap((track) =>
      track.items.flatMap((item) => {
        const start = timeToSeconds(item.range.start);
        return [start, start + timeToSeconds(item.range.duration)];
      }),
    ),
  ];
  let best = quantized;
  let distance = 8 / pixelsPerSecond;
  for (const point of points) {
    const delta = Math.abs(point - quantized);
    if (delta <= distance) {
      best = point;
      distance = delta;
    }
  }
  return best;
};
