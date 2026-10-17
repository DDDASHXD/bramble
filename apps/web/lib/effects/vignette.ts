import type { EffectDefinition } from "./types";

export const vignetteEffect: EffectDefinition = {
  id: "vignette",
  name: "Vignette",
  category: "Stylize",
  version: "1",
  description: "Darkens the edges of the frame toward the center.",
  parameters: [
    {
      id: "amount",
      label: "Amount",
      type: "number",
      default: 50,
      min: 0,
      max: 100,
      step: 1,
    },
    {
      id: "softness",
      label: "Softness",
      type: "number",
      default: 50,
      min: 0,
      max: 100,
      step: 1,
    },
    {
      id: "roundness",
      label: "Roundness",
      type: "number",
      default: 50,
      min: 0,
      max: 100,
      step: 1,
    },
  ],
};
