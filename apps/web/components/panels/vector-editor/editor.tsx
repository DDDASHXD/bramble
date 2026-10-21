"use client";

import React from "react";
import {
  EraserIcon,
  MousePointer2Icon,
  PencilIcon,
  PenToolIcon,
  Trash2Icon,
} from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import {
  evaluateTimelineItem,
  selectActiveSequence,
  selectFocusedItem,
  sequenceClearColor,
  solidColor,
  timeToSeconds,
  type BrushKind,
  type GraphicAsset,
  type PenPath,
  type PenPoint,
} from "@workspace/editor-core";
import { useEditorSelector } from "@workspace/editor-core/react";
import AppPane from "../../app-pane";
import { PcColor } from "../../pcui-fields";
import { useMediaWorkflow } from "../../media-workflow";
import { normalizeDrawingPath } from "@workspace/editor-core";
import {
  BRUSH_KINDS,
  SIZE_PRESETS,
  emptyDrawing,
  localPoint as clientToLocalPoint,
  type BezierDraft,
  type DraftStroke,
  type EditorTool,
} from "./geometry";
import { paintVectorOverlay } from "./overlay";
import {
  beginBrush,
  beginEraser,
  beginPen,
  beginSelect,
  type StrokeContext,
} from "./stroke-tools";

