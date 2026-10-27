import {
  evaluateTimelineItem,
  secondsToTime,
  timeToSeconds,
  type TimelineItem,
} from "@workspace/editor-core";
import {
  rasterizeDrawingItem,
  rasterizeShapeItem,
  rasterizeTextItem,
  rasterizeVectorItem,
} from "./layer-raster";
import type {
  CropRect,
  DrawCommand,
  SceneBuildInput,
  SceneFrame,
} from "./draw-list";

const activeAt = (item: TimelineItem, time: number) =>
  time >= timeToSeconds(item.range.start) &&
  time < timeToSeconds(item.range.start) + timeToSeconds(item.range.duration);

const itemCenter = (item: TimelineItem, width: number, height: number) => {
  const x = item.transform.position.x;
  const y = item.transform.position.y;
  return { x: x || width / 2, y: y || height / 2 };
};

const cropFromItem = (item: TimelineItem): CropRect => {
  const crop = item.masks.find((mask) => mask.id === "crop")?.data as
    | { left?: number; top?: number; right?: number; bottom?: number }
    | undefined;
  return {
    left: crop?.left ?? 0,
    top: crop?.top ?? 0,
    right: crop?.right ?? 0,
    bottom: crop?.bottom ?? 0,
  };
};

const sourceTimeFor = (item: TimelineItem, time: number) =>
  timeToSeconds(item.sourceRange?.start ?? secondsToTime(0)) +
  (time - timeToSeconds(item.range.start)) * (item.playbackRate ?? 1);

/**
 * Build an ordered draw list for one playhead time.
 * Media frames use hold-previous for scrub/play; exact mode requires ready frames.
 */
const MAX_COMPOSITION_DEPTH = 32;

