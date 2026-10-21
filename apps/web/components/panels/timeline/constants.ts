import type { Modifier } from "@dnd-kit/core";
import { TRACK_COLORS, type SessionState } from "@workspace/editor-core";

export const HEADER = 144;
export const TIMELINE_PPS_BASE = 80;
export const TIMELINE_ZOOM_MIN = 0.5;
export const TIMELINE_ZOOM_MAX = 4;
export const sessionEqualsIgnoringPlayhead = (a: SessionState, b: SessionState) =>
  a.activeSequenceId === b.activeSequenceId &&
  a.sequenceOpenTabs === b.sequenceOpenTabs &&
  a.selectedItemIds === b.selectedItemIds &&
  a.selectedKeyframeIds === b.selectedKeyframeIds &&
  a.focusedItemId === b.focusedItemId &&
  a.focusedTrackId === b.focusedTrackId &&
  a.activeTool === b.activeTool &&
  a.timelineZoom === b.timelineZoom &&
  a.timelineScroll === b.timelineScroll &&
  a.snapping === b.snapping &&
  a.dragPreview === b.dragPreview &&
  a.playbackResolution === b.playbackResolution &&
  a.playing === b.playing &&
  a.loopPlayback === b.loopPlayback;

export const RULER_HEIGHT_CLASS = "h-8";

export const CLIP_DRAG_THRESHOLD = 5;
export const MARKER_DRAG_THRESHOLD = 3;
export const NEW_TRACK_HOVER_MS = 250;
export const TRACK_HEIGHT_DEFAULT = 72;
export const TRACK_HEIGHT_MIN = 40;
export const TRACK_HEIGHT_MAX = 160;
export { TRACK_COLORS };
export const trackSwatch = (color: string | undefined, index: number): string =>
  color ?? TRACK_COLORS[index % TRACK_COLORS.length] ?? TRACK_COLORS[0]!;
export const clipFillColor = (hex: string, transition = false) =>
  `color-mix(in srgb, ${hex} calc(var(--timeline-clip-${transition ? "transition-fill" : "fill"}) * 100%), var(--background))`;
export const MARKER_COLORS = [
  "#eab308",
  "#f97316",
  "#ef4444",
  "#ec4899",
  "#8b5cf6",
  "#3b82f6",
  "#06b6d4",
  "#22c55e",
];
export const restrictTrackToVerticalAxis: Modifier = ({ transform }) => ({
  ...transform,
  x: 0,
});
