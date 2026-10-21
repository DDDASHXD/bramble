"use client";
/* eslint-disable react-hooks/refs -- video preview fallback reads live element refs */

import React from "react";
import {
  sequenceBackgroundPaint,
  sequenceClearColor,
  type Sequence,
} from "@workspace/editor-core";
import { ensureTextFontsLoaded } from "@/lib/google-fonts";
import {
  isSvgMedia,
  SequenceCompositor,
  VideoElementPreview,
  type CompositorAsset,
} from "@workspace/renderer";
import type { PlayerTab, RuntimeAsset, Workflow } from "../../media-workflow";

export const useCompositorHost = ({
  canvasRef,
  assets,
  sequence,
  rootSequence,
  projectSequences,
  projectBackground,
  exporting,
  sessionPlaybackResolution,
  playerTab,
  vectorAssetId,
  playhead,
  playing,
  registerCanvas,
  registerCompositeSnapshot,
  registerFrameRenderer,
  registerExportSetup,
  registerExportTeardown,
}: {
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  assets: Map<string, RuntimeAsset>;
  sequence: Sequence | null;
  rootSequence: Sequence | null;
  projectSequences: Sequence[];
  projectBackground: string;
  exporting: boolean;
  sessionPlaybackResolution: number;
  playerTab: PlayerTab;
  vectorAssetId: string | null;
  playhead: number;
  playing: boolean;
  registerCanvas: Workflow["registerCanvas"];
  registerCompositeSnapshot: Workflow["registerCompositeSnapshot"];
  registerFrameRenderer: Workflow["registerFrameRenderer"];
  registerExportSetup: Workflow["registerExportSetup"];
  registerExportTeardown: Workflow["registerExportTeardown"];
}) => {
  // During export, always composite Main (`sequences[0]`), not a nested edit context.
  // `exportLocked` holds that choice across React races while FFmpeg loads.
  const exportLockedRef = React.useRef(false);
  const [exportLocked, setExportLocked] = React.useState(false);
  const compositor = React.useRef<SequenceCompositor | null>(null);
  const videoPreviewFallback = React.useRef(new Map<string, VideoElementPreview>());
  const compositeSequence =
    exporting || exportLocked ? (rootSequence ?? sequence) : sequence;
  const background = compositeSequence
    ? sequenceClearColor({
        background: compositeSequence.background ?? projectBackground,
        transparentBackground: compositeSequence.transparentBackground ?? false,
      })
    : projectBackground;
  const showTransparencyCheckers =
    Boolean(compositeSequence?.transparentBackground) && !exporting && !exportLocked;
  const sequenceWidth = sequence?.width ?? 1920;
  const sequenceHeight = sequence?.height ?? 1080;
  const exportWidth = compositeSequence?.width ?? sequenceWidth;
  const exportHeight = compositeSequence?.height ?? sequenceHeight;
  const exportActive = exporting || exportLocked;
  const playbackResolution = exportActive ? 1 : sessionPlaybackResolution;
  const canvasWidth = Math.max(
    1,
    Math.round((exportActive ? exportWidth : sequenceWidth) * playbackResolution),
  );
  const canvasHeight = Math.max(
    1,
    Math.round((exportActive ? exportHeight : sequenceHeight) * playbackResolution),
  );
  const prepareFrame = React.useCallback(async (time: number) => {
    await compositor.current?.renderExact(time);
  }, []);
  React.useEffect(() => {
    const engine = new SequenceCompositor();
    compositor.current = engine;
    engine.attach(canvasRef.current);
    registerCanvas(canvasRef.current);
    registerCompositeSnapshot(() => engine.getSnapshotCanvas());
    registerFrameRenderer(prepareFrame);
    return () => {
      engine.attach(null);
      engine.dispose();
      if (compositor.current === engine) compositor.current = null;
      registerCanvas(null);
      registerCompositeSnapshot(null);
      registerFrameRenderer(null);
    };
  }, [
    canvasRef,
    prepareFrame,
    registerCanvas,
    registerCompositeSnapshot,
    registerFrameRenderer,
  ]);
  React.useEffect(
    () => () => {
      videoPreviewFallback.current.forEach((preview) => preview.dispose());
      videoPreviewFallback.current.clear();
    },
    [],
  );
  const compositorAssets = React.useMemo(() => {
    const map = new Map<string, CompositorAsset>();
    const living = new Set<string>();
    for (const [id, runtime] of assets) {
      living.add(id);
      let videoPreview = runtime.videoPreview;
      if (!videoPreview && runtime.file.type.startsWith("video/")) {
        videoPreview = videoPreviewFallback.current.get(id);
        if (!videoPreview) {
          videoPreview = VideoElementPreview.create(runtime.url);
          videoPreviewFallback.current.set(id, videoPreview);
        }
      }
      map.set(id, {
        id,
        width: runtime.width,
        height: runtime.height,
        url: runtime.url,
        fileType: isSvgMedia(runtime.file) ? "image/svg+xml" : runtime.file.type,
        frameSource: runtime.frameSource,
        videoPreview,
      });
    }
    for (const [id, preview] of videoPreviewFallback.current) {
      if (!living.has(id)) {
        preview.dispose();
        videoPreviewFallback.current.delete(id);
      }
    }
    return map;
  }, [assets]);
  const applyMainSequenceConfig = React.useCallback(() => {
    const main = projectSequences[0] ?? rootSequence ?? sequence;
    if (!main || !compositor.current) return;
    const sequences = new Map(
      projectSequences.map((entry) => [
        entry.id,
        {
          id: entry.id,
          width: entry.width,
          height: entry.height,
          tracks: entry.tracks,
        },
      ]),
    );
    const sequenceBackgrounds = new Map(
      projectSequences.map((entry) => [
        entry.id,
        sequenceBackgroundPaint(
          {
            background: entry.background ?? projectBackground,
            transparentBackground: entry.transparentBackground ?? false,
          },
          projectBackground,
        ),
      ]),
    );
    compositor.current.setConfig({
      sequence: {
        id: main.id,
        width: main.width,
        height: main.height,
        tracks: main.tracks,
      },
      sequences,
      sequenceBackgrounds,
      assets: compositorAssets,
      background: sequenceBackgroundPaint(
        {
          background: main.background ?? projectBackground,
          transparentBackground: main.transparentBackground ?? false,
        },
        projectBackground,
      ),
      resolution: 1,
      hideDrawingAssetId: null,
    });
  }, [compositorAssets, projectBackground, projectSequences, rootSequence, sequence]);
  React.useEffect(() => {
    registerExportSetup(() => {
      exportLockedRef.current = true;
      setExportLocked(true);
      applyMainSequenceConfig();
    });
    registerExportTeardown(() => {
      exportLockedRef.current = false;
      setExportLocked(false);
    });
    return () => {
      registerExportSetup(null);
      registerExportTeardown(null);
    };
  }, [applyMainSequenceConfig, registerExportSetup, registerExportTeardown]);
  React.useEffect(() => {
    // While encode is locked, never let scrub/store updates point at a nested sequence.
    const paintSequence =
      exportLockedRef.current || exporting || exportLocked
        ? (projectSequences[0] ?? rootSequence ?? compositeSequence)
        : compositeSequence;
    const paintBackground = paintSequence
      ? sequenceBackgroundPaint(
          {
            background: paintSequence.background ?? projectBackground,
            transparentBackground: paintSequence.transparentBackground ?? false,
          },
          projectBackground,
        )
      : background;
    const sequences = new Map(
      projectSequences.map((entry) => [
        entry.id,
        {
          id: entry.id,
          width: entry.width,
          height: entry.height,
          tracks: entry.tracks,
        },
      ]),
    );
    const sequenceBackgrounds = new Map(
      projectSequences.map((entry) => [
        entry.id,
        sequenceBackgroundPaint(
          {
            background: entry.background ?? projectBackground,
            transparentBackground: entry.transparentBackground ?? false,
          },
          projectBackground,
        ),
      ]),
    );
    compositor.current?.setConfig({
      sequence: paintSequence
        ? {
            id: paintSequence.id,
            width: paintSequence.width,
            height: paintSequence.height,
            tracks: paintSequence.tracks,
          }
        : null,
      sequences,
      sequenceBackgrounds,
      assets: compositorAssets,
      background: paintBackground,
      resolution:
        exportLockedRef.current || exporting || exportLocked ? 1 : playbackResolution,
      hideDrawingAssetId:
        exportLockedRef.current || exporting || exportLocked
          ? null
          : playerTab === "vector" && vectorAssetId
            ? vectorAssetId
            : null,
    });
  }, [
    background,
    compositeSequence,
    compositorAssets,
    exportLocked,
    exporting,
    playbackResolution,
    playerTab,
    projectBackground,
    projectSequences,
    rootSequence,
    vectorAssetId,
  ]);
  React.useEffect(() => {
    compositor.current?.setPlayhead(playhead, playing ? "play" : "scrub");
  }, [playhead, playing]);
  React.useEffect(() => {
    if (!sequence) return;
    const families = sequence.tracks.flatMap((track) =>
      track.items.flatMap((item) =>
        item.kind === "text" && item.text
          ? [
              {
                family: item.text.style.fontFamily,
                weight: item.text.style.fontWeight,
              },
            ]
          : [],
      ),
    );
    if (!families.length) return;
    let cancelled = false;
    void ensureTextFontsLoaded(families).then(() => {
      if (!cancelled)
        compositor.current?.setPlayhead(playhead, playing ? "play" : "scrub");
    });
    return () => {
      cancelled = true;
    };
  }, [playhead, sequence, playing]);
  return { showTransparencyCheckers, canvasWidth, canvasHeight };
};
