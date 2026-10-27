"use client";

import React from "react";
import { Input } from "@workspace/ui/components/input";
import {
  boxHeight,
  boxWidth,
  hitBoxForGap,
  type AxisBox,
  type GapBand,
} from "./align";
import { resizeHandles, type ResizeHandle } from "./handles";

export const sequenceBoxStyle = (
  box: AxisBox,
  canvasBounds: { left: number; top: number; width: number; height: number },
  sequence: { width: number; height: number },
): React.CSSProperties => ({
  left: canvasBounds.left + (box.left / sequence.width) * canvasBounds.width,
  top: canvasBounds.top + (box.top / sequence.height) * canvasBounds.height,
  width: (boxWidth(box) / sequence.width) * canvasBounds.width,
  height: (boxHeight(box) / sequence.height) * canvasBounds.height,
});

export const CanvasMarqueeOverlay = ({
  box,
  canvasBounds,
  sequence,
}: {
  box: AxisBox;
  canvasBounds: { left: number; top: number; width: number; height: number };
  sequence: { width: number; height: number };
}) => (
  <div
    className="pointer-events-none absolute z-40 border border-primary bg-primary/10"
    style={sequenceBoxStyle(box, canvasBounds, sequence)}
  />
);

export const CanvasGroupBox = ({
  box,
  canvasBounds,
  sequence,
  onBoxMouseDown,
  onBoxPointerDown,
  onHandleMouseDown,
  onHandlePointerDown,
}: {
  box: AxisBox;
  canvasBounds: { left: number; top: number; width: number; height: number };
  sequence: { width: number; height: number };
  onBoxMouseDown: (event: React.MouseEvent<HTMLElement>) => void;
  onBoxPointerDown: (event: React.PointerEvent<HTMLElement>) => void;
  onHandleMouseDown: (
    event: React.MouseEvent<HTMLElement>,
    handle: ResizeHandle,
  ) => void;
  onHandlePointerDown: (
    event: React.PointerEvent<HTMLElement>,
    handle: ResizeHandle,
  ) => void;
}) => (
  <div
    className="absolute z-20 touch-none cursor-move border border-primary"
    style={sequenceBoxStyle(box, canvasBounds, sequence)}
    onMouseDown={onBoxMouseDown}
    onPointerDown={onBoxPointerDown}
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
          onHandleMouseDown(event, handle.id);
        }}
        onPointerDown={(event) => {
          event.stopPropagation();
          onHandlePointerDown(event, handle.id);
        }}
      />
    ))}
  </div>
);

const worldPointStyle = (
  x: number,
  y: number,
  width: number,
  height: number,
  canvasBounds: { left: number; top: number; width: number; height: number },
  sequence: { width: number; height: number },
  rotation: number,
): React.CSSProperties => ({
  left: canvasBounds.left + (x / sequence.width) * canvasBounds.width,
  top: canvasBounds.top + (y / sequence.height) * canvasBounds.height,
  width: (width / sequence.width) * canvasBounds.width,
  height: (height / sequence.height) * canvasBounds.height,
  transform: `translate(-50%, -50%) rotate(${rotation}deg)`,
});

