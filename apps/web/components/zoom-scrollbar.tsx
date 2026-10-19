"use client";

import React from "react";

const MIN_THUMB_PX = 48;

export type ZoomScrollbarProps = {
  /** Total content length in the same units as the view window (e.g. seconds). */
  contentSize: number;
  /** Visible window start (same units). */
  viewStart: number;
  /** Visible window size (same units). */
  viewSize: number;
  /** Smallest allowed visible window (max zoom in). */
  minViewSize: number;
  /** Largest allowed visible window (max zoom out). */
  maxViewSize: number;
  onChange: (viewStart: number, viewSize: number) => void;
  className?: string;
  "aria-label"?: string;
};

type DragMode = "thumb" | "start" | "end";

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

/**
 * Premiere-style horizontal navigator: drag the thumb to scroll, drag either
 * end circle to resize the visible window (zoom).
 */
export const ZoomScrollbar = ({
  contentSize,
  viewStart,
  viewSize,
  minViewSize,
  maxViewSize,
  onChange,
  className = "",
  "aria-label": ariaLabel = "Timeline zoom and scroll",
}: ZoomScrollbarProps) => {
  const trackRef = React.useRef<HTMLDivElement>(null);
  const dragRef = React.useRef<{
    mode: DragMode;
    pointerId: number;
    originX: number;
    originStart: number;
    originSize: number;
    trackWidth: number;
  } | null>(null);
  const [trackWidth, setTrackWidth] = React.useState(0);

  React.useEffect(() => {
    const node = trackRef.current;
    if (!node) return;
    const update = () => setTrackWidth(node.clientWidth);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const safeContent = Math.max(1e-6, contentSize);
  const clampedSize = clamp(viewSize, minViewSize, Math.min(maxViewSize, safeContent));
  const maxStart = Math.max(0, safeContent - clampedSize);
  const clampedStart = clamp(viewStart, 0, maxStart);

  const idealThumb = (clampedSize / safeContent) * trackWidth;
  const thumbWidth = Math.min(trackWidth, Math.max(MIN_THUMB_PX, idealThumb));
  const scrollable = Math.max(0, trackWidth - thumbWidth);
  const thumbLeft =
    maxStart <= 0 || scrollable <= 0
      ? 0
      : (clampedStart / maxStart) * scrollable;

  const timeAtClientX = (clientX: number, width: number) => {
    const bounds = trackRef.current?.getBoundingClientRect();
    if (!bounds || width <= 0) return 0;
    const x = clamp(clientX - bounds.left, 0, width);
    return (x / width) * safeContent;
  };

  const beginDrag = (
    event: React.PointerEvent<HTMLElement>,
    mode: DragMode,
  ) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const width = trackRef.current?.clientWidth ?? 0;
    if (width <= 0) return;
    dragRef.current = {
      mode,
      pointerId: event.pointerId,
      originX: event.clientX,
      originStart: clampedStart,
      originSize: clampedSize,
      trackWidth: width,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || event.pointerId !== drag.pointerId) return;
    const width = drag.trackWidth;
    if (width <= 0) return;

    if (drag.mode === "thumb") {
      const maxStart = Math.max(0, safeContent - drag.originSize);
      const idealThumb = (drag.originSize / safeContent) * width;
      const thumbW = Math.min(width, Math.max(MIN_THUMB_PX, idealThumb));
      const scrollablePx = Math.max(0, width - thumbW);
      if (scrollablePx <= 0 || maxStart <= 0) return;
      const nextStart = clamp(
        drag.originStart +
          ((event.clientX - drag.originX) / scrollablePx) * maxStart,
        0,
        maxStart,
      );
      onChange(nextStart, drag.originSize);
      return;
    }

    const time = timeAtClientX(event.clientX, width);
    const originEnd = drag.originStart + drag.originSize;

    if (drag.mode === "start") {
      const nextStart = clamp(
        time,
        Math.max(0, originEnd - maxViewSize),
        originEnd - minViewSize,
      );
      onChange(nextStart, originEnd - nextStart);
      return;
    }

    const nextEnd = clamp(
      time,
      drag.originStart + minViewSize,
      Math.min(safeContent, drag.originStart + maxViewSize),
    );
    onChange(drag.originStart, nextEnd - drag.originStart);
  };

  const endDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || event.pointerId !== drag.pointerId) return;
    dragRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  const onTrackPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    if ((event.target as HTMLElement).closest("[data-zoom-scrollbar-thumb]"))
      return;
    const width = trackRef.current?.clientWidth ?? 0;
    if (width <= 0) return;
    const time = timeAtClientX(event.clientX, width);
    const nextStart = clamp(time - clampedSize / 2, 0, maxStart);
    onChange(nextStart, clampedSize);
  };

  return (
    <div
      role="slider"
      aria-label={ariaLabel}
      aria-valuemin={0}
      aria-valuemax={safeContent}
      aria-valuenow={clampedStart}
      aria-valuetext={`${clampedStart.toFixed(2)} – ${(clampedStart + clampedSize).toFixed(2)}`}
      className={`relative h-3.5 shrink-0 select-none bg-muted/80 ${className}`}
      onPointerDown={onTrackPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
    >
      {/* Inset the interactive track so end-handle circles stay inside the bar. */}
      <div ref={trackRef} className="absolute inset-y-0 right-1.5 left-1.5">
        <div
          data-zoom-scrollbar-thumb
          className="absolute top-1/2 flex h-2.5 -translate-y-1/2 cursor-grab items-center rounded-sm bg-muted-foreground/45 hover:bg-muted-foreground/55 active:cursor-grabbing"
          style={{ left: thumbLeft, width: thumbWidth }}
          onPointerDown={(event) => beginDrag(event, "thumb")}
        >
          <button
            type="button"
            aria-label="Zoom start"
            className="absolute top-1/2 left-0 z-10 flex size-3.5 -translate-x-1/2 -translate-y-1/2 cursor-ew-resize items-center justify-center rounded-full"
            onPointerDown={(event) => beginDrag(event, "start")}
          >
            <span className="size-2.5 rounded-full border border-muted-foreground bg-background" />
          </button>
          <button
            type="button"
            aria-label="Zoom end"
            className="absolute top-1/2 right-0 z-10 flex size-3.5 translate-x-1/2 -translate-y-1/2 cursor-ew-resize items-center justify-center rounded-full"
            onPointerDown={(event) => beginDrag(event, "end")}
          >
            <span className="size-2.5 rounded-full border border-muted-foreground bg-background" />
          </button>
        </div>
      </div>
    </div>
  );
};
