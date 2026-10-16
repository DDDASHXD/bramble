"use client";
/* eslint-disable react-hooks/refs -- pointer gesture handlers intentionally read live canvas refs */
import React from "react";
import { matchesShortcut } from "@/lib/keyboard-shortcuts";
import {
  FlagIcon,
  PauseIcon,
  PlayIcon,
  RepeatIcon,
  SkipBackIcon,
  SkipForwardIcon,
} from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@workspace/ui/components/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@workspace/ui/components/select";
import {
  ContextMenu,
  ContextMenuCheckboxItem,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuShortcut,
  ContextMenuTrigger,
} from "@workspace/ui/components/context-menu";
import { ShortcutLabel } from "../shortcut-label";
import {
  evaluateTimelineItem,
  selectActiveSequence,
  selectFocusedItem,
  selectDestinationTrack,
  createId,
  defaultTransform,
  timeToSeconds,
  secondsToTime,
  type ItemId,
  type SequenceId,
  type TimelineItem,
  type TrackId,
  type Transform2D,
} from "@workspace/editor-core";
import { useEditorSelector, useEditorStore } from "@workspace/editor-core/react";
import AppPane from "../app-pane";
import { defaultShapeSize, useMediaWorkflow } from "../media-workflow";
import { transitionDrawState, transitionProgress } from "@/lib/transitions";
import {
  boundsFromCenterSize,
  collectFrameGuides,
  guidesFromCanvasGuides,
  guidesFromItemBounds,
  mergeGuideSets,
  snapMovePosition,
  snapResize,
  type ActiveSnapLines,
} from "@/lib/canvas-snapping";
import { ensureTextFontsLoaded } from "@/lib/google-fonts";
import { drawTextContent, textItemSize } from "@/lib/text-layout";
import { CanvasRulers, RULER_SIZE } from "./canvas-rulers";

const format = (seconds: number, fps = 25) => {
  const safe = Math.max(0, seconds);
  const h = Math.floor(safe / 3600);
  const m = Math.floor(safe / 60) % 60;
  const s = Math.floor(safe) % 60;
  const f = Math.floor((safe % 1) * fps);
  return [h, m, s, f].map((n) => String(n).padStart(2, "0")).join(":");
};
const activeAt = (item: TimelineItem, time: number) =>
  time >= timeToSeconds(item.range.start) &&
  time < timeToSeconds(item.range.start) + timeToSeconds(item.range.duration);
const playbackResolutionOptions = [
  { v: "1", t: "Full" },
  { v: "0.5", t: "1/2" },
  { v: "0.25", t: "1/4" },
  { v: "0.125", t: "1/8" },
  { v: "0.0625", t: "1/16" },
];
/** Pixel deltas from a typical mouse-wheel notch; trackpads report smaller values. */
const WHEEL_LINE_PX = 16;
/** Pan speed relative to normalized wheel pixels (1 = 1px pan per 1px delta). */
const CANVAS_PAN_WHEEL_SCALE = 0.35;
/** Zoom exponent per normalized wheel pixel; mouse notches ~100px → ~8% per step. */
const CANVAS_ZOOM_WHEEL_SCALE = 0.0025;
/** Cap per-event zoom delta so a single notch never jumps more than ~15%. */
const CANVAS_ZOOM_WHEEL_MAX_DELTA = 60;

const normalizeWheelDelta = (event: WheelEvent) => {
  let { deltaX, deltaY } = event;
  if (event.deltaMode === WheelEvent.DOM_DELTA_LINE) {
    deltaX *= WHEEL_LINE_PX;
    deltaY *= WHEEL_LINE_PX;
  } else if (event.deltaMode === WheelEvent.DOM_DELTA_PAGE) {
    deltaX *= typeof window !== "undefined" ? window.innerWidth : 800;
    deltaY *= typeof window !== "undefined" ? window.innerHeight : 600;
  }
  return { deltaX, deltaY };
};

type ResizeHandle = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w";
const resizeHandles: Array<{
  id: ResizeHandle;
  x: -1 | 0 | 1;
  y: -1 | 0 | 1;
  cursor: string;
}> = [
  { id: "nw", x: -1, y: -1, cursor: "nwse-resize" },
  { id: "n", x: 0, y: -1, cursor: "ns-resize" },
  { id: "ne", x: 1, y: -1, cursor: "nesw-resize" },
  { id: "e", x: 1, y: 0, cursor: "ew-resize" },
  { id: "se", x: 1, y: 1, cursor: "nwse-resize" },
  { id: "s", x: 0, y: 1, cursor: "ns-resize" },
  { id: "sw", x: -1, y: 1, cursor: "nesw-resize" },
  { id: "w", x: -1, y: 0, cursor: "ew-resize" },
];
const itemCenter = (item: TimelineItem, width: number, height: number) => {
  const x = item.transform.position.x,
    y = item.transform.position.y;
  return { x: x || width / 2, y: y || height / 2 };
};
const itemBounds = (
  size: { width: number; height: number },
  scale: { x: number; y: number },
  rotation: number,
) => {
  const angle = (rotation * Math.PI) / 180;
  const cos = Math.abs(Math.cos(angle));
  const sin = Math.abs(Math.sin(angle));
  const width = size.width * Math.abs(scale.x);
  const height = size.height * Math.abs(scale.y);
  return {
    width: width * cos + height * sin,
    height: width * sin + height * cos,
  };
};

