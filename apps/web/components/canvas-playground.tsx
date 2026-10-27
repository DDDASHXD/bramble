"use client";

import React from "react";
import { MousePointer2Icon, RulerIcon, SquareIcon, ScanIcon } from "lucide-react";
import {
  AppPane,
  CanvasOrientedBox,
  CanvasRulers,
  ToolDock,
  ToolDockButton,
  ToolDockSeparator,
  collectFrameGuides,
  dragBounds,
  resizeOrientedBox,
  rotationFromPointer,
  snappedMoveDelta,
  useCanvasViewport,
  type ActiveSnapLines,
  type CanvasGuide,
  type CanvasSessionPatch,
  type ResizeHandle,
} from "@workspace/canvas";

const ARTBOARD_WIDTH = 1920;
const ARTBOARD_HEIGHT = 1080;

type Point = { x: number; y: number };

type Shape = {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  fill: string;
};

type Tool = "select" | "rectangle";

type Gesture =
  | { kind: "move"; id: string; origin: Point; start: Shape }
  | { kind: "resize"; id: string; handle: ResizeHandle; origin: Point; start: Shape }
  | { kind: "rotate"; id: string; start: Shape }
  | { kind: "draw"; id: string; origin: Point };

const FILLS = ["#e7e5e4", "#fdba74", "#93c5fd", "#86efac"];

const starter: Shape = {
  id: "starter",
  x: ARTBOARD_WIDTH / 2,
  y: ARTBOARD_HEIGHT / 2,
  width: 480,
  height: 280,
  rotation: 0,
  fill: FILLS[0]!,
};

const worldPoint = (canvas: HTMLCanvasElement, clientX: number, clientY: number): Point => {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((clientX - rect.left) * ARTBOARD_WIDTH) / Math.max(1, rect.width),
    y: ((clientY - rect.top) * ARTBOARD_HEIGHT) / Math.max(1, rect.height),
  };
};

const hitShape = (shapes: Shape[], point: Point) => {
  for (let index = shapes.length - 1; index >= 0; index -= 1) {
    const shape = shapes[index]!;
    const rad = (-shape.rotation * Math.PI) / 180;
    const dx = point.x - shape.x;
    const dy = point.y - shape.y;
    const localX = dx * Math.cos(rad) - dy * Math.sin(rad);
    const localY = dx * Math.sin(rad) + dy * Math.cos(rad);
    if (Math.abs(localX) <= shape.width / 2 && Math.abs(localY) <= shape.height / 2) return shape;
  }
  return null;
};

