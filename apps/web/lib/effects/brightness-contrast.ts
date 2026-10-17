import type { EffectDefinition } from "./types";

export const brightnessContrastEffect: EffectDefinition = {
  id: "brightness-contrast",
  name: "Brightness / Contrast",
  category: "Color Correction",
  version: "1",
  description: "Adjust overall brightness and contrast.",
  parameters: [
    {
      id: "brightness",
      label: "Brightness",
      type: "number",
      default: 0,
      min: -100,
      max: 100,
      step: 1,
    },
    {
      id: "contrast",
      label: "Contrast",
      type: "number",
      default: 0,
      min: -100,
      max: 100,
      step: 1,
    },
  ],
  toCanvasFilter: (parameters) => {
    const brightness = Number(parameters.brightness) || 0;
    const contrast = Number(parameters.contrast) || 0;
    if (brightness === 0 && contrast === 0) return null;
    // Map −100…100 → CSS multipliers around 1.
    const brightnessMul = 1 + brightness / 100;
    const contrastMul = 1 + contrast / 100;
    return `brightness(${brightnessMul}) contrast(${contrastMul})`;
  },
};
