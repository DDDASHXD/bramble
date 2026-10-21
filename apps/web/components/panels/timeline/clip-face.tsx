"use client";
import React from "react";
import {
  evaluateKeyframes,
  secondsToTime,
  timeToSeconds,
  type Keyframe,
  type TimelineItem,
} from "@workspace/editor-core";

export const AudioWaveformPreview = ({
  peaks,
  samplesPerSecond,
  sourceStart,
  playbackRate,
  pixelsPerSecond,
  volume,
  volumeKeyframes,
  muted,
}: {
  peaks: Float32Array;
  samplesPerSecond: number;
  sourceStart: number;
  playbackRate: number;
  pixelsPerSecond: number;
  volume: number;
  volumeKeyframes?: Keyframe[];
  muted: boolean;
}) => {
  const canvas = React.useRef<HTMLCanvasElement>(null);
  React.useLayoutEffect(() => {
    const element = canvas.current;
    if (!element) return;
    const draw = () => {
      const bounds = element.getBoundingClientRect();
      const ratio = window.devicePixelRatio || 1;
      element.width = Math.max(1, Math.round(bounds.width * ratio));
      element.height = Math.max(1, Math.round(bounds.height * ratio));
      const context = element.getContext("2d");
      if (!context) return;
      context.clearRect(0, 0, element.width, element.height);
      context.fillStyle =
        getComputedStyle(element)
          .getPropertyValue("--timeline-clip-waveform")
          .trim() || "rgba(255,255,255,.42)";
      const center = element.height / 2;
      for (let x = 0; x < element.width; x += Math.max(1, Math.round(ratio))) {
        const timelineTime = x / ratio / pixelsPerSecond;
        const sourceTime = sourceStart + timelineTime * playbackRate;
        const evaluatedVolume = evaluateKeyframes(volumeKeyframes, timelineTime);
        const gain = muted
          ? 0
          : Math.max(0, typeof evaluatedVolume === "number" ? evaluatedVolume : volume);
        const peak =
          peaks[
            Math.min(
              peaks.length - 1,
              Math.max(0, Math.floor(sourceTime * samplesPerSecond)),
            )
          ] ?? 0;
        const amplitude = Math.min(center, peak * gain * center);
        context.fillRect(
          x,
          center - amplitude,
          Math.max(1, ratio),
          Math.max(1, amplitude * 2),
        );
      }
    };
    draw();
    const observer = new ResizeObserver(draw);
    observer.observe(element);
    const themeObserver = new MutationObserver(draw);
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    });
    return () => {
      observer.disconnect();
      themeObserver.disconnect();
    };
  }, [
    muted,
    peaks,
    pixelsPerSecond,
    playbackRate,
    samplesPerSecond,
    sourceStart,
    volume,
    volumeKeyframes,
  ]);
  return (
    <canvas
      ref={canvas}
      className="pointer-events-none absolute inset-1 z-[1] h-[calc(100%-0.5rem)] w-[calc(100%-0.5rem)]"
    />
  );
};

export const ClipFace = ({
  item,
  showThumbnail,
  pixelsPerSecond,
  thumbnail,
  waveform,
}: {
  item: TimelineItem;
  showThumbnail: boolean;
  pixelsPerSecond: number;
  thumbnail?: string;
  waveform?: { peaks: Float32Array; samplesPerSecond: number };
}) => {
  const hasThumb = Boolean(showThumbnail && thumbnail);
  return (
    <>
      {hasThumb && (
        <div className="pointer-events-none absolute bottom-1 left-1 top-1 z-0 aspect-video max-w-[4.5rem] overflow-hidden rounded-sm bg-black/40">
          {/* Blob/data URLs are local runtime media and cannot use next/image. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={thumbnail} alt="" className="size-full object-cover" />
        </div>
      )}
      {waveform && (
        <AudioWaveformPreview
          peaks={waveform.peaks}
          samplesPerSecond={waveform.samplesPerSecond}
          sourceStart={timeToSeconds(item.sourceRange?.start ?? secondsToTime(0))}
          playbackRate={item.playbackRate ?? 1}
          pixelsPerSecond={pixelsPerSecond}
          volume={item.audio?.volume ?? 1}
          volumeKeyframes={item.keyframes?.["audio.volume"]}
          muted={item.audio?.muted ?? false}
        />
      )}
      <p
        className={`pointer-events-none relative z-[2] truncate pr-3 pt-1.5 text-[10px] font-medium leading-tight text-[color:var(--timeline-clip-ink)] ${hasThumb ? "pl-[4.75rem]" : "pl-3"}`}
      >
        {item.name}
      </p>
      <p
        className={`pointer-events-none relative z-[2] text-[8px] leading-tight text-[color:var(--timeline-clip-ink-muted)] ${hasThumb ? "pl-[4.75rem]" : "pl-3"}`}
      >
        {timeToSeconds(item.range.duration).toFixed(1)}s
      </p>
    </>
  );
};
