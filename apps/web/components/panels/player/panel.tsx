"use client";

import React from "react";
import {
  evaluateTimelineItem,
  selectActiveSequence,
  selectFocusedItem,
  selectRootSequence,
  secondsToTime,
  timeToSeconds,
} from "@workspace/editor-core";
import { useEditorSelector, useEditorStore } from "@workspace/editor-core/react";
import type { ActiveSnapLines } from "@/lib/canvas-snapping";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@workspace/ui/components/tabs";
import { useMediaWorkflow, type PlayerTab } from "../../media-workflow";
import { VectorEditor } from "../vector-editor";
import { useCompositorHost } from "./compositor-host";
import { useCanvasGestures } from "./gestures";
import { usePlaybackAudio } from "./playback-audio";
import { Stage } from "./stage";
import { Transport } from "./transport";

const resolvePlayerTab = (value: string): PlayerTab =>
  value === "preview" ? "preview" : value === "vector" ? "vector" : "timeline";

const Player = () => {
  const store = useEditorStore();
  const sequence = useEditorSelector(selectActiveSequence);
  const rootSequence = useEditorSelector(selectRootSequence);
  const focused = useEditorSelector(selectFocusedItem);
  const projectAssets = useEditorSelector((state) => state.project?.assets);
  const projectSequences = useEditorSelector((state) => state.project?.sequences ?? []);
  const session = useEditorSelector((s) => s.session);
  const projectBackground = useEditorSelector(
    (s) => s.project?.settings.background ?? "#000000",
  );
  const {
    assets,
    previewAssetId,
    vectorAssetId,
    playerTab,
    setPlayerTab,
    openVectorEditor,
    registerCanvas,
    registerCompositeSnapshot,
    registerFrameRenderer,
    registerExportSetup,
    registerExportTeardown,
    exporting,
    shapeToolPreset,
    addShape,
    addText,
    addDrawing,
    patchItem,
  } = useMediaWorkflow();
  const [marquee, setMarquee] = React.useState<{
    left: number;
    top: number;
    right: number;
    bottom: number;
  } | null>(null);
  const [activeSnap, setActiveSnap] = React.useState<ActiveSnapLines | null>(null);
  const canvasRef = React.useRef<HTMLCanvasElement>(null);
  const stageRef = React.useRef<HTMLDivElement>(null);
  const raf = React.useRef(0);
  const previewAsset = previewAssetId ? assets.get(previewAssetId) : undefined;
  const duration = Math.max(
    0,
    ...(sequence?.tracks.flatMap((track) =>
      track.items.map(
        (item) => timeToSeconds(item.range.start) + timeToSeconds(item.range.duration),
      ),
    ) ?? [0]),
  );
  const playhead = timeToSeconds(session.playhead);
  const sequenceFrameRate = sequence
    ? sequence.frameRate.numerator / sequence.frameRate.denominator
    : 25;
  const sequenceWidth = sequence?.width ?? 1920;
  const sequenceHeight = sequence?.height ?? 1080;
  const focusedAtPlayhead = focused
    ? evaluateTimelineItem(focused, playhead)
    : undefined;

  usePlaybackAudio({
    assets,
    sequence,
    projectSequences,
    playhead,
    playing: session.playing,
    sequenceFrameRate,
  });
  const { showTransparencyCheckers, canvasWidth, canvasHeight } = useCompositorHost({
    canvasRef,
    assets,
    sequence,
    rootSequence,
    projectSequences,
    projectBackground,
    exporting,
    sessionPlaybackResolution: session.playbackResolution,
    playerTab,
    vectorAssetId,
    playhead,
    playing: session.playing,
    registerCanvas,
    registerCompositeSnapshot,
    registerFrameRenderer,
    registerExportSetup,
    registerExportTeardown,
  });
  React.useEffect(() => {
    if (!session.playing) {
      cancelAnimationFrame(raf.current);
      return;
    }
    let startedAt = performance.now();
    let origin = timeToSeconds(store.getState().session.playhead);
    let lastWritten = origin;
    const frameRate = sequence
      ? sequence.frameRate.numerator / sequence.frameRate.denominator
      : 25;
    const seekThreshold = 0.75 / frameRate;
    let displayedFrame = Math.floor(origin * frameRate);
    const tick = (now: number) => {
      const sessionHead = timeToSeconds(store.getState().session.playhead);
      if (Math.abs(sessionHead - lastWritten) > seekThreshold) {
        startedAt = now;
        origin = sessionHead;
        lastWritten = sessionHead;
        displayedFrame = Math.floor(origin * frameRate);
      }
      const elapsedPlayhead = origin + (now - startedAt) / 1000;
      if (duration <= 0) {
        store.updateSession({ playing: false, playhead: secondsToTime(0) });
        return;
      }
      if (elapsedPlayhead >= duration && !session.loopPlayback) {
        store.updateSession({ playing: false, playhead: secondsToTime(duration) });
        return;
      }
      const next = session.loopPlayback ? elapsedPlayhead % duration : elapsedPlayhead;
      const frame = Math.floor(next * frameRate);
      if (frame !== displayedFrame) {
        displayedFrame = frame;
        lastWritten = frame / frameRate;
        store.updateSession({ playhead: secondsToTime(lastWritten) });
      }
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [duration, sequence, session.loopPlayback, session.playing, store]);
  const gestures = useCanvasGestures({
    store,
    canvasRef,
    sequence,
    playhead,
    assets,
    projectAssets,
    projectSequences,
    focusedAtPlayhead,
    selectedItemIds: session.selectedItemIds,
    patchItem,
    setActiveSnap,
    setMarquee,
  });
  React.useEffect(() => {
    if (focused?.kind === "drawing" && focused.assetId) {
      openVectorEditor(focused.assetId);
    }
  }, [focused?.assetId, focused?.id, focused?.kind, openVectorEditor]);

  return (
    <Tabs
      value={playerTab}
      onValueChange={(value) => setPlayerTab(resolvePlayerTab(value))}
      className="h-full w-full"
    >
      <TabsList className="shrink-0">
        <TabsTrigger value="timeline">Timeline</TabsTrigger>
        <TabsTrigger value="preview">Preview</TabsTrigger>
        <TabsTrigger value="vector">Vector</TabsTrigger>
      </TabsList>
      <TabsContent
        value="timeline"
        keepMounted
        className="min-h-0 rounded-sm rounded-tl-none"
      >
        <div className="flex h-full w-full flex-col gap-0.5">
          <Stage
            stageRef={stageRef}
            canvasRef={canvasRef}
            canvasWidth={canvasWidth}
            canvasHeight={canvasHeight}
            showTransparencyCheckers={showTransparencyCheckers}
            sequence={sequence}
            sequenceWidth={sequenceWidth}
            sequenceHeight={sequenceHeight}
            playerTab={playerTab}
            showRulers={session.showRulers}
            canvasFit={session.canvasFit}
            canvasZoom={session.canvasZoom}
            canvasPan={session.canvasPan}
            canvasGuides={session.canvasGuides}
            snapping={session.snapping}
            activeTool={session.activeTool}
            activeSnap={activeSnap}
            onActiveSnapChange={setActiveSnap}
            store={store}
            shapeToolPreset={shapeToolPreset}
            addShape={addShape}
            addText={addText}
            addDrawing={addDrawing}
            gestures={gestures}
            focusedAtPlayhead={focusedAtPlayhead}
            playhead={playhead}
            marquee={marquee}
          />
          <Transport
            playhead={playhead}
            duration={duration}
            sequenceFrameRate={sequenceFrameRate}
            sequence={sequence}
            playing={session.playing}
            loopPlayback={session.loopPlayback}
            playbackResolution={session.playbackResolution}
            store={store}
          />
        </div>
      </TabsContent>
      <TabsContent
        value="preview"
        className="min-h-0 overflow-hidden rounded-sm bg-black"
      >
        <div className="flex h-full w-full items-center justify-center overflow-hidden bg-black">
          {previewAsset ? (
            previewAsset.file.type.startsWith("video/") ? (
              <video
                key={previewAssetId}
                src={previewAsset.url}
                controls
                autoPlay
                width={previewAsset.width}
                height={previewAsset.height}
                className="max-h-full max-w-full object-contain"
                style={{
                  aspectRatio: `${previewAsset.width} / ${previewAsset.height}`,
                }}
              />
            ) : previewAsset.file.type.startsWith("audio/") ? (
              <audio key={previewAssetId} src={previewAsset.url} controls autoPlay />
            ) : (
              // Blob URLs are local runtime media and cannot use next/image.
              // eslint-disable-next-line @next/next/no-img-element
              <img
                key={previewAssetId}
                src={previewAsset.url}
                alt={previewAsset.file.name}
                width={previewAsset.width}
                height={previewAsset.height}
                className="max-h-full max-w-full object-contain"
                style={{
                  aspectRatio: `${previewAsset.width} / ${previewAsset.height}`,
                }}
              />
            )
          ) : null}
        </div>
      </TabsContent>
      <TabsContent
        value="vector"
        keepMounted
        className="min-h-0 overflow-hidden rounded-sm rounded-tl-none"
      >
        <VectorEditor />
      </TabsContent>
    </Tabs>
  );
};

export default Player;
