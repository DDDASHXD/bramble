import { describe, expect, it } from "vitest";
import {
  computeCanvasLayout,
  screenToWorld,
  worldToScreen,
  zoomAtPointer,
} from "./viewport";

const artboard = { width: 1920, height: 1080 };

describe("computeCanvasLayout", () => {
  it("fits the artboard inside the padded stage", () => {
    const layout = computeCanvasLayout({
      stageWidth: 1000,
      stageHeight: 800,
      artboardWidth: artboard.width,
      artboardHeight: artboard.height,
      showRulers: false,
      canvasFit: true,
      canvasZoom: 1,
      canvasPan: { x: 0, y: 0 },
    });
    expect(layout.scale).toBeLessThanOrEqual(1);
    expect(layout.displayWidth).toBeLessThanOrEqual(1000 - 24);
    expect(layout.displayHeight).toBeLessThanOrEqual(800 - 24);
    expect(layout.left).toBeGreaterThanOrEqual(12);
    expect(layout.top).toBeGreaterThanOrEqual(12);
  });
});

describe("zoomAtPointer", () => {
  it("keeps the world point under the pointer", () => {
    const layout = computeCanvasLayout({
      stageWidth: 800,
      stageHeight: 600,
      artboardWidth: artboard.width,
      artboardHeight: artboard.height,
      showRulers: true,
      canvasFit: false,
      canvasZoom: 0.5,
      canvasPan: { x: 12, y: -8 },
    });
    const pointerX = 240;
    const pointerY = 180;
    const before = screenToWorld(layout, artboard, pointerX, pointerY);
    const zoomed = zoomAtPointer({
      layout,
      pan: { x: 12, y: -8 },
      pointerX,
      pointerY,
      artboardWidth: artboard.width,
      artboardHeight: artboard.height,
      deltaY: -40,
    });
    expect(zoomed).not.toBeNull();
    const next = computeCanvasLayout({
      stageWidth: 800,
      stageHeight: 600,
      artboardWidth: artboard.width,
      artboardHeight: artboard.height,
      showRulers: true,
      canvasFit: false,
      canvasZoom: zoomed!.canvasZoom,
      canvasPan: zoomed!.canvasPan,
    });
    const after = screenToWorld(next, artboard, pointerX, pointerY);
    expect(after.x).toBeCloseTo(before.x, 4);
    expect(after.y).toBeCloseTo(before.y, 4);
    expect(next.scale).toBeGreaterThan(layout.scale);
  });
});

describe("screenToWorld", () => {
  it("round-trips with worldToScreen", () => {
    const layout = computeCanvasLayout({
      stageWidth: 640,
      stageHeight: 480,
      artboardWidth: 100,
      artboardHeight: 50,
      showRulers: false,
      canvasFit: false,
      canvasZoom: 2,
      canvasPan: { x: 15, y: 4 },
    });
    const screen = worldToScreen(layout, { width: 100, height: 50 }, 20, 10);
    const world = screenToWorld(layout, { width: 100, height: 50 }, screen.x, screen.y);
    expect(world.x).toBeCloseTo(20, 5);
    expect(world.y).toBeCloseTo(10, 5);
  });
});
