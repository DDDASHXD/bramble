import type { EffectDefinition } from "./types";

export const glowEffect: EffectDefinition = {
  id: "glow",
  name: "Glow",
  category: "Stylize",
  version: "1",
  description: "Blooms bright areas for a soft glow.",
  parameters: [
    {
      id: "threshold",
      label: "Threshold",
      type: "number",
      default: 60,
      min: 0,
      max: 100,
      step: 1,
    },
    {
      id: "radius",
      label: "Radius",
      type: "number",
      default: 12,
      min: 0,
      max: 40,
      step: 0.5,
      suffix: "px",
    },
    {
      id: "intensity",
      label: "Intensity",
      type: "number",
      default: 80,
      min: 0,
      max: 200,
      step: 1,
    },
  ],
};
