"use client";

import {
  strokePenPath,
  type PenPath,
  type PenPoint,
} from "@workspace/editor-core";
import type { BezierDraft, EditorTool } from "./geometry";

export const paintVectorOverlay = (
  canvas: HTMLCanvasElement | null,
  {
    sequence,
    origin,
    instance,
    drawing,
    draft,
    bezier,
    tool,
    selectedPoint,
    selectedHandle,
    stylePath,
  }: {
    sequence: { width: number; height: number } | null;
    origin: { x: number; y: number };
    instance: {
      transform: {
        rotation: number;
        scale: { x: number; y: number };
      };
    } | null;
    drawing: PenPath;
    draft: { points: PenPoint[] } | null;
    bezier: BezierDraft | null;
    tool: EditorTool;
    selectedPoint: number | null;
    selectedHandle: "in" | "out" | null;
    stylePath: (points: PenPoint[], closed?: boolean) => PenPath;
  },
) => {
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
  };
