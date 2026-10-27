"use client";

import React from "react";
import { Button } from "@workspace/ui/components/button";
import { cn } from "@workspace/ui/lib/utils";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@workspace/ui/components/tooltip";

export const ToolDock = ({
  placement,
  className,
  children,
}: {
  placement: "rail" | "float";
  className?: string;
  children: React.ReactNode;
}) => (
  <TooltipProvider>
    <div
      className={cn(
        placement === "rail"
          ? "flex h-full w-full flex-col items-center gap-1"
          : "pointer-events-auto absolute bottom-4 left-1/2 z-20 flex -translate-x-1/2 items-center gap-0.5 rounded-sm border bg-card/95 p-0.5 shadow-lg backdrop-blur-sm",
        className,
      )}
    >
      {children}
    </div>
  </TooltipProvider>
);

export const ToolDockSeparator = ({ placement }: { placement: "rail" | "float" }) => (
  <div className={placement === "rail" ? "h-px w-full bg-border" : "mx-0.5 h-4 w-px bg-border"} />
);

export const ToolDockButton = ({
  label,
  pressed,
  icon: Icon,
  shortcut,
  placement,
  onSelect,
}: {
  label: string;
  pressed?: boolean;
  icon: React.ComponentType<{ className?: string }>;
  shortcut?: React.ReactNode;
  placement: "rail" | "float";
  onSelect: () => void;
}) => (
  <Tooltip>
    <TooltipTrigger
      render={
        <Button
          type="button"
          size={placement === "rail" ? "icon-sm" : "icon-xs"}
          variant={pressed ? "secondary" : "ghost"}
          className={placement === "float" ? "rounded-sm" : undefined}
          aria-label={label}
          aria-pressed={pressed}
          onClick={onSelect}
        >
          <Icon />
        </Button>
      }
    />
    <TooltipContent
      side={placement === "rail" ? "right" : "top"}
      className="flex items-center gap-2"
    >
      <span>{label}</span>
      {shortcut}
    </TooltipContent>
  </Tooltip>
);
