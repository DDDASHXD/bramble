import type { EffectDefinition } from "./types";

export const invertEffect: EffectDefinition = {
  id: "invert",
  name: "Invert",
  category: "Color Correction",
  version: "1",
  description: "Inverts RGB channels when enabled.",
  parameters: [
    {
      id: "enabled",
      label: "Invert",
      type: "boolean",
      default: false,
    },
  ],
};
