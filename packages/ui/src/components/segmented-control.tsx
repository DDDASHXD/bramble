"use client";

import * as React from "react";

import { cn } from "@workspace/ui/lib/utils";

type SegmentedControlContextValue = {
  value: string;
  onValueChange: (value: string) => void;
};

const SegmentedControlContext = React.createContext<SegmentedControlContextValue | null>(
  null,
);

export const SegmentedControl = ({
  value,
  onValueChange,
  className,
  children,
}: {
  value: string;
  onValueChange: (value: string) => void;
  className?: string;
  children: React.ReactNode;
}) => (
  <SegmentedControlContext.Provider value={{ value, onValueChange }}>
    <div
      role="group"
      data-slot="segmented-control"
      className={cn(
        "inline-flex h-6 items-center gap-px rounded-sm bg-muted p-0.5",
        className,
      )}
    >
      {children}
    </div>
  </SegmentedControlContext.Provider>
);

export const SegmentedControlItem = ({
  value,
  label,
  className,
  children,
  ...props
}: React.ComponentProps<"button"> & { value: string; label: string }) => {
  const context = React.useContext(SegmentedControlContext);
  const active = context?.value === value;
  return (
    <button
      {...props}
      type="button"
      aria-label={label}
      aria-pressed={active}
      data-slot="segmented-control-item"
      className={cn(
        "inline-flex size-5 items-center justify-center rounded-sm text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring [&_svg]:size-3",
        active && "bg-card text-foreground shadow-sm",
        className,
      )}
      onClick={(event) => {
        props.onClick?.(event);
        if (!event.defaultPrevented) context?.onValueChange(value);
      }}
    >
      {children}
    </button>
  );
};
