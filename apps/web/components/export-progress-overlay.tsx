"use client";

import * as React from "react";
import { Button } from "@workspace/ui/components/button";
import { Progress } from "@workspace/ui/components/progress";
import { actions } from "@/lib/actions";
import { useMediaWorkflow } from "./media-workflow";

export default function ExportProgressOverlay() {
  const { exporting, exportProgress, exportStatus } = useMediaWorkflow();
  const percent = Math.max(0, Math.min(100, Math.round(exportProgress * 100)));

  if (!exporting) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Export progress"
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 backdrop-blur-sm"
    >
      <div className="w-[min(430px,calc(100vw-32px))] rounded border border-border bg-card p-5 shadow-2xl">
        <div className="mb-4 flex items-start justify-between gap-4">
          <div>
            <p className="text-sm font-semibold text-foreground">Exporting project</p>
            <p className="mt-1 text-xs text-muted-foreground">{exportStatus}</p>
          </div>
          <span className="font-mono text-xs text-foreground">{percent}%</span>
        </div>
        <Progress value={percent} />
        <div className="mt-3 flex items-center justify-between gap-4">
          <p className="text-[10px] text-muted-foreground">
            Keep this tab open until the download begins.
          </p>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => {
              actions.project.cancelExport();
            }}
          >
            Cancel
          </Button>
        </div>
      </div>
    </div>
  );
}
