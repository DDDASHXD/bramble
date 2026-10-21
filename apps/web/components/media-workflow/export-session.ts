"use client";

import React from "react";
import {
  clipTransitionFades,
  secondsToTime,
  selectRootSequence,
  timeToSeconds,
  type EditorStore,
  type Sequence,
  type SequenceId,
} from "@workspace/editor-core";
import {
  encodeCanvas as encodeRenderedCanvas,
  exportStill,
  playbackAudioBus,
  type ExportAudioClip,
  type FfmpegClient,
} from "@workspace/renderer";
import type { RuntimeAsset } from "./types";

export const useExportSession = ({
  store,
  assetsRef,
}: {
  store: EditorStore;
  assetsRef: React.RefObject<Map<string, RuntimeAsset>>;
}) => {
  const [exporting, setExporting] = React.useState(false);
  const [exportProgress, setExportProgress] = React.useState(0);
  const [exportStatus, setExportStatus] = React.useState("");
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const compositeSnapshotRef = React.useRef<
    (() => HTMLCanvasElement | null) | null
  >(null);
  const frameRendererRef = React.useRef<((time: number) => Promise<void>) | null>(null);
  const exportSetupRef = React.useRef<(() => void) | null>(null);
  const exportTeardownRef = React.useRef<(() => void) | null>(null);
  const exportAbortRef = React.useRef<AbortController | null>(null);
  const ffmpegRef = React.useRef<FfmpegClient | null>(null);

  const cancelExport = React.useCallback(() => {
    const controller = exportAbortRef.current;
    if (!controller) {
      if (!ffmpegRef.current) return;
      setExportStatus("Cancelling media operation…");
      ffmpegRef.current.terminate();
      ffmpegRef.current = null;
      setExporting(false);
      return;
    }
    if (controller.signal.aborted) return;
    setExportStatus("Cancelling export…");
    controller.abort();
    ffmpegRef.current?.terminate();
    ffmpegRef.current = null;
  }, []);

  const encodeCanvas = React.useCallback(
    async (
      canvas: HTMLCanvasElement,
      duration: number,
      frameRate: number,
      signal: AbortSignal,
      options?: {
        format?: "mp4" | "gif";
        width?: number;
        height?: number;
        quality?: number;
        fileName?: string;
        gifColors?: number;
        gifDither?: "none" | "bayer" | "sierra2_4a";
        audioClips?: ExportAudioClip[];
      },
    ) => {
      setExporting(true);
      setExportProgress(0);
      setExportStatus("Loading video encoder…");
      try {
        await encodeRenderedCanvas(
          canvas,
          duration,
          frameRate,
          async (time) => {
            await frameRendererRef.current?.(time);
          },
          signal,
          {
            ...options,
            onProgress: (progress, status) => {
              setExportProgress(progress);
              setExportStatus(status);
            },
            onClient: (client) => {
              ffmpegRef.current = client;
            },
            prepareFrames: () => {
              exportSetupRef.current?.();
            },
            releaseClient: (client) => {
              if (ffmpegRef.current === client) {
                client.terminate();
                ffmpegRef.current = null;
              }
              exportTeardownRef.current?.();
              setExporting(false);
            },
          },
        );
      } catch (error) {
        setExporting(false);
        throw error;
      }
    },
    [],
  );

  const registerCanvas = React.useCallback((canvas: HTMLCanvasElement | null) => {
    canvasRef.current = canvas;
  }, []);

  const registerFrameRenderer = React.useCallback(
    (renderer: ((time: number) => Promise<void>) | null) => {
      frameRendererRef.current = renderer;
    },
    [],
  );

  const registerExportSetup = React.useCallback((setup: (() => void) | null) => {
    exportSetupRef.current = setup;
  }, []);

  const registerExportTeardown = React.useCallback(
    (teardown: (() => void) | null) => {
      exportTeardownRef.current = teardown;
    },
    [],
  );

  const getTimelineCanvas = React.useCallback(() => {
    // Prefer the compositor's off-DOM snapshot — the Timeline display canvas is
    // often empty while its tab panel is `hidden` (Vector / Preview).
    const snapshot = compositeSnapshotRef.current?.() ?? null;
    if (snapshot && snapshot.width > 0 && snapshot.height > 0) return snapshot;
    return canvasRef.current;
  }, []);

  const registerCompositeSnapshot = React.useCallback(
    (getter: (() => HTMLCanvasElement | null) | null) => {
      compositeSnapshotRef.current = getter;
    },
    [],
  );

  const collectExportAudioClips = React.useCallback(
    (
      host: Sequence,
      options: {
        gain?: number;
        muted?: boolean;
        visited?: Set<SequenceId>;
        rateScale?: number;
        /** Map a time on `host` onto the export (root) timeline. */
        mapTime?: (hostSeconds: number) => number;
      } = {},
    ): ExportAudioClip[] => {
      const gain = options.gain ?? 1;
      const muted = options.muted ?? false;
      const visited = options.visited ?? new Set<SequenceId>();
      const rateScale = options.rateScale ?? 1;
      const mapTime = options.mapTime ?? ((time: number) => time);
      if (visited.has(host.id)) return [];
      visited.add(host.id);
      const project = store.getState().project;
      const clips: ExportAudioClip[] = [];
      for (const track of host.tracks) {
        if (track.muted) continue;
        for (const item of track.items) {
          if (!item.enabled) continue;
          if (item.kind === "composition" && item.sequenceId) {
            const nested = project?.sequences.find(
              (candidate) => candidate.id === item.sequenceId,
            );
            if (!nested) continue;
            const nestedGain = gain * Math.max(0, item.audio?.volume ?? 1);
            const nestedMuted = muted || (item.audio?.muted ?? false);
            if (nestedMuted) continue;
            const itemStart = timeToSeconds(item.range.start);
            const itemRate = Math.max(0.05, item.playbackRate ?? 1);
            const sourceStart = timeToSeconds(
              item.sourceRange?.start ?? secondsToTime(0),
            );
            clips.push(
              ...collectExportAudioClips(nested, {
                gain: nestedGain,
                muted: nestedMuted,
                visited: new Set(visited),
                rateScale: rateScale * itemRate,
                mapTime: (nestedSeconds) => {
                  const local = (nestedSeconds - sourceStart) / itemRate;
                  return mapTime(itemStart + local);
                },
              }),
            );
            continue;
          }
          if (!item.assetId || item.audio?.muted || muted) continue;
          const runtime = assetsRef.current.get(item.assetId);
          if (!runtime?.waveform) continue;
          const fades = clipTransitionFades(track, item);
          const start = timeToSeconds(item.range.start);
          const end = start + timeToSeconds(item.range.duration);
          const timelineStart = mapTime(start);
          const timelineEnd = mapTime(end);
          clips.push({
            file: runtime.file,
            timelineStart,
            timelineDuration: Math.max(0.001, timelineEnd - timelineStart),
            sourceStart: timeToSeconds(
              item.sourceRange?.start ?? secondsToTime(0),
            ),
            playbackRate: (item.playbackRate ?? 1) * rateScale,
            volume: Math.max(0, (item.audio?.volume ?? 1) * gain),
            fadeIn: fades.fadeIn,
            fadeOut: fades.fadeOut,
          });
        }
      }
      return clips;
    },
    [assetsRef, store],
  );

  const exportProject = React.useCallback(
    async (options?: {
      format?: "mp4" | "gif";
      width?: number;
      height?: number;
      fps?: number;
      quality?: number;
      fileName?: string;
      gifColors?: number;
      gifDither?: "none" | "bayer" | "sierra2_4a";
    }) => {
      const canvas = canvasRef.current;
      const state = store.getState();
      // Always encode the root/main sequence, not a nested editing context.
      const sequence = selectRootSequence(state);
      if (!canvas || !sequence || exporting) return;
      const duration = Math.max(
        0,
        ...sequence.tracks.flatMap((track) =>
          track.items.map(
            (item) =>
              timeToSeconds(item.range.start) + timeToSeconds(item.range.duration),
          ),
        ),
      );
      if (duration <= 0) return;
      const controller = new AbortController();
      exportAbortRef.current = controller;
      setExporting(true);
      const sequenceFrameRate =
        sequence.frameRate.numerator / sequence.frameRate.denominator;
      const gifScale = Math.min(1, 640 / sequence.width);
      const effectiveOptions =
        options?.format === "gif"
          ? {
              width: Math.round(sequence.width * gifScale),
              height: Math.round(sequence.height * gifScale),
              fps: Math.min(15, sequenceFrameRate),
              gifColors: 128,
              gifDither: "sierra2_4a" as const,
              ...options,
            }
          : {
              ...options,
              audioClips: collectExportAudioClips(sequence),
            };
      const frameRate = effectiveOptions?.fps ?? sequenceFrameRate;
      store.updateSession({ playhead: secondsToTime(0), playing: false });
      try {
        // Synchronously point the compositor at Main before any frames encode.
        // Do not rely on React `exporting` re-renders — those race FFmpeg startup.
        exportSetupRef.current?.();
        await encodeCanvas(
          canvas,
          duration,
          frameRate,
          controller.signal,
          effectiveOptions,
        );
      } catch (error) {
        if (!controller.signal.aborted) throw error;
      } finally {
        if (exportAbortRef.current === controller) exportAbortRef.current = null;
        store.updateSession({ playing: false });
      }
    },
    [collectExportAudioClips, encodeCanvas, exporting, store],
  );

  const resumeAudio = React.useCallback(() => {
    void playbackAudioBus.resume();
  }, []);

  const exportFrame = React.useCallback(async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const controller = new AbortController();
    exportAbortRef.current = controller;
    setExporting(true);
    try {
      await exportStill(
        canvas,
        async () => {
          await frameRendererRef.current?.(
            timeToSeconds(store.getState().session.playhead),
          );
        },
        controller.signal,
        {
          onProgress: (progress, status) => {
            setExportProgress(progress);
            setExportStatus(status);
          },
        },
      );
    } catch (error) {
      if (!controller.signal.aborted) throw error;
    } finally {
      if (exportAbortRef.current === controller) exportAbortRef.current = null;
      setExporting(false);
    }
  }, [store]);

  return {
    exporting,
    exportProgress,
    exportStatus,
    cancelExport,
    registerCanvas,
    registerFrameRenderer,
    registerExportSetup,
    registerExportTeardown,
    getTimelineCanvas,
    registerCompositeSnapshot,
    exportProject,
    exportFrame,
    resumeAudio,
  };
};
