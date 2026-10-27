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
import {
  CanvasGapIndicators,
  CanvasGroupBox,
  CanvasMarqueeOverlay,
  CanvasOrientedBox,
  CanvasRulers,
  useCanvasViewport,
  type CanvasSessionPatch,
} from "@workspace/canvas";
import { ShortcutLabel } from "../../shortcut-label";
import AppPane from "../../app-pane";
import type { PlayerTab, Workflow } from "../../media-workflow";
import { activeAt } from "./geometry";
import type { CanvasGestures, MarqueeBox } from "./gestures";
import {
  beginDrawing,
  beginShapePlacement,
  beginTextPlacement,
  shapePlacementFromDrag,
  textPlacementFromDrag,
  type PlacementDraft,
} from "./placement";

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
  const updateSession = React.useCallback(
    (patch: CanvasSessionPatch) => {
      store.updateSession(patch);
    },
    [store],
  );
  const getSession = React.useCallback(
    () => store.getState().session,
    [store],
  );
  const { canvasBounds, stageSize, canvasDisplaySize, canvasOffset } = useCanvasViewport({
    stageRef,
    artboardWidth: sequenceWidth,
    artboardHeight: sequenceHeight,
    showRulers,
    canvasFit,
    canvasZoom,
    canvasPan,
    enabled: playerTab === "timeline",
    updateSession,
    getSession,
  });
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
                  <CanvasOrientedBox
                    centerX={x}
                    centerY={y}
                    width={width * Math.abs(focusedAtPlayhead.transform.scale.x)}
                    height={height * Math.abs(focusedAtPlayhead.transform.scale.y)}
                    rotation={focusedAtPlayhead.transform.rotation}
                    canvasBounds={canvasBounds}
                    sequence={sequence}
                    onBoxMouseDown={(event) => mouseDown(event, null)}
                    onBoxPointerDown={(event) => pointerDown(event, null)}
                    onHandleMouseDown={(event, handle) => mouseDown(event, handle)}
                    onHandlePointerDown={(event, handle) => pointerDown(event, handle)}
                  />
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
