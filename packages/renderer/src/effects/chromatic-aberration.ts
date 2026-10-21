import type { EffectDefinition } from "./types";

export const chromaticAberrationEffect: EffectDefinition = {
  id: "chromatic-aberration",
  name: "Chromatic Aberration",
  category: "Distort",
  version: "1",
  description: "Splits RGB channels along an angle for a lens fringe look.",
  parameters: [
    {
      id: "amount",
      label: "Amount",
      type: "number",
      default: 0,
      min: 0,
      max: 50,
      step: 0.5,
      suffix: "px",
    },
    {
      id: "angle",
      label: "Angle",
      type: "number",
      default: 0,
      min: 0,
      max: 360,
      step: 1,
      suffix: "°",
    },
  ],
};