export const buildSceneFrame = (input: SceneBuildInput): SceneFrame => {
  const {
    sequence,
    time,
    mode,
    resolution,
    background,
    assets,
    sequences,
    sequenceBackgrounds,
    hideDrawingAssetId,
    sharingAssetIds,
    onFrameDecoded,
  } = input;
  const visitedSequenceIds = input.visitedSequenceIds ?? new Set<string>();
  const compositionDepth = input.compositionDepth ?? MAX_COMPOSITION_DEPTH;
  const commands: DrawCommand[] = [];
  let mediaComplete = true;
  const holdPrevious = mode !== "exact";
  const pixelWidth = Math.max(1, Math.round(sequence.width * resolution));
  const pixelHeight = Math.max(1, Math.round(sequence.height * resolution));

  const tracks = [...sequence.tracks]
    .sort((a, b) => b.order - a.order)
    .filter((track) => track.visible && track.kind !== "audio");

  for (const track of tracks) {
    for (const sourceItem of [...track.items].sort((a, b) => {
      const delta =
        timeToSeconds(a.range.start) - timeToSeconds(b.range.start);
      return delta === 0 ? a.id.localeCompare(b.id) : delta;
    })) {
      const item = evaluateTimelineItem(sourceItem, time);
      if (!item.enabled || !activeAt(item, time) || item.kind === "transition")
        continue;
      if (
        hideDrawingAssetId &&
        item.kind === "drawing" &&
        item.assetId === hideDrawingAssetId
      )
        continue;

      const center = itemCenter(item, sequence.width, sequence.height);
      const rotation = (item.transform.rotation * Math.PI) / 180;
      const scaleX = item.transform.scale.x;
      const scaleY = item.transform.scale.y;
      const opacity = item.opacity;

      if (
        item.kind === "composition" &&
        item.sequenceId &&
        sequences &&
        compositionDepth > 0
      ) {
        const nestedId = item.sequenceId;
        if (visitedSequenceIds.has(nestedId)) continue;
        const nestedSequence = sequences.get(nestedId);
        if (!nestedSequence) continue;
        const nestedTime = sourceTimeFor(item, time);
        const nextVisited = new Set(visitedSequenceIds);
        if (sequence.id) nextVisited.add(sequence.id);
        nextVisited.add(nestedId);
        const nested = buildSceneFrame({
          sequence: nestedSequence,
          time: nestedTime,
          mode,
          resolution,
          background:
            sequenceBackgrounds?.get(nestedId) ?? background,
          assets,
          sequences,
          sequenceBackgrounds,
          hideDrawingAssetId,
          sharingAssetIds,
          onFrameDecoded,
          visitedSequenceIds: nextVisited,
          compositionDepth: compositionDepth - 1,
        });
        if (!nested.mediaComplete) mediaComplete = false;
        commands.push({
          kind: "composition",
          itemId: item.id,
          nested,
          nestedWidth: nestedSequence.width,
          nestedHeight: nestedSequence.height,
          centerX: center.x,
          centerY: center.y,
          rotation,
          scaleX,
          scaleY,
          opacity,
          effects: item.effects,
        });
        continue;
      }

      if (item.kind === "text" && item.text) {
        const raster = rasterizeTextItem(item);
        if (!raster) continue;
        commands.push({
          kind: "graphics",
          itemId: item.id,
          source: raster,
          width: raster.width,
          height: raster.height,
          centerX: center.x,
          centerY: center.y,
          rotation,
          scaleX,
          scaleY,
          opacity,
          effects: item.effects,
        });
        continue;
      }

      if (item.kind === "shape" && item.shape) {
        const raster = rasterizeShapeItem(item);
        if (!raster) continue;
        commands.push({
          kind: "graphics",
          itemId: item.id,
          source: raster,
          width: raster.width,
          height: raster.height,
          centerX: center.x,
          centerY: center.y,
          rotation,
          scaleX,
          scaleY,
          opacity,
          effects: item.effects,
        });
        continue;
      }

      if (item.kind === "vector" && item.vector) {
        const raster = rasterizeVectorItem(item, (assetId) => {
          const source = assets.get(assetId);
          return source?.stillImage ?? null;
        });
        if (!raster) continue;
        commands.push({
          kind: "graphics",
          itemId: item.id,
          source: raster,
          width: raster.width,
          height: raster.height,
          centerX: center.x,
          centerY: center.y,
          rotation,
          scaleX,
          scaleY,
          opacity,
          effects: item.effects,
        });
        continue;
      }

      if (item.kind === "drawing" && item.drawing?.points.length) {
        const raster = rasterizeDrawingItem(item);
        if (!raster) continue;
        commands.push({
          kind: "graphics",
          itemId: item.id,
          source: raster,
          width: raster.width,
          height: raster.height,
          centerX: center.x,
          centerY: center.y,
          rotation,
          scaleX,
          scaleY,
          opacity,
          effects: item.effects,
        });
        continue;
      }

      if (!item.assetId) continue;
      const asset = assets.get(item.assetId);
      if (!asset) continue;
      const crop = cropFromItem(item);
      const sourceTime = sourceTimeFor(item, time);

      // Interactive scrub/play: one HTMLVideoElement per asset (not when shared —
      // one element cannot show two source times). WebCodecs stays for exact/export.
      const sharing = sharingAssetIds?.has(item.assetId) ?? false;
      if (asset.videoPreview && mode !== "exact" && !sharing) {
        const preview = asset.videoPreview;
        const destWidth =
          asset.width * (1 - (crop.left + crop.right) / 100);
        const destHeight =
          asset.height * (1 - (crop.top + crop.bottom) / 100);
        if (mode === "play") {
          preview.syncPlay(sourceTime, item.playbackRate ?? 1);
        } else {
          void preview
            .syncScrub(sourceTime)
            .then((moved) => {
              if (moved) onFrameDecoded?.();
            })
            .catch(() => undefined);
        }
        if (preview.hasFrame()) {
          commands.push({
            kind: "media",
            itemId: item.id,
            assetId: item.assetId,
            source: preview.source(),
            sourceWidth: preview.sourceWidth(asset.width),
            sourceHeight: preview.sourceHeight(asset.height),
            destWidth: Math.max(1, destWidth),
            destHeight: Math.max(1, destHeight),
            crop,
            centerX: center.x,
            centerY: center.y,
            rotation,
            scaleX,
            scaleY,
            opacity,
            effects: item.effects,
          });
        } else {
          mediaComplete = false;
        }
        continue;
      }

      if (asset.frameSource) {
        const bitmap = asset.frameSource.frameAt(
          sourceTime,
          resolution,
          holdPrevious,
        );
        if (!bitmap) {
          mediaComplete = false;
          continue;
        }
        if (!asset.frameSource.isFrameReady(sourceTime, resolution))
          mediaComplete = mode === "exact" ? false : mediaComplete;
        const destWidth =
          asset.width * (1 - (crop.left + crop.right) / 100);
        const destHeight =
          asset.height * (1 - (crop.top + crop.bottom) / 100);
        commands.push({
          kind: "media",
          itemId: item.id,
          assetId: item.assetId,
          source: bitmap,
          sourceWidth: bitmap.width,
          sourceHeight: bitmap.height,
          destWidth: Math.max(1, destWidth),
          destHeight: Math.max(1, destHeight),
          crop,
          centerX: center.x,
          centerY: center.y,
          rotation,
          scaleX,
          scaleY,
          opacity,
          effects: item.effects,
        });

        if (
          mode !== "exact" &&
          !asset.frameSource.isFrameReady(sourceTime, resolution)
        ) {
          const sharing = sharingAssetIds?.has(item.assetId) ?? false;
          const request =
            mode === "scrub" && !sharing
              ? asset.frameSource.requestPreview(sourceTime, resolution)
              : asset.frameSource.requestFrame(sourceTime, resolution);
          void request
            .then(() => onFrameDecoded?.())
            .catch(() => undefined);
          if (mode === "play")
            asset.frameSource.prefetch(sourceTime, resolution);
        }
        continue;
      }

      const still = asset.stillImage;
      if (still?.complete) {
        const destWidth =
          still.naturalWidth * (1 - (crop.left + crop.right) / 100);
        const destHeight =
          still.naturalHeight * (1 - (crop.top + crop.bottom) / 100);
        commands.push({
          kind: "media",
          itemId: item.id,
          assetId: item.assetId,
          source: still,
          sourceWidth: still.naturalWidth,
          sourceHeight: still.naturalHeight,
          destWidth: Math.max(1, destWidth),
          destHeight: Math.max(1, destHeight),
          crop,
          centerX: center.x,
          centerY: center.y,
          rotation,
          scaleX,
          scaleY,
          opacity,
          effects: item.effects,
        });
      } else {
        mediaComplete = false;
      }
    }
  }

  return {
    time,
    mode,
    width: pixelWidth,
    height: pixelHeight,
    background,
    resolution,
    commands,
    mediaComplete,
  };
};

export { activeAt, sourceTimeFor };
