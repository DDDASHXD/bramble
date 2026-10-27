"use client";

import React from "react";
import {
  CircleIcon,
  HexagonIcon,
  MinusIcon,
  MousePointer2Icon,
  PenToolIcon,
  SplineIcon,
  SquareIcon,
  TypeIcon,
} from "lucide-react";
import { vector as vectorActions, type VectorToolName } from "@workspace/editor-core";
import { ShortcutLabel, ToolDock, ToolDockButton } from "@workspace/canvas";

const TOOLS: {
  id: VectorToolName;
  label: string;
  icon: typeof PenToolIcon;
  action: (typeof vectorActions)[keyof typeof vectorActions];
}[] = [
  { id: "select", label: "Select", icon: MousePointer2Icon, action: vectorActions.selectTool },
  { id: "node", label: "Node", icon: SplineIcon, action: vectorActions.nodeTool },
  { id: "pen", label: "Pen", icon: PenToolIcon, action: vectorActions.penTool },
  { id: "rectangle", label: "Rectangle", icon: SquareIcon, action: vectorActions.rectangleTool },
  { id: "ellipse", label: "Ellipse", icon: CircleIcon, action: vectorActions.ellipseTool },
  { id: "line", label: "Line", icon: MinusIcon, action: vectorActions.lineTool },
  { id: "polygon", label: "Polygon", icon: HexagonIcon, action: vectorActions.polygonTool },
  { id: "text", label: "Text", icon: TypeIcon, action: vectorActions.textTool },
];

export const VectorTools = ({ tool }: { tool: VectorToolName }) => (
  <ToolDock placement="float">
    {TOOLS.map((entry) => (
      <ToolDockButton
        key={entry.id}
        placement="float"
        label={entry.label}
        pressed={tool === entry.id}
        icon={entry.icon}
        shortcut={<ShortcutLabel action={entry.action} />}
        onSelect={() => entry.action()}
      />
    ))}
  </ToolDock>
);
