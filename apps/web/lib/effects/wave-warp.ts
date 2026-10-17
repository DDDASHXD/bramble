import type { EffectDefinition } from "./types";

export const waveWarpEffect: EffectDefinition = {
  id: "wave-warp",
  name: "Wave Warp",
  category: "Distort",
  version: "1",
  description: "Displaces the image with a horizontal sine wave.",
  parameters: [
    {
      id: "amplitude",
      label: "Amplitude",
      type: "number",
      default: 10,
      min: 0,
      max: 100,
      step: 0.5,
    },
    {
      id: "frequency",
      label: "Frequency",
      type: "number",
      default: 2,
      min: 0.1,
      max: 20,
      step: 0.1,
    },
    {
      id: "phase",
      label: "Phase",
      type: "number",
      default: 0,
      min: 0,
      max: 360,
      step: 1,
      suffix: "°",
    },
  ],
};
