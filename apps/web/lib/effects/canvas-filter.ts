import type { EffectInstance, ParameterValue } from "@workspace/editor-core";
import { applyChromaKeyGpu } from "./chroma-key-gpu";
import { getEffectDefinition } from "./registry";

/** Combine enabled clip effects into a single canvas `filter` string. */
export const buildEffectsCanvasFilter = (
  effects: EffectInstance[] | undefined,
): string | null => {
  if (!effects?.length) return null;
  const parts: string[] = [];
  for (const effect of effects) {
    if (!effect.enabled) continue;
    const definition = getEffectDefinition(effect.definitionId);
    if (!definition?.toCanvasFilter) continue;
    const fragment = definition.toCanvasFilter(effect.parameters, effect.id);
    if (fragment) parts.push(fragment);
  }
  return parts.length ? parts.join(" ") : null;
};

export const combineCanvasFilters = (
  ...filters: Array<string | null | undefined>
): string | null => {
  const parts = filters.filter((entry): entry is string => Boolean(entry?.trim()));
  return parts.length ? parts.join(" ") : null;
};

export const effectsNeedPixelPass = (
  effects: EffectInstance[] | undefined,
): boolean => {
  if (!effects?.length) return false;
  return effects.some((effect) => {
    if (!effect.enabled) return false;
    return Boolean(getEffectDefinition(effect.definitionId)?.applyPixels);
  });
};

type PixelPass = {
  definitionId: string;
  parameters: Record<string, ParameterValue>;
  applyPixels: (
    imageData: ImageData,
    parameters: Record<string, ParameterValue>,
  ) => void;
};

const enabledPixelEffects = (
  effects: EffectInstance[] | undefined,
): PixelPass[] => {
  if (!effects?.length) return [];
  const list: PixelPass[] = [];
  for (const effect of effects) {
    if (!effect.enabled) continue;
    const definition = getEffectDefinition(effect.definitionId);
    if (!definition?.applyPixels) continue;
    list.push({
      definitionId: effect.definitionId,
      parameters: effect.parameters,
      applyPixels: definition.applyPixels,
    });
  }
  return list;
};

let scratchCanvas: HTMLCanvasElement | null = null;
let scratchContext: CanvasRenderingContext2D | null = null;

export const getEffectScratchCanvas = (width: number, height: number) => {
  if (typeof document === "undefined") return null;
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  if (!scratchCanvas) {
    scratchCanvas = document.createElement("canvas");
    scratchContext = scratchCanvas.getContext("2d", { willReadFrequently: true });
  }
  if (scratchCanvas.width !== w || scratchCanvas.height !== h) {
    scratchCanvas.width = w;
    scratchCanvas.height = h;
    // Resizing clears the context binding on some engines; refresh the cached handle.
    scratchContext = scratchCanvas.getContext("2d", { willReadFrequently: true });
  }
  return scratchCanvas;
};

const getScratchContext = (width: number, height: number) => {
  const canvas = getEffectScratchCanvas(width, height);
  if (!canvas) return null;
  if (!scratchContext)
    scratchContext = canvas.getContext("2d", { willReadFrequently: true });
  return scratchContext ? { canvas, context: scratchContext } : null;
};

/** Run enabled pixel-pass effects in order on a canvas's image data (CPU path). */
export const applyPixelEffects = (
  canvas: HTMLCanvasElement,
  effects: EffectInstance[] | undefined,
) => {
  const passes = enabledPixelEffects(effects);
  if (!passes.length) return;
  const context =
    canvas === scratchCanvas && scratchContext
      ? scratchContext
      : canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return;
  const imageData = context.getImageData(0, 0, canvas.width, canvas.height);
  for (const pass of passes) pass.applyPixels(imageData, pass.parameters);
  context.putImageData(imageData, 0, 0);
};

/**
 * Draw media through pixel-pass effects at `quality` scale (1 = full / export).
 * Prefers a GPU chroma-key path; falls back to a CPU ImageData pass.
 * Returns a canvas sized to the processing resolution.
 */
export const renderPixelEffects = (
  source: CanvasImageSource,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  destinationWidth: number,
  destinationHeight: number,
  effects: EffectInstance[] | undefined,
  quality: number,
): HTMLCanvasElement | null => {
  const passes = enabledPixelEffects(effects);
  if (!passes.length) return null;

  const scale = Math.min(1, Math.max(0.0625, quality));
  const processW = Math.max(1, Math.round(destinationWidth * scale));
  const processH = Math.max(1, Math.round(destinationHeight * scale));

  const onlyChroma =
    passes.length === 1 && passes[0]?.definitionId === "chroma-key";
  if (onlyChroma && passes[0]) {
    const gpu = applyChromaKeyGpu(
      source,
      sx,
      sy,
      Math.max(1, sw),
      Math.max(1, sh),
      processW,
      processH,
      passes[0].parameters,
    );
    if (gpu) return gpu;
  }

  const scratch = getScratchContext(processW, processH);
  if (!scratch) return null;
  const { canvas, context } = scratch;
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.clearRect(0, 0, processW, processH);
  context.imageSmoothingEnabled = scale < 1;
  context.imageSmoothingQuality = scale <= 0.25 ? "low" : "medium";
  context.drawImage(
    source,
    sx,
    sy,
    Math.max(1, sw),
    Math.max(1, sh),
    0,
    0,
    processW,
    processH,
  );

  // Mixed GPU+CPU: chroma first on GPU into scratch when leading, then CPU for the rest.
  let startIndex = 0;
  if (passes[0]?.definitionId === "chroma-key") {
    const gpu = applyChromaKeyGpu(
      source,
      sx,
      sy,
      Math.max(1, sw),
      Math.max(1, sh),
      processW,
      processH,
      passes[0].parameters,
    );
    if (gpu) {
      context.setTransform(1, 0, 0, 1, 0, 0);
      context.clearRect(0, 0, processW, processH);
      context.drawImage(gpu, 0, 0, processW, processH);
      startIndex = 1;
    }
  }

  if (startIndex < passes.length) {
    const imageData = context.getImageData(0, 0, processW, processH);
    for (let index = startIndex; index < passes.length; index += 1) {
      const pass = passes[index]!;
      pass.applyPixels(imageData, pass.parameters);
    }
    context.putImageData(imageData, 0, 0);
  }

  return canvas;
};
