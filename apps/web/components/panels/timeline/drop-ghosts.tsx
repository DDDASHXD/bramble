import type { ItemId, Track, TrackId, TimelineItem } from "@workspace/editor-core";
import { clipFillColor, trackSwatch } from "./constants";

export type TimelineClipDrag = {
  anchorItemId: ItemId;
  anchorTrackId: TrackId;
  anchorStart: number;
  items: Array<{
    itemId: ItemId;
    trackId: TrackId;
    start: number;
    duration: number;
    kind: TimelineItem["kind"];
  }>;
  offset: number;
  targetTrackId: TrackId;
  previewStart: number;
};

export const ExternalGapGhost = ({
  preview,
  pixelsPerSecond,
}: {
  preview: { start: number; duration: number; label: string };
  pixelsPerSecond: number;
}) => (
  <div className="pointer-events-none absolute top-0 right-0 bottom-0 left-36 z-20">
    <div
      className="absolute top-0.5 h-4 max-h-[calc(100%-4px)] overflow-hidden rounded border border-primary bg-primary/30 shadow-sm"
      style={{
        left: preview.start * pixelsPerSecond,
        width: Math.max(18, preview.duration * pixelsPerSecond),
      }}
    >
      <p className="truncate px-1.5 text-[9px] font-medium leading-4 text-[color:var(--timeline-clip-ink)]">
        {preview.label}
      </p>
    </div>
  </div>
);

export const NewTrackClipGhosts = ({
  drag,
  tracks,
  pixelsPerSecond,
}: {
  drag: TimelineClipDrag;
  tracks: Track[];
  pixelsPerSecond: number;
}) => (
  <div className="pointer-events-none absolute top-0 right-0 bottom-0 left-36 z-20">
    {drag.items.map((draggedItem) => {
      const sourceIndex = tracks.findIndex(
        (candidate) => candidate.id === draggedItem.trackId,
      );
      const sourceTrack = sourceIndex >= 0 ? tracks[sourceIndex] : undefined;
      const sourceItem = sourceTrack?.items.find(
        (candidate) => candidate.id === draggedItem.itemId,
      );
      const previewStart =
        draggedItem.start + drag.previewStart - drag.anchorStart;
      return (
        <div
          key={draggedItem.itemId}
          className="absolute top-0.5 h-4 max-h-[calc(100%-4px)] overflow-hidden rounded border border-primary shadow-sm"
          style={{
            left: previewStart * pixelsPerSecond,
            width: Math.max(18, draggedItem.duration * pixelsPerSecond),
            backgroundColor: clipFillColor(
              trackSwatch(sourceTrack?.color, Math.max(0, sourceIndex)),
              draggedItem.kind === "transition",
            ),
          }}
        >
          <p className="truncate px-1.5 text-[9px] font-medium leading-4 text-[color:var(--timeline-clip-ink)]">
            {sourceItem?.name ?? "Clip"}
          </p>
        </div>
      );
    })}
  </div>
);
