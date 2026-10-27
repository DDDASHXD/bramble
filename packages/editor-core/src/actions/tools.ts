import type { ShapePreset } from "../shapes";
import { defineAction } from "./define";
import { activeSequence } from "./helpers";
import type { ActionContext } from "./types";

const canPlace = (ctx: Parameters<typeof activeSequence>[0]) => Boolean(activeSequence(ctx));

const inTimeline = (ctx: ActionContext) => ctx.workflow.workspace !== "vector";

export const pointer = defineAction({
  id: "tools.pointer",
  name: "Pointer Tool",
  category: "Tools",
  shortcut: [{ key: "v" }],
  enabled: inTimeline,
  run: (ctx) => ctx.store.updateSession({ activeTool: "select" }),
});

export const textTool = defineAction({
  id: "tools.text",
  name: "Text Tool",
  category: "Tools",
  shortcut: [{ key: "t" }],
  enabled: inTimeline,
  run: (ctx) => ctx.workflow.armTextTool(),
});

export const squareTool = defineAction({
  id: "tools.square",
  name: "Square Tool",
  description: "add square shape place",
  category: "Tools",
  shortcut: [{ key: "r" }],
  enabled: inTimeline,
  run: (ctx) => ctx.workflow.armShapeTool("square"),
});

export const circleTool = defineAction({
  id: "tools.circle",
  name: "Circle Tool",
  description: "add circle shape place",
  category: "Tools",
  shortcut: [{ key: "o" }],
  enabled: inTimeline,
  run: (ctx) => ctx.workflow.armShapeTool("circle"),
});

export const rectangleTool = defineAction({
  id: "tools.rectangle",
  name: "Rectangle Tool",
  description: "add rectangle shape place",
  category: "Tools",
  run: (ctx) => ctx.workflow.armShapeTool("rectangle"),
});

export const triangleTool = defineAction({
  id: "tools.triangle",
  name: "Triangle Tool",
  description: "add triangle shape place",
  category: "Tools",
  run: (ctx) => ctx.workflow.armShapeTool("triangle"),
});

export const polygonTool = defineAction({
  id: "tools.polygon",
  name: "Polygon Tool",
  description: "add polygon shape place",
  category: "Tools",
  run: (ctx) => ctx.workflow.armShapeTool("polygon"),
});

export const arrowTool = defineAction({
  id: "tools.arrow",
  name: "Arrow Tool",
  description: "add arrow shape place",
  category: "Tools",
  run: (ctx) => ctx.workflow.armShapeTool("arrow"),
});

export const drawTool = defineAction({
  id: "tools.draw",
  name: "Draw Tool",
  category: "Tools",
  shortcut: [{ key: "d" }],
  enabled: inTimeline,
  run: (ctx) => ctx.workflow.armPenTool(),
});

export const addText = defineAction({
  id: "tools.addText",
  name: "Add Text",
  description: "title subtitle caption",
  category: "Tools",
  group: "Add",
  enabled: canPlace,
  run: (ctx) => ctx.workflow.addText(),
});

export const addDrawing = defineAction({
  id: "tools.addDrawing",
  name: "Add Drawing",
  description: "pen draw sketch",
  category: "Tools",
  group: "Add",
  enabled: canPlace,
  run: (ctx) => ctx.workflow.addDrawing(),
});

const addShape = (preset: ShapePreset, label: string, keywords: string) =>
  defineAction({
    id: `tools.addShape.${preset}`,
    name: label,
    description: keywords,
    category: "Tools",
    group: "Add",
    enabled: canPlace,
    run: (ctx) => ctx.workflow.addShape(preset),
  });

export const addSquare = addShape("square", "Add Square", "shape rectangle");
export const addCircle = addShape("circle", "Add Circle", "shape ellipse");
export const addRectangle = addShape("rectangle", "Add Rectangle", "shape");
export const addTriangle = addShape("triangle", "Add Triangle", "shape polygon");
export const addPolygon = addShape("polygon", "Add Polygon", "shape");
export const addArrow = addShape("arrow", "Add Arrow", "shape line");

export const shapeTools = {
  square: squareTool,
  circle: circleTool,
  rectangle: rectangleTool,
  triangle: triangleTool,
  polygon: polygonTool,
  arrow: arrowTool,
} as const;