export const CanvasPlayground = () => {
  const stageRef = React.useRef<HTMLDivElement>(null);
  const canvasRef = React.useRef<HTMLCanvasElement>(null);
  const [view, setView] = React.useState({
    canvasFit: true,
    canvasZoom: 1,
    canvasPan: { x: 0, y: 0 },
  });
  const viewRef = React.useRef(view);
  viewRef.current = view;
  const [shapes, setShapes] = React.useState<Shape[]>([starter]);
  const shapesRef = React.useRef(shapes);
  shapesRef.current = shapes;
  const [selectedId, setSelectedId] = React.useState<string | null>(starter.id);
  const [tool, setTool] = React.useState<Tool>("select");
  const [guides, setGuides] = React.useState<CanvasGuide[]>([]);
  const [activeSnap, setActiveSnap] = React.useState<ActiveSnapLines | null>(null);
  const [showRulers, setShowRulers] = React.useState(true);
  const gesture = React.useRef<Gesture | null>(null);

  const getSession = React.useCallback(
    () => ({
      canvasZoom: viewRef.current.canvasZoom,
      canvasPan: viewRef.current.canvasPan,
    }),
    [],
  );
  const updateSession = React.useCallback((patch: CanvasSessionPatch) => {
    setView((current) => ({
      canvasFit: patch.canvasFit ?? current.canvasFit,
      canvasZoom: patch.canvasZoom ?? current.canvasZoom,
      canvasPan: patch.canvasPan ?? current.canvasPan,
    }));
  }, []);
  const { canvasBounds, stageSize, canvasDisplaySize, canvasOffset, scale } = useCanvasViewport({
    stageRef,
    artboardWidth: ARTBOARD_WIDTH,
    artboardHeight: ARTBOARD_HEIGHT,
    showRulers,
    canvasFit: view.canvasFit,
    canvasZoom: view.canvasZoom,
    canvasPan: view.canvasPan,
    updateSession,
    getSession,
  });

  React.useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const context = canvas.getContext("2d");
    if (!context) return;
    context.clearRect(0, 0, ARTBOARD_WIDTH, ARTBOARD_HEIGHT);
    for (const shape of shapes) {
      context.save();
      context.translate(shape.x, shape.y);
      context.rotate((shape.rotation * Math.PI) / 180);
      context.fillStyle = shape.fill;
      context.fillRect(-shape.width / 2, -shape.height / 2, shape.width, shape.height);
      context.restore();
    }
  }, [shapes]);

  const replaceShape = React.useCallback((id: string, next: Shape) => {
    setShapes((current) => current.map((shape) => (shape.id === id ? next : shape)));
  }, []);

  React.useEffect(() => {
    const move = (event: PointerEvent) => {
      const canvas = canvasRef.current;
      const currentGesture = gesture.current;
      if (!canvas || !currentGesture) return;
      const point = worldPoint(canvas, event.clientX, event.clientY);
      if (currentGesture.kind === "draw") {
        const box = dragBounds(currentGesture.origin, point);
        replaceShape(currentGesture.id, {
          id: currentGesture.id,
          x: box.x + box.width / 2,
          y: box.y + box.height / 2,
          width: box.width,
          height: box.height,
          rotation: 0,
          fill: shapesRef.current.find((shape) => shape.id === currentGesture.id)?.fill ?? FILLS[0]!,
        });
        return;
      }
      if (currentGesture.kind === "move") {
        const threshold = 8 / Math.max(scale, 0.0001);
        const moved = snappedMoveDelta({
          origin: currentGesture.origin,
          current: point,
          center: { x: currentGesture.start.x, y: currentGesture.start.y },
          size: { width: currentGesture.start.width, height: currentGesture.start.height },
          guides: collectFrameGuides(ARTBOARD_WIDTH, ARTBOARD_HEIGHT),
          thresholdX: threshold,
          thresholdY: threshold,
          snapping: true,
        });
        setActiveSnap(moved.lines);
        replaceShape(currentGesture.id, {
          ...currentGesture.start,
          x: currentGesture.start.x + moved.dx,
          y: currentGesture.start.y + moved.dy,
        });
        return;
      }
      if (currentGesture.kind === "resize") {
        const resized = resizeOrientedBox({
          handle: currentGesture.handle,
          pointer: point,
          origin: currentGesture.origin,
          position: { x: currentGesture.start.x, y: currentGesture.start.y },
          size: { width: currentGesture.start.width, height: currentGesture.start.height },
          scale: { x: 1, y: 1 },
          rotation: currentGesture.start.rotation,
          freeAspect: event.shiftKey,
          fromCenter: event.altKey,
          snapping: true,
          guides: collectFrameGuides(ARTBOARD_WIDTH, ARTBOARD_HEIGHT),
          thresholdX: 8 / Math.max(scale, 0.0001),
          thresholdY: 8 / Math.max(scale, 0.0001),
        });
        setActiveSnap(resized.lines);
        replaceShape(currentGesture.id, {
          ...currentGesture.start,
          x: resized.position.x,
          y: resized.position.y,
          width: resized.width,
          height: resized.height,
        });
        return;
      }
      replaceShape(currentGesture.id, {
        ...currentGesture.start,
        rotation: rotationFromPointer(point, {
          x: currentGesture.start.x,
          y: currentGesture.start.y,
        }),
      });
    };
    const end = () => {
      const currentGesture = gesture.current;
      if (currentGesture?.kind === "draw") {
        const shape = shapesRef.current.find((item) => item.id === currentGesture.id);
        if (shape && Math.hypot(shape.width - 1, shape.height - 1) < 4) {
          replaceShape(currentGesture.id, {
            ...shape,
            x: currentGesture.origin.x,
            y: currentGesture.origin.y,
            width: 480,
            height: 280,
          });
        }
      }
      gesture.current = null;
      setActiveSnap(null);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
    };
  }, [replaceShape, scale]);

  const beginDraw = (point: Point) => {
    const id = crypto.randomUUID();
    const fill = FILLS[shapesRef.current.length % FILLS.length]!;
    const next: Shape = { id, x: point.x, y: point.y, width: 1, height: 1, rotation: 0, fill };
    setShapes((current) => [...current, next]);
    setSelectedId(id);
    gesture.current = { kind: "draw", id, origin: point };
  };

  const onCanvasPointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (event.button !== 0) return;
    const point = worldPoint(event.currentTarget, event.clientX, event.clientY);
    if (tool === "rectangle") {
      beginDraw(point);
      return;
    }
    const hit = hitShape(shapesRef.current, point);
    setSelectedId(hit?.id ?? null);
    if (!hit) return;
    gesture.current = { kind: "move", id: hit.id, origin: point, start: hit };
  };

  const selected = shapes.find((shape) => shape.id === selectedId) ?? null;
  const sequence = { width: ARTBOARD_WIDTH, height: ARTBOARD_HEIGHT };

  return (
    <div className="flex h-dvh flex-col bg-background text-foreground">
      <AppPane
        ref={stageRef}
        className="relative min-h-0 flex-1 overflow-hidden rounded-none bg-card p-0"
      >
        <canvas
          ref={canvasRef}
          width={ARTBOARD_WIDTH}
          height={ARTBOARD_HEIGHT}
          className={`absolute touch-none transparency-checkers ${tool === "rectangle" ? "cursor-crosshair" : ""}`}
          style={{
            left: canvasOffset.left,
            top: canvasOffset.top,
            width: canvasDisplaySize.width,
            height: canvasDisplaySize.height,
          }}
          onPointerDown={onCanvasPointerDown}
        />
        {canvasBounds && stageSize.width > 0 ? (
          <CanvasRulers
            showRulers={showRulers}
            stageWidth={stageSize.width}
            stageHeight={stageSize.height}
            canvasBounds={canvasBounds}
            sequenceWidth={ARTBOARD_WIDTH}
            sequenceHeight={ARTBOARD_HEIGHT}
            guides={guides}
            activeSnap={activeSnap}
            snappingEnabled
            getSnapTargets={() => collectFrameGuides(ARTBOARD_WIDTH, ARTBOARD_HEIGHT)}
            onActiveSnapChange={setActiveSnap}
            onGuidesChange={setGuides}
          />
        ) : null}
        {tool === "select" && selected && canvasBounds ? (
          <CanvasOrientedBox
            centerX={selected.x}
            centerY={selected.y}
            width={selected.width}
            height={selected.height}
            rotation={selected.rotation}
            canvasBounds={canvasBounds}
            sequence={sequence}
            onBoxMouseDown={() => undefined}
            onBoxPointerDown={(event) => {
              if (event.button !== 0) return;
              const canvas = canvasRef.current;
              if (!canvas) return;
              gesture.current = {
                kind: "move",
                id: selected.id,
                origin: worldPoint(canvas, event.clientX, event.clientY),
                start: selected,
              };
            }}
            onHandleMouseDown={() => undefined}
            onHandlePointerDown={(event, handle) => {
              if (event.button !== 0) return;
              const canvas = canvasRef.current;
              if (!canvas) return;
              gesture.current = {
                kind: "resize",
                id: selected.id,
                handle,
                origin: worldPoint(canvas, event.clientX, event.clientY),
                start: selected,
              };
            }}
            onRotatePointerDown={(event) => {
              if (event.button !== 0) return;
              gesture.current = { kind: "rotate", id: selected.id, start: selected };
            }}
          />
        ) : null}
        <ToolDock placement="float">
          <ToolDockButton
            placement="float"
            label="Select"
            pressed={tool === "select"}
            icon={MousePointer2Icon}
            onSelect={() => setTool("select")}
          />
          <ToolDockButton
            placement="float"
            label="Rectangle"
            pressed={tool === "rectangle"}
            icon={SquareIcon}
            onSelect={() => setTool("rectangle")}
          />
          <ToolDockSeparator placement="float" />
          <ToolDockButton
            placement="float"
            label={showRulers ? "Hide rulers" : "Show rulers"}
            pressed={showRulers}
            icon={RulerIcon}
            onSelect={() => setShowRulers((current) => !current)}
          />
          <ToolDockButton
            placement="float"
            label="Fit"
            icon={ScanIcon}
            onSelect={() => setView((current) => ({ ...current, canvasFit: true, canvasPan: { x: 0, y: 0 } }))}
          />
        </ToolDock>
      </AppPane>
    </div>
  );
};
