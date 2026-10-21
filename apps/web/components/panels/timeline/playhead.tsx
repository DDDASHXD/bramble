"use client";
import React from "react";
import { timeToSeconds } from "@workspace/editor-core";
import { useEditorSelector } from "@workspace/editor-core/react";
import { cn } from "@workspace/ui/lib/utils";
import { HEADER, RULER_HEIGHT_CLASS } from "./constants";

export const TimelinePlayhead = ({ pixelsPerSecond }: { pixelsPerSecond: number }) => {
  const playhead = useEditorSelector((state) => state.session.playhead);
  return (
    <div
      className="pointer-events-none absolute inset-y-0 z-40"
      style={{ left: HEADER + timeToSeconds(playhead) * pixelsPerSecond }}
    >
      <div
        className={cn(
          "sticky top-0 z-40 flex w-0 items-end justify-center pb-px",
          RULER_HEIGHT_CLASS,
        )}
      >
        <span
          className="block border-x-[5px] border-t-[8px] border-x-transparent border-t-primary drop-shadow-sm"
          style={{ width: 0, height: 0 }}
        />
      </div>
      <div className="absolute top-0 bottom-0 w-px -translate-x-1/2 bg-primary" />
    </div>
  );
};

export const TimelineSnapGuide = ({
  time,
  pixelsPerSecond,
}: {
  time: number;
  pixelsPerSecond: number;
}) => (
  <div
    className="pointer-events-none absolute inset-y-0 z-50 w-px -translate-x-1/2 bg-fuchsia-400"
    style={{ left: HEADER + time * pixelsPerSecond }}
    aria-hidden
  />
);