export default function Player() {
  const store = useEditorStore();
  const sequence = useEditorSelector(selectActiveSequence);
  const focused = useEditorSelector(selectFocusedItem);
  const projectAssets = useEditorSelector((state) => state.project?.assets);
  const session = useEditorSelector((s) => s.session);
  const background = useEditorSelector(
    (s) => s.project?.settings.background ?? "#000000",
  );
  const {
    assets,
    previewAssetId,
    playerTab,
    setPlayerTab,
    registerCanvas,
    registerFrameRenderer,
    exporting,
    shapeToolPreset,
    addShape,
    addText,
    addDrawing,
    patchItem,
  } = useMediaWorkflow();
  const [placementDraft, setPlacementDraft] = React.useState<{
    x0: number;
    y0: number;
    x1: number;
    y1: number;
  } | null>(null);
  const canvas = React.useRef<HTMLCanvasElement>(null);
  const stage = React.useRef<HTMLDivElement>(null);
  const [canvasBounds, setCanvasBounds] = React.useState<{
    left: number;
    top: number;
    width: number;
    height: number;
  } | null>(null);
  const [stageSize, setStageSize] = React.useState({ width: 0, height: 0 });
  const [activeSnap, setActiveSnap] = React.useState<ActiveSnapLines | null>(null);
  const isAudioOnly = React.useCallback(
    (item: TimelineItem) => {
      if (item.kind !== "clip" || !item.assetId) return false;
      const onAudioTrack = sequence?.tracks.some(
        (track) =>
          track.kind === "audio" &&
          track.items.some((candidate) => candidate.id === item.id),
      );
      if (onAudioTrack) return true;
      const asset = projectAssets?.find((candidate) => candidate.id === item.assetId);
      return (
        (asset?.kind === "media" && asset.mediaKind === "audio") ||
        assets.get(item.assetId)?.file.type.startsWith("audio/") === true
      );
    },
    [assets, projectAssets, sequence],
  );
  const media = React.useRef(new Map<string, HTMLImageElement>());
  const audio = React.useRef(new Map<string, HTMLAudioElement>());
  const [frameVersion, invalidateFrame] = React.useReducer(
    (value: number) => value + 1,
    0,
  );
  const raf = React.useRef(0);
  const previewAsset = previewAssetId ? assets.get(previewAssetId) : undefined;
  const duration = Math.max(
    0,
    ...(sequence?.tracks.flatMap((t) =>
      t.items.map(
        (i) => timeToSeconds(i.range.start) + timeToSeconds(i.range.duration),
      ),
    ) ?? [0]),
  );
  const playhead = timeToSeconds(session.playhead);
  const sequenceFrameRate = sequence
    ? sequence.frameRate.numerator / sequence.frameRate.denominator
    : 25;
  const playbackResolution = exporting ? 1 : session.playbackResolution;
  const sequenceWidth = sequence?.width ?? 1920;
  const sequenceHeight = sequence?.height ?? 1080;
  const canvasWidth = Math.max(1, Math.round(sequenceWidth * playbackResolution));
  const canvasHeight = Math.max(1, Math.round(sequenceHeight * playbackResolution));
  const focusedAtPlayhead = focused
    ? evaluateTimelineItem(focused, playhead)
    : undefined;
  const togglePlayback = React.useCallback(() => {
    const current = store.getState().session;
    if (!current.playing && timeToSeconds(current.playhead) >= duration)
      store.updateSession({ playhead: secondsToTime(0), playing: true });
    else store.updateSession({ playing: !current.playing });
  }, [duration, store]);
  React.useEffect(() => {
    const activeIds = new Set<string>();
    if (session.playing && sequence) {
      for (const track of sequence.tracks)
        for (const sourceItem of track.items) {
          const item = evaluateTimelineItem(sourceItem, playhead);
          if (!item.assetId || !item.enabled || !activeAt(item, playhead)) continue;
          const runtime = assets.get(item.assetId);
          if (
            !runtime ||
            (!runtime.file.type.startsWith("audio/") &&
              !runtime.file.type.startsWith("video/"))
          )
            continue;
          activeIds.add(item.id);
          let element = audio.current.get(item.id);
          if (!element) {
            element = new Audio(runtime.url);
            element.preload = "auto";
            audio.current.set(item.id, element);
          }
          const sourceOffset =
            timeToSeconds(item.sourceRange?.start ?? secondsToTime(0)) +
            (playhead - timeToSeconds(item.range.start)) * (item.playbackRate ?? 1);
          if (Math.abs(element.currentTime - sourceOffset) > Math.max(0.05, 2 / sequenceFrameRate))
            element.currentTime = Math.max(0, sourceOffset);
          const transition = transitionProgress(item, playhead, track);
          element.volume = Math.max(
            0,
            Math.min(1, item.audio?.volume ?? 1) *
              Math.min(transition.incoming, transition.outgoing),
          );
          element.muted = track.muted || (item.audio?.muted ?? false);
          element.playbackRate = Math.max(0.05, Math.min(16, item.playbackRate ?? 1));
          if (element.paused) void element.play().catch(() => undefined);
        }
    }
    audio.current.forEach((element, id) => {
      if (!activeIds.has(id)) {
        element.pause();
        audio.current.delete(id);
      }
    });
  }, [assets, playhead, sequence, session.playing]);
  React.useEffect(
    () => () => {
      audio.current.forEach((element) => element.pause());
      audio.current.clear();
    },
    [],
  );
  const [canvasDisplaySize, setCanvasDisplaySize] = React.useState({
    width: sequenceWidth,
    height: sequenceHeight,
  });
  const [canvasOffset, setCanvasOffset] = React.useState({ left: 0, top: 0 });
  const stageLayout = React.useRef({
    fitScale: 1,
    scale: 1,
    availableWidth: 1,
    availableHeight: 1,
    baseLeft: 0,
    baseTop: 0,
    displayWidth: 1,
    displayHeight: 1,
    rulerInset: 0,
    padding: 12,
  });
  const MIN_CANVAS_ZOOM = 0.05;
  const MAX_CANVAS_ZOOM = 16;
  const clampCanvasZoom = React.useCallback(
    (value: number) => Math.min(MAX_CANVAS_ZOOM, Math.max(MIN_CANVAS_ZOOM, value)),
    [],
  );
  React.useLayoutEffect(() => {
    const stageElement = stage.current;
    const canvasElement = canvas.current;
    if (!stageElement || !canvasElement) return;

    const updateCanvasBounds = () => {
      const padding = 12;
      const rulerInset = session.showRulers ? RULER_SIZE : 0;
      const availableWidth = Math.max(
        1,
        stageElement.clientWidth - rulerInset - padding * 2,
      );
      const availableHeight = Math.max(
        1,
        stageElement.clientHeight - rulerInset - padding * 2,
      );
      const fitScale = Math.min(
        1,
        availableWidth / sequenceWidth,
        availableHeight / sequenceHeight,
      );
      const scale = session.canvasFit
        ? fitScale
        : clampCanvasZoom(session.canvasZoom);
      const displayWidth = Math.max(1, sequenceWidth * scale);
      const displayHeight = Math.max(1, sequenceHeight * scale);
      const baseLeft = rulerInset + padding + (availableWidth - displayWidth) / 2;
      const baseTop = rulerInset + padding + (availableHeight - displayHeight) / 2;
      const left = baseLeft + session.canvasPan.x;
      const top = baseTop + session.canvasPan.y;
      stageLayout.current = {
        fitScale,
        scale,
        availableWidth,
        availableHeight,
        baseLeft,
        baseTop,
        displayWidth,
        displayHeight,
        rulerInset,
        padding,
      };
      // Set size/position imperatively first so getBoundingClientRect matches this frame.
      canvasElement.style.width = `${displayWidth}px`;
      canvasElement.style.height = `${displayHeight}px`;
      setCanvasDisplaySize((current) =>
        current.width === displayWidth && current.height === displayHeight
          ? current
          : { width: displayWidth, height: displayHeight },
      );
      setCanvasOffset((current) =>
        current.left === left && current.top === top ? current : { left, top },
      );
      setStageSize({
        width: stageElement.clientWidth,
        height: stageElement.clientHeight,
      });
      const stageRect = stageElement.getBoundingClientRect();
      const canvasRect = canvasElement.getBoundingClientRect();
      setCanvasBounds({
        left: canvasRect.left - stageRect.left,
        top: canvasRect.top - stageRect.top,
        width: canvasRect.width,
        height: canvasRect.height,
      });
      // Keep canvasZoom aligned with the fitted scale so menu/shortcut zoom
      // steps from the visible size when leaving fit mode.
      if (
        session.canvasFit &&
        Math.abs(store.getState().session.canvasZoom - fitScale) > 0.0005
      ) {
        store.updateSession({ canvasZoom: fitScale });
      }
    };

    updateCanvasBounds();
    const observer = new ResizeObserver(updateCanvasBounds);
    observer.observe(stageElement);
    return () => observer.disconnect();
  }, [
    clampCanvasZoom,
    sequenceHeight,
    sequenceWidth,
    session.canvasFit,
    session.canvasPan.x,
    session.canvasPan.y,
    session.canvasZoom,
    session.showRulers,
    store,
  ]);
  React.useEffect(() => {
    const stageElement = stage.current;
    if (!stageElement) return;
    const onWheel = (event: WheelEvent) => {
      if (playerTab !== "timeline") return;
      // Block browser back/forward swipe and page overscroll while panning/zooming.
      event.preventDefault();
      event.stopPropagation();
      const layout = stageLayout.current;
      const pan = store.getState().session.canvasPan;
      const wheel = normalizeWheelDelta(event);
      // Cmd/Ctrl+scroll or trackpad pinch (ctrl+wheel) zooms toward the pointer.
      if (event.ctrlKey || event.metaKey) {
        const stageRect = stageElement.getBoundingClientRect();
        const pointerX = event.clientX - stageRect.left;
        const pointerY = event.clientY - stageRect.top;
        const currentLeft = layout.baseLeft + pan.x;
        const currentTop = layout.baseTop + pan.y;
        const seqX =
          ((pointerX - currentLeft) / Math.max(1, layout.displayWidth)) *
          sequenceWidth;
        const seqY =
          ((pointerY - currentTop) / Math.max(1, layout.displayHeight)) *
          sequenceHeight;
        const zoomDelta = Math.max(
          -CANVAS_ZOOM_WHEEL_MAX_DELTA,
          Math.min(CANVAS_ZOOM_WHEEL_MAX_DELTA, wheel.deltaY),
        );
        const factor = Math.exp(-zoomDelta * CANVAS_ZOOM_WHEEL_SCALE);
        const nextScale = clampCanvasZoom(layout.scale * factor);
        if (Math.abs(nextScale - layout.scale) < 0.0001) return;
        const nextDisplayWidth = sequenceWidth * nextScale;
        const nextDisplayHeight = sequenceHeight * nextScale;
        const nextBaseLeft =
          layout.rulerInset +
          layout.padding +
          (layout.availableWidth - nextDisplayWidth) / 2;
        const nextBaseTop =
          layout.rulerInset +
          layout.padding +
          (layout.availableHeight - nextDisplayHeight) / 2;
        const nextLeft = pointerX - (seqX / sequenceWidth) * nextDisplayWidth;
        const nextTop = pointerY - (seqY / sequenceHeight) * nextDisplayHeight;
        store.updateSession({
          canvasFit: false,
          canvasZoom: nextScale,
          canvasPan: {
            x: nextLeft - nextBaseLeft,
            y: nextTop - nextBaseTop,
          },
        });
        return;
      }
      // Two-finger trackpad pans freely on both axes (like a map).
      // Shift+wheel maps vertical mouse-wheel deltas to horizontal for mice
      // that only report deltaY.
      const deltaX = event.shiftKey
        ? wheel.deltaX !== 0
          ? wheel.deltaX
          : wheel.deltaY
        : wheel.deltaX;
      const deltaY = event.shiftKey ? 0 : wheel.deltaY;
      if (deltaX === 0 && deltaY === 0) return;
      store.updateSession({
        canvasPan: {
          x: pan.x - deltaX * CANVAS_PAN_WHEEL_SCALE,
          y: pan.y - deltaY * CANVAS_PAN_WHEEL_SCALE,
        },
      });
    };
    stageElement.addEventListener("wheel", onWheel, { passive: false, capture: true });
    return () =>
      stageElement.removeEventListener("wheel", onWheel, { capture: true });
  }, [clampCanvasZoom, playerTab, sequenceHeight, sequenceWidth, store]);
  React.useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (
        event.target instanceof HTMLInputElement ||
        event.target instanceof HTMLTextAreaElement ||
        event.target instanceof HTMLSelectElement
      )
        return;
      const fps = sequence
        ? sequence.frameRate.numerator / sequence.frameRate.denominator
        : 25;
      if (matchesShortcut(event, "playback.toggle")) {
        event.preventDefault();
        togglePlayback();
      } else if (matchesShortcut(event, "playback.loop")) {
        event.preventDefault();
        store.updateSession({
          loopPlayback: !store.getState().session.loopPlayback,
        });
      } else if (
        matchesShortcut(event, "playback.seekBack") ||
        matchesShortcut(event, "playback.seekForward") ||
        matchesShortcut(event, "playback.seekBackFine") ||
        matchesShortcut(event, "playback.seekForwardFine")
      ) {
        event.preventDefault();
        const backwards =
          matchesShortcut(event, "playback.seekBack") ||
          matchesShortcut(event, "playback.seekBackFine");
        const fine =
          matchesShortcut(event, "playback.seekBackFine") ||
          matchesShortcut(event, "playback.seekForwardFine");
        const delta = (fine ? 5 : 10) * (backwards ? -1 : 1);
        store.updateSession({
          playing: false,
          playhead: secondsToTime(
            Math.max(
              0,
              Math.min(
                duration,
                timeToSeconds(store.getState().session.playhead) + delta,
              ),
            ),
          ),
        });
      } else if (
        matchesShortcut(event, "playback.previousFrame") ||
        matchesShortcut(event, "playback.nextFrame")
      ) {
        event.preventDefault();
        const delta = (matchesShortcut(event, "playback.previousFrame") ? -1 : 1) / fps;
        store.updateSession({
          playing: false,
          playhead: secondsToTime(
            Math.max(
              0,
              Math.min(
                duration,
                timeToSeconds(store.getState().session.playhead) + delta,
              ),
            ),
          ),
        });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [duration, sequence, store, togglePlayback]);
  const prepareFrame = React.useCallback(
    async (time: number) => {
      if (!sequence) return;
      const requests = sequence.tracks.flatMap((track) =>
        track.items.flatMap((item) => {
          if (!item.enabled || !activeAt(item, time) || !item.assetId) return [];
          const source = assets.get(item.assetId)?.frameSource;
          if (!source) return [];
          const sourceTime =
            timeToSeconds(item.sourceRange?.start ?? secondsToTime(0)) +
            (time - timeToSeconds(item.range.start)) * (item.playbackRate ?? 1);
          return [source.requestFrame(sourceTime, 1)];
        }),
      );
      await Promise.all(requests);
      store.updateSession({ playhead: secondsToTime(time), playing: false });
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      );
    },
    [assets, sequence, store],
  );
  React.useEffect(() => {
    registerCanvas(canvas.current);
    registerFrameRenderer(prepareFrame);
    return () => {
      registerCanvas(null);
      registerFrameRenderer(null);
    };
  }, [prepareFrame, registerCanvas, registerFrameRenderer]);
  const itemSize = React.useCallback(
    (item: TimelineItem) => {
      const asset = item.assetId ? assets.get(item.assetId) : undefined;
      const shapeData = item.shape?.data as
        | { width?: number; height?: number }
        | undefined;
      const drawingPoints = item.drawing?.points ?? [];
      const drawingWidth = drawingPoints.length
        ? Math.max(...drawingPoints.map((point) => point.x)) -
          Math.min(...drawingPoints.map((point) => point.x))
        : 0;
      const drawingHeight = drawingPoints.length
        ? Math.max(...drawingPoints.map((point) => point.y)) -
          Math.min(...drawingPoints.map((point) => point.y))
        : 0;
      return {
        width:
          item.kind === "text"
            ? textItemSize(item).width
            : item.kind === "shape"
              ? (shapeData?.width ?? 340)
              : item.kind === "drawing"
                ? Math.max(20, drawingWidth)
                : asset?.width || 400,
        height:
          item.kind === "text"
            ? textItemSize(item).height
            : item.kind === "shape"
              ? (shapeData?.height ?? 340)
              : item.kind === "drawing"
                ? Math.max(20, drawingHeight)
                : asset?.height || 225,
      };
    },
    [assets],
  );
  const ensureMedia = React.useCallback(
    (assetId: string) => {
      const runtime = assets.get(assetId);
      if (!runtime) return;
      let element = media.current.get(assetId);
      if (!element) {
        if (runtime.file.type.startsWith("image/")) {
          const image = new Image();
          image.src = runtime.url;
          element = image;
        }
        if (element) media.current.set(assetId, element);
      }
      return element;
    },
    [assets],
  );
  const draw = React.useCallback(() => {
    const target = canvas.current;
    if (!target || !sequence) return;
    const ctx = target.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(playbackResolution, 0, 0, playbackResolution, 0, 0);
    ctx.imageSmoothingEnabled = playbackResolution < 1;
    ctx.imageSmoothingQuality = playbackResolution <= 0.25 ? "low" : "medium";
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, sequenceWidth, sequenceHeight);
    const tracks = [...sequence.tracks]
      .sort((a, b) => b.order - a.order)
      .filter((t) => t.visible && t.kind !== "audio");
    for (const track of tracks)
      for (const sourceItem of [...track.items].sort((a, b) => {
        const delta = timeToSeconds(a.range.start) - timeToSeconds(b.range.start);
        return delta === 0 ? a.id.localeCompare(b.id) : delta;
      })) {
        const item = evaluateTimelineItem(sourceItem, playhead);
        if (!item.enabled || !activeAt(item, playhead) || item.kind === "transition")
          continue;
        ctx.save();
        const visual = transitionDrawState(
          item,
          playhead,
          sequenceWidth,
          track,
        );
        visual.clip?.(ctx, sequenceWidth, sequenceHeight);
        ctx.globalAlpha = item.opacity * visual.opacity;
        ctx.globalCompositeOperation = (visual.composite ??
          item.blendMode) as GlobalCompositeOperation;
        if (visual.filter) ctx.filter = visual.filter;
        const { x, y } = itemCenter(item, sequenceWidth, sequenceHeight);
        ctx.translate(x + visual.translateX, y + visual.translateY);
        ctx.rotate((item.transform.rotation * Math.PI) / 180);
        ctx.scale(
          item.transform.scale.x * visual.scale,
          item.transform.scale.y * visual.scale,
        );
        if (item.kind === "text" && item.text) {
          drawTextContent(ctx, item.text);
        } else if (item.kind === "shape" && item.shape) {
          const data = item.shape.data as {
            width?: number;
            height?: number;
            fill?: string;
            stroke?: string;
            strokeWidth?: number;
            sides?: number;
            arrowEnd?: boolean;
          };
          const width = data.width ?? 340,
            height = data.height ?? 340;
          ctx.beginPath();
          if (item.shape.kind === "ellipse")
            ctx.ellipse(0, 0, width / 2, height / 2, 0, 0, Math.PI * 2);
          else if (item.shape.kind === "polygon") {
            const sides = Math.max(3, Math.round(data.sides ?? 5));
            for (let index = 0; index < sides; index += 1) {
              const angle = -Math.PI / 2 + (index * Math.PI * 2) / sides;
              const point = {
                x: (Math.cos(angle) * width) / 2,
                y: (Math.sin(angle) * height) / 2,
              };
              if (index === 0) ctx.moveTo(point.x, point.y);
              else ctx.lineTo(point.x, point.y);
            }
            ctx.closePath();
          } else if (item.shape.kind === "line") {
            const startX = -width / 2,
              endX = width / 2;
            ctx.moveTo(startX, 0);
            ctx.lineTo(endX, 0);
            if (data.arrowEnd) {
              const headLength = Math.min(width * 0.25, Math.max(24, height * 0.35));
              const headHeight = Math.min(height / 2, headLength * 0.65);
              ctx.moveTo(endX - headLength, -headHeight);
              ctx.lineTo(endX, 0);
              ctx.lineTo(endX - headLength, headHeight);
            }
          } else ctx.rect(-width / 2, -height / 2, width, height);
          if (item.shape.kind !== "line") {
            ctx.fillStyle = data.fill ?? "#ffffff";
            ctx.fill();
          }
          if (item.shape.kind === "line" || (data.strokeWidth ?? 0) > 0) {
            ctx.strokeStyle = data.stroke ?? "#000000";
            ctx.lineWidth = data.strokeWidth ?? 0;
            ctx.lineCap = "round";
            ctx.lineJoin = "round";
            ctx.stroke();
          }
        } else if (item.kind === "drawing" && item.drawing?.points.length) {
          ctx.beginPath();
          item.drawing.points.forEach((point, index) => {
            if (index === 0) ctx.moveTo(point.x, point.y);
            else ctx.lineTo(point.x, point.y);
          });
          if (item.drawing.closed) ctx.closePath();
          ctx.strokeStyle = item.drawing.color ?? "#ffffff";
          ctx.lineWidth = item.drawing.width ?? 8;
          ctx.lineCap = "round";
          ctx.lineJoin = "round";
          ctx.stroke();
        } else if (item.assetId) {
          const runtime = assets.get(item.assetId);
          const sourceTime =
            timeToSeconds(item.sourceRange?.start ?? secondsToTime(0)) +
            (playhead - timeToSeconds(item.range.start)) * (item.playbackRate ?? 1);
          if (runtime?.frameSource) {
            const source = runtime.frameSource.frameAt(
              sourceTime,
              playbackResolution,
              true,
            );
            if (!runtime.frameSource.isFrameReady(sourceTime, playbackResolution)) {
              const playing = session.playing;
              const sharingAsset = sequence.tracks.some((candidateTrack) =>
                candidateTrack.items.some(
                  (candidate) =>
                    candidate.id !== item.id &&
                    candidate.assetId === item.assetId &&
                    candidate.enabled &&
                    activeAt(candidate, playhead),
                ),
              );
              const request =
                !playing || sharingAsset
                  ? runtime.frameSource.requestFrame(
                      sourceTime,
                      playbackResolution,
                    )
                  : runtime.frameSource.requestPreview(
                      sourceTime,
                      playbackResolution,
                    );
              void request
                .then((frame) => {
                  if (frame) invalidateFrame();
                  if (playing)
                    runtime.frameSource?.prefetch(sourceTime, playbackResolution);
                })
                .catch(() => undefined);
            }
            if (source) {
              const crop = item.masks.find((mask) => mask.id === "crop")?.data as
                | { left?: number; top?: number; right?: number; bottom?: number }
                | undefined;
              const sx = (source.width * (crop?.left ?? 0)) / 100,
                sy = (source.height * (crop?.top ?? 0)) / 100,
                sw =
                  source.width * (1 - ((crop?.left ?? 0) + (crop?.right ?? 0)) / 100),
                sh =
                  source.height * (1 - ((crop?.top ?? 0) + (crop?.bottom ?? 0)) / 100),
                destinationWidth =
                  runtime.width * (1 - ((crop?.left ?? 0) + (crop?.right ?? 0)) / 100),
                destinationHeight =
                  runtime.height * (1 - ((crop?.top ?? 0) + (crop?.bottom ?? 0)) / 100);
              ctx.drawImage(
                source,
                sx,
                sy,
                Math.max(1, sw),
                Math.max(1, sh),
                -destinationWidth / 2,
                -destinationHeight / 2,
                Math.max(1, destinationWidth),
                Math.max(1, destinationHeight),
              );
            }
          } else {
            const source = ensureMedia(item.assetId);
            if (source?.complete) {
              const crop = item.masks.find((mask) => mask.id === "crop")?.data as
                | { left?: number; top?: number; right?: number; bottom?: number }
                | undefined;
              const sx = (source.naturalWidth * (crop?.left ?? 0)) / 100,
                sy = (source.naturalHeight * (crop?.top ?? 0)) / 100,
                sw =
                  source.naturalWidth *
                  (1 - ((crop?.left ?? 0) + (crop?.right ?? 0)) / 100),
                sh =
                  source.naturalHeight *
                  (1 - ((crop?.top ?? 0) + (crop?.bottom ?? 0)) / 100);
              ctx.drawImage(
                source,
                sx,
                sy,
                Math.max(1, sw),
                Math.max(1, sh),
                -sw / 2,
                -sh / 2,
                Math.max(1, sw),
                Math.max(1, sh),
              );
            }
          }
        }
        ctx.restore();
        if (visual.flash && visual.flash.alpha > 0.01) {
          ctx.save();
          ctx.globalAlpha = visual.flash.alpha;
          ctx.fillStyle = visual.flash.color;
          ctx.fillRect(0, 0, sequenceWidth, sequenceHeight);
          ctx.restore();
        }
      }
  }, [
    assets,
    background,
    ensureMedia,
    playbackResolution,
    playhead,
    sequenceWidth,
    sequenceHeight,
    sequence,
    session.playing,
    frameVersion,
  ]);
  React.useEffect(() => {
    draw();
  }, [draw]);
  React.useEffect(() => {
    if (!sequence) return;
    const families = sequence.tracks.flatMap((track) =>
      track.items.flatMap((item) =>
        item.kind === "text" && item.text
          ? [
              {
                family: item.text.style.fontFamily,
                weight: item.text.style.fontWeight,
              },
            ]
          : [],
      ),
    );
    if (!families.length) return;
    let cancelled = false;
    void ensureTextFontsLoaded(families).then(() => {
      if (!cancelled) invalidateFrame();
    });
    return () => {
      cancelled = true;
    };
  }, [invalidateFrame, sequence]);
  React.useEffect(() => {
    if (!session.playing) {
      cancelAnimationFrame(raf.current);
      return;
    }
    let startedAt = performance.now();
    let origin = timeToSeconds(store.getState().session.playhead);
    let lastWritten = origin;
    const frameRate = sequence
      ? sequence.frameRate.numerator / sequence.frameRate.denominator
      : 25;
    const seekThreshold = 0.75 / frameRate;
    let displayedFrame = Math.floor(origin * frameRate);
    const tick = (now: number) => {
      const sessionHead = timeToSeconds(store.getState().session.playhead);
      if (Math.abs(sessionHead - lastWritten) > seekThreshold) {
        startedAt = now;
        origin = sessionHead;
        lastWritten = sessionHead;
        displayedFrame = Math.floor(origin * frameRate);
      }
      const elapsedPlayhead = origin + (now - startedAt) / 1000;
      if (duration <= 0) {
        store.updateSession({ playing: false, playhead: secondsToTime(0) });
        return;
      }
      if (elapsedPlayhead >= duration && !session.loopPlayback) {
        store.updateSession({ playing: false, playhead: secondsToTime(duration) });
        return;
      }
      const next = session.loopPlayback ? elapsedPlayhead % duration : elapsedPlayhead;
      const frame = Math.floor(next * frameRate);
      if (frame !== displayedFrame) {
        displayedFrame = frame;
        lastWritten = frame / frameRate;
        store.updateSession({ playhead: secondsToTime(lastWritten) });
      }
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [duration, sequence, session.loopPlayback, session.playing, store]);
  const gesture = React.useRef<{
    itemId: ItemId;
    sequenceId: SequenceId;
    trackId: TrackId;
    sequenceSize: { width: number; height: number };
    x: number;
    y: number;
    position: { x: number; y: number };
    scale: { x: number; y: number };
    size: { width: number; height: number };
    rotation: number;
    transform: Transform2D;
    handle: ResizeHandle | null;
    historyKey: string;
  } | null>(null);
  const resizeHandleAt = (clientX: number, clientY: number) => {
    if (
      !focusedAtPlayhead ||
      isAudioOnly(focusedAtPlayhead) ||
      focusedAtPlayhead.kind === "transition" ||
      !canvas.current ||
      !sequence
    )
      return null;
    const rect = canvas.current.getBoundingClientRect();
    const x = ((clientX - rect.left) * sequence.width) / rect.width,
      y = ((clientY - rect.top) * sequence.height) / rect.height,
      px = focusedAtPlayhead.transform.position.x || sequence.width / 2,
      py = focusedAtPlayhead.transform.position.y || sequence.height / 2,
      { width, height } = itemSize(focusedAtPlayhead),
      angle = (focusedAtPlayhead.transform.rotation * Math.PI) / 180,
      cos = Math.cos(angle),
      sin = Math.sin(angle),
      radius = (12 * sequence.width) / rect.width;
    for (const handle of resizeHandles) {
      const localX =
          (handle.x * width * Math.abs(focusedAtPlayhead.transform.scale.x)) / 2,
        localY =
          (handle.y * height * Math.abs(focusedAtPlayhead.transform.scale.y)) / 2,
        handleX = px + localX * cos - localY * sin,
        handleY = py + localX * sin + localY * cos;
      if (Math.hypot(x - handleX, y - handleY) <= radius) return handle;
    }
    return null;
  };
  const itemAt = (clientX: number, clientY: number) => {
    if (!canvas.current || !sequence) return null;
    const rect = canvas.current.getBoundingClientRect();
    const x = ((clientX - rect.left) * sequence.width) / rect.width;
    const y = ((clientY - rect.top) * sequence.height) / rect.height;
    const tracks = [...sequence.tracks]
      .sort((a, b) => a.order - b.order)
      .filter((track) => track.visible && track.kind !== "audio");

    for (const track of tracks) {
      for (let index = track.items.length - 1; index >= 0; index -= 1) {
        const sourceItem = track.items[index];
        if (
          !sourceItem ||
          !sourceItem.enabled ||
          isAudioOnly(sourceItem) ||
          sourceItem.kind === "transition" ||
          !activeAt(sourceItem, playhead)
        )
          continue;
        const item = evaluateTimelineItem(sourceItem, playhead);
        const center = itemCenter(item, sequence.width, sequence.height);
        const angle = (-item.transform.rotation * Math.PI) / 180;
        const cos = Math.cos(angle);
        const sin = Math.sin(angle);
        const dx = x - center.x;
        const dy = y - center.y;
        const localX = dx * cos - dy * sin;
        const localY = dx * sin + dy * cos;
        const size = itemSize(item);
        if (
          Math.abs(localX) <= (size.width * Math.abs(item.transform.scale.x)) / 2 &&
          Math.abs(localY) <= (size.height * Math.abs(item.transform.scale.y)) / 2
        )
          return item;
      }
    }
    return null;
  };
  const focusItemAt = (clientX: number, clientY: number) => {
    const item = itemAt(clientX, clientY);
    const trackId = item
      ? sequence?.tracks.find((track) =>
          track.items.some((candidate) => candidate.id === item.id),
        )?.id
      : undefined;
    store.updateSession({
      selectedItemIds: item ? [item.id] : [],
      focusedItemId: item?.id ?? null,
      ...(trackId ? { focusedTrackId: trackId } : {}),
    });
    return item;
  };
  const beginGesture = (
    clientX: number,
    clientY: number,
    forcedHandle: ResizeHandle | null,
  ) => {
    const state = store.getState();
    const currentSequence = selectActiveSequence(state);
    const sourceItem = selectFocusedItem(state);
    if (
      !sourceItem ||
      sourceItem.kind === "transition" ||
      isAudioOnly(sourceItem) ||
      !canvas.current ||
      !currentSequence
    )
      return;
    const currentPlayhead = timeToSeconds(state.session.playhead);
    const currentItem = evaluateTimelineItem(sourceItem, currentPlayhead);
    const track = currentSequence.tracks.find((candidate) =>
      candidate.items.some((item) => item.id === currentItem.id),
    );
    if (!track) return;
    const rect = canvas.current.getBoundingClientRect();
    const cx = ((clientX - rect.left) * currentSequence.width) / rect.width,
      cy = ((clientY - rect.top) * currentSequence.height) / rect.height;
    const { x: px, y: py } = itemCenter(
      currentItem,
      currentSequence.width,
      currentSequence.height,
    );
    gesture.current = {
      itemId: currentItem.id,
      sequenceId: currentSequence.id,
      trackId: track.id,
      sequenceSize: {
        width: currentSequence.width,
        height: currentSequence.height,
      },
      x: cx,
      y: cy,
      position: { x: px, y: py },
      scale: { ...currentItem.transform.scale },
      size: itemSize(currentItem),
      rotation: currentItem.transform.rotation,
      transform: currentItem.transform,
      handle: forcedHandle ?? resizeHandleAt(clientX, clientY)?.id ?? null,
      historyKey: `canvas:${currentItem.id}:${crypto.randomUUID()}`,
    };
    return true;
  };
  const canvasPoint = (clientX: number, clientY: number) => {
    if (!canvas.current || !sequence) return { x: 0, y: 0 };
    const rect = canvas.current.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) * sequence.width) / rect.width,
      y: ((clientY - rect.top) * sequence.height) / rect.height,
    };
  };
  const shapePlacementFromDrag = (
    preset: NonNullable<typeof shapeToolPreset>,
    origin: { x: number; y: number },
    end: { x: number; y: number },
  ) => {
    const dx = end.x - origin.x;
    const dy = end.y - origin.y;
    if (Math.hypot(dx, dy) < 4) {
      const size = defaultShapeSize(preset);
      return {
        position: origin,
        width: size.width,
        height: size.height,
      };
    }
    return {
      position: { x: (origin.x + end.x) / 2, y: (origin.y + end.y) / 2 },
      width: Math.max(8, Math.abs(dx)),
      height: Math.max(8, Math.abs(dy)),
    };
  };
  const textPlacementFromDrag = (
    origin: { x: number; y: number },
    end: { x: number; y: number },
  ) => {
    const dx = end.x - origin.x;
    const dy = end.y - origin.y;
    if (Math.hypot(dx, dy) < 4) {
      return {
        position: origin,
        sizing: "auto" as const,
      };
    }
    return {
      position: { x: (origin.x + end.x) / 2, y: (origin.y + end.y) / 2 },
      width: Math.max(8, Math.abs(dx)),
      height: Math.max(8, Math.abs(dy)),
      sizing: "fixed" as const,
    };
  };
  const beginShapePlacement = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (
      store.getState().session.activeTool !== "shape" ||
      !shapeToolPreset ||
      !canvas.current ||
      !sequence
    )
      return false;
    event.preventDefault();
    const preset = shapeToolPreset;
    const origin = canvasPoint(event.clientX, event.clientY);
    let current = origin;
    setPlacementDraft({ x0: origin.x, y0: origin.y, x1: origin.x, y1: origin.y });
    const move = (moveEvent: PointerEvent) => {
      if (moveEvent.pointerId !== event.pointerId) return;
      current = canvasPoint(moveEvent.clientX, moveEvent.clientY);
      setPlacementDraft({
        x0: origin.x,
        y0: origin.y,
        x1: current.x,
        y1: current.y,
      });
    };
    const end = (endEvent: PointerEvent) => {
      if (endEvent.pointerId !== event.pointerId) return;
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      setPlacementDraft(null);
      addShape(preset, shapePlacementFromDrag(preset, origin, current));
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
    return true;
  };
  const beginTextPlacement = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (
      store.getState().session.activeTool !== "text" ||
      !canvas.current ||
      !sequence
    )
      return false;
    event.preventDefault();
    const origin = canvasPoint(event.clientX, event.clientY);
    let current = origin;
    setPlacementDraft({ x0: origin.x, y0: origin.y, x1: origin.x, y1: origin.y });
    const move = (moveEvent: PointerEvent) => {
      if (moveEvent.pointerId !== event.pointerId) return;
      current = canvasPoint(moveEvent.clientX, moveEvent.clientY);
      setPlacementDraft({
        x0: origin.x,
        y0: origin.y,
        x1: current.x,
        y1: current.y,
      });
    };
    const end = (endEvent: PointerEvent) => {
      if (endEvent.pointerId !== event.pointerId) return;
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      setPlacementDraft(null);
      addText(textPlacementFromDrag(origin, current));
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
    return true;
  };
  const mouseDown = (
    event: React.MouseEvent<HTMLElement>,
    forcedHandle: ResizeHandle | null,
  ) => {
    if (
      store.getState().session.activeTool === "pen" ||
      store.getState().session.activeTool === "shape" ||
      store.getState().session.activeTool === "text"
    )
      return;
    if (!forcedHandle && !focusItemAt(event.clientX, event.clientY)) return;
    if (!beginGesture(event.clientX, event.clientY, forcedHandle)) return;
    event.preventDefault();
    const move = (moveEvent: MouseEvent) =>
      applyGesture(
        moveEvent.clientX,
        moveEvent.clientY,
        moveEvent.shiftKey,
        moveEvent.altKey,
      );
    const end = () => {
      gesture.current = null;
      setActiveSnap(null);
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", end);
    };
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", end, { once: true });
  };
  const pointerDown = (
    event: React.PointerEvent<HTMLElement>,
    forcedHandle: ResizeHandle | null,
  ) => {
    if (event.pointerType === "mouse") return;
    if (
      store.getState().session.activeTool === "pen" ||
      store.getState().session.activeTool === "shape" ||
      store.getState().session.activeTool === "text"
    )
      return;
    if (!forcedHandle && !focusItemAt(event.clientX, event.clientY)) return;
    if (!beginGesture(event.clientX, event.clientY, forcedHandle)) return;
    event.preventDefault();
    const move = (moveEvent: PointerEvent) => {
      if (moveEvent.pointerId === event.pointerId)
        applyGesture(
          moveEvent.clientX,
          moveEvent.clientY,
          moveEvent.shiftKey,
          moveEvent.altKey,
        );
    };
    const end = (endEvent: PointerEvent) => {
      if (endEvent.pointerId !== event.pointerId) return;
      gesture.current = null;
      setActiveSnap(null);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
  };
  const beginDrawing = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (store.getState().session.activeTool !== "pen" || !canvas.current || !sequence)
      return false;
    event.preventDefault();
    const rect = canvas.current.getBoundingClientRect();
    const origin = {
      x: ((event.clientX - rect.left) * sequence.width) / rect.width,
      y: ((event.clientY - rect.top) * sequence.height) / rect.height,
    };
    let points = [{ x: 0, y: 0, pressure: event.pressure || 0.5 }];
    const created = addDrawing({
      position: origin,
      drawing: { points, closed: false, color: "#ffffff", width: 8 },
    });
    if (!created) return false;
    const { itemId, trackId } = created;
    const move = (moveEvent: PointerEvent) => {
      if (moveEvent.pointerId !== event.pointerId || !canvas.current) return;
      const bounds = canvas.current.getBoundingClientRect();
      points = [
        ...points,
        {
          x:
            ((moveEvent.clientX - bounds.left) * sequence.width) / bounds.width -
            origin.x,
          y:
            ((moveEvent.clientY - bounds.top) * sequence.height) / bounds.height -
            origin.y,
          pressure: moveEvent.pressure || 0.5,
        },
      ];
      patchItem(
        sequence.id,
        trackId,
        itemId,
        { drawing: { points, closed: false, color: "#ffffff", width: 8 } },
        { mergeKey: `draw:${itemId}` },
      );
    };
    const end = (endEvent: PointerEvent) => {
      if (endEvent.pointerId !== event.pointerId) return;
      const minX = Math.min(...points.map((point) => point.x)),
        maxX = Math.max(...points.map((point) => point.x));
      const minY = Math.min(...points.map((point) => point.y)),
        maxY = Math.max(...points.map((point) => point.y));
      const offset = { x: (minX + maxX) / 2, y: (minY + maxY) / 2 };
      const normalized = points.map((point) => ({
        ...point,
        x: point.x - offset.x,
        y: point.y - offset.y,
      }));
      patchItem(
        sequence.id,
        trackId,
        itemId,
        {
          transform: {
            ...defaultTransform(),
            position: { x: origin.x + offset.x, y: origin.y + offset.y },
          },
          drawing: {
            points: normalized,
            closed: false,
            color: "#ffffff",
            width: 8,
          },
        },
        { mergeKey: `draw:${itemId}` },
      );
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
    return true;
  };
  const collectSnapGuides = React.useCallback(
    (excludeItemId?: ItemId | null, excludeGuideId?: string | null) => {
      const state = store.getState();
      const currentSequence = selectActiveSequence(state);
      if (!currentSequence) return collectFrameGuides(0, 0);
      const currentPlayhead = timeToSeconds(state.session.playhead);
      const itemSets = [];
      for (const track of currentSequence.tracks) {
        if (!track.visible || track.kind === "audio") continue;
        for (const item of track.items) {
          if (
            (excludeItemId && item.id === excludeItemId) ||
            item.kind === "transition" ||
            !item.enabled ||
            isAudioOnly(item) ||
            !activeAt(item, currentPlayhead)
          )
            continue;
          const evaluatedItem = evaluateTimelineItem(item, currentPlayhead);
          const center = itemCenter(
            evaluatedItem,
            currentSequence.width,
            currentSequence.height,
          );
          const size = itemSize(evaluatedItem);
          const aabb = itemBounds(
            size,
            evaluatedItem.transform.scale,
            evaluatedItem.transform.rotation,
          );
          itemSets.push(
            guidesFromItemBounds(
              boundsFromCenterSize(center.x, center.y, aabb.width, aabb.height),
            ),
          );
        }
      }
      const otherGuides = excludeGuideId
        ? state.session.canvasGuides.filter((guide) => guide.id !== excludeGuideId)
        : state.session.canvasGuides;
      return mergeGuideSets(
        collectFrameGuides(currentSequence.width, currentSequence.height),
        guidesFromCanvasGuides(otherGuides),
        ...itemSets,
      );
    },
    [isAudioOnly, itemSize, store],
  );
  const applyGesture = (
    clientX: number,
    clientY: number,
    freeAspect = false,
    fromCenter = false,
  ) => {
    if (!gesture.current) return;
    if (!canvas.current) return;
    const rect = canvas.current.getBoundingClientRect();
    const g = gesture.current;
    const x = ((clientX - rect.left) * g.sequenceSize.width) / rect.width;
    const y = ((clientY - rect.top) * g.sequenceSize.height) / rect.height;
    const state = store.getState();
    const currentSequence = state.project?.sequences.find(
      (candidate) => candidate.id === g.sequenceId,
    );
    const currentTrack = currentSequence?.tracks.find(
      (candidate) => candidate.id === g.trackId,
    );
    const currentItem = currentTrack?.items.find(
      (candidate) => candidate.id === g.itemId,
    );
    const textBoxMode = currentItem?.kind === "text";
    const allowFreeAspect = freeAspect || textBoxMode;
    let transform = {
      ...g.transform,
      position: { x: g.position.x + x - g.x, y: g.position.y + y - g.y },
    };
    let snapLines: ActiveSnapLines | null = null;
    const snappingEnabled = state.session.snapping;
    const thresholdX = (8 * g.sequenceSize.width) / rect.width;
    const thresholdY = (8 * g.sequenceSize.height) / rect.height;

    if (!g.handle && snappingEnabled) {
      const aabb = itemBounds(g.size, g.scale, g.rotation);
      const snapped = snapMovePosition(
        transform.position,
        { width: aabb.width, height: aabb.height },
        collectSnapGuides(g.itemId),
        thresholdX,
        thresholdY,
      );
      transform = {
        ...transform,
        position: snapped.position,
      };
      snapLines = snapped.lines;
    }
    let resizedBox: { width: number; height: number } | null = null;
    if (g.handle) {
      const handle = resizeHandles.find((candidate) => candidate.id === g.handle)!;
      const angle = (g.rotation * Math.PI) / 180,
        cos = Math.cos(angle),
        sin = Math.sin(angle),
        worldDx = x - g.x,
        worldDy = y - g.y,
        localDx = (worldDx * cos + worldDy * sin) * (fromCenter ? 2 : 1),
        localDy = (-worldDx * sin + worldDy * cos) * (fromCenter ? 2 : 1),
        scaleSignX = Math.sign(g.scale.x) || 1,
        scaleSignY = Math.sign(g.scale.y) || 1,
        oldWidth = g.size.width * Math.abs(g.scale.x),
        oldHeight = g.size.height * Math.abs(g.scale.y),
        minWidth = g.size.width * 0.05,
        minHeight = g.size.height * 0.05,
        unconstrainedWidth =
          handle.x === 0 ? oldWidth : Math.max(minWidth, oldWidth + handle.x * localDx),
        unconstrainedHeight =
          handle.y === 0
            ? oldHeight
            : Math.max(minHeight, oldHeight + handle.y * localDy),
        widthFactor = unconstrainedWidth / oldWidth,
        heightFactor = unconstrainedHeight / oldHeight,
        factor =
          handle.x === 0
            ? heightFactor
            : handle.y === 0
              ? widthFactor
              : Math.abs(widthFactor - 1) >= Math.abs(heightFactor - 1)
                ? widthFactor
                : heightFactor;
      let newWidth = allowFreeAspect ? unconstrainedWidth : oldWidth * factor;
      let newHeight = allowFreeAspect ? unconstrainedHeight : oldHeight * factor;
      const centerLocalX = handle.x === 0 ? 0 : (handle.x * (newWidth - oldWidth)) / 2;
      const centerLocalY = handle.y === 0 ? 0 : (handle.y * (newHeight - oldHeight)) / 2;
      let nextPosition = {
        x: g.position.x + (fromCenter ? 0 : centerLocalX * cos - centerLocalY * sin),
        y: g.position.y + (fromCenter ? 0 : centerLocalX * sin + centerLocalY * cos),
      };

      if (snappingEnabled) {
        const snapped = snapResize({
          handleX: handle.x,
          handleY: handle.y,
          position: nextPosition,
          width: newWidth,
          height: newHeight,
          minWidth,
          minHeight,
          rotation: g.rotation,
          freeAspect: allowFreeAspect,
          fromCenter,
          aspectWidth: oldWidth,
          aspectHeight: oldHeight,
          guides: collectSnapGuides(g.itemId),
          thresholdX: (10 * g.sequenceSize.width) / rect.width,
          thresholdY: (10 * g.sequenceSize.height) / rect.height,
          pointer: { x, y },
        });
        nextPosition = snapped.position;
        newWidth = snapped.width;
        newHeight = snapped.height;
        snapLines = snapped.lines;
      }

      if (textBoxMode) {
        resizedBox = {
          width: Math.max(8, newWidth / (Math.abs(g.scale.x) || 1)),
          height: Math.max(8, newHeight / (Math.abs(g.scale.y) || 1)),
        };
        transform = {
          ...g.transform,
          position: nextPosition,
          scale: { ...g.scale },
        };
      } else {
        transform = {
          ...g.transform,
          position: nextPosition,
          scale: {
            x: (newWidth / g.size.width) * scaleSignX,
            y: (newHeight / g.size.height) * scaleSignY,
          },
        };
      }
    }
    setActiveSnap(
      snapLines && (snapLines.vertical !== null || snapLines.horizontal !== null)
        ? snapLines
        : null,
    );
    const textBoxResize =
      resizedBox && currentItem?.kind === "text" && currentItem.text
        ? {
            ...currentItem.text,
            sizing: "fixed" as const,
            boxWidth: resizedBox.width,
            boxHeight: resizedBox.height,
          }
        : null;
    let keyframes = currentItem?.keyframes;
    if (currentTrack?.keyframesEnabled && currentItem) {
      const localTime = Math.max(
        0,
        timeToSeconds(state.session.playhead) - timeToSeconds(currentItem.range.start),
      );
      const values: Array<[string, number]> = [
        ["transform.position.x", transform.position.x],
        ["transform.position.y", transform.position.y],
      ];
      if (g.handle && !textBoxResize) {
        values.push(
          ["transform.scale.x", transform.scale.x],
          ["transform.scale.y", transform.scale.y],
        );
      }
      keyframes = { ...currentItem.keyframes };
      for (const [path, value] of values) {
        const frames = [...(keyframes[path] ?? [])];
        const existing = frames.findIndex(
          (frame) => Math.abs(timeToSeconds(frame.time) - localTime) < 0.0005,
        );
        if (existing >= 0) frames[existing] = { ...frames[existing]!, value };
        else
          frames.push({
            time: secondsToTime(localTime),
            value,
            easing: "linear",
          });
        frames.sort(
          (first, second) => timeToSeconds(first.time) - timeToSeconds(second.time),
        );
        keyframes[path] = frames;
      }
    }
    patchItem(
      g.sequenceId,
      g.trackId,
      g.itemId,
      {
        transform,
        ...(textBoxResize ? { text: textBoxResize } : {}),
        ...(currentTrack?.keyframesEnabled ? { keyframes } : {}),
      },
      { mergeKey: g.historyKey },
    );
  };
  return (
    <Tabs
      value={playerTab}
      onValueChange={(value) =>
        setPlayerTab(value === "preview" ? "preview" : "timeline")
      }
      className="h-full w-full"
    >
      <TabsList className="shrink-0">
        <TabsTrigger value="timeline">Timeline</TabsTrigger>
        <TabsTrigger value="preview">Preview</TabsTrigger>
      </TabsList>
      <TabsContent
        value="timeline"
        keepMounted
        className="min-h-0 rounded-sm rounded-tl-none"
      >
        <div className="flex h-full w-full flex-col gap-0.5">
          <ContextMenu>
            <ContextMenuTrigger
              render={
                <AppPane
                  ref={stage}
                  data-canvas-stage
                  className="relative min-h-0 flex-1 overflow-hidden overscroll-none rounded-sm rounded-tl-none bg-card p-0"
                >
            <canvas
              ref={canvas}
              width={canvasWidth}
              height={canvasHeight}
              className={`absolute touch-none ${
                session.activeTool === "pen" ||
                session.activeTool === "shape" ||
                session.activeTool === "text"
                  ? "cursor-crosshair"
                  : ""
              }`}
              style={{
                left: canvasOffset.left,
                top: canvasOffset.top,
                width: canvasDisplaySize.width,
                height: canvasDisplaySize.height,
              }}
              onMouseDown={(event) => mouseDown(event, null)}
              onPointerDown={(event) => {
                if (
                  beginTextPlacement(event) ||
                  beginShapePlacement(event) ||
                  beginDrawing(event)
                )
                  return;
                pointerDown(event, null);
              }}
            />
            {sequence && canvasBounds && stageSize.width > 0 ? (
              <CanvasRulers
                showRulers={session.showRulers}
                stageWidth={stageSize.width}
                stageHeight={stageSize.height}
                canvasBounds={canvasBounds}
                sequenceWidth={sequence.width}
                sequenceHeight={sequence.height}
                guides={session.canvasGuides}
                activeSnap={activeSnap}
                snappingEnabled={session.snapping}
                getSnapTargets={(excludeGuideId) =>
                  collectSnapGuides(null, excludeGuideId)
                }
                onActiveSnapChange={setActiveSnap}
                onGuidesChange={(next) =>
                  store.updateSession({ canvasGuides: next })
                }
              />
            ) : null}
            {placementDraft && sequence && canvasBounds && (
              <div
                className="pointer-events-none absolute z-20 border border-dashed border-primary bg-primary/10"
                style={(() => {
                  const origin = {
                    x: placementDraft.x0,
                    y: placementDraft.y0,
                  };
                  const end = {
                    x: placementDraft.x1,
                    y: placementDraft.y1,
                  };
                  const placement =
                    session.activeTool === "shape" && shapeToolPreset
                      ? shapePlacementFromDrag(shapeToolPreset, origin, end)
                      : session.activeTool === "text"
                        ? (() => {
                            const text = textPlacementFromDrag(origin, end);
                            if (text.sizing === "auto") {
                              return {
                                position: text.position,
                                width: 24,
                                height: 24,
                              };
                            }
                            return {
                              position: text.position,
                              width: text.width ?? 8,
                              height: text.height ?? 8,
                            };
                          })()
                        : {
                            position: {
                              x: (origin.x + end.x) / 2,
                              y: (origin.y + end.y) / 2,
                            },
                            width: Math.abs(end.x - origin.x),
                            height: Math.abs(end.y - origin.y),
                          };
                  return {
                    left:
                      canvasBounds.left +
                      ((placement.position.x - placement.width / 2) / sequence.width) *
                        canvasBounds.width,
                    top:
                      canvasBounds.top +
                      ((placement.position.y - placement.height / 2) /
                        sequence.height) *
                        canvasBounds.height,
                    width: (placement.width / sequence.width) * canvasBounds.width,
                    height:
                      (placement.height / sequence.height) * canvasBounds.height,
                    borderRadius:
                      shapeToolPreset === "circle" ? "9999px" : undefined,
                  };
                })()}
              />
            )}
            {focusedAtPlayhead &&
              focusedAtPlayhead.kind !== "transition" &&
              !isAudioOnly(focusedAtPlayhead) &&
              sequence &&
              canvasBounds &&
              session.activeTool !== "pen" &&
              session.activeTool !== "shape" &&
              session.activeTool !== "text" &&
              activeAt(focusedAtPlayhead, playhead) &&
              (() => {
                const { width, height } = itemSize(focusedAtPlayhead);
                const x = focusedAtPlayhead.transform.position.x || sequence.width / 2;
                const y = focusedAtPlayhead.transform.position.y || sequence.height / 2;
                return (
                  <div
                    className="absolute z-20 touch-none cursor-move border border-primary"
                    style={{
                      left:
                        canvasBounds.left + (x / sequence.width) * canvasBounds.width,
                      top:
                        canvasBounds.top + (y / sequence.height) * canvasBounds.height,
                      width:
                        ((width * Math.abs(focusedAtPlayhead.transform.scale.x)) /
                          sequence.width) *
                        canvasBounds.width,
                      height:
                        ((height * Math.abs(focusedAtPlayhead.transform.scale.y)) /
                          sequence.height) *
                        canvasBounds.height,
                      transform: `translate(-50%, -50%) rotate(${focusedAtPlayhead.transform.rotation}deg)`,
                    }}
                    onMouseDown={(event) => mouseDown(event, null)}
                    onPointerDown={(event) => pointerDown(event, null)}
                  >
                    {resizeHandles.map((handle) => (
                      <button
                        key={handle.id}
                        type="button"
                        aria-label={`Resize ${handle.id}`}
                        className="absolute z-30 size-3 -translate-x-1/2 -translate-y-1/2 border border-primary bg-white"
                        style={{
                          left: `${(handle.x + 1) * 50}%`,
                          top: `${(handle.y + 1) * 50}%`,
                          cursor: handle.cursor,
                        }}
                        onMouseDown={(event) => {
                          event.stopPropagation();
                          mouseDown(event, handle.id);
                        }}
                        onPointerDown={(event) => {
                          event.stopPropagation();
                          pointerDown(event, handle.id);
                        }}
                      />
                    ))}
                  </div>
                );
              })()}
                </AppPane>
              }
            />
            <ContextMenuContent className="w-56">
              <ContextMenuCheckboxItem
                checked={session.showRulers}
                onCheckedChange={(checked) => {
                  store.dispatch({
                    type: "project/settings",
                    patch: { showRulers: checked },
                  });
                  store.updateSession({ showRulers: checked });
                }}
              >
                Rulers
                <ContextMenuShortcut>
                  <ShortcutLabel id="view.toggleRulers" />
                </ContextMenuShortcut>
              </ContextMenuCheckboxItem>
              <ContextMenuSeparator />
              <ContextMenuItem
                onClick={() => {
                  const zoom = store.getState().session.canvasZoom;
                  store.updateSession({
                    canvasFit: false,
                    canvasZoom: Math.min(16, Math.max(0.05, zoom * 1.25)),
                  });
                }}
              >
                Canvas Zoom In
                <ContextMenuShortcut>
                  <ShortcutLabel id="view.canvasZoomIn" />
                </ContextMenuShortcut>
              </ContextMenuItem>
              <ContextMenuItem
                onClick={() => {
                  const zoom = store.getState().session.canvasZoom;
                  store.updateSession({
                    canvasFit: false,
                    canvasZoom: Math.min(16, Math.max(0.05, zoom / 1.25)),
                  });
                }}
              >
                Canvas Zoom Out
                <ContextMenuShortcut>
                  <ShortcutLabel id="view.canvasZoomOut" />
                </ContextMenuShortcut>
              </ContextMenuItem>
              <ContextMenuItem
                onClick={() =>
                  store.updateSession({
                    canvasFit: false,
                    canvasZoom: 1,
                    canvasPan: { x: 0, y: 0 },
                  })
                }
              >
                Canvas Zoom to 100%
                <ContextMenuShortcut>
                  <ShortcutLabel id="view.canvasZoom100" />
                </ContextMenuShortcut>
              </ContextMenuItem>
              <ContextMenuItem
                onClick={() =>
                  store.updateSession({
                    canvasFit: true,
                    canvasPan: { x: 0, y: 0 },
                  })
                }
              >
                Fit Canvas to View
                <ContextMenuShortcut>
                  <ShortcutLabel id="view.canvasFit" />
                </ContextMenuShortcut>
              </ContextMenuItem>
            </ContextMenuContent>
          </ContextMenu>
          <AppPane className="z-20 flex h-11 w-full flex-row items-center justify-between gap-3 px-3 py-1">
            <p className="w-full font-mono text-[11px] text-primary">
              {format(playhead, sequenceFrameRate)}
            </p>
            <div className="flex w-full flex-1 items-center justify-center gap-1">
              <Button
                size="icon-sm"
                variant="ghost"
                aria-label="Place marker"
                disabled={!sequence}
                onClick={() => {
                  if (!sequence) return;
                  const markerNumber = sequence.markers.length + 1;
                  store.dispatch({
                    type: "marker/add",
                    sequenceId: sequence.id,
                    marker: {
                      id: createId("MarkerId"),
                      time: session.playhead,
                      name: `Marker ${markerNumber}`,
                      color: "#eab308",
                    },
                  });
                }}
              >
                <FlagIcon />
              </Button>
              <Button
                size="icon-sm"
                variant="ghost"
                onClick={() => store.updateSession({ playhead: secondsToTime(0) })}
              >
                <SkipBackIcon />
              </Button>
              <Button size="icon-sm" variant="secondary" onClick={togglePlayback}>
                {session.playing ? <PauseIcon /> : <PlayIcon />}
              </Button>
              <Button
                size="icon-sm"
                variant="ghost"
                onClick={() =>
                  store.updateSession({ playhead: secondsToTime(duration) })
                }
              >
                <SkipForwardIcon />
              </Button>
              <Button
                size="icon-sm"
                variant={session.loopPlayback ? "secondary" : "ghost"}
                aria-label="Toggle playback looping"
                aria-pressed={session.loopPlayback}
                onClick={() =>
                  store.updateSession({ loopPlayback: !session.loopPlayback })
                }
              >
                <RepeatIcon />
              </Button>
            </div>
            <div className="flex w-full items-center justify-end gap-2">
              <span className="font-mono text-[10px] text-muted-foreground">
                {format(duration, sequenceFrameRate)} ·{" "}
                {sequenceFrameRate.toFixed(3).replace(/\.0+$/, "")} fps
              </span>
              <Select
                value={String(session.playbackResolution)}
                onValueChange={(value) => {
                  if (value) store.updateSession({ playbackResolution: Number(value) });
                }}
              >
                <SelectTrigger size="sm" className="w-[70px]">
                  <SelectValue>
                    {(value) =>
                      playbackResolutionOptions.find((option) => option.v === value)
                        ?.t ?? String(value)
                    }
                  </SelectValue>
                </SelectTrigger>
                <SelectContent align="end">
                  {playbackResolutionOptions.map((option) => (
                    <SelectItem key={option.v} value={option.v}>
                      {option.t}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </AppPane>
        </div>
      </TabsContent>
      <TabsContent
        value="preview"
        className="min-h-0 overflow-hidden rounded-sm bg-black"
      >
        <div className="flex h-full w-full items-center justify-center overflow-hidden bg-black">
          {previewAsset ? (
            previewAsset.file.type.startsWith("video/") ? (
              <video
                key={previewAssetId}
                src={previewAsset.url}
                controls
                autoPlay
                width={previewAsset.width}
                height={previewAsset.height}
                className="max-h-full max-w-full object-contain"
                style={{
                  aspectRatio: `${previewAsset.width} / ${previewAsset.height}`,
                }}
              />
            ) : previewAsset.file.type.startsWith("audio/") ? (
              <audio key={previewAssetId} src={previewAsset.url} controls autoPlay />
            ) : (
              // Blob URLs are local runtime media and cannot use next/image.
              // eslint-disable-next-line @next/next/no-img-element
              <img
                key={previewAssetId}
                src={previewAsset.url}
                alt={previewAsset.file.name}
                width={previewAsset.width}
                height={previewAsset.height}
                className="max-h-full max-w-full object-contain"
                style={{
                  aspectRatio: `${previewAsset.width} / ${previewAsset.height}`,
                }}
              />
            )
          ) : null}
        </div>
      </TabsContent>
    </Tabs>
  );
}
