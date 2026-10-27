"use client";

import React from "react";
import { computeCanvasLayout, normalizeWheelDelta, panFromWheel, zoomAtPointer } from "./viewport";

export type CanvasSessionPatch = {
  canvasFit?: boolean;
  canvasZoom?: number;
  canvasPan?: { x: number; y: number };
};

export type CanvasBounds = {
  left: number;
  top: number;
  width: number;
  height: number;
};

/**
 * Fit, zoom, and pan for an artboard. Writes `session.canvasZoom`, `canvasPan`,
 * and `canvasFit` so the player and the vector editor share one viewport.
 */
export const useCanvasViewport = ({
  stageRef,
  artboardWidth,
  artboardHeight,
  showRulers,
  canvasFit,
  canvasZoom,
  canvasPan,
  enabled = true,
  updateSession,
  getSession,
}: {
  stageRef: React.RefObject<HTMLElement | null>;
  artboardWidth: number;
  artboardHeight: number;
  showRulers: boolean;
  canvasFit: boolean;
  canvasZoom: number;
  canvasPan: { x: number; y: number };
  enabled?: boolean;
  updateSession: (patch: CanvasSessionPatch) => void;
  getSession: () => { canvasZoom: number; canvasPan: { x: number; y: number } };
}) => {
  const panX = canvasPan.x;
  const panY = canvasPan.y;
  const [canvasBounds, setCanvasBounds] = React.useState<CanvasBounds | null>(null);
  const [stageSize, setStageSize] = React.useState({ width: 0, height: 0 });
  const [canvasDisplaySize, setCanvasDisplaySize] = React.useState({
    width: artboardWidth,
    height: artboardHeight,
  });
  const [canvasOffset, setCanvasOffset] = React.useState({ left: 0, top: 0 });
  const [scale, setScale] = React.useState(1);
  const layoutRef = React.useRef(
    computeCanvasLayout({
      stageWidth: 0,
      stageHeight: 0,
      artboardWidth,
      artboardHeight,
      showRulers,
      canvasFit,
      canvasZoom,
      canvasPan: { x: panX, y: panY },
    }),
  );

  React.useLayoutEffect(() => {
    const stageElement = stageRef.current;
    if (!stageElement) return;

    const updateCanvasBounds = () => {
      const layout = computeCanvasLayout({
        stageWidth: stageElement.clientWidth,
        stageHeight: stageElement.clientHeight,
        artboardWidth,
        artboardHeight,
        showRulers,
        canvasFit,
        canvasZoom,
        canvasPan: { x: panX, y: panY },
      });
      layoutRef.current = layout;
      setScale(layout.scale);
      setCanvasDisplaySize((current) =>
        current.width === layout.displayWidth && current.height === layout.displayHeight
          ? current
          : { width: layout.displayWidth, height: layout.displayHeight },
      );
      setCanvasOffset((current) =>
        current.left === layout.left && current.top === layout.top
          ? current
          : { left: layout.left, top: layout.top },
      );
      setStageSize({
        width: stageElement.clientWidth,
        height: stageElement.clientHeight,
      });
      setCanvasBounds({
        left: layout.left,
        top: layout.top,
        width: layout.displayWidth,
        height: layout.displayHeight,
      });
      if (
        canvasFit &&
        Math.abs(getSession().canvasZoom - layout.fitScale) > 0.0005
      ) {
        updateSession({ canvasZoom: layout.fitScale });
      }
    };

    updateCanvasBounds();
    const observer = new ResizeObserver(updateCanvasBounds);
    observer.observe(stageElement);
    return () => observer.disconnect();
  }, [
    artboardHeight,
    artboardWidth,
    canvasFit,
    panX,
    panY,
    canvasZoom,
    getSession,
    showRulers,
    stageRef,
    updateSession,
  ]);

  React.useEffect(() => {
    const stageElement = stageRef.current;
    if (!stageElement || !enabled) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      event.stopPropagation();
      const layout = layoutRef.current;
      const session = getSession();
      const wheel = normalizeWheelDelta(event);
      const stageRect = stageElement.getBoundingClientRect();
      if (event.ctrlKey || event.metaKey) {
        const next = zoomAtPointer({
          layout,
          pan: session.canvasPan,
          pointerX: event.clientX - stageRect.left,
          pointerY: event.clientY - stageRect.top,
          artboardWidth,
          artboardHeight,
          deltaY: wheel.deltaY,
        });
        if (next) updateSession(next);
        return;
      }
      const next = panFromWheel({
        pan: session.canvasPan,
        deltaX: wheel.deltaX,
        deltaY: wheel.deltaY,
        shiftKey: event.shiftKey,
      });
      if (next) updateSession(next);
    };
    stageElement.addEventListener("wheel", onWheel, { passive: false, capture: true });
    return () => stageElement.removeEventListener("wheel", onWheel, { capture: true });
  }, [artboardHeight, artboardWidth, enabled, getSession, stageRef, updateSession]);

  return { canvasBounds, stageSize, canvasDisplaySize, canvasOffset, scale, layoutRef };
};
