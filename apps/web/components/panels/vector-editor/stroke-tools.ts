"use client";

import React from "react";
import {
  eraseNearPoint,
  type BrushKind,
  type PenPath,
  type PenPoint,
} from "@workspace/editor-core";
import { mirrorHandle, type BezierDraft, type EditorTool } from "./geometry";

export type StrokeContext = {
  tool: EditorTool;
  vectorAssetId: string | null;
  localPoint: (clientX: number, clientY: number) => { x: number; y: number } | null;
  drawing: PenPath;
  strokeWidth: number;
  color: string;
  brush: BrushKind;
  fit: { scale: number };
  bezier: BezierDraft | null;
  setDraft: (draft: { points: PenPoint[] } | null) => void;
  setBezier: (bezier: BezierDraft | null) => void;
  setSelectedPoint: (index: number | null) => void;
  setSelectedHandle: (handle: "in" | "out" | null) => void;
  commitRaw: (next: PenPath, mergeKey?: string, label?: string) => void;
  commitNormalized: (next: PenPath, mergeKey?: string, label?: string) => void;
  finishBezier: (closed?: boolean) => void;
};

export const beginBrush = (
  event: React.PointerEvent<HTMLCanvasElement>,
  ctx: StrokeContext,
) => {
  const { tool, vectorAssetId, localPoint, drawing, strokeWidth, color, brush, setDraft, commitNormalized } = ctx;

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

export const beginEraser = (
  event: React.PointerEvent<HTMLCanvasElement>,
  ctx: StrokeContext,
) => {
  const { tool, vectorAssetId, localPoint, drawing, strokeWidth, commitRaw, commitNormalized } = ctx;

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

export const beginPen = (
  event: React.PointerEvent<HTMLCanvasElement>,
  ctx: StrokeContext,
) => {
  const { tool, vectorAssetId, localPoint, fit, bezier, setBezier, setSelectedPoint, setSelectedHandle, finishBezier } = ctx;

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

export const beginSelect = (
  event: React.PointerEvent<HTMLCanvasElement>,
  ctx: StrokeContext,
) => {
  const { tool, vectorAssetId, localPoint, drawing, fit, setSelectedPoint, setSelectedHandle, commitRaw, commitNormalized } = ctx;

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

