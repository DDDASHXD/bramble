import { brightnessContrastEffect } from "./brightness-contrast";
import { chromaKeyEffect } from "./chroma-key";
import { chromaticAberrationEffect } from "./chromatic-aberration";
import { exposureEffect } from "./exposure";
import { gaussianBlurEffect } from "./gaussian-blur";
import { glowEffect } from "./glow";
import { grainEffect } from "./grain";
import { hueShiftEffect } from "./hue-shift";
import { invertEffect } from "./invert";
import { levelsEffect } from "./levels";
import { pixelateEffect } from "./pixelate";
import { saturationVibranceEffect } from "./saturation-vibrance";
import { sharpenEffect } from "./sharpen";
import { temperatureTintEffect } from "./temperature-tint";
import { twirlEffect } from "./twirl";
import { vignetteEffect } from "./vignette";
import { waveWarpEffect } from "./wave-warp";
import type { EffectDefinition } from "./types";

/** Ordered catalog — add a new effect by creating a file and appending it here. */
export const EFFECT_DEFINITIONS: EffectDefinition[] = [
  gaussianBlurEffect,
  sharpenEffect,
  brightnessContrastEffect,
  exposureEffect,
  saturationVibranceEffect,
  hueShiftEffect,
  levelsEffect,
  temperatureTintEffect,
  invertEffect,
  chromaticAberrationEffect,
  waveWarpEffect,
  twirlEffect,
  vignetteEffect,
  grainEffect,
  pixelateEffect,
  glowEffect,
  chromaKeyEffect,
];

const byId = new Map(
  EFFECT_DEFINITIONS.map((definition) => [definition.id, definition]),
);

export const getEffectDefinition = (id: string) => byId.get(id);

export type EffectCategoryNode = {
  id: string;
  label: string;
  effects: EffectDefinition[];
};

export const effectCategoryTree = (): EffectCategoryNode[] => {
  const order: string[] = [];
  const groups = new Map<string, EffectDefinition[]>();
  for (const definition of EFFECT_DEFINITIONS) {
    const existing = groups.get(definition.category);
    if (existing) existing.push(definition);
    else {
      groups.set(definition.category, [definition]);
      order.push(definition.category);
    }
  }
  return order.map((label) => ({
    id: label.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
    label,
    effects: groups.get(label) ?? [],
  }));
};
