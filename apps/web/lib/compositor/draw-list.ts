import type { EffectInstance, Paint, TimelineItem } from "@workspace/editor-core";

export type PlayheadMode = "scrub" | "play" | "exact";

export type CropRect = {
  left: number;
  top: number;
  right: number;
  bottom: number;
};

export type MediaDrawCommand = {
  kind: "media";
  itemId: string;
  assetId: string;
  source: CanvasImageSource;
  sourceWidth: number;
  sourceHeight: number;
  destWidth: number;
  destHeight: number;
  crop: CropRect;
  centerX: number;
  centerY: number;
  rotation: number;
  scaleX: number;
  scaleY: number;
  opacity: number;
  effects: EffectInstance[] | undefined;
};

export type GraphicsDrawCommand = {
  kind: "graphics";
  itemId: string;
  source: CanvasImageSource;
  width: number;
  height: number;
  centerX: number;
  centerY: number;
  rotation: number;
  scaleX: number;
  scaleY: number;
  opacity: number;
  effects: EffectInstance[] | undefined;
};

/** Nested sequence painted offscreen, then placed like a graphics layer. */
export type CompositionDrawCommand = {
  kind: "composition";
  itemId: string;
  nested: SceneFrame;
  /** Logical sequence size of the nested sequence (not CSS pixels). */
  nestedWidth: number;
  nestedHeight: number;
  centerX: number;
  centerY: number;
  rotation: number;
  scaleX: number;
  scaleY: number;
  opacity: number;
  effects: EffectInstance[] | undefined;
};

export type DrawCommand =
  | MediaDrawCommand
  | GraphicsDrawCommand
  | CompositionDrawCommand;

export type SceneFrame = {
  time: number;
  mode: PlayheadMode;
  width: number;
  height: number;
  /** Sequence clear fill. Prefer `Paint`; legacy `#hex` or `rgba(0,0,0,0)` for transparent. */
  background: Paint | string;
  resolution: number;
  commands: DrawCommand[];
  /** True when every media layer had at least a held/exact bitmap. */
  mediaComplete: boolean;
};

export type FrameSourceLike = {
  frameAt: (
    time: number,
    resolution: number,
    holdPrevious?: boolean,
  ) => ImageBitmap | null;
  isFrameReady: (time: number, resolution: number) => boolean;
  requestFrame: (time: number, resolution: number) => Promise<ImageBitmap | null>;
  requestPreview: (
    time: number,
    resolution: number,
  ) => Promise<ImageBitmap | null>;
  prefetch: (time: number, resolution: number) => void;
};

export type VideoPreviewLike = {
  hasFrame: () => boolean;
  source: () => CanvasImageSource;
  sourceWidth: (fallback: number) => number;
  sourceHeight: (fallback: number) => number;
  syncPlay: (time: number, playbackRate?: number, resyncSeconds?: number) => void;
  syncScrub: (time: number) => Promise<boolean>;
  idle: () => void;
};

export type CompositorAsset = {
  id: string;
  width: number;
  height: number;
  url: string;
  fileType: string;
  frameSource?: FrameSourceLike;
  /** Interactive scrub/play path — prefer over WebCodecs frameSource. */
  videoPreview?: VideoPreviewLike;
  stillImage?: HTMLImageElement | null;
};

export type SceneSequence = {
  id?: string;
  width: number;
  height: number;
  tracks: Array<{
    order: number;
    visible: boolean;
    kind: string;
    items: TimelineItem[];
  }>;
};

export type SceneBuildInput = {
  sequence: SceneSequence;
  time: number;
  mode: PlayheadMode;
  resolution: number;
  background: Paint | string;
  assets: Map<string, CompositorAsset>;
  /** All project sequences for nested composition lookup. */
  sequences?: Map<string, SceneSequence>;
  /** Sequence backgrounds keyed by sequence id (falls back to `background`). */
  sequenceBackgrounds?: Map<string, Paint | string>;
  hideDrawingAssetId?: string | null;
  /** When true, overlapping same-asset clips always request exact frames. */
  sharingAssetIds?: Set<string>;
  /** Fired when an async decode finishes so the compositor can repaint. */
  onFrameDecoded?: () => void;
  /** Visited sequence ids while expanding compositions (cycle guard). */
  visitedSequenceIds?: Set<string>;
  /** Remaining recursion depth for nested compositions. */
  compositionDepth?: number;
};
