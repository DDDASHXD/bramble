"use client";
import React from "react";
import {
  TRANSITIONS,
  type TransitionDefinitionId,
} from "@workspace/editor-core";
import { TransitionLines } from "./transition-lines";

export const TransitionGrid = ({
  selectedId,
  onSelect,
}: {
  selectedId?: string;
  onSelect: (id: TransitionDefinitionId) => void;
}) => (
  <div className="grid grid-cols-2 gap-2 px-2 py-1">
    {TRANSITIONS.map((transition) => {
      const selected = selectedId === transition.id;
      return (
        <button
          key={transition.id}
          type="button"
          onClick={() => onSelect(transition.id)}
          className={`group overflow-hidden rounded border text-left ${selected ? "border-primary bg-primary/10" : "border-border bg-background/50 hover:border-primary"}`}
        >
          <div className="relative flex aspect-video items-center justify-center overflow-hidden bg-black/30 text-primary">
            <div className="absolute inset-y-2 left-2 right-1/2 rounded-sm bg-primary/35" />
            <div className="absolute inset-y-2 left-1/2 right-2 rounded-sm bg-foreground/20" />
            <TransitionLines
              definitionId={transition.id}
              className="relative h-[70%] w-[78%] text-primary"
            />
          </div>
          <div className="p-2">
            <p className="truncate text-[10px] font-medium">{transition.name}</p>
            <p className="mt-1 text-[9px] leading-tight text-muted-foreground">
              {transition.description}
            </p>
          </div>
        </button>
      );
    })}
  </div>
);
