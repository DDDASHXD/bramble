import { defineAction } from "./define";
import type { ActionContext, VectorBooleanOp, VectorToolName } from "./types";

const inVector = (ctx: ActionContext) => ctx.workflow.workspace === "vector";

const tool = (id: VectorToolName, name: string, key: string, description?: string) =>
  defineAction({
    id: `vector.tool.${id}`,
    name,
    description,
    category: "Vector",
    group: "Tools",
    shortcut: [{ key }],
    enabled: inVector,
    run: (ctx) => ctx.workflow.vectorLayers.setTool(id),
  });

export const selectTool = tool("select", "Select Tool", "v", "move scale rotate");
export const nodeTool = tool("node", "Node Tool", "a", "anchors handles");
export const penTool = tool("pen", "Pen Tool", "p", "draw path");
export const rectangleTool = tool("rectangle", "Rectangle Tool", "r");
export const ellipseTool = tool("ellipse", "Ellipse Tool", "o");
export const lineTool = tool("line", "Line Tool", "l");
export const polygonTool = tool("polygon", "Polygon Tool", "y");
export const textTool = tool("text", "Text Tool", "t");

export const renameLayer = defineAction({
  id: "vector.rename",
  name: "Rename Layer",
  description: "rename vector layer",
  category: "Vector",
  group: "Layers",
  enabled: (ctx) => inVector(ctx) && ctx.workflow.vectorLayers.selection().length === 1,
  prompt: {
    placeholder: "Layer name",
    initialValue: (ctx) => ctx.workflow.vectorLayers.layerName(),
  },
  run: (ctx, name?: string, id?: string) => {
    const next = name?.trim();
    if (!next) return;
    ctx.workflow.vectorLayers.rename(next, id);
  },
});

export const groupLayers = defineAction({
  id: "vector.group",
  name: "Group Layers",
  description: "group vector layers",
  category: "Vector",
  group: "Layers",
  shortcut: [{ key: "g", primary: true }],
  enabled: (ctx) => inVector(ctx) && ctx.workflow.vectorLayers.canGroup(),
  run: (ctx) => ctx.workflow.vectorLayers.group(),
});

export const ungroupLayers = defineAction({
  id: "vector.ungroup",
  name: "Ungroup Layers",
  description: "ungroup vector",
  category: "Vector",
  group: "Layers",
  shortcut: [{ key: "g", primary: true, shift: true }],
  enabled: (ctx) => inVector(ctx) && ctx.workflow.vectorLayers.canUngroup(),
  run: (ctx) => ctx.workflow.vectorLayers.ungroup(),
});

export const toggleVisible = defineAction({
  id: "vector.toggleVisible",
  name: "Toggle Layer Visibility",
  description: "hide show vector layer",
  category: "Vector",
  group: "Layers",
  enabled: (ctx) => inVector(ctx) && ctx.workflow.vectorLayers.selection().length > 0,
  run: (ctx, ids?: string[]) => ctx.workflow.vectorLayers.toggleVisible(ids),
});

export const toggleLocked = defineAction({
  id: "vector.toggleLocked",
  name: "Toggle Layer Lock",
  description: "lock unlock vector layer",
  category: "Vector",
  group: "Layers",
  enabled: (ctx) => inVector(ctx) && ctx.workflow.vectorLayers.selection().length > 0,
  run: (ctx, ids?: string[]) => ctx.workflow.vectorLayers.toggleLocked(ids),
});

const combine = (op: VectorBooleanOp, name: string) =>
  defineAction({
    id: `vector.${op}`,
    name,
    description: "boolean path combine",
    category: "Vector",
    group: "Layers",
    enabled: (ctx) => inVector(ctx) && ctx.workflow.vectorLayers.canCombine(),
    run: (ctx) => ctx.workflow.vectorLayers.combine(op),
  });

export const union = combine("union", "Union");
export const subtract = combine("subtract", "Subtract");
export const intersect = combine("intersect", "Intersect");
