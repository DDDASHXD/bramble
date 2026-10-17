"use client";

import React from "react";
import {
  dbToMeterUnit,
  linearToDb,
  METER_FLOOR_DB,
  playbackAudioBus,
} from "@/lib/playback-audio-bus";

const SCALE_MARKS = [0, -3, -6, -9, -12, -15, -18, -21, -24, -27, -30, -33, -36] as const;
const WARNING_DB = -18;
const DANGER_DB = -6;
const SAFE_COLOR = "#3dce5a";
const WARNING_COLOR = "#e6c84a";
const FALLBACK_DANGER = "#fb222f";
/** Per-frame fall toward silence after playback stops. */
const RELEASE = 0.1;
const IDLE_EPSILON = 0.0004;

const resolveCssColor = (element: Element, property: string, fallback: string) => {
  const value = getComputedStyle(element).getPropertyValue(property).trim();
  return value || fallback;
};

const fillColorForDb = (db: number, danger: string): string => {
  if (db >= DANGER_DB) return danger;
  if (db >= WARNING_DB) return WARNING_COLOR;
  return SAFE_COLOR;
};

const releaseTowardZero = (current: number): number => {
  const next = current * (1 - RELEASE);
  return next < IDLE_EPSILON ? 0 : next;
};

const hasLiveSignal = (levels: {
  left: number;
  right: number;
  peakLeft: number;
  peakRight: number;
}) =>
  levels.left > IDLE_EPSILON ||
  levels.right > IDLE_EPSILON ||
  levels.peakLeft > IDLE_EPSILON ||
  levels.peakRight > IDLE_EPSILON;

const AudioMeter = () => {
  const rootRef = React.useRef<HTMLDivElement>(null);
  const canvasRef = React.useRef<HTMLCanvasElement>(null);
  const frameRef = React.useRef(0);
  const displayRef = React.useRef({
    left: 0,
    right: 0,
    peakLeft: 0,
    peakRight: 0,
  });

  React.useEffect(() => {
    const canvas = canvasRef.current;
    const root = rootRef.current;
    if (!canvas || !root) return;

    const draw = () => {
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        frameRef.current = requestAnimationFrame(draw);
        return;
      }

      const dpr = window.devicePixelRatio || 1;
      const cssWidth = canvas.clientWidth;
      const cssHeight = canvas.clientHeight;
      if (cssWidth > 0 && cssHeight > 0) {
        const pixelWidth = Math.round(cssWidth * dpr);
        const pixelHeight = Math.round(cssHeight * dpr);
        if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
          canvas.width = pixelWidth;
          canvas.height = pixelHeight;
        }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, cssWidth, cssHeight);

        const danger = resolveCssColor(root, "--destructive", FALLBACK_DANGER);
        const target = playbackAudioBus.getLevels();
        const display = displayRef.current;
        if (hasLiveSignal(target)) {
          // Follow the bus exactly while audio is active — no ballistics.
          display.left = target.left;
          display.right = target.right;
          display.peakLeft = target.peakLeft;
          display.peakRight = target.peakRight;
        } else {
          // Ease bars/peaks down when playback stops (bus snaps to silence).
          display.left = releaseTowardZero(display.left);
          display.right = releaseTowardZero(display.right);
          display.peakLeft = releaseTowardZero(display.peakLeft);
          display.peakRight = releaseTowardZero(display.peakRight);
        }

        const gutter = 1;
        const barWidth = (cssWidth - gutter) / 2;
        const channels = [
          { level: display.left, peak: display.peakLeft, x: 0 },
          { level: display.right, peak: display.peakRight, x: barWidth + gutter },
        ] as const;

        ctx.fillStyle = "rgba(128, 128, 128, 0.08)";
        ctx.fillRect(0, 0, cssWidth, cssHeight);

        for (const channel of channels) {
          const db = linearToDb(channel.level);
          const unit = dbToMeterUnit(db, METER_FLOOR_DB);
          const height = Math.max(0, Math.round(unit * cssHeight));
          if (height > 0) {
            const gradient = ctx.createLinearGradient(0, cssHeight, 0, 0);
            gradient.addColorStop(0, fillColorForDb(METER_FLOOR_DB, danger));
            gradient.addColorStop(
              dbToMeterUnit(WARNING_DB, METER_FLOOR_DB),
              fillColorForDb(WARNING_DB - 0.01, danger),
            );
            gradient.addColorStop(
              dbToMeterUnit(WARNING_DB, METER_FLOOR_DB),
              fillColorForDb(WARNING_DB, danger),
            );
            gradient.addColorStop(
              dbToMeterUnit(DANGER_DB, METER_FLOOR_DB),
              fillColorForDb(DANGER_DB - 0.01, danger),
            );
            gradient.addColorStop(
              dbToMeterUnit(DANGER_DB, METER_FLOOR_DB),
              fillColorForDb(DANGER_DB, danger),
            );
            gradient.addColorStop(1, fillColorForDb(0, danger));
            ctx.fillStyle = gradient;
            ctx.fillRect(channel.x, cssHeight - height, barWidth, height);
          }

          const peakDb = linearToDb(channel.peak);
          const peakUnit = dbToMeterUnit(peakDb, METER_FLOOR_DB);
          if (peakUnit > 0.01) {
            const peakY = cssHeight - peakUnit * cssHeight;
            ctx.fillStyle = fillColorForDb(peakDb, danger);
            ctx.fillRect(channel.x, Math.max(0, peakY - 1), barWidth, 2);
          }
        }
      }

      frameRef.current = requestAnimationFrame(draw);
    };

    frameRef.current = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frameRef.current);
  }, []);

  return (
    <div
      ref={rootRef}
      className="flex h-full w-14 shrink-0 flex-col border border-border bg-card"
      aria-label="Audio levels"
      role="meter"
      aria-valuemin={METER_FLOOR_DB}
      aria-valuemax={0}
    >
      <div className="flex min-h-0 flex-1 items-stretch gap-1 px-1 pt-1.5 pb-3">
        <div className="relative min-h-0 flex-1 overflow-hidden rounded-[1px] bg-background/80">
          <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />
        </div>
        <div className="relative w-4 shrink-0 select-none">
          {SCALE_MARKS.map((db) => {
            const top = `${(1 - dbToMeterUnit(db, METER_FLOOR_DB)) * 100}%`;
            return (
              <div
                key={db}
                className="absolute right-0 flex -translate-y-1/2 items-center gap-0.5"
                style={{ top }}
              >
                <span className="h-px w-1 bg-muted-foreground/70" />
                <span className="font-mono text-[7px] leading-none text-muted-foreground">
                  {db === 0 ? "0" : `${db}`}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export default AudioMeter;
