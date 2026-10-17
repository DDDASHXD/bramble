import type { EffectDefinition } from "./types";

export const hueShiftEffect: EffectDefinition = {
  id: "hue-shift",
  name: "Hue Shift",
  category: "Color Correction",
  version: "1",
  description: "Rotates hues around the color wheel.",
  parameters: [
    {
      id: "degrees",
      label: "Hue",
      type: "number",
      default: 0,
      min: -180,
      max: 180,
      step: 1,
      suffix: "°",
    },
  ],
  toCanvasFilter: (parameters) => {
    const degrees = Number(parameters.degrees) || 0;
    if (degrees === 0) return null;
    return `hue-rotate(${degrees}deg)`;
  },
};
