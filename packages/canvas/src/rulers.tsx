"use client";

import React from "react";
import {
  buildRulerTicks,
  createGuideId,
  niceTickInterval,
  snapGuidePosition,
  type ActiveSnapLines,
  type CanvasGuide,
  type SnapGuideSet,
} from "./snapping";
import { RULER_SIZE } from "./viewport";

export { RULER_SIZE };

type CanvasBounds = {
  left: number;
  top: number;
  width: number;
  height: number;
};

type CanvasRulersProps = {
  showRulers: boolean;
  stageWidth: number;
  stageHeight: number;
  canvasBounds: CanvasBounds;
  sequenceWidth: number;
  sequenceHeight: number;
  guides: CanvasGuide[];
  activeSnap: ActiveSnapLines | null;
  snappingEnabled: boolean;
  getSnapTargets: (excludeGuideId?: string | null) => SnapGuideSet;
  onActiveSnapChange: (lines: ActiveSnapLines | null) => void;
  onGuidesChange: (guides: CanvasGuide[]) => void;
};

const formatTick = (value: number) => {
  if (Math.abs(value) < 0.001) return "0";
  if (Number.isInteger(value)) return String(value);
  return value.toFixed(Math.abs(value) >= 10 ? 0 : 1);
};

export const CanvasRulers = ({
  showRulers,
  stageWidth,
  stageHeight,
  canvasBounds,
  sequenceWidth,
  sequenceHeight,
  guides,
  activeSnap,
  snappingEnabled,
  getSnapTargets,
  onActiveSnapChange,
  onGuidesChange,
}: CanvasRulersProps) => {
  const unitsPerPixelX = sequenceWidth / Math.max(1, canvasBounds.width);
  const unitsPerPixelY = sequenceHeight / Math.max(1, canvasBounds.height);
  const intervalX = niceTickInterval(unitsPerPixelX);
  const intervalY = niceTickInterval(unitsPerPixelY);
  const inset = showRulers ? RULER_SIZE : 0;
  const thresholdX = 8 * unitsPerPixelX;
  const thresholdY = 8 * unitsPerPixelY;

  const stageToSequenceX = React.useCallback(
    (stageX: number) =>
      ((stageX - canvasBounds.left) / Math.max(1, canvasBounds.width)) *
      sequenceWidth,
    [canvasBounds.left, canvasBounds.width, sequenceWidth],
  );
  const stageToSequenceY = React.useCallback(
    (stageY: number) =>
      ((stageY - canvasBounds.top) / Math.max(1, canvasBounds.height)) *
      sequenceHeight,
    [canvasBounds.top, canvasBounds.height, sequenceHeight],
  );
  const sequenceToStageX = React.useCallback(
    (sequenceX: number) =>
      canvasBounds.left + (sequenceX / sequenceWidth) * canvasBounds.width,
    [canvasBounds.left, canvasBounds.width, sequenceWidth],
  );
  const sequenceToStageY = React.useCallback(
    (sequenceY: number) =>
      canvasBounds.top + (sequenceY / sequenceHeight) * canvasBounds.height,
    [canvasBounds.top, canvasBounds.height, sequenceHeight],
  );

  const resolvePosition = (
    orientation: "horizontal" | "vertical",
    raw: number,
    excludeGuideId: string | null,
    shiftKey: boolean,
  ) => {
    if (!snappingEnabled || shiftKey) {
      onActiveSnapChange(null);
      return raw;
    }
    const targets = getSnapTargets(excludeGuideId);
    if (orientation === "vertical") {
      const snapped = snapGuidePosition(raw, targets.vertical, thresholdX);
      onActiveSnapChange(
        snapped.guide !== null
          ? { vertical: snapped.guide, horizontal: null }
          : null,
      );
      return snapped.position;
    }
    const snapped = snapGuidePosition(raw, targets.horizontal, thresholdY);
    onActiveSnapChange(
      snapped.guide !== null
        ? { vertical: null, horizontal: snapped.guide }
        : null,
    );
    return snapped.position;
  };

  const startX = stageToSequenceX(0);
  const endX = stageToSequenceX(stageWidth);
  const startY = stageToSequenceY(0);
  const endY = stageToSequenceY(stageHeight);
  const hTicks = buildRulerTicks(startX, endX, intervalX);
  const vTicks = buildRulerTicks(startY, endY, intervalY);

  const beginCreateGuide = (
    orientation: "horizontal" | "vertical",
    event: React.PointerEvent<HTMLDivElement>,
  ) => {
    event.preventDefault();
    event.stopPropagation();
    const pointerId = event.pointerId;
    const stage = event.currentTarget.closest("[data-canvas-stage]") as
      | HTMLElement
      | null;
    if (!stage) return;
    const stageRect = stage.getBoundingClientRect();
    const others = guides;
    const id = createGuideId();
    let live = false;

    const move = (moveEvent: PointerEvent) => {
      if (moveEvent.pointerId !== pointerId) return;
      const localX = moveEvent.clientX - stageRect.left;
      const localY = moveEvent.clientY - stageRect.top;
      // Horizontal guides come from the top ruler (follow Y); vertical from the left (follow X).
      if (orientation === "horizontal") {
        if (localY < RULER_SIZE) {
          live = false;
          onActiveSnapChange(null);
          onGuidesChange(others);
          return;
        }
        live = true;
        const position = resolvePosition(
          orientation,
          stageToSequenceY(localY),
          id,
          moveEvent.shiftKey,
        );
        onGuidesChange([...others, { id, orientation, position }]);
        return;
      }
      if (localX < RULER_SIZE) {
        live = false;
        onActiveSnapChange(null);
        onGuidesChange(others);
        return;
      }
      live = true;
      const position = resolvePosition(
        orientation,
        stageToSequenceX(localX),
        id,
        moveEvent.shiftKey,
      );
      onGuidesChange([...others, { id, orientation, position }]);
    };

    const end = (endEvent: PointerEvent) => {
      if (endEvent.pointerId !== pointerId) return;
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      onActiveSnapChange(null);
      if (!live) onGuidesChange(others);
    };

    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
  };

  const beginDragGuide = (
    guide: CanvasGuide,
    event: React.PointerEvent<HTMLDivElement>,
  ) => {
    event.preventDefault();
    event.stopPropagation();
    const pointerId = event.pointerId;
    const stage = event.currentTarget.closest("[data-canvas-stage]") as
      | HTMLElement
      | null;
    if (!stage) return;
    const stageRect = stage.getBoundingClientRect();
    const others = guides.filter((candidate) => candidate.id !== guide.id);
    let remove = false;
    let position = guide.position;

    const move = (moveEvent: PointerEvent) => {
      if (moveEvent.pointerId !== pointerId) return;
      const localX = moveEvent.clientX - stageRect.left;
      const localY = moveEvent.clientY - stageRect.top;
      if (guide.orientation === "vertical") {
        remove =
          (showRulers && localX < RULER_SIZE) ||
          localX < 0 ||
          localX > stageWidth;
        if (remove) {
          onActiveSnapChange(null);
          onGuidesChange(others);
          return;
        }
        position = resolvePosition(
          "vertical",
          stageToSequenceX(localX),
          guide.id,
          moveEvent.shiftKey,
        );
        onGuidesChange([...others, { ...guide, position }]);
        return;
      }
      remove =
        (showRulers && localY < RULER_SIZE) ||
        localY < 0 ||
        localY > stageHeight;
      if (remove) {
        onActiveSnapChange(null);
        onGuidesChange(others);
        return;
      }
      position = resolvePosition(
        "horizontal",
        stageToSequenceY(localY),
        guide.id,
        moveEvent.shiftKey,
      );
      onGuidesChange([...others, { ...guide, position }]);
    };

    const end = (endEvent: PointerEvent) => {
      if (endEvent.pointerId !== pointerId) return;
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      onActiveSnapChange(null);
      if (remove) onGuidesChange(others);
      else onGuidesChange([...others, { ...guide, position }]);
    };

    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
  };

  return (
    <>
      {showRulers ? (
        <>
          <div
            className="absolute top-0 left-0 z-40 size-5 border-b border-r border-border bg-muted"
            aria-hidden
          />
          <div
            className="absolute top-0 right-0 left-5 z-40 h-5 touch-none select-none overflow-hidden border-b border-border bg-muted cursor-ns-resize"
            onPointerDown={(event) => beginCreateGuide("horizontal", event)}
            role="presentation"
            aria-label="Horizontal ruler — drag down to add a horizontal guide"
          >
            {hTicks.map((tick) => {
              const left = sequenceToStageX(tick) - RULER_SIZE;
              if (left < -8 || left > stageWidth - RULER_SIZE + 8) return null;
              const major =
                Math.abs(tick % (intervalX * 2)) < 0.001 || Math.abs(tick) < 0.001;
              return (
                <div
                  key={`h-${tick}`}
                  className="pointer-events-none absolute top-0 h-full"
                  style={{ left }}
                >
                  <div
                    className={`absolute right-0 bottom-0 w-px bg-muted-foreground/70 ${
                      major ? "h-2.5" : "h-1.5"
                    }`}
                  />
                  {major ? (
                    <span className="absolute top-0.5 left-0.5 text-[9px] leading-none text-muted-foreground">
                      {formatTick(tick)}
                    </span>
                  ) : null}
                </div>
              );
            })}
          </div>
          <div
            className="absolute top-5 bottom-0 left-0 z-40 w-5 touch-none select-none overflow-hidden border-r border-border bg-muted cursor-ew-resize"
            onPointerDown={(event) => beginCreateGuide("vertical", event)}
            role="presentation"
            aria-label="Vertical ruler — drag right to add a vertical guide"
          >
            {vTicks.map((tick) => {
              const top = sequenceToStageY(tick) - RULER_SIZE;
              if (top < -8 || top > stageHeight - RULER_SIZE + 8) return null;
              const major =
                Math.abs(tick % (intervalY * 2)) < 0.001 || Math.abs(tick) < 0.001;
              return (
                <div
                  key={`v-${tick}`}
                  className="pointer-events-none absolute left-0 w-full"
                  style={{ top }}
                >
                  <div
                    className={`absolute top-0 right-0 h-px bg-muted-foreground/70 ${
                      major ? "w-2.5" : "w-1.5"
                    }`}
                  />
                  {major ? (
                    <span
                      className="absolute top-0.5 left-0.5 text-[9px] leading-none text-muted-foreground"
                      style={{
                        transform: "rotate(-90deg) translateX(-100%)",
                        transformOrigin: "top left",
                      }}
                    >
                      {formatTick(tick)}
                    </span>
                  ) : null}
                </div>
              );
            })}
          </div>
        </>
      ) : null}

      {guides.map((guide) => {
        if (guide.orientation === "vertical") {
          const left = sequenceToStageX(guide.position);
          return (
            <div
              key={guide.id}
              className="absolute z-30 w-3 -translate-x-1/2 cursor-col-resize touch-none"
              style={{ left, top: inset, bottom: 0 }}
              onPointerDown={(event) => beginDragGuide(guide, event)}
            >
              <div className="absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-sky-400/90" />
            </div>
          );
        }
        const top = sequenceToStageY(guide.position);
        return (
          <div
            key={guide.id}
            className="absolute z-30 h-3 -translate-y-1/2 cursor-row-resize touch-none"
            style={{ top, left: inset, right: 0 }}
            onPointerDown={(event) => beginDragGuide(guide, event)}
          >
            <div className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-sky-400/90" />
          </div>
        );
      })}

      {activeSnap?.vertical !== null && activeSnap?.vertical !== undefined ? (
        <div
          className="pointer-events-none absolute top-0 bottom-0 z-50 w-px bg-fuchsia-400"
          style={{ left: sequenceToStageX(activeSnap.vertical) }}
        />
      ) : null}
      {activeSnap?.horizontal !== null && activeSnap?.horizontal !== undefined ? (
        <div
          className="pointer-events-none absolute right-0 left-0 z-50 h-px bg-fuchsia-400"
          style={{ top: sequenceToStageY(activeSnap.horizontal) }}
        />
      ) : null}
    </>
  );
};
