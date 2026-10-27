"use client";
import React from "react";
import { actions } from "@/lib/actions";
import type { EditorTool, ShapePreset } from "@workspace/editor-core";
import { ToolDock, ToolDockButton, ToolDockSeparator } from "@workspace/canvas";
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
import AppPane from "../../app-pane";

const shortcutFor = (action: Parameters<typeof ShortcutLabel>[0]["action"]) => (
  <ShortcutLabel action={action} />
);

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
}) => (
  <AppPane className="h-full w-11 shrink-0 overflow-visible p-1.5">
    <ToolDock placement="rail">
      <ToolDockButton
        placement="rail"
        label="Pointer"
        pressed={activeTool === "select"}
        icon={MousePointer2Icon}
        shortcut={shortcutFor(actions.tools.pointer)}
        onSelect={() => actions.tools.pointer()}
      />
      <ToolDockSeparator placement="rail" />
      <ToolDockButton
        placement="rail"
        label="Text tool"
        pressed={activeTool === "text"}
        icon={TypeIcon}
        shortcut={shortcutFor(actions.tools.text)}
        onSelect={() =>
          activeTool === "text" ? actions.tools.pointer() : actions.tools.text()
        }
      />
      <div className="relative">
        <ToolDockButton
          placement="rail"
          label="Add shape"
          pressed={shapeMenu || activeTool === "shape"}
          icon={ShapesIcon}
          onSelect={() => setShapeMenu((current) => !current)}
        />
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
              <ToolDockButton
                key={preset}
                placement="rail"
                label={label}
                pressed={activeTool === "shape" && shapeToolPreset === preset}
                icon={Icon}
                shortcut={shortcutFor(shortcut)}
                onSelect={() => {
                  actions.tools[preset]();
                  setShapeMenu(false);
                }}
              />
            ))}
          </div>
        )}
      </div>
      <ToolDockButton
        placement="rail"
        label="Draw"
        pressed={activeTool === "pen"}
        icon={PencilIcon}
        shortcut={shortcutFor(actions.tools.draw)}
        onSelect={() =>
          activeTool === "pen" ? actions.tools.pointer() : actions.tools.draw()
        }
      />
      <ToolDockSeparator placement="rail" />
      <ToolDockButton
        placement="rail"
        label="Split at playhead"
        icon={ScissorsIcon}
        shortcut={shortcutFor(actions.timeline.clips.split)}
        onSelect={() => actions.timeline.clips.split()}
      />
      <ToolDockButton
        placement="rail"
        label={selectedKeyframeCount ? "Delete selected keyframes" : "Delete selected"}
        icon={Trash2Icon}
        shortcut={shortcutFor(actions.edit.delete)}
        onSelect={() => actions.edit.delete()}
      />
      <ToolDockButton
        placement="rail"
        label="Add track"
        icon={PlusIcon}
        shortcut={shortcutFor(actions.timeline.tracks.add)}
        onSelect={() => actions.timeline.tracks.add()}
      />
      <div className="flex-1" />
      <ToolDockButton
        placement="rail"
        label="Zoom out"
        icon={ZoomOutIcon}
        shortcut={shortcutFor(actions.view.sequenceZoomOut)}
        onSelect={() => actions.view.sequenceZoomOut()}
      />
      <ToolDockButton
        placement="rail"
        label="Zoom in"
        icon={ZoomInIcon}
        shortcut={shortcutFor(actions.view.sequenceZoomIn)}
        onSelect={() => actions.view.sequenceZoomIn()}
      />
    </ToolDock>
  </AppPane>
);
