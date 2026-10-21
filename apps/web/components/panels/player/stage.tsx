"use client";

import React from "react";
import { actions } from "@/lib/actions";
import type {
  EditorStore,
  Sequence,
  SessionState,
  ShapePreset,
  TimelineItem,
} from "@workspace/editor-core";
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
import { distributeSpacing } from "@/lib/canvas-align";
import type { ActiveSnapLines } from "@/lib/canvas-snapping";
import { ShortcutLabel } from "../../shortcut-label";
import AppPane from "../../app-pane";
import type { PlayerTab, Workflow } from "../../media-workflow";
import { CanvasRulers, RULER_SIZE } from "../canvas-rulers";
import {
  CanvasGapIndicators,
  CanvasGroupBox,
  CanvasMarqueeOverlay,
} from "../canvas-selection-overlay";
import {
  activeAt,
  CANVAS_PAN_WHEEL_SCALE,
  CANVAS_ZOOM_WHEEL_MAX_DELTA,
  CANVAS_ZOOM_WHEEL_SCALE,
  normalizeWheelDelta,
  resizeHandles,
} from "./geometry";
import type { CanvasGestures, MarqueeBox } from "./gestures";
import {
  beginDrawing,
  beginShapePlacement,
  beginTextPlacement,
  shapePlacementFromDrag,
  textPlacementFromDrag,
  type PlacementDraft,
} from "./placement";

const MIN_CANVAS_ZOOM = 0.05;
const MAX_CANVAS_ZOOM = 16;

