import type { EffectDefinition } from "./types";

export const gaussianBlurEffect: EffectDefinition = {
  id: "gaussian-blur",
  name: "Gaussian Blur",
  category: "Blur & Sharpen",
  version: "1",
  description: "Softens the picture with a Gaussian blur.",
  parameters: [
    {
      id: "amount",
      label: "Amount",
      type: "number",
      default: 8,
      min: 0,
      max: 100,
      step: 0.5,
      suffix: "px",
    },
  ],
  toCanvasFilter: (parameters) => {
    const amount = Number(parameters.amount) || 0;
    if (amount <= 0) return null;
    return `blur(${amount}px)`;
  },
};
