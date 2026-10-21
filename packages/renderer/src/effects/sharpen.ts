import type { EffectDefinition } from "./types";

export const sharpenEffect: EffectDefinition = {
  id: "sharpen",
  name: "Sharpen",
  category: "Blur & Sharpen",
  version: "1",
  description: "Enhances edge detail with an unsharp mask.",
  parameters: [
    {
      id: "amount",
      label: "Amount",
      type: "number",
      default: 40,
      min: 0,
      max: 100,
      step: 1,
    },
  ],
};
