import { cn } from "@workspace/ui/lib/utils";
import React from "react";

type iAppPaneProps = React.HTMLAttributes<HTMLDivElement>;

const AppPane = React.forwardRef<HTMLDivElement, iAppPaneProps>(({ children, className, tabIndex = 0, ...props }, ref) => {
  return (
    <div
      ref={ref}
      tabIndex={tabIndex}
      {...props}
      className={cn(
        // Inset focus ring via ::after (z-100) so overlays like canvas rulers cannot cover it.
        // CSS outline paints under positioned descendants when offset is negative.
        "relative flex flex-col rounded-sm bg-card p-4 outline-none",
        "after:pointer-events-none after:absolute after:inset-0 after:z-[100] after:rounded-[inherit] after:content-[''] after:ring-0 after:ring-inset after:ring-primary",
        "focus:after:ring-2",
        className,
      )}
    >
      {children}
    </div>
  );
});
AppPane.displayName = "AppPane";

export default AppPane;
