import type { EffectDefinition } from "./types";

export const pixelateEffect: EffectDefinition = {
  id: "pixelate",
  name: "Pixelate",
  category: "Stylize",
  version: "1",
  description: "Reduces the image to blocky pixels.",
  parameters: [
    {
      id: "blockSize",
      label: "Block size",
      type: "number",
      default: 8,
      min: 1,
      max: 64,
      step: 1,
      suffix: "px",
    },
  ],
};
