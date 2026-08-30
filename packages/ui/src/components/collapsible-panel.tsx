"use client";

import * as React from "react";
import { ChevronDownIcon } from "lucide-react";

import { cn } from "@workspace/ui/lib/utils";

function CollapsiblePanel({
  title,
  children,
  defaultOpen = true,
  className,
}: {
  title: string;
  children: React.ReactNode;
  defaultOpen?: boolean;
  className?: string;
}) {
  const [open, setOpen] = React.useState(defaultOpen);
  const contentId = React.useId();

  return (
    <section className={cn("w-full", className)}>
      <button
        type="button"
        className="flex h-8 w-full items-center gap-2 bg-muted px-2 text-left text-xs font-semibold text-foreground transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        aria-expanded={open}
        aria-controls={contentId}
        onClick={() => setOpen((current) => !current)}
      >
        <span className="flex size-3.5 shrink-0 items-center justify-center rounded-full border border-primary text-primary">
          <ChevronDownIcon
            className={cn("size-2.5 transition-transform", !open && "-rotate-90")}
          />
        </span>
        {title}
      </button>
      <div id={contentId} hidden={!open} className="py-1.5">
        {children}
      </div>
    </section>
  );
}

export { CollapsiblePanel };
