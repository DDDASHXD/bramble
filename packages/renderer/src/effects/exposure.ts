import type { EffectDefinition } from "./types";

export const exposureEffect: EffectDefinition = {
  id: "exposure",
  name: "Exposure",
  category: "Color Correction",
  version: "1",
  description: "Adjusts exposure in photographic stops.",
  parameters: [
    {
      id: "stops",
      label: "Stops",
      type: "number",
      default: 0,
      min: -4,
      max: 4,
      step: 0.01,
    },
  ],
};
