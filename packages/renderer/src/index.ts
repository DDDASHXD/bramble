export {
  SequenceCompositor,
  Presenter,
  clearLayerRasterCache,
} from "./compositor";
export type {
  SequenceCompositorConfig,
  CompositorAsset,
  FrameSourceLike,
  PlayheadMode,
} from "./compositor";
export { isSvgMedia } from "./compositor/svg-raster";

export {
  EFFECT_DEFINITIONS,
  effectCategoryTree,
  getEffectDefinition,
  getEffectIcon,
  EFFECT_DRAG_TYPE,
  EFFECT_DRAG_TYPE_FALLBACK,
  hasEffectDragType,
  isEffectDrag,
  parseEffectDrag,
  setEffectDragData,
  createEffectInstance,
  patchEffectParameter,
  removeEffectInstance,
  setEffectEnabled,
  applyPixelEffects,
  buildEffectsCanvasFilter,
  combineCanvasFilters,
  effectsNeedPixelPass,
  getEffectScratchCanvas,
  renderPixelEffects,
} from "./effects";
export type {
  EffectDefinition,
  EffectParameterDefinition,
  EffectParameterType,
  EffectCategoryNode,
} from "./effects";

export { VideoFrameSource } from "./video-frame-source";
export { VideoElementPreview } from "./video-element-preview";
export { AnimatedImageFrameSource } from "./animated-image-frame-source";
export {
  playbackAudioBus,
  linearToDb,
  dbToMeterUnit,
  METER_FLOOR_DB,
  METER_MIN_DB,
} from "./playback-audio-bus";
export type { AudioMeterLevels } from "./playback-audio-bus";

export { FfmpegClient, fetchBytes, toBlobUrl } from "./ffmpeg-client";
export { applyPaint, paintCssBackground, rasterizePaint, isTransparentBackgroundCss } from "./paint";
export type { PaintBounds } from "./paint";
export {
  textLineHeight,
  normalizeTextContent,
  applyTextFont,
  wrapCanvasText,
  measureTextBox,
  textItemSize,
  drawTextContent,
} from "./text-layout";
export { encodeCanvas, exportStill, FFMPEG_RUNTIME_BASE } from "./export/encode";
export type { EncodeOptions, ExportAudioClip, GifDither } from "./export/encode";
