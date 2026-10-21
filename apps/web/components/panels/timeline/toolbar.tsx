"use client";
import React from "react";
import { actions } from "@/lib/actions";
import type { Action, EditorTool, ShapePreset } from "@workspace/editor-core";
import { ShortcutLabel } from "../../shortcut-label";
import {
  PlusIcon,
  ScissorsIcon,
  Trash2Icon,
  ZoomInIcon,
  ZoomOutIcon,
  TypeIcon,
  ShapesIcon,
  PencilIcon,
  CircleIcon,
  SquareIcon,
  RectangleHorizontalIcon,
  TriangleIcon,
  PentagonIcon,
  MousePointer2Icon,
  ArrowRightIcon,
} from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@workspace/ui/components/tooltip";
import AppPane from "../../app-pane";

export const TimelineToolbar = ({
  activeTool,
  shapeMenu,
  setShapeMenu,
  shapeToolPreset,
  selectedKeyframeCount,
}: {
  activeTool: EditorTool;
  shapeMenu: boolean;
  setShapeMenu: React.Dispatch<React.SetStateAction<boolean>>;
  shapeToolPreset: ShapePreset | null;
  selectedKeyframeCount: number;
}) => {
  const toolButton = (
    label: string,
    button: React.ReactElement,
    shortcut?: Action<any, any>,
  ) => (
    <Tooltip>
      <TooltipTrigger render={button} />
      <TooltipContent side="right" className="flex items-center gap-2">
        <span>{label}</span>
        {shortcut ? <ShortcutLabel action={shortcut} /> : null}
      </TooltipContent>
    </Tooltip>
  );
  return (
    <TooltipProvider>
      <AppPane className="flex h-full w-11 shrink-0 items-center gap-1 overflow-visible p-1.5">
        {toolButton(
          "Pointer",
          <Button
            size="icon-sm"
            variant={activeTool === "select" ? "secondary" : "ghost"}
            aria-label="Pointer"
            onClick={() => {
              actions.tools.pointer();
            }}
          >
            <MousePointer2Icon />
          </Button>,
          actions.tools.pointer,
        )}
        <div className="h-px w-full bg-border" />
        {toolButton(
          "Text tool",
          <Button
            size="icon-sm"
            variant={activeTool === "text" ? "secondary" : "ghost"}
            aria-label="Text tool"
            onClick={() =>
              activeTool === "text" ? actions.tools.pointer() : actions.tools.text()
            }
          >
            <TypeIcon />
          </Button>,
          actions.tools.text,
        )}
        <div className="relative">
          {toolButton(
            "Add shape",
            <Button
              size="icon-sm"
              variant={shapeMenu || activeTool === "shape" ? "secondary" : "ghost"}
              aria-label="Add shape"
              onClick={() => setShapeMenu((current) => !current)}
            >
              <ShapesIcon />
            </Button>,
          )}
          {shapeMenu && (
            <div className="absolute left-9 top-0 z-50 flex gap-1 rounded border border-border bg-card p-1 shadow-xl">
              {(
                [
                  ["circle", "Circle", CircleIcon, actions.tools.circle],
                  ["square", "Square", SquareIcon, actions.tools.square],
                  ["rectangle", "Rectangle", RectangleHorizontalIcon, actions.tools.rectangle],
                  ["triangle", "Triangle", TriangleIcon, actions.tools.triangle],
                  ["polygon", "Polygon", PentagonIcon, actions.tools.polygon],
                  ["arrow", "Arrow", ArrowRightIcon, actions.tools.arrow],
                ] as const
              ).map(([preset, label, Icon, shortcut]) => (
                <React.Fragment key={preset}>
                  {toolButton(
                    label,
                    <Button
                      size="icon-sm"
                      variant={
                        activeTool === "shape" && shapeToolPreset === preset
                          ? "secondary"
                          : "ghost"
                      }
                      aria-label={label}
                      onClick={() => {
                        actions.tools[preset]();
                        setShapeMenu(false);
                      }}
                    >
                      <Icon />
                    </Button>,
                    shortcut,
                  )}
                </React.Fragment>
              ))}
            </div>
          )}
        </div>
        {toolButton(
          "Draw",
          <Button
            size="icon-sm"
            variant={activeTool === "pen" ? "secondary" : "ghost"}
            aria-label="Draw"
            onClick={() =>
              activeTool === "pen" ? actions.tools.pointer() : actions.tools.draw()
            }
          >
            <PencilIcon />
          </Button>,
          actions.tools.draw,
        )}
        <div className="h-px w-full bg-border" />
        {toolButton(
          "Split at playhead",
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label="Split at playhead"
            onClick={() => {
              actions.timeline.clips.split();
            }}
          >
            <ScissorsIcon />
          </Button>,
          actions.timeline.clips.split,
        )}
        {toolButton(
          selectedKeyframeCount ? "Delete selected keyframes" : "Delete selected",
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label={
              selectedKeyframeCount ? "Delete selected keyframes" : "Delete selected"
            }
            onClick={() => {
              actions.edit.delete();
            }}
          >
            <Trash2Icon />
          </Button>,
          actions.edit.delete,
        )}
        {toolButton(
          "Add track",
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label="Add track"
            onClick={() => {
              actions.timeline.tracks.add();
            }}
          >
            <PlusIcon />
          </Button>,
          actions.timeline.tracks.add,
        )}
        <div className="flex-1" />
        {toolButton(
          "Zoom out",
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label="Zoom out"
            onClick={() => {
              actions.view.sequenceZoomOut();
            }}
          >
            <ZoomOutIcon />
          </Button>,
          actions.view.sequenceZoomOut,
        )}
        {toolButton(
          "Zoom in",
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label="Zoom in"
            onClick={() => {
              actions.view.sequenceZoomIn();
            }}
          >
            <ZoomInIcon />
          </Button>,
          actions.view.sequenceZoomIn,
        )}
      </AppPane>
    </TooltipProvider>
  );
};
