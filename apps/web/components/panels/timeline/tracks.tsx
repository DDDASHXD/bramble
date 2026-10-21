"use client";
import React from "react";
import type { TrackId } from "@workspace/editor-core";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";

export const TrackResizeHandle = ({
  edge,
  label,
  onPointerDown,
  onDoubleClick,
}: {
  edge: "top" | "bottom";
  label: string;
  onPointerDown: (event: React.PointerEvent<HTMLDivElement>) => void;
  onDoubleClick: (event: React.MouseEvent<HTMLDivElement>) => void;
}) => (
  <div
    data-track-resize
    role="separator"
    aria-label={label}
    aria-orientation="horizontal"
    className={`group absolute inset-x-0 z-30 h-1.5 cursor-row-resize touch-none ${
      edge === "top" ? "top-0" : "bottom-0"
    }`}
    onPointerDown={onPointerDown}
    onDoubleClick={onDoubleClick}
  >
    <span className="absolute inset-x-0 top-1/2 h-0.5 -translate-y-1/2 bg-transparent transition-colors group-hover:bg-primary/50 group-active:bg-primary" />
  </div>
);

/* dnd-kit exposes callback refs and reactive transform values as one hook result. */
/* eslint-disable react-hooks/refs */
export const SortableTrackRow = ({
  id,
  height,
  name,
  focused,
  onFocusTrack,
  children,
}: {
  id: TrackId;
  height: number;
  name: string;
  focused: boolean;
  onFocusTrack: () => void;
  children: (
    sortable: Pick<
      ReturnType<typeof useSortable>,
      "attributes" | "listeners" | "setActivatorNodeRef" | "isDragging"
    >,
  ) => React.ReactNode;
}) => {
  const sortable = useSortable({ id });
  return (
    <div
      ref={sortable.setNodeRef}
      tabIndex={0}
      role="group"
      aria-label={name}
      aria-current={focused ? "true" : undefined}
      data-timeline-track={id}
      data-focused-track={focused ? "" : undefined}
      className={`flex shrink-0 border-b border-border outline-none ${
        sortable.isDragging
          ? "relative z-40 opacity-90 shadow-2xl ring-1 ring-primary"
          : focused
            ? "ring-1 ring-inset ring-primary"
            : ""
      } focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring`}
      style={{
        height,
        transform: CSS.Transform.toString(sortable.transform),
        transition: sortable.transition,
      }}
      onFocus={onFocusTrack}
      onPointerDownCapture={onFocusTrack}
    >
      {children(sortable)}
    </div>
  );
};
/* eslint-enable react-hooks/refs */