export const Stage = ({
  stageRef,
  canvasRef,
  canvasWidth,
  canvasHeight,
  showTransparencyCheckers,
  sequence,
  sequenceWidth,
  sequenceHeight,
  playerTab,
  showRulers,
  canvasFit,
  canvasZoom,
  canvasPan,
  canvasGuides,
  snapping,
  activeTool,
  activeSnap,
  onActiveSnapChange,
  store,
  shapeToolPreset,
  addShape,
  addText,
  addDrawing,
  gestures,
  focusedAtPlayhead,
  playhead,
  marquee,
}: {
  stageRef: React.RefObject<HTMLDivElement | null>;
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  canvasWidth: number;
  canvasHeight: number;
  showTransparencyCheckers: boolean;
  sequence: Sequence | null;
  sequenceWidth: number;
  sequenceHeight: number;
  playerTab: PlayerTab;
  showRulers: boolean;
  canvasFit: boolean;
  canvasZoom: number;
  canvasPan: SessionState["canvasPan"];
  canvasGuides: SessionState["canvasGuides"];
  snapping: boolean;
  activeTool: SessionState["activeTool"];
  activeSnap: ActiveSnapLines | null;
  onActiveSnapChange: (snap: ActiveSnapLines | null) => void;
  store: EditorStore;
  shapeToolPreset: ShapePreset | null;
  addShape: Workflow["addShape"];
  addText: Workflow["addText"];
  addDrawing: Workflow["addDrawing"];
  gestures: CanvasGestures;
  focusedAtPlayhead: TimelineItem | undefined;
  playhead: number;
  marquee: MarqueeBox | null;
}) => {
  const [placementDraft, setPlacementDraft] = React.useState<PlacementDraft | null>(
    null,
  );
  const [hoveredGapKey, setHoveredGapKey] = React.useState<string | null>(null);
  const [editingGapKey, setEditingGapKey] = React.useState<string | null>(null);
  const [gapDraft, setGapDraft] = React.useState("");
  const [canvasBounds, setCanvasBounds] = React.useState<{
    left: number;
    top: number;
    width: number;
    height: number;
  } | null>(null);
  const [stageSize, setStageSize] = React.useState({ width: 0, height: 0 });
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
  const clampCanvasZoom = React.useCallback(
    (value: number) => Math.min(MAX_CANVAS_ZOOM, Math.max(MIN_CANVAS_ZOOM, value)),
    [],
  );
  React.useLayoutEffect(() => {
    const stageElement = stageRef.current;
    const canvasElement = canvasRef.current;
    if (!stageElement || !canvasElement) return;

    const updateCanvasBounds = () => {
      const padding = 12;
      const rulerInset = showRulers ? RULER_SIZE : 0;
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
      const scale = canvasFit ? fitScale : clampCanvasZoom(canvasZoom);
      const displayWidth = Math.max(1, sequenceWidth * scale);
      const displayHeight = Math.max(1, sequenceHeight * scale);
      const baseLeft = rulerInset + padding + (availableWidth - displayWidth) / 2;
      const baseTop = rulerInset + padding + (availableHeight - displayHeight) / 2;
      const left = baseLeft + canvasPan.x;
      const top = baseTop + canvasPan.y;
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
        canvasFit &&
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
    canvasFit,
    canvasPan.x,
    canvasPan.y,
    canvasRef,
    canvasZoom,
    clampCanvasZoom,
    sequenceHeight,
    sequenceWidth,
    showRulers,
    stageRef,
    store,
  ]);
  React.useEffect(() => {
    const stageElement = stageRef.current;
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
          ((pointerX - currentLeft) / Math.max(1, layout.displayWidth)) * sequenceWidth;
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
    return () => stageElement.removeEventListener("wheel", onWheel, { capture: true });
  }, [clampCanvasZoom, playerTab, sequenceHeight, sequenceWidth, stageRef, store]);
  const placement = {
    store,
    canvasRef,
    sequence,
    shapeToolPreset,
    setPlacementDraft,
    addShape,
    addText,
    addDrawing,
  };
  const {
    mouseDown,
    pointerDown,
    itemSize,
    isAudioOnly,
    selectedCanvasItems,
    selectedCanvasBox,
    canvasSpacingBands,
    applyLayoutPositions,
    collectSnapGuides,
  } = gestures;
  const crosshair =
    activeTool === "pen" || activeTool === "shape" || activeTool === "text";
  const placing = crosshair;

  return (
    <ContextMenu>
      <ContextMenuTrigger
        render={
          <AppPane
            ref={stageRef}
            data-canvas-stage
            className="relative min-h-0 flex-1 overflow-hidden overscroll-none rounded-sm rounded-tl-none bg-card p-0"
          >
            <canvas
              ref={canvasRef}
              width={canvasWidth}
              height={canvasHeight}
              className={`absolute touch-none ${
                showTransparencyCheckers ? "transparency-checkers" : ""
              } ${crosshair ? "cursor-crosshair" : ""}`}
              style={{
                left: canvasOffset.left,
                top: canvasOffset.top,
                width: canvasDisplaySize.width,
                height: canvasDisplaySize.height,
              }}
              onMouseDown={(event) => mouseDown(event, null)}
              onPointerDown={(event) => {
                if (
                  beginTextPlacement(event, placement) ||
                  beginShapePlacement(event, placement) ||
                  beginDrawing(event, placement)
                )
                  return;
                pointerDown(event, null);
              }}
            />
            {sequence && canvasBounds && stageSize.width > 0 ? (
              <CanvasRulers
                showRulers={showRulers}
                stageWidth={stageSize.width}
                stageHeight={stageSize.height}
                canvasBounds={canvasBounds}
                sequenceWidth={sequence.width}
                sequenceHeight={sequence.height}
                guides={canvasGuides}
                activeSnap={activeSnap}
                snappingEnabled={snapping}
                getSnapTargets={(excludeGuideId) =>
                  collectSnapGuides(null, excludeGuideId)
                }
                onActiveSnapChange={onActiveSnapChange}
                onGuidesChange={(next) => store.updateSession({ canvasGuides: next })}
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
                  const placed =
                    activeTool === "shape" && shapeToolPreset
                      ? shapePlacementFromDrag(shapeToolPreset, origin, end)
                      : activeTool === "text"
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
                      ((placed.position.x - placed.width / 2) / sequence.width) *
                        canvasBounds.width,
                    top:
                      canvasBounds.top +
                      ((placed.position.y - placed.height / 2) / sequence.height) *
                        canvasBounds.height,
                    width: (placed.width / sequence.width) * canvasBounds.width,
                    height: (placed.height / sequence.height) * canvasBounds.height,
                    borderRadius: shapeToolPreset === "circle" ? "9999px" : undefined,
                  };
                })()}
              />
            )}
            {sequence &&
              canvasBounds &&
              !placing &&
              selectedCanvasItems.length > 1 &&
              selectedCanvasBox && (
                <>
                  <CanvasGroupBox
                    box={selectedCanvasBox}
                    canvasBounds={canvasBounds}
                    sequence={sequence}
                    onBoxMouseDown={(event) => {
                      event.stopPropagation();
                      mouseDown(event, null, true);
                    }}
                    onBoxPointerDown={(event) => {
                      event.stopPropagation();
                      pointerDown(event, null, true);
                    }}
                    onHandleMouseDown={(event, handle) =>
                      mouseDown(event, handle, true)
                    }
                    onHandlePointerDown={(event, handle) =>
                      pointerDown(event, handle, true)
                    }
                  />
                  <CanvasGapIndicators
                    bands={canvasSpacingBands}
                    canvasBounds={canvasBounds}
                    sequence={sequence}
                    hoveredKey={hoveredGapKey}
                    editingKey={editingGapKey}
                    draft={gapDraft}
                    onHover={setHoveredGapKey}
                    onEdit={(key, gap) => {
                      setEditingGapKey(key);
                      setHoveredGapKey(key);
                      setGapDraft(String(Math.round(gap)));
                    }}
                    onDraftChange={setGapDraft}
                    onCommit={() => {
                      const value = Number(gapDraft);
                      if (Number.isFinite(value)) {
                        applyLayoutPositions(
                          distributeSpacing(selectedCanvasItems, value).positions,
                          "Set spacing",
                        );
                      }
                      setEditingGapKey(null);
                    }}
                    onCancel={() => setEditingGapKey(null)}
                  />
                </>
              )}
            {focusedAtPlayhead &&
              focusedAtPlayhead.kind !== "transition" &&
              !isAudioOnly(focusedAtPlayhead) &&
              sequence &&
              canvasBounds &&
              !placing &&
              selectedCanvasItems.length <= 1 &&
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
            {marquee && sequence && canvasBounds ? (
              <CanvasMarqueeOverlay
                box={marquee}
                canvasBounds={canvasBounds}
                sequence={sequence}
              />
            ) : null}
          </AppPane>
        }
      />
      <ContextMenuContent className="w-56">
        <ContextMenuSub>
          <ContextMenuSubTrigger disabled={selectedCanvasItems.length < 2}>
            Align
          </ContextMenuSubTrigger>
          <ContextMenuSubContent className="w-48">
            <ContextMenuItem
              disabled={selectedCanvasItems.length < 2}
              onClick={() => {
                actions.timeline.clips.alignColumn();
              }}
            >
              Align in column
            </ContextMenuItem>
            <ContextMenuItem
              disabled={selectedCanvasItems.length < 2}
              onClick={() => {
                actions.timeline.clips.alignRow();
              }}
            >
              Align in row
            </ContextMenuItem>
            <ContextMenuItem
              disabled={selectedCanvasItems.length < 3}
              onClick={() => {
                actions.timeline.clips.distribute();
              }}
            >
              Equalize spacing
            </ContextMenuItem>
          </ContextMenuSubContent>
        </ContextMenuSub>
        <ContextMenuSeparator />
        <ContextMenuCheckboxItem
          checked={showRulers}
          onCheckedChange={(checked) => {
            actions.view.rulers(checked);
          }}
        >
          Rulers
          <ContextMenuShortcut>
            <ShortcutLabel action={actions.view.rulers} />
          </ContextMenuShortcut>
        </ContextMenuCheckboxItem>
        <ContextMenuSeparator />
        <ContextMenuItem
          onClick={() => {
            actions.view.canvasZoomIn();
          }}
        >
          Canvas Zoom In
          <ContextMenuShortcut>
            <ShortcutLabel action={actions.view.canvasZoomIn} />
          </ContextMenuShortcut>
        </ContextMenuItem>
        <ContextMenuItem
          onClick={() => {
            actions.view.canvasZoomOut();
          }}
        >
          Canvas Zoom Out
          <ContextMenuShortcut>
            <ShortcutLabel action={actions.view.canvasZoomOut} />
          </ContextMenuShortcut>
        </ContextMenuItem>
        <ContextMenuItem
          onClick={() => {
            actions.view.canvasZoom100();
          }}
        >
          Canvas Zoom to 100%
          <ContextMenuShortcut>
            <ShortcutLabel action={actions.view.canvasZoom100} />
          </ContextMenuShortcut>
        </ContextMenuItem>
        <ContextMenuItem
          onClick={() => {
            actions.view.canvasFit();
          }}
        >
          Fit Canvas to View
          <ContextMenuShortcut>
            <ShortcutLabel action={actions.view.canvasFit} />
          </ContextMenuShortcut>
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  );
};
