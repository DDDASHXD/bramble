"use client";

import { cn } from "@workspace/ui/lib/utils";
import React from "react";

type AppPaneProps = React.HTMLAttributes<HTMLDivElement>;

const AppPane = React.forwardRef<HTMLDivElement, AppPaneProps>(
  ({ children, className, tabIndex = 0, ...props }, ref) => (
    <div
      ref={ref}
      tabIndex={tabIndex}
      {...props}
      className={cn(
        "relative flex flex-col rounded-sm bg-card p-4 outline-none",
        "after:pointer-events-none after:absolute after:inset-0 after:z-[100] after:rounded-[inherit] after:content-[''] after:ring-0 after:ring-inset after:ring-primary",
        "focus:after:ring-2",
        className,
      )}
    >
      {children}
    </div>
  ),
);
AppPane.displayName = "AppPane";

export default AppPane;
