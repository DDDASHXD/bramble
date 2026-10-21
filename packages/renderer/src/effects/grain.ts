import type { EffectDefinition } from "./types";

export const grainEffect: EffectDefinition = {
  id: "grain",
  name: "Grain",
  category: "Stylize",
  version: "1",
  description: "Adds animated film-style grain noise.",
  parameters: [
    {
      id: "amount",
      label: "Amount",
      type: "number",
      default: 25,
      min: 0,
      max: 100,
      step: 1,
    },
    {
      id: "size",
      label: "Size",
      type: "number",
      default: 1,
      min: 0.5,
      max: 4,
      step: 0.1,
    },
  ],
};
