"use client";

import React from "react";
import { useEditorSelector, useEditorStore } from "@workspace/editor-core/react";
import {
  applyMatrix,
  bendSegment,
  childNodes,
  createVectorNodeId,
  findNode,
  hitNode,
  hitPathHandle,
  hitPathSegment,
  insertNodes,
  insertOnSegment,
  invertMatrix,
  localPointOf,
  mirrorHandle,
  nodeLocalBounds,
  renderVectorScene,
  selectionRoots,
  solidPaint,
  vectorTransform,
  withNode,
  worldBounds,
  worldMatrix,
  requireActionHost,
  setActionBridge,
  timeline,
  vector as vectorActions,
  edit,
  type Action,
  type CanvasAlignMode,
  type PenPoint,
  type VectorNode,
  type VectorScene,
} from "@workspace/editor-core";
import {
  CanvasGroupBox,
  CanvasMarqueeOverlay,
  CanvasOrientedBox,
  CanvasRulers,
  scaleAboutFixed,
  ShortcutLabel,
  snappedMoveDelta,
  useCanvasViewport,
  alignColumnPositions,
  alignRowPositions,
  distributeSpacing,
  collectFrameGuides,
  guidesFromCanvasGuides,
  guidesFromItemBounds,
  mergeGuideSets,
  snapResize,
  type ActiveSnapLines,
  type AxisBox,
  type CanvasLayoutItem,
} from "@workspace/canvas";
import type { VectorToolName } from "@workspace/editor-core";
import {
  ContextMenu,
  ContextMenuCheckboxItem,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuShortcut,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuTrigger,
} from "@workspace/ui/components/context-menu";

type View = { x: number; y: number; scale: number };

const ASSET_MIME = "application/x-skx-asset";

const readAssetDragId = (data: DataTransfer) => {
  const id = data.getData(ASSET_MIME);
  return id || null;
};

const shapeStroke = {
  paint: solidPaint("#111111"),
  width: 2,
  cap: "round" as const,
  join: "round" as const,
};

const screenToArtboard = (view: View, rect: DOMRect, clientX: number, clientY: number) => ({
  x: (clientX - rect.left - view.x) / view.scale,
  y: (clientY - rect.top - view.y) / view.scale,
});

const localCorners = (bounds: { x: number; y: number; width: number; height: number }) => [
  { x: bounds.x, y: bounds.y },
  { x: bounds.x + bounds.width, y: bounds.y },
  { x: bounds.x + bounds.width, y: bounds.y + bounds.height },
  { x: bounds.x, y: bounds.y + bounds.height },
];

const parentPoint = (scene: VectorScene, node: VectorNode, x: number, y: number) => {
  if (!node.parentId) return { x, y };
  return applyMatrix(invertMatrix(worldMatrix(scene, node.parentId)), x, y);
};