export const VectorEditor = () => {
  const sequence = useEditorSelector(selectActiveSequence);
  const focused = useEditorSelector(selectFocusedItem);
  const projectAssets = useEditorSelector((state) => state.project?.assets);
  const session = useEditorSelector((state) => state.session);
  const projectBackground = useEditorSelector(
    (state) => state.project?.settings.background ?? "#000000",
  );
  const sequenceBackground = sequence
    ? sequenceClearColor({
        background: sequence.background ?? projectBackground,
        transparentBackground: sequence.transparentBackground ?? false,
      })
    : projectBackground;
  const showTransparencyCheckers = Boolean(sequence?.transparentBackground);
  const { vectorAssetId, getTimelineCanvas, patchDrawing } = useMediaWorkflow();

  const stage = React.useRef<HTMLDivElement>(null);
  const background = React.useRef<HTMLCanvasElement>(null);
  const overlay = React.useRef<HTMLCanvasElement>(null);
  const [tool, setTool] = React.useState<EditorTool>("brush");
  const [strokeWidth, setStrokeWidth] = React.useState(8);
  const [brush, setBrush] = React.useState<BrushKind>("round");
  const [color, setColor] = React.useState("#ffffff");
  const [draft, setDraft] = React.useState<DraftStroke | null>(null);
  const [bezier, setBezier] = React.useState<BezierDraft | null>(null);
  const [selectedPoint, setSelectedPoint] = React.useState<number | null>(null);
  const [selectedHandle, setSelectedHandle] = React.useState<
    "in" | "out" | null
  >(null);
  const [stageSize, setStageSize] = React.useState({ width: 0, height: 0 });

  const graphic = projectAssets?.find(
    (asset): asset is GraphicAsset =>
      asset.id === vectorAssetId &&
      asset.kind === "graphic" &&
      asset.graphicKind === "drawing",
  );
  const drawing: PenPath = graphic?.drawing ?? emptyDrawing();

  React.useEffect(() => {
    if (!graphic?.drawing) return;
    if (graphic.drawing.color) setColor(graphic.drawing.color);
    if (graphic.drawing.width) setStrokeWidth(graphic.drawing.width);
    if (graphic.drawing.brush) setBrush(graphic.drawing.brush);
  }, [graphic?.id]);

  const instance = React.useMemo(() => {
    if (!sequence || !vectorAssetId) return null;
    if (focused?.kind === "drawing" && focused.assetId === vectorAssetId) {
      return evaluateTimelineItem(focused, timeToSeconds(session.playhead));
    }
    for (const track of sequence.tracks) {
      for (const item of track.items) {
        if (item.kind === "drawing" && item.assetId === vectorAssetId) {
          return evaluateTimelineItem(item, timeToSeconds(session.playhead));
        }
      }
    }
    return null;
  }, [focused, sequence, session.playhead, vectorAssetId]);

  const origin = React.useMemo(() => {
    if (instance) {
      return {
        x: instance.transform.position.x || (sequence?.width ?? 0) / 2,
        y: instance.transform.position.y || (sequence?.height ?? 0) / 2,
      };
    }
    return {
      x: (sequence?.width ?? 0) / 2,
      y: (sequence?.height ?? 0) / 2,
    };
  }, [instance, sequence?.height, sequence?.width]);

  React.useEffect(() => {
    const element = stage.current;
    if (!element) return;
    const update = () => {
      setStageSize({
        width: element.clientWidth,
        height: element.clientHeight,
      });
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const fit = React.useMemo(() => {
    if (!sequence || stageSize.width <= 0 || stageSize.height <= 0) {
      return { left: 0, top: 0, width: 0, height: 0, scale: 1 };
    }
    const padding = 16;
    const availableWidth = Math.max(1, stageSize.width - padding * 2);
    const availableHeight = Math.max(1, stageSize.height - padding * 2);
    const scale = Math.min(
      availableWidth / sequence.width,
      availableHeight / sequence.height,
    );
    const width = sequence.width * scale;
    const height = sequence.height * scale;
    return {
      left: (stageSize.width - width) / 2,
      top: (stageSize.height - height) / 2,
      width,
      height,
      scale,
    };
  }, [sequence, stageSize.height, stageSize.width]);

  React.useEffect(() => {
    let frame = 0;
    const tick = () => {
      const target = background.current;
      if (!target || !sequence) {
        frame = requestAnimationFrame(tick);
        return;
      }
      // Always size to the sequence so the stage shows a real frame even before
      // the compositor snapshot is ready (Timeline panel is `hidden` here).
      if (
        target.width !== sequence.width ||
        target.height !== sequence.height
      ) {
        target.width = sequence.width;
        target.height = sequence.height;
      }
      const ctx = target.getContext("2d");
      if (ctx) {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        if (sequence.transparentBackground) {
          ctx.clearRect(0, 0, target.width, target.height);
        } else {
          ctx.fillStyle = sequenceBackground;
          ctx.fillRect(0, 0, target.width, target.height);
        }
        const source = getTimelineCanvas();
        if (source && source.width > 0 && source.height > 0) {
          ctx.drawImage(source, 0, 0, target.width, target.height);
        }
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [getTimelineCanvas, sequence, sequenceBackground]);

  const stylePath = React.useCallback(
    (points: PenPoint[], closed = false): PenPath => ({
      points,
      closed,
      color,
      width: strokeWidth,
      brush,
    }),
    [brush, color, strokeWidth],
  );

  const commitRaw = React.useCallback(
    (next: PenPath, mergeKey?: string, label?: string) => {
      if (!vectorAssetId) return;
      patchDrawing(vectorAssetId, next, { mergeKey, label });
    },
    [patchDrawing, vectorAssetId],
  );

  const commitNormalized = React.useCallback(
    (next: PenPath, mergeKey?: string, label?: string) => {
      if (!vectorAssetId) return;
      const { drawing: normalized, offset } = normalizeDrawingPath(next);
      patchDrawing(vectorAssetId, normalized, {
        mergeKey,
        label,
        positionDelta:
          offset.x || offset.y
            ? { x: offset.x, y: offset.y }
            : undefined,
      });
    },
    [patchDrawing, vectorAssetId],
  );

  const localPoint = (clientX: number, clientY: number) =>
    clientToLocalPoint(
      clientX,
      clientY,
      overlay.current,
      sequence ?? null,
      origin,
      instance,
    );

  const paintOverlay = React.useCallback(() => {
    paintVectorOverlay(overlay.current, {
      sequence: sequence ?? null,
      origin,
      instance,
      drawing,
      draft,
      bezier,
      tool,
      selectedPoint,
      selectedHandle,
      stylePath,
    });
  }, [
    bezier,
    draft,
    drawing,
    instance,
    origin.x,
    origin.y,
    selectedHandle,
    selectedPoint,
    sequence,
    stylePath,
    tool,
  ]);

  React.useEffect(() => {
    paintOverlay();
  }, [paintOverlay]);

  
  const finishBezier = React.useCallback(
    (closed = false) => {
      if (!bezier?.points.length || !vectorAssetId) {
        setBezier(null);
        return;
      }
      const startPressure = drawing.points.length ? 0 : bezier.points[0]?.pressure;
      const points = bezier.points.map((point, index) =>
        index === 0 ? { ...point, pressure: startPressure } : point,
      );
      commitNormalized(
        {
          ...drawing,
          color,
          width: strokeWidth,
          brush,
          points: [...drawing.points, ...points],
          closed: closed || drawing.closed,
        },
        undefined,
        "Pen path",
      );
      setBezier(null);
      setSelectedPoint(null);
      setSelectedHandle(null);
    },
    [
      bezier,
      brush,
      color,
      commitNormalized,
      drawing,
      strokeWidth,
      vectorAssetId,
    ],
  );

  React.useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (
        event.target instanceof HTMLInputElement ||
        event.target instanceof HTMLTextAreaElement ||
        event.target instanceof HTMLSelectElement
      )
        return;
      if (event.key === "Escape" && bezier) {
        event.preventDefault();
        event.stopImmediatePropagation();
        setBezier(null);
        return;
      }
      if ((event.key === "Enter" || event.key === "Return") && bezier) {
        event.preventDefault();
        event.stopImmediatePropagation();
        finishBezier(false);
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [bezier, finishBezier]);

  
  
  
  
  const applyStyle = (patch: Partial<PenPath>) => {
    if (!vectorAssetId) return;
    commitRaw(
      { ...drawing, ...patch },
      `vector-style:${vectorAssetId}`,
      "Drawing style",
    );
  };

  const cursor =
    tool === "brush" || tool === "pen"
      ? "cursor-crosshair"
      : tool === "eraser"
        ? "cursor-cell"
        : "cursor-default";

  if (!vectorAssetId || !graphic) {
    return (
      <AppPane className="flex h-full w-full items-center justify-center rounded-sm bg-card text-xs text-muted-foreground">
        Select a drawing clip or create one with the pen tool.
      </AppPane>
    );
  }

  return (
    <div className="flex h-full w-full flex-col">
      <AppPane
        ref={stage}
        className="relative min-h-0 flex-1 overflow-hidden rounded-sm bg-card p-0"
      >
        <canvas
          ref={background}
          className={`pointer-events-none absolute ${
            showTransparencyCheckers ? "transparency-checkers" : ""
          }`}
          style={{
            left: fit.left,
            top: fit.top,
            width: fit.width,
            height: fit.height,
          }}
        />
        <canvas
          ref={overlay}
          width={sequence?.width ?? 1}
          height={sequence?.height ?? 1}
          className={`absolute touch-none ${cursor}`}
          style={{
            left: fit.left,
            top: fit.top,
            width: fit.width,
            height: fit.height,
          }}
          onPointerDown={(event) => {
            const ctx: StrokeContext = {
              tool,
              vectorAssetId,
              localPoint,
              drawing,
              strokeWidth,
              color,
              brush,
              fit,
              bezier,
              setDraft,
              setBezier,
              setSelectedPoint,
              setSelectedHandle,
              commitRaw,
              commitNormalized,
              finishBezier,
            };
            if (tool === "brush") beginBrush(event, ctx);
            else if (tool === "pen") beginPen(event, ctx);
            else if (tool === "eraser") beginEraser(event, ctx);
            else beginSelect(event, ctx);
          }}
          onDoubleClick={(event) => {
            if (tool === "pen" && bezier) {
              event.preventDefault();
              finishBezier(false);
            }
          }}
        />

        <div className="pointer-events-none absolute inset-x-0 bottom-3 z-30 flex justify-center px-3">
          <div className="pointer-events-auto flex max-w-full flex-wrap items-center justify-center gap-1 rounded-lg border border-border bg-card/95 px-2 py-1.5 shadow-lg backdrop-blur-sm">
            <Button
              size="icon-sm"
              variant={tool === "select" ? "secondary" : "ghost"}
              aria-label="Select"
              title="Select"
              onClick={() => setTool("select")}
            >
              <MousePointer2Icon />
            </Button>
            <Button
              size="icon-sm"
              variant={tool === "brush" ? "secondary" : "ghost"}
              aria-label="Brush"
              title="Brush"
              onClick={() => setTool("brush")}
            >
              <PencilIcon />
            </Button>
            <Button
              size="icon-sm"
              variant={tool === "pen" ? "secondary" : "ghost"}
              aria-label="Pen"
              title="Pen (Bezier)"
              onClick={() => setTool("pen")}
            >
              <PenToolIcon />
            </Button>
            <Button
              size="icon-sm"
              variant={tool === "eraser" ? "secondary" : "ghost"}
              aria-label="Eraser"
              title="Eraser"
              onClick={() => setTool("eraser")}
            >
              <EraserIcon />
            </Button>

            <div className="mx-0.5 h-5 w-px bg-border" />

            {SIZE_PRESETS.map((size) => (
              <Button
                key={size}
                size="sm"
                variant={strokeWidth === size ? "secondary" : "ghost"}
                className="h-7 min-w-7 px-1.5 text-[10px]"
                onClick={() => {
                  setStrokeWidth(size);
                  applyStyle({ width: size });
                }}
              >
                {size}
              </Button>
            ))}

            <div className="mx-0.5 h-5 w-px bg-border" />

            {BRUSH_KINDS.map((entry) => (
              <Button
                key={entry.id}
                size="sm"
                variant={brush === entry.id ? "secondary" : "ghost"}
                className="h-7 px-2 text-[10px]"
                onClick={() => {
                  setBrush(entry.id);
                  applyStyle({ brush: entry.id });
                }}
              >
                {entry.label}
              </Button>
            ))}

            <div className="mx-0.5 h-5 w-px bg-border" />

            <PcColor
              value={color}
              modes={["solid"]}
              onChange={(paint) => {
                const next = solidColor(paint);
                setColor(next);
                applyStyle({ color: next });
              }}
            />

            <Button
              size="sm"
              variant={drawing.closed ? "secondary" : "ghost"}
              className="h-7 px-2 text-[10px]"
              onClick={() => applyStyle({ closed: !drawing.closed })}
            >
              Closed
            </Button>

            {bezier ? (
              <Button
                size="sm"
                variant="secondary"
                className="h-7 px-2 text-[10px]"
                onClick={() => finishBezier(false)}
              >
                Done
              </Button>
            ) : null}

            <Button
              size="icon-sm"
              variant="ghost"
              aria-label="Clear path"
              disabled={!drawing.points.length && !bezier}
              onClick={() => {
                setSelectedPoint(null);
                setSelectedHandle(null);
                setBezier(null);
                commitNormalized(
                  { ...drawing, points: [], closed: false },
                  undefined,
                  "Clear drawing",
                );
              }}
            >
              <Trash2Icon />
            </Button>
          </div>
        </div>
      </AppPane>
    </div>
  );
};

export default VectorEditor;
