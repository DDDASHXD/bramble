import type { EffectDefinition } from "./types";

export const temperatureTintEffect: EffectDefinition = {
  id: "temperature-tint",
  name: "Temperature / Tint",
  category: "Color Correction",
  version: "1",
  description: "White-balance style warm/cool and green/magenta shifts.",
  parameters: [
    {
      id: "temperature",
      label: "Temperature",
      type: "number",
      default: 0,
      min: -100,
      max: 100,
      step: 1,
    },
    {
      id: "tint",
      label: "Tint",
      type: "number",
      default: 0,
      min: -100,
      max: 100,
      step: 1,
    },
  ],
};