const scaledNode = (
  scene: VectorScene,
  node: VectorNode,
  cornerIndex: number,
  pointer: { x: number; y: number },
): VectorNode => {
  const bounds = nodeLocalBounds(scene, node);
  const corners = localCorners(bounds);
  const dragged = corners[cornerIndex];
  const opposite = corners[(cornerIndex + 2) % 4];
  if (!dragged || !opposite) return node;
  const spanX = dragged.x - opposite.x;
  const spanY = dragged.y - opposite.y;
  if (Math.abs(spanX) < 0.001 || Math.abs(spanY) < 0.001) return node;
  const fixedWorld = applyMatrix(worldMatrix(scene, node.id), opposite.x, opposite.y);
  const fixed = parentPoint(scene, node, fixedWorld.x, fixedWorld.y);
  const next = parentPoint(scene, node, pointer.x, pointer.y);
  const rad = (node.transform.rotation * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const vx = next.x - fixed.x;
  const vy = next.y - fixed.y;
  const scaleX = (vx * cos + vy * sin) / spanX;
  const scaleY = (vx * -sin + vy * cos) / spanY;
  if (!Number.isFinite(scaleX) || !Number.isFinite(scaleY) || Math.abs(scaleX) < 0.01 || Math.abs(scaleY) < 0.01) {
    return node;
  }
  const ox = scaleX * opposite.x;
  const oy = scaleY * opposite.y;
  return {
    ...node,
    transform: {
      ...node.transform,
      scale: { x: scaleX, y: scaleY },
      position: {
        x: fixed.x - (ox * cos - oy * sin),
        y: fixed.y - (ox * sin + oy * cos),
      },
    },
  };
};

const rotatedNode = (
  scene: VectorScene,
  node: VectorNode,
  pointer: { x: number; y: number },
  center: { x: number; y: number },
): VectorNode => {
  const bounds = nodeLocalBounds(scene, node);
  const parentPointer = parentPoint(scene, node, pointer.x, pointer.y);
  const parentCenter = parentPoint(scene, node, center.x, center.y);
  const angle = Math.atan2(parentPointer.y - parentCenter.y, parentPointer.x - parentCenter.x);
  const rotation = (angle * 180) / Math.PI + 90;
  const rad = (rotation * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const ox = node.transform.scale.x * (bounds.x + bounds.width / 2);
  const oy = node.transform.scale.y * (bounds.y + bounds.height / 2);
  return {
    ...node,
    transform: {
      ...node.transform,
      rotation,
      position: {
        x: parentCenter.x - (ox * cos - oy * sin),
        y: parentCenter.y - (ox * sin + oy * cos),
      },
    },
  };
};

const boundsIntersect = (
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number },
) => a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;

const marqueeHits = (scene: VectorScene, rect: { x: number; y: number; width: number; height: number }) =>
  scene.nodes
    .filter((node) => {
      if (!node.visible || node.locked) return false;
      if (!boundsIntersect(worldBounds(scene, node), rect)) return false;
      if (!node.parentId) return true;
      const parent = findNode(scene, node.parentId);
      return !parent || !parent.visible || !boundsIntersect(worldBounds(scene, parent), rect);
    })
    .map((node) => node.id);

export const VectorCanvas = ({
  scene,
  tool,
  selection,
  images,
  onTool,
  onSelection,
  onScene,
  onDropAsset,
  registerPointDelete,
  registerDraftCancel,
  rulers,
}: {
  scene: VectorScene;
  tool: VectorToolName;
  selection: string[];
  images: (assetId: string) => CanvasImageSource | null;
  onTool: (tool: VectorToolName) => void;
  onSelection: (ids: string[]) => void;
  onScene: (scene: VectorScene, label: string, mergeKey?: string) => void;
  onDropAsset: (assetId: string, point: { x: number; y: number }) => void;
  registerPointDelete: (fn: (() => boolean) | null) => void;
  registerDraftCancel: (fn: (() => boolean) | null) => void;
  rulers: Action;
}) => {
  const store = useEditorStore();
  const snapping = useEditorSelector((state) => state.session.snapping);
  const showRulers = useEditorSelector((state) => state.session.showRulers);
  const canvasGuides = useEditorSelector((state) => state.session.canvasGuides);
  const canvasFit = useEditorSelector((state) => state.session.canvasFit);
  const canvasZoom = useEditorSelector((state) => state.session.canvasZoom);
  const canvasPan = useEditorSelector((state) => state.session.canvasPan);
  const hostRef = React.useRef<HTMLDivElement>(null);
  const canvasRef = React.useRef<HTMLCanvasElement>(null);
  const updateSession = React.useCallback(
    (patch: { canvasFit?: boolean; canvasZoom?: number; canvasPan?: { x: number; y: number } }) => {
      store.updateSession(patch);
    },
    [store],
  );
  const getSession = React.useCallback(() => store.getState().session, [store]);
  const viewport = useCanvasViewport({
    stageRef: hostRef,
    artboardWidth: scene.width,
    artboardHeight: scene.height,
    showRulers,
    canvasFit,
    canvasZoom,
    canvasPan,
    updateSession,
    getSession,
  });
  const view = React.useMemo<View>(
    () => ({
      x: viewport.canvasOffset.left,
      y: viewport.canvasOffset.top,
      scale: viewport.scale,
    }),
    [viewport.canvasOffset.left, viewport.canvasOffset.top, viewport.scale],
  );
  const stageSize = viewport.stageSize;
  const [activeSnap, setActiveSnap] = React.useState<ActiveSnapLines | null>(null);
  const [draft, setDraft] = React.useState<PenPoint[] | null>(null);
  const draftRef = React.useRef(draft);
  const [marquee, setMarquee] = React.useState<{ x: number; y: number; width: number; height: number } | null>(null);
  const [space, setSpace] = React.useState(false);
  const viewRef = React.useRef(view);
  const sceneRef = React.useRef(scene);
  const selectionRef = React.useRef(selection);
  const activePointRef = React.useRef<number | null>(null);
  const toolRef = React.useRef(tool);
  const onSceneRef = React.useRef(onScene);
  const alignCanvasRef = React.useRef<(mode: CanvasAlignMode) => void>(() => {});
  React.useEffect(() => {
    viewRef.current = view;
    sceneRef.current = scene;
    selectionRef.current = selection;
    draftRef.current = draft;
    toolRef.current = tool;
    onSceneRef.current = onScene;
  });

  const paint = React.useCallback(() => {
    const canvas = canvasRef.current;
    const host = hostRef.current;
    if (!canvas || !host) return;
    const dpr = window.devicePixelRatio || 1;
    const width = host.clientWidth;
    const height = host.clientHeight;
    canvas.width = Math.max(1, Math.floor(width * dpr));
    canvas.height = Math.max(1, Math.floor(height * dpr));
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.save();
    ctx.translate(view.x, view.y);
    ctx.scale(view.scale, view.scale);
    renderVectorScene(ctx, scene, images);
    if (draft?.length) {
      ctx.beginPath();
      draft.forEach((point, index) => {
        const previous = draft[index - 1];
        if (index === 0) ctx.moveTo(point.x, point.y);
        else if (previous && (previous.handleOut || point.handleIn)) {
          ctx.bezierCurveTo(
            previous.x + (previous.handleOut?.x ?? 0),
            previous.y + (previous.handleOut?.y ?? 0),
            point.x + (point.handleIn?.x ?? 0),
            point.y + (point.handleIn?.y ?? 0),
            point.x,
            point.y,
          );
        } else ctx.lineTo(point.x, point.y);
      });
      ctx.strokeStyle = "#111111";
      ctx.lineWidth = 2;
      ctx.stroke();
      for (const point of draft) {
        ctx.fillStyle = "#ffffff";
        ctx.strokeStyle = "#111111";
        ctx.strokeRect(point.x - 3, point.y - 3, 6, 6);
        ctx.fillRect(point.x - 3, point.y - 3, 6, 6);
      }
    }
    ctx.restore();
    const selected = selection
      .map((id) => findNode(scene, id))
      .filter((node): node is VectorNode => Boolean(node));
    if ((tool === "node" || tool === "pen") && selected.length === 1 && selected[0]?.type === "path") {
      const node = selected[0];
      ctx.save();
      ctx.translate(view.x, view.y);
      ctx.scale(view.scale, view.scale);
      const matrix = worldMatrix(scene, node.id);
      for (const point of node.points) {
        const anchor = applyMatrix(matrix, point.x, point.y);
        ctx.fillStyle = "#ffffff";
        ctx.strokeStyle = "#111111";
        ctx.lineWidth = 1 / view.scale;
        ctx.strokeRect(anchor.x - 3 / view.scale, anchor.y - 3 / view.scale, 6 / view.scale, 6 / view.scale);
        for (const handle of [point.handleIn, point.handleOut]) {
          if (!handle) continue;
          const tip = applyMatrix(matrix, point.x + handle.x, point.y + handle.y);
          ctx.beginPath();
          ctx.moveTo(anchor.x, anchor.y);
          ctx.lineTo(tip.x, tip.y);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(tip.x, tip.y, 3 / view.scale, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
      }
      ctx.restore();
    }
  }, [draft, images, scene, selection, tool, view]);

  React.useEffect(() => {
    paint();
  }, [paint, stageSize.width, stageSize.height]);

  const finishPen = React.useCallback((closed: boolean) => {
    const current = draftRef.current;
    setDraft(null);
    if (!current || current.length < 2) return;
    const node: VectorNode = {
      id: createVectorNodeId(),
      type: "path",
      name: "Path",
      parentId: null,
      order: 0,
      visible: true,
      locked: false,
      opacity: 1,
      transform: vectorTransform(),
      fill: closed ? solidPaint("#d9d9d9") : null,
      stroke: shapeStroke,
      points: current,
      closed,
    };
    onScene(insertNodes(sceneRef.current, [node]), closed ? "Close path" : "Draw path");
    onSelection([node.id]);
  }, [onScene, onSelection]);

  React.useEffect(() => {
    registerPointDelete(() => {
      if (toolRef.current !== "node") return false;
      const id = selectionRef.current[0];
      const node = id ? findNode(sceneRef.current, id) : null;
      if (!node || node.locked || node.type !== "path" || node.points.length <= 1) return false;
      const index = activePointRef.current ?? node.points.length - 1;
      const points = node.points.filter((_, pointIndex) => pointIndex !== index);
      if (points.length === node.points.length) return false;
      activePointRef.current = null;
      onSceneRef.current(withNode(sceneRef.current, node.id, { points }), "Delete point");
      return true;
    });
    registerDraftCancel(() => {
      if (!draftRef.current) return false;
      setDraft(null);
      return true;
    });
    setActionBridge({
      alignCanvas: (mode) => alignCanvasRef.current(mode),
    });
    return () => {
      registerPointDelete(null);
      registerDraftCancel(null);
      setActionBridge({ alignCanvas: null });
    };
  }, [registerDraftCancel, registerPointDelete]);

  React.useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) {
        return;
      }
      if (event.key === " " && !event.repeat) {
        event.preventDefault();
        setSpace(true);
      }
      if (event.key === "Enter" && draft) {
        event.preventDefault();
        finishPen(draft.length >= 3);
      }
    };
    const up = (event: KeyboardEvent) => {
      if (event.key === " ") setSpace(false);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", up);
    };
  }, [draft, finishPen]);

  const onPointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const point = screenToArtboard(viewRef.current, rect, event.clientX, event.clientY);
    if (event.button === 1 || space) {
      const origin = store.getState().session.canvasPan;
      const move = (moveEvent: PointerEvent) => {
        store.updateSession({
          canvasFit: false,
          canvasPan: {
            x: origin.x + moveEvent.clientX - event.clientX,
            y: origin.y + moveEvent.clientY - event.clientY,
          },
        });
      };
      const end = () => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", end);
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", end);
      return;
    }
    if (tool === "pen") {
      if (event.detail === 2) {
        finishPen(false);
        return;
      }
      const radius = 10 / viewRef.current.scale;
      if (draft && draft.length >= 2 && draft[0] && Math.hypot(draft[0].x - point.x, draft[0].y - point.y) <= radius) {
        finishPen(true);
        return;
      }
      const anchor: PenPoint = { x: point.x, y: point.y, pressure: 0.5, corner: event.altKey };
      let points = draft ? [...draft, anchor] : [anchor];
      setDraft(points);
      const move = (moveEvent: PointerEvent) => {
        const next = screenToArtboard(viewRef.current, rect, moveEvent.clientX, moveEvent.clientY);
        const handleOut = { x: next.x - point.x, y: next.y - point.y };
        points = points.map((candidate, index) => {
          if (index !== points.length - 1) return candidate;
          if (event.altKey || moveEvent.altKey) return { ...candidate, handleOut, corner: true };
          return { ...candidate, handleOut, handleIn: mirrorHandle(handleOut), corner: false };
        });
        setDraft(points);
      };
      const end = () => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", end);
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", end);
      return;
    }
    if (tool === "text") {
      const node: VectorNode = {
        id: createVectorNodeId(),
        type: "text",
        name: "Text",
        parentId: null,
        order: 0,
        visible: true,
        locked: false,
        opacity: 1,
        transform: vectorTransform(point.x, point.y),
        fill: null,
        stroke: null,
        width: 240,
        height: 64,
        text: {
          content: "Text",
          sizing: "auto",
          style: {
            fontFamily: "Inter",
            fontSize: 48,
            fontWeight: 400,
            color: solidPaint("#111111"),
            align: "left",
          },
        },
      };
      onScene(insertNodes(scene, [node]), "Add text");
      onSelection([node.id]);
      onTool("select");
      return;
    }
    if (tool === "rectangle" || tool === "ellipse" || tool === "line" || tool === "polygon") {
      const id = createVectorNodeId();
      const base = {
        id,
        name: tool[0]!.toUpperCase() + tool.slice(1),
        parentId: null,
        order: 0,
        visible: true,
        locked: false,
        opacity: 1,
        fill: solidPaint("#e7e5e4"),
        stroke: shapeStroke,
      };
      const build = (current: { x: number; y: number }): VectorNode => {
        if (tool === "line") {
          return {
            ...base,
            type: "line",
            fill: null,
            transform: vectorTransform(point.x, point.y),
            x2: current.x - point.x,
            y2: current.y - point.y,
          };
        }
        const x = Math.min(point.x, current.x);
        const y = Math.min(point.y, current.y);
        const width = Math.max(1, Math.abs(current.x - point.x));
        const height = Math.max(1, Math.abs(current.y - point.y));
        if (tool === "ellipse") {
          return { ...base, type: "ellipse", transform: vectorTransform(x, y), width, height };
        }
        if (tool === "polygon") {
          return { ...base, type: "polygon", transform: vectorTransform(x, y), width, height, sides: 5 };
        }
        return {
          ...base,
          type: "rectangle",
          transform: vectorTransform(x, y),
          width,
          height,
          cornerRadius: 0,
        };
      };
      onScene(insertNodes(scene, [build(point)]), "Draw shape", `vector-shape:${id}`);
      onSelection([id]);
      const move = (moveEvent: PointerEvent) => {
        const current = screenToArtboard(viewRef.current, rect, moveEvent.clientX, moveEvent.clientY);
        const existing = findNode(sceneRef.current, id);
        const nextScene = existing
          ? { ...sceneRef.current, nodes: sceneRef.current.nodes.map((node) => (node.id === id ? build(current) : node)) }
          : insertNodes(sceneRef.current, [build(current)]);
        onScene(nextScene, "Draw shape", `vector-shape:${id}`);
      };
      const end = () => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", end);
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", end);
      return;
    }
    const currentScene = sceneRef.current;
    if (tool === "select" && selectionRef.current.length === 1) {
      const selectedNode = findNode(currentScene, selectionRef.current[0] ?? "");
      if (selectedNode && !selectedNode.locked) {
        const bounds = nodeLocalBounds(currentScene, selectedNode);
        const matrix = worldMatrix(currentScene, selectedNode.id);
        const sx = event.clientX - rect.left;
        const sy = event.clientY - rect.top;
        const screens = localCorners(bounds).map((corner) => {
          const world = applyMatrix(matrix, corner.x, corner.y);
          return { x: world.x * viewRef.current.scale + viewRef.current.x, y: world.y * viewRef.current.scale + viewRef.current.y };
        });
        const cornerIndex = screens.findIndex((handle) => Math.hypot(handle.x - sx, handle.y - sy) <= 8);
        const top = applyMatrix(matrix, bounds.x + bounds.width / 2, bounds.y - 18 / viewRef.current.scale);
        const rotateHit = Math.hypot(
          top.x * viewRef.current.scale + viewRef.current.x - sx,
          top.y * viewRef.current.scale + viewRef.current.y - sy,
        ) <= 8;
        if (cornerIndex >= 0 || rotateHit) {
          const center = applyMatrix(matrix, bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
          const move = (moveEvent: PointerEvent) => {
            const current = screenToArtboard(viewRef.current, rect, moveEvent.clientX, moveEvent.clientY);
            const latest = findNode(sceneRef.current, selectedNode.id);
            if (!latest) return;
            let next = rotateHit
              ? rotatedNode(sceneRef.current, latest, current, center)
              : scaledNode(sceneRef.current, latest, cornerIndex, current);
            const handle = [
              { x: -1 as const, y: -1 as const },
              { x: 1 as const, y: -1 as const },
              { x: 1 as const, y: 1 as const },
              { x: -1 as const, y: 1 as const },
            ][cornerIndex];
            if (!rotateHit && snapping && handle) {
              const painted = {
                ...sceneRef.current,
                nodes: sceneRef.current.nodes.map((node) => (node.id === next.id ? next : node)),
              };
              const box = worldBounds(painted, next);
              const snapped = snapResize({
                handleX: handle.x,
                handleY: handle.y,
                position: { x: box.x + box.width / 2, y: box.y + box.height / 2 },
                width: Math.max(1, box.width),
                height: Math.max(1, box.height),
                minWidth: 1,
                minHeight: 1,
                rotation: latest.transform.rotation,
                freeAspect: moveEvent.shiftKey,
                fromCenter: moveEvent.altKey,
                aspectWidth: Math.max(1, box.width),
                aspectHeight: Math.max(1, box.height),
                guides: snapGuides(new Set([latest.id])),
                thresholdX: 8 / viewRef.current.scale,
                thresholdY: 8 / viewRef.current.scale,
                pointer: current,
              });
              const sx = box.width > 0.001 ? snapped.width / box.width : 1;
              const sy = box.height > 0.001 ? snapped.height / box.height : 1;
              next = {
                ...next,
                transform: {
                  ...next.transform,
                  scale: { x: next.transform.scale.x * sx, y: next.transform.scale.y * sy },
                  position: {
                    x: next.transform.position.x + snapped.position.x - (box.x + box.width / 2),
                    y: next.transform.position.y + snapped.position.y - (box.y + box.height / 2),
                  },
                },
              };
              setActiveSnap(snapped.lines);
            }
            onScene(
              { ...sceneRef.current, nodes: sceneRef.current.nodes.map((node) => (node.id === latest.id ? next : node)) },
              rotateHit ? "Rotate" : "Scale",
              `vector-xform:${latest.id}`,
            );
          };
          const end = () => {
            setActiveSnap(null);
            window.removeEventListener("pointermove", move);
            window.removeEventListener("pointerup", end);
          };
          window.addEventListener("pointermove", move);
          window.addEventListener("pointerup", end);
          return;
        }
      }
    }
    const hit = hitNode(currentScene, point.x, point.y);
    if (tool === "node" && selectionRef.current.length === 1) {
      const node = findNode(currentScene, selectionRef.current[0] ?? "");
      if (node?.type === "path") {
        const local = localPointOf(currentScene, node, point.x, point.y);
        const radius = 8 / viewRef.current.scale;
        const handle = hitPathHandle(node.points, local.x, local.y, radius);
        if (handle) {
          activePointRef.current = handle.index;
          let last = point;
          const move = (moveEvent: PointerEvent) => {
            const current = screenToArtboard(viewRef.current, rect, moveEvent.clientX, moveEvent.clientY);
            const before = localPointOf(sceneRef.current, node, last.x, last.y);
            const after = localPointOf(sceneRef.current, node, current.x, current.y);
            const dx = after.x - before.x;
            const dy = after.y - before.y;
            last = current;
            const latest = findNode(sceneRef.current, node.id);
            if (!latest || latest.type !== "path") return;
            const points = latest.points.map((candidate, index) => {
              if (index !== handle.index) return candidate;
              if (handle.handle === "anchor") {
                return { ...candidate, x: candidate.x + dx, y: candidate.y + dy };
              }
              const key = handle.handle === "in" ? "handleIn" : "handleOut";
              const other = handle.handle === "in" ? "handleOut" : "handleIn";
              const value = candidate[key] ?? { x: 0, y: 0 };
              const moved = { x: value.x + dx, y: value.y + dy };
              if (moveEvent.altKey || candidate.corner) {
                return { ...candidate, [key]: moved, corner: true };
              }
              return { ...candidate, [key]: moved, [other]: mirrorHandle(moved), corner: false };
            });
            onScene(withNode(sceneRef.current, node.id, { points }), "Move point", `vector-point:${node.id}`);
          };
          const end = () => {
            window.removeEventListener("pointermove", move);
            window.removeEventListener("pointerup", end);
          };
          window.addEventListener("pointermove", move);
          window.addEventListener("pointerup", end);
          return;
        }
        const segment = hitPathSegment(node.points, node.closed, local.x, local.y, radius);
        if (segment >= 0) {
          if (event.detail === 2) {
            onScene(
              withNode(currentScene, node.id, {
                points: insertOnSegment(node.points, segment, 0.5, node.closed),
              }),
              "Insert point",
            );
            return;
          }
          let last = point;
          const move = (moveEvent: PointerEvent) => {
            const current = screenToArtboard(viewRef.current, rect, moveEvent.clientX, moveEvent.clientY);
            const before = localPointOf(sceneRef.current, node, last.x, last.y);
            const after = localPointOf(sceneRef.current, node, current.x, current.y);
            last = current;
            const latest = findNode(sceneRef.current, node.id);
            if (!latest || latest.type !== "path") return;
            onScene(
              withNode(sceneRef.current, node.id, {
                points: bendSegment(latest.points, segment, after.x - before.x, after.y - before.y, latest.closed),
              }),
              "Bend path",
              `vector-bend:${node.id}`,
            );
          };
          const end = () => {
            window.removeEventListener("pointermove", move);
            window.removeEventListener("pointerup", end);
          };
          window.addEventListener("pointermove", move);
          window.addEventListener("pointerup", end);
          return;
        }
      }
    }
    if (!hit) {
      if (tool !== "select") {
        onSelection([]);
        return;
      }
      const origin = point;
      const additive = event.shiftKey || event.metaKey || event.ctrlKey;
      const base = additive ? selectionRef.current : [];
      let moved = false;
      const move = (moveEvent: PointerEvent) => {
        const current = screenToArtboard(viewRef.current, rect, moveEvent.clientX, moveEvent.clientY);
        if (Math.hypot(current.x - origin.x, current.y - origin.y) < 3 / viewRef.current.scale) return;
        moved = true;
        const box = {
          x: Math.min(origin.x, current.x),
          y: Math.min(origin.y, current.y),
          width: Math.abs(current.x - origin.x),
          height: Math.abs(current.y - origin.y),
        };
        setMarquee(box);
        const hits = marqueeHits(sceneRef.current, box);
        onSelection(additive ? [...new Set([...base, ...hits])] : hits);
      };
      const end = () => {
        setMarquee(null);
        if (!moved) onSelection(additive ? selectionRef.current : []);
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", end);
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", end);
      return;
    }
    const additive = event.shiftKey || event.metaKey || event.ctrlKey;
    const nextSelection = additive
      ? selectionRef.current.includes(hit.id)
        ? selectionRef.current.filter((id) => id !== hit.id)
        : [...selectionRef.current, hit.id]
      : selectionRef.current.includes(hit.id)
        ? selectionRef.current
        : [hit.id];
    onSelection(nextSelection);
    beginMove(nextSelection, point, rect);
  };

  const snapGuides = (exclude: ReadonlySet<string>) => {
    const current = sceneRef.current;
    const sets = [
      collectFrameGuides(current.width, current.height),
      guidesFromCanvasGuides(canvasGuides),
    ];
    for (const node of current.nodes) {
      if (!node.visible || exclude.has(node.id)) continue;
      const bounds = worldBounds(current, node);
      sets.push(
        guidesFromItemBounds({
          left: bounds.x,
          right: bounds.x + bounds.width,
          top: bounds.y,
          bottom: bounds.y + bounds.height,
          centerX: bounds.x + bounds.width / 2,
          centerY: bounds.y + bounds.height / 2,
        }),
      );
    }
    return mergeGuideSets(...sets);
  };

  const beginMove = (ids: string[], origin: { x: number; y: number }, rect: DOMRect) => {
    const moving = selectionRoots(sceneRef.current, ids);
    const start = new Map(
      moving.map((id) => {
        const node = findNode(sceneRef.current, id);
        return [id, node ? { ...node.transform.position } : { x: 0, y: 0 }];
      }),
    );
    const boxes = moving
      .map((id) => findNode(sceneRef.current, id))
      .filter((node): node is VectorNode => Boolean(node))
      .map((node) => worldBounds(sceneRef.current, node));
    const union = boxes.reduce(
      (box, next) => ({
        left: Math.min(box.left, next.x),
        top: Math.min(box.top, next.y),
        right: Math.max(box.right, next.x + next.width),
        bottom: Math.max(box.bottom, next.y + next.height),
      }),
      { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity },
    );
    const unionSize = {
      width: Math.max(0, union.right - union.left),
      height: Math.max(0, union.bottom - union.top),
    };
    const unionCenter = {
      x: union.left + unionSize.width / 2,
      y: union.top + unionSize.height / 2,
    };
    const move = (moveEvent: PointerEvent) => {
      const current = screenToArtboard(viewRef.current, rect, moveEvent.clientX, moveEvent.clientY);
      let dx = current.x - origin.x;
      let dy = current.y - origin.y;
      if (snapping) {
        const moved = snappedMoveDelta({
          origin,
          current,
          center: unionCenter,
          size: unionSize,
          guides: snapGuides(new Set(moving)),
          thresholdX: 8 / viewRef.current.scale,
          thresholdY: 8 / viewRef.current.scale,
          snapping: true,
        });
        dx = moved.dx;
        dy = moved.dy;
        setActiveSnap(moved.lines);
      }
      onScene(
        {
          ...sceneRef.current,
          nodes: sceneRef.current.nodes.map((node) => {
            const startPosition = start.get(node.id);
            if (!startPosition) return node;
            return {
              ...node,
              transform: {
                ...node.transform,
                position: { x: startPosition.x + dx, y: startPosition.y + dy },
              },
            };
          }),
        },
        "Move",
        `vector-move:${moving.join(",")}`,
      );
    };
    const end = () => {
      setActiveSnap(null);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
  };

  const artboard = {
    left: view.x,
    top: view.y,
    width: scene.width * view.scale,
    height: scene.height * view.scale,
  };
  const frame = { width: scene.width, height: scene.height };
  const selectedNodes = selection
    .map((id) => findNode(scene, id))
    .filter((node): node is VectorNode => Boolean(node && node.visible && !node.locked));
  const single = tool === "select" && selectedNodes.length === 1 ? selectedNodes[0] : null;
  const singleFrame = single
    ? (() => {
        const local = nodeLocalBounds(scene, single);
        const matrix = worldMatrix(scene, single.id);
        const center = applyMatrix(matrix, local.x + local.width / 2, local.y + local.height / 2);
        return {
          left: view.x + center.x * view.scale,
          top: view.y + center.y * view.scale,
          width: Math.max(1, local.width * Math.hypot(matrix.a, matrix.b) * view.scale),
          height: Math.max(1, local.height * Math.hypot(matrix.c, matrix.d) * view.scale),
          rotation: (Math.atan2(matrix.b, matrix.a) * 180) / Math.PI,
        };
      })()
    : null;
  const groupBox: AxisBox | null =
    tool === "select" && selectedNodes.length > 1
      ? selectedNodes.reduce<AxisBox | null>((box, node) => {
          const bounds = worldBounds(scene, node);
          const next = {
            left: bounds.x,
            top: bounds.y,
            right: bounds.x + bounds.width,
            bottom: bounds.y + bounds.height,
          };
          if (!box) return next;
          return {
            left: Math.min(box.left, next.left),
            top: Math.min(box.top, next.top),
            right: Math.max(box.right, next.right),
            bottom: Math.max(box.bottom, next.bottom),
          };
        }, null)
      : null;
  const layoutItems = (): CanvasLayoutItem[] =>
    selectionRoots(scene, selection)
      .map((id) => findNode(scene, id))
      .filter((node): node is VectorNode => Boolean(node))
      .map((node) => {
        const bounds = worldBounds(scene, node);
        return {
          id: node.id,
          trackId: "",
          position: { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 },
          scale: node.transform.scale,
          rotation: node.transform.rotation,
          size: { width: bounds.width, height: bounds.height },
          box: {
            left: bounds.x,
            top: bounds.y,
            right: bounds.x + bounds.width,
            bottom: bounds.y + bounds.height,
          },
        };
      });
  const applyCenters = (positions: Map<string, { x: number; y: number }>, items: CanvasLayoutItem[]) => {
    onScene(
      {
        ...scene,
        nodes: scene.nodes.map((node) => {
          const next = positions.get(node.id);
          const previous = items.find((item) => item.id === node.id);
          if (!next || !previous) return node;
          return {
            ...node,
            transform: {
              ...node.transform,
              position: {
                x: node.transform.position.x + next.x - previous.position.x,
                y: node.transform.position.y + next.y - previous.position.y,
              },
            },
          };
        }),
      },
      "Align",
    );
  };

  React.useEffect(() => {
    alignCanvasRef.current = (mode) => {
      const items = layoutItems();
      if (mode === "column") applyCenters(alignColumnPositions(items), items);
      else if (mode === "row") applyCenters(alignRowPositions(items), items);
      else applyCenters(distributeSpacing(items).positions, items);
    };
  });

  return (
    <ContextMenu>
      <ContextMenuTrigger
        render={
    <div
      ref={hostRef}
      className="relative min-h-0 min-w-0 flex-1 overflow-hidden bg-card"
      onDragOver={(event) => {
        if (
          event.dataTransfer.types.includes("application/x-skx-asset") ||
          event.dataTransfer.types.includes("Files")
        ) {
          event.preventDefault();
        }
      }}
      onDrop={(event) => {
        const assetId = readAssetDragId(event.dataTransfer);
        const canvas = canvasRef.current;
        if (!assetId || !canvas) return;
        event.preventDefault();
        const rect = canvas.getBoundingClientRect();
        onDropAsset(assetId, screenToArtboard(view, rect, event.clientX, event.clientY));
      }}
    >
      <div
        className="transparency-checkers pointer-events-none absolute border border-foreground/15"
        style={{ left: artboard.left, top: artboard.top, width: artboard.width, height: artboard.height }}
      />
      <canvas
        ref={canvasRef}
        className={`absolute inset-0 touch-none ${space ? "cursor-grab" : "cursor-crosshair"}`}
        onPointerDown={onPointerDown}
      />
      {stageSize.width > 0 ? (
        <CanvasRulers
          showRulers={showRulers}
          stageWidth={stageSize.width}
          stageHeight={stageSize.height}
          canvasBounds={artboard}
          sequenceWidth={frame.width}
          sequenceHeight={frame.height}
          guides={canvasGuides}
          activeSnap={activeSnap}
          snappingEnabled={snapping}
          getSnapTargets={(excludeGuideId) => {
            const guides = snapGuides(new Set(selection));
            if (!excludeGuideId) return guides;
            const kept = canvasGuides.filter((guide) => guide.id !== excludeGuideId);
            return mergeGuideSets(
              collectFrameGuides(scene.width, scene.height),
              guidesFromCanvasGuides(kept),
              guides,
            );
          }}
          onActiveSnapChange={setActiveSnap}
          onGuidesChange={(next) => store.updateSession({ canvasGuides: next })}
        />
      ) : null}
      {single && singleFrame ? (
        <CanvasOrientedBox
          centerX={(singleFrame.left - view.x) / view.scale}
          centerY={(singleFrame.top - view.y) / view.scale}
          width={singleFrame.width / view.scale}
          height={singleFrame.height / view.scale}
          rotation={singleFrame.rotation}
          canvasBounds={artboard}
          sequence={frame}
          showRotate
          handles={["nw", "ne", "se", "sw"]}
          onBoxMouseDown={() => undefined}
          onBoxPointerDown={(event) => {
            event.stopPropagation();
            const bounds = canvasRef.current?.getBoundingClientRect();
            if (!bounds) return;
            beginMove([single.id], screenToArtboard(view, bounds, event.clientX, event.clientY), bounds);
          }}
          onHandleMouseDown={() => undefined}
          onHandlePointerDown={(event, handle) => {
            const cornerIndex = handle === "nw" ? 0 : handle === "ne" ? 1 : handle === "se" ? 2 : 3;
            const bounds = canvasRef.current?.getBoundingClientRect();
            const node = findNode(scene, single.id);
            if (!bounds || !node) return;
            const move = (moveEvent: PointerEvent) => {
              const current = screenToArtboard(viewRef.current, bounds, moveEvent.clientX, moveEvent.clientY);
              const latest = findNode(sceneRef.current, node.id);
              if (!latest) return;
              let next = scaledNode(sceneRef.current, latest, cornerIndex, current);
              const spec = [
                { x: -1 as const, y: -1 as const },
                { x: 1 as const, y: -1 as const },
                { x: 1 as const, y: 1 as const },
                { x: -1 as const, y: 1 as const },
              ][cornerIndex];
              if (snapping && spec) {
                const painted = {
                  ...sceneRef.current,
                  nodes: sceneRef.current.nodes.map((item) => (item.id === next.id ? next : item)),
                };
                const box = worldBounds(painted, next);
                const snapped = snapResize({
                  handleX: spec.x,
                  handleY: spec.y,
                  position: { x: box.x + box.width / 2, y: box.y + box.height / 2 },
                  width: Math.max(1, box.width),
                  height: Math.max(1, box.height),
                  minWidth: 1,
                  minHeight: 1,
                  rotation: latest.transform.rotation,
                  freeAspect: moveEvent.shiftKey,
                  fromCenter: moveEvent.altKey,
                  aspectWidth: Math.max(1, box.width),
                  aspectHeight: Math.max(1, box.height),
                  guides: snapGuides(new Set([latest.id])),
                  thresholdX: 8 / viewRef.current.scale,
                  thresholdY: 8 / viewRef.current.scale,
                  pointer: current,
                });
                next = {
                  ...next,
                  transform: {
                    ...next.transform,
                    scale: {
                      x: next.transform.scale.x * (box.width > 0.001 ? snapped.width / box.width : 1),
                      y: next.transform.scale.y * (box.height > 0.001 ? snapped.height / box.height : 1),
                    },
                    position: {
                      x: next.transform.position.x + snapped.position.x - (box.x + box.width / 2),
                      y: next.transform.position.y + snapped.position.y - (box.y + box.height / 2),
                    },
                  },
                };
                setActiveSnap(snapped.lines);
              }
              onScene(
                { ...sceneRef.current, nodes: sceneRef.current.nodes.map((item) => (item.id === latest.id ? next : item)) },
                "Scale",
                `vector-xform:${latest.id}`,
              );
            };
            const end = () => {
              setActiveSnap(null);
              window.removeEventListener("pointermove", move);
              window.removeEventListener("pointerup", end);
            };
            window.addEventListener("pointermove", move);
            window.addEventListener("pointerup", end);
          }}
          onRotatePointerDown={() => {
            const bounds = canvasRef.current?.getBoundingClientRect();
            const node = findNode(scene, single.id);
            if (!bounds || !node) return;
            const local = nodeLocalBounds(scene, node);
            const center = applyMatrix(
              worldMatrix(scene, node.id),
              local.x + local.width / 2,
              local.y + local.height / 2,
            );
            const move = (moveEvent: PointerEvent) => {
              const current = screenToArtboard(viewRef.current, bounds, moveEvent.clientX, moveEvent.clientY);
              const latest = findNode(sceneRef.current, node.id);
              if (!latest) return;
              const next = rotatedNode(sceneRef.current, latest, current, center);
              onScene(
                { ...sceneRef.current, nodes: sceneRef.current.nodes.map((item) => (item.id === latest.id ? next : item)) },
                "Rotate",
                `vector-xform:${latest.id}`,
              );
            };
            const end = () => {
              window.removeEventListener("pointermove", move);
              window.removeEventListener("pointerup", end);
            };
            window.addEventListener("pointermove", move);
            window.addEventListener("pointerup", end);
          }}
        />
      ) : null}
      {groupBox ? (
        <CanvasGroupBox
          box={groupBox}
          canvasBounds={artboard}
          sequence={frame}
          onBoxMouseDown={() => undefined}
          onBoxPointerDown={(event) => {
            const bounds = canvasRef.current?.getBoundingClientRect();
            if (!bounds) return;
            beginMove(selection, screenToArtboard(view, bounds, event.clientX, event.clientY), bounds);
          }}
          onHandleMouseDown={() => undefined}
          onHandlePointerDown={(event, handle) => {
            const bounds = canvasRef.current?.getBoundingClientRect();
            if (!bounds) return;
            const origin = screenToArtboard(view, bounds, event.clientX, event.clientY);
            const ids = selectionRoots(scene, selection);
            const starts = new Map(
              ids.map((id) => {
                const node = findNode(scene, id);
                return [id, node ? { position: { ...node.transform.position }, scale: { ...node.transform.scale } } : null];
              }),
            );
            const fixed = {
              x: handle.includes("w") ? groupBox.right : handle.includes("e") ? groupBox.left : (groupBox.left + groupBox.right) / 2,
              y: handle.includes("n") ? groupBox.bottom : handle.includes("s") ? groupBox.top : (groupBox.top + groupBox.bottom) / 2,
            };
            const move = (moveEvent: PointerEvent) => {
              const current = screenToArtboard(viewRef.current, bounds, moveEvent.clientX, moveEvent.clientY);
              const spec = handle === "e" || handle === "w" ? { x: handle === "e" ? 1 : -1, y: 0 } : handle === "n" || handle === "s" ? { x: 0, y: handle === "s" ? 1 : -1 } : { x: handle.includes("e") ? 1 : -1, y: handle.includes("s") ? 1 : -1 };
              const { sx, sy } = scaleAboutFixed({
                origin,
                current,
                fixed,
                handleX: spec.x as -1 | 0 | 1,
                handleY: spec.y as -1 | 0 | 1,
              });
              onScene(
                {
                  ...sceneRef.current,
                  nodes: sceneRef.current.nodes.map((node) => {
                    const start = starts.get(node.id);
                    if (!start) return node;
                    return {
                      ...node,
                      transform: {
                        ...node.transform,
                        scale: { x: start.scale.x * sx, y: start.scale.y * sy },
                        position: {
                          x: fixed.x + (start.position.x - fixed.x) * sx,
                          y: fixed.y + (start.position.y - fixed.y) * sy,
                        },
                      },
                    };
                  }),
                },
                "Scale",
                `vector-group:${ids.join(",")}`,
              );
            };
            const end = () => {
              window.removeEventListener("pointermove", move);
              window.removeEventListener("pointerup", end);
            };
            window.addEventListener("pointermove", move);
            window.addEventListener("pointerup", end);
          }}
        />
      ) : null}
      {marquee ? (
        <CanvasMarqueeOverlay
          box={{
            left: marquee.x,
            top: marquee.y,
            right: marquee.x + marquee.width,
            bottom: marquee.y + marquee.height,
          }}
          canvasBounds={artboard}
          sequence={frame}
        />
      ) : null}
      {childNodes(scene, null).length === 0 && !draft ? (
        <p className="pointer-events-none absolute top-4 left-4 z-10 text-xs text-muted-foreground">
          Draw with the pen, or drop an image, SVG, text, drawing, or shape.
        </p>
      ) : null}
    </div>
        }
      />
      <ContextMenuContent className="w-56">
        <ContextMenuItem
          disabled={!vectorActions.renameLayer.enabled()}
          onClick={() => {
            const id = selection[0];
            const node = id ? findNode(scene, id) : null;
            if (!node) return;
            requireActionHost().ui.prompt({
              title: "Rename",
              placeholder: "Layer name",
              value: node.name,
              select: true,
              submit: (name) => vectorActions.renameLayer(name, node.id),
            });
          }}
        >
          Rename
        </ContextMenuItem>
        <ContextMenuItem
          disabled={!edit.duplicate.enabled()}
          onClick={() => edit.duplicate()}
        >
          Duplicate
          <ContextMenuShortcut>
            <ShortcutLabel action={edit.duplicate} />
          </ContextMenuShortcut>
        </ContextMenuItem>
        <ContextMenuItem
          disabled={!edit.deleteSelection.enabled()}
          onClick={() => edit.deleteSelection()}
        >
          Delete
          <ContextMenuShortcut>
            <ShortcutLabel action={edit.deleteSelection} />
          </ContextMenuShortcut>
        </ContextMenuItem>
        <ContextMenuItem
          disabled={!vectorActions.groupLayers.enabled()}
          onClick={() => vectorActions.groupLayers()}
        >
          Group
          <ContextMenuShortcut>
            <ShortcutLabel action={vectorActions.groupLayers} />
          </ContextMenuShortcut>
        </ContextMenuItem>
        <ContextMenuItem
          disabled={!vectorActions.ungroupLayers.enabled()}
          onClick={() => vectorActions.ungroupLayers()}
        >
          Ungroup
          <ContextMenuShortcut>
            <ShortcutLabel action={vectorActions.ungroupLayers} />
          </ContextMenuShortcut>
        </ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuSub>
          <ContextMenuSubTrigger disabled={selection.length < 2}>Align</ContextMenuSubTrigger>
          <ContextMenuSubContent className="w-48">
            <ContextMenuItem
              disabled={selection.length < 2}
              onClick={() => timeline.alignColumn()}
            >
              Align in column
            </ContextMenuItem>
            <ContextMenuItem
              disabled={selection.length < 2}
              onClick={() => timeline.alignRow()}
            >
              Align in row
            </ContextMenuItem>
            <ContextMenuItem
              disabled={selection.length < 3}
              onClick={() => timeline.distributeSpacing()}
            >
              Equalize spacing
            </ContextMenuItem>
          </ContextMenuSubContent>
        </ContextMenuSub>
        <ContextMenuSeparator />
        <ContextMenuCheckboxItem
          checked={showRulers}
          onCheckedChange={(checked) => {
            rulers(checked);
          }}
        >
          Rulers
          <ContextMenuShortcut>
            <ShortcutLabel action={rulers} />
          </ContextMenuShortcut>
        </ContextMenuCheckboxItem>
      </ContextMenuContent>
    </ContextMenu>
  );
};