/** Oriented selection box. Rotation handle is optional so both editors share the chrome. */
export const CanvasOrientedBox = ({
  centerX,
  centerY,
  width,
  height,
  rotation,
  canvasBounds,
  sequence,
  showRotate = false,
  handles = resizeHandles,
  onBoxMouseDown,
  onBoxPointerDown,
  onHandleMouseDown,
  onHandlePointerDown,
  onRotatePointerDown,
}: {
  centerX: number;
  centerY: number;
  width: number;
  height: number;
  rotation: number;
  canvasBounds: { left: number; top: number; width: number; height: number };
  sequence: { width: number; height: number };
  showRotate?: boolean;
  handles?: Array<(typeof resizeHandles)[number] | ResizeHandle>;
  onBoxMouseDown: (event: React.MouseEvent<HTMLElement>) => void;
  onBoxPointerDown: (event: React.PointerEvent<HTMLElement>) => void;
  onHandleMouseDown: (event: React.MouseEvent<HTMLElement>, handle: ResizeHandle) => void;
  onHandlePointerDown: (event: React.PointerEvent<HTMLElement>, handle: ResizeHandle) => void;
  onRotatePointerDown?: (event: React.PointerEvent<HTMLElement>) => void;
}) => (
  <div
    className="absolute z-20 touch-none cursor-move border border-primary"
    style={worldPointStyle(centerX, centerY, width, height, canvasBounds, sequence, rotation)}
    onMouseDown={onBoxMouseDown}
    onPointerDown={onBoxPointerDown}
  >
    {handles.map((entry) => {
      const handle = typeof entry === "string" ? resizeHandles.find((item) => item.id === entry)! : entry;
      return (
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
          onHandleMouseDown(event, handle.id);
        }}
        onPointerDown={(event) => {
          event.stopPropagation();
          onHandlePointerDown(event, handle.id);
        }}
      />
      );
    })}
    {showRotate ? (
      <button
        type="button"
        aria-label="Rotate"
        className="absolute top-0 left-1/2 z-30 size-2.5 -translate-x-1/2 -translate-y-5 rounded-full border border-primary bg-white"
        onPointerDown={(event) => {
          event.stopPropagation();
          onRotatePointerDown?.(event);
        }}
      />
    ) : null}
  </div>
);

export const CanvasGapIndicators = ({
  bands,
  canvasBounds,
  sequence,
  hoveredKey,
  editingKey,
  draft,
  onHover,
  onEdit,
  onDraftChange,
  onCommit,
  onCancel,
}: {
  bands: GapBand[];
  canvasBounds: { left: number; top: number; width: number; height: number };
  sequence: { width: number; height: number };
  hoveredKey: string | null;
  editingKey: string | null;
  draft: string;
  onHover: (key: string | null) => void;
  onEdit: (key: string, gap: number) => void;
  onDraftChange: (value: string) => void;
  onCommit: () => void;
  onCancel: () => void;
}) => (
  <>
    {bands.map((band) => {
      const key = `${band.fromId}:${band.toId}`;
      const active = hoveredKey === key || editingKey === key;
      const minSize = Math.max(
        16,
        (16 * sequence.width) / Math.max(1, canvasBounds.width),
        (16 * sequence.height) / Math.max(1, canvasBounds.height),
      );
      const hit = hitBoxForGap(band, minSize);
      return (
        <div
          key={key}
          className="absolute z-40"
          style={sequenceBoxStyle(hit, canvasBounds, sequence)}
          onMouseEnter={() => onHover(key)}
          onMouseLeave={() => {
            if (editingKey !== key) onHover(null);
          }}
          onMouseDown={(event) => event.stopPropagation()}
          onPointerDown={(event) => event.stopPropagation()}
        >
          {active ? (
            <div
              className="pointer-events-none absolute bg-primary"
              style={
                band.axis === "x"
                  ? {
                      left: 0,
                      right: 0,
                      top: "50%",
                      height: 1,
                      transform: "translateY(-50%)",
                    }
                  : {
                      top: 0,
                      bottom: 0,
                      left: "50%",
                      width: 1,
                      transform: "translateX(-50%)",
                    }
              }
            />
          ) : null}
          {active ? (
            <div
              className="absolute left-1/2 top-1/2 z-40 -translate-x-1/2 -translate-y-1/2"
              onMouseDown={(event) => event.stopPropagation()}
              onPointerDown={(event) => event.stopPropagation()}
            >
              {editingKey === key ? (
                <Input
                  autoFocus
                  type="number"
                  step={1}
                  value={draft}
                  className="h-6 w-16 px-1.5 text-center text-[11px]"
                  onChange={(event) => onDraftChange(event.target.value)}
                  onBlur={onCommit}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") onCommit();
                    if (event.key === "Escape") onCancel();
                  }}
                />
              ) : (
                <button
                  type="button"
                  className="rounded-sm bg-primary px-1.5 py-0.5 font-mono text-[11px] text-primary-foreground"
                  onClick={(event) => {
                    event.stopPropagation();
                    onEdit(key, band.gap);
                  }}
                >
                  {Math.round(band.gap)}
                </button>
              )}
            </div>
          ) : null}
        </div>
      );
    })}
  </>
);
