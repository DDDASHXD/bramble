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
import AppPane from "../app-pane";
import { PcColor } from "../pcui-fields";
import { useMediaWorkflow } from "../media-workflow";
import {
  eraseNearPoint,
  normalizeDrawingPath,
  strokePenPath,
} from "@/lib/drawing-path";

type EditorTool = "select" | "brush" | "pen" | "eraser";

type DraftStroke = {
  points: PenPoint[];
};

type BezierDraft = {
  points: PenPoint[];
  /** Index of the anchor currently being dragged for handles. */
  dragging: number | null;
};

const SIZE_PRESETS = [2, 4, 8, 16, 32] as const;
const BRUSH_KINDS: Array<{ id: BrushKind; label: string }> = [
  { id: "round", label: "Round" },
  { id: "square", label: "Square" },
  { id: "soft", label: "Soft" },
];

const emptyDrawing = (): PenPath => ({
  points: [],
  closed: false,
  color: "#ffffff",
  width: 8,
  brush: "round",
});

const mirrorHandle = (handle: { x: number; y: number }) => ({
  x: -handle.x,
  y: -handle.y,
});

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

  const paintOverlay = React.useCallback(() => {
    const canvas = overlay.current;
    if (!canvas || !sequence) return;
    if (canvas.width !== sequence.width || canvas.height !== sequence.height) {
      canvas.width = sequence.width;
      canvas.height = sequence.height;
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, sequence.width, sequence.height);
    ctx.save();
    ctx.translate(origin.x, origin.y);
    if (instance) {
      ctx.rotate((instance.transform.rotation * Math.PI) / 180);
      ctx.scale(instance.transform.scale.x, instance.transform.scale.y);
    }

    strokePenPath(ctx, drawing);
    if (draft?.points.length) {
      strokePenPath(ctx, stylePath(draft.points), { draft: true });
    }
    if (bezier?.points.length) {
      strokePenPath(ctx, stylePath(bezier.points), { draft: true });
    }

    const showAnchors =
      tool === "select" || tool === "pen" || Boolean(bezier?.points.length);
    if (showAnchors) {
      const points = bezier?.points.length ? bezier.points : drawing.points;
      points.forEach((point, index) => {
        if (point.handleIn) {
          ctx.beginPath();
          ctx.moveTo(point.x, point.y);
          ctx.lineTo(point.x + point.handleIn.x, point.y + point.handleIn.y);
          ctx.strokeStyle = "#38bdf8";
          ctx.lineWidth = 1;
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(
            point.x + point.handleIn.x,
            point.y + point.handleIn.y,
            4,
            0,
            Math.PI * 2,
          );
          ctx.fillStyle =
            selectedPoint === index && selectedHandle === "in"
              ? "#38bdf8"
              : "#7dd3fc";
          ctx.fill();
        }
        if (point.handleOut) {
          ctx.beginPath();
          ctx.moveTo(point.x, point.y);
          ctx.lineTo(point.x + point.handleOut.x, point.y + point.handleOut.y);
          ctx.strokeStyle = "#38bdf8";
          ctx.lineWidth = 1;
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(
            point.x + point.handleOut.x,
            point.y + point.handleOut.y,
            4,
            0,
            Math.PI * 2,
          );
          ctx.fillStyle =
            selectedPoint === index && selectedHandle === "out"
              ? "#38bdf8"
              : "#7dd3fc";
          ctx.fill();
        }
        const size = selectedPoint === index ? 8 : 6;
        ctx.beginPath();
        ctx.rect(point.x - size / 2, point.y - size / 2, size, size);
        ctx.fillStyle = selectedPoint === index ? "#38bdf8" : "#ffffff";
        ctx.fill();
        ctx.strokeStyle = "#0f172a";
        ctx.lineWidth = 1;
        ctx.stroke();
      });
    }
    ctx.restore();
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

  const localPoint = (clientX: number, clientY: number) => {
    const canvas = overlay.current;
    if (!canvas || !sequence) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    let x = ((clientX - rect.left) / rect.width) * sequence.width - origin.x;
    let y = ((clientY - rect.top) / rect.height) * sequence.height - origin.y;
    if (instance) {
      const angle = (-instance.transform.rotation * Math.PI) / 180;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const scaleX = instance.transform.scale.x || 1;
      const scaleY = instance.transform.scale.y || 1;
      const rotatedX = x * cos - y * sin;
      const rotatedY = x * sin + y * cos;
      x = rotatedX / scaleX;
      y = rotatedY / scaleY;
    }
    return { x, y };
  };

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

  const beginBrush = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (tool !== "brush" || !vectorAssetId) return;
    event.preventDefault();
    const point = localPoint(event.clientX, event.clientY);
    if (!point) return;
    const startPressure = drawing.points.length ? 0 : event.pressure || 0.5;
    let points: PenPoint[] = [{ ...point, pressure: startPressure }];
    setDraft({ points });
    const move = (moveEvent: PointerEvent) => {
      if (moveEvent.pointerId !== event.pointerId) return;
      const next = localPoint(moveEvent.clientX, moveEvent.clientY);
      if (!next) return;
      points = [...points, { ...next, pressure: moveEvent.pressure || 0.5 }];
      setDraft({ points });
    };
    const end = (endEvent: PointerEvent) => {
      if (endEvent.pointerId !== event.pointerId) return;
      if (points.length) {
        commitNormalized(
          {
            ...drawing,
            color,
            width: strokeWidth,
            brush,
            points: [...drawing.points, ...points],
          },
          undefined,
          "Brush stroke",
        );
      }
      setDraft(null);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
  };

  const beginEraser = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (tool !== "eraser" || !vectorAssetId) return;
    event.preventDefault();
    const radius = Math.max(6, strokeWidth * 1.25);
    let current = drawing;
    const eraseAt = (clientX: number, clientY: number) => {
      const point = localPoint(clientX, clientY);
      if (!point) return;
      current = eraseNearPoint(current, point.x, point.y, radius);
      commitRaw(current, `vector-erase:${vectorAssetId}`, "Erase");
    };
    eraseAt(event.clientX, event.clientY);
    const move = (moveEvent: PointerEvent) => {
      if (moveEvent.pointerId !== event.pointerId) return;
      eraseAt(moveEvent.clientX, moveEvent.clientY);
    };
    const end = (endEvent: PointerEvent) => {
      if (endEvent.pointerId !== event.pointerId) return;
      commitNormalized(current, `vector-erase:${vectorAssetId}`, "Erase");
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
  };

  const beginPen = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (tool !== "pen" || !vectorAssetId) return;
    event.preventDefault();
    const point = localPoint(event.clientX, event.clientY);
    if (!point) return;
    const hitRadius = 10 / Math.max(fit.scale, 0.001);

    // Close path by clicking near the first anchor.
    if (bezier && bezier.points.length >= 2) {
      const first = bezier.points[0];
      if (
        first &&
        Math.hypot(first.x - point.x, first.y - point.y) <= hitRadius
      ) {
        finishBezier(true);
        return;
      }
    }

    const corner = event.altKey;
    const anchor: PenPoint = {
      x: point.x,
      y: point.y,
      pressure: 0.5,
      corner,
    };
    let points = bezier ? [...bezier.points, anchor] : [anchor];
    const dragging = points.length - 1;
    setBezier({ points, dragging });
    setSelectedPoint(dragging);
    setSelectedHandle("out");

    const move = (moveEvent: PointerEvent) => {
      if (moveEvent.pointerId !== event.pointerId) return;
      const next = localPoint(moveEvent.clientX, moveEvent.clientY);
      if (!next) return;
      const handleOut = {
        x: next.x - point.x,
        y: next.y - point.y,
      };
      points = points.map((candidate, index) => {
        if (index !== dragging) return candidate;
        if (corner || event.altKey) {
          return { ...candidate, handleOut, corner: true };
        }
        return {
          ...candidate,
          handleOut,
          handleIn: mirrorHandle(handleOut),
          corner: false,
        };
      });
      setBezier({ points, dragging });
    };
    const end = (endEvent: PointerEvent) => {
      if (endEvent.pointerId !== event.pointerId) return;
      setBezier({ points, dragging: null });
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
  };

  const beginSelect = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (tool !== "select" || !vectorAssetId) return;
    event.preventDefault();
    const point = localPoint(event.clientX, event.clientY);
    if (!point) return;
    const hitRadius = 10 / Math.max(fit.scale, 0.001);

    let hit = -1;
    let handle: "in" | "out" | null = null;
    for (let index = drawing.points.length - 1; index >= 0; index -= 1) {
      const candidate = drawing.points[index];
      if (!candidate) continue;
      if (
        candidate.handleOut &&
        Math.hypot(
          candidate.x + candidate.handleOut.x - point.x,
          candidate.y + candidate.handleOut.y - point.y,
        ) <= hitRadius
      ) {
        hit = index;
        handle = "out";
        break;
      }
      if (
        candidate.handleIn &&
        Math.hypot(
          candidate.x + candidate.handleIn.x - point.x,
          candidate.y + candidate.handleIn.y - point.y,
        ) <= hitRadius
      ) {
        hit = index;
        handle = "in";
        break;
      }
      if (Math.hypot(candidate.x - point.x, candidate.y - point.y) <= hitRadius) {
        hit = index;
        break;
      }
    }
    setSelectedPoint(hit >= 0 ? hit : null);
    setSelectedHandle(handle);
    if (hit < 0 || !drawing.points[hit]) return;

    let live = drawing;
    const move = (moveEvent: PointerEvent) => {
      if (moveEvent.pointerId !== event.pointerId) return;
      const next = localPoint(moveEvent.clientX, moveEvent.clientY);
      if (!next) return;
      const points = live.points.map((candidate, index) => {
        if (index !== hit) return candidate;
        if (handle === "out") {
          const handleOut = {
            x: next.x - candidate.x,
            y: next.y - candidate.y,
          };
          if (candidate.corner || moveEvent.altKey) {
            return { ...candidate, handleOut, corner: true };
          }
          return {
            ...candidate,
            handleOut,
            handleIn: mirrorHandle(handleOut),
            corner: false,
          };
        }
        if (handle === "in") {
          const handleIn = {
            x: next.x - candidate.x,
            y: next.y - candidate.y,
          };
          if (candidate.corner || moveEvent.altKey) {
            return { ...candidate, handleIn, corner: true };
          }
          return {
            ...candidate,
            handleIn,
            handleOut: mirrorHandle(handleIn),
            corner: false,
          };
        }
        return { ...candidate, x: next.x, y: next.y };
      });
      live = { ...live, points };
      commitRaw(
        live,
        `vector-point:${vectorAssetId}:${hit}:${handle ?? "anchor"}`,
        "Move point",
      );
    };
    const end = (endEvent: PointerEvent) => {
      if (endEvent.pointerId !== event.pointerId) return;
      commitNormalized(
        live,
        `vector-point:${vectorAssetId}:${hit}:${handle ?? "anchor"}`,
        "Move point",
      );
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
  };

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
            if (tool === "brush") beginBrush(event);
            else if (tool === "pen") beginPen(event);
            else if (tool === "eraser") beginEraser(event);
            else beginSelect(event);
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
