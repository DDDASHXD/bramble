"use client";

import { Progress as ProgressPrimitive } from "@base-ui/react/progress";

import { cn } from "@workspace/ui/lib/utils";

function Progress({ className, value, ...props }: ProgressPrimitive.Root.Props) {
  return (
    <ProgressPrimitive.Root
      data-slot="progress"
      className={cn("h-2 w-full overflow-hidden rounded-sm bg-muted", className)}
      value={value}
      {...props}
    >
      <ProgressPrimitive.Indicator
        data-slot="progress-indicator"
        className={cn(
          "h-full bg-primary transition-[width] duration-150 ease-out",
          "bg-[length:1rem_1rem] motion-reduce:animate-none animate-progress-stripes",
          "[background-image:repeating-linear-gradient(-45deg,var(--primary)_0_6px,color-mix(in_srgb,var(--primary),var(--primary-foreground)_22%)_6px_12px)]",
        )}
      />
    </ProgressPrimitive.Root>
  );
}

export { Progress };
