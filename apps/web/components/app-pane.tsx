import { cn } from "@workspace/ui/lib/utils";
import React from "react";

type iAppPaneProps = React.HTMLAttributes<HTMLDivElement>;

const AppPane = React.forwardRef<HTMLDivElement, iAppPaneProps>(({ children, className, tabIndex = 0, ...props }, ref) => {
  return (
    <div ref={ref} tabIndex={tabIndex} {...props} className={cn("flex flex-col rounded-sm bg-card p-4 focus:-outline-offset-2 focus:outline-2 focus:outline-primary", className)}>
      {children}
    </div>
  );
});
AppPane.displayName = "AppPane";

export default AppPane;
