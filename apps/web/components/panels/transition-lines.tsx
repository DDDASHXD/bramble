"use client";
import React from "react";
import { transitionLineArt } from "@workspace/editor-core";

export const TransitionLines = ({
  definitionId,
  className,
  title,
  side = "overlap",
}: {
  definitionId: string;
  className?: string;
  title?: string;
  side?: "overlap" | "in" | "out";
}) => (
  <svg
    aria-hidden={!title}
    viewBox="0 0 100 100"
    preserveAspectRatio="none"
    className={className}
  >
    {title ? <title>{title}</title> : null}
    {transitionLineArt(definitionId, side).map((line, index) => (
      <path
        key={`${line.d}-${index}`}
        d={line.d}
        fill={line.fill ?? "none"}
        fillOpacity={line.fillOpacity}
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeOpacity={line.strokeOpacity ?? 1}
        strokeWidth="2.25"
        vectorEffect="non-scaling-stroke"
      />
    ))}
  </svg>
);
