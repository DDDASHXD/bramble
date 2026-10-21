import type { ParameterValue } from "@workspace/editor-core";
import { upsertSvgFilter } from "./svg-filters";
import type { EffectDefinition } from "./types";

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

const ensureLevelsFilter = (
  effectId: string,
  parameters: Record<string, ParameterValue>,
) => {
  const inputBlack = clamp(Number(parameters.inputBlack) || 0, 0, 254);
  const inputWhite = clamp(Number(parameters.inputWhite) || 255, inputBlack + 1, 255);
  const gamma = clamp(Number(parameters.gamma) || 1, 0.1, 3);
  const outputBlack = clamp(Number(parameters.outputBlack) || 0, 0, 254);
  const outputWhite = clamp(Number(parameters.outputWhite) || 255, outputBlack + 1, 255);

  const inMin = inputBlack / 255;
  const inMax = inputWhite / 255;
  const outMin = outputBlack / 255;
  const outMax = outputWhite / 255;
  const range = Math.max(0.001, inMax - inMin);
  // feFunc* gamma: C' = amplitude * C^exponent + offset
  // Map input range → 0–1, apply gamma, then map to output range.
  const amplitude = (outMax - outMin) / range ** (1 / gamma);
  const exponent = 1 / gamma;
  const offset = outMin - amplitude * inMin ** exponent;

  const filterId = `skx-fx-levels-${effectId}`;
  const signature = [
    inputBlack,
    inputWhite,
    gamma,
    outputBlack,
    outputWhite,
  ].join(":");
  upsertSvgFilter(
    filterId,
    (filter) => {
      const transfer = document.createElementNS(
        "http://www.w3.org/2000/svg",
        "feComponentTransfer",
      );
      for (const channel of ["feFuncR", "feFuncG", "feFuncB"] as const) {
        const func = document.createElementNS("http://www.w3.org/2000/svg", channel);
        func.setAttribute("type", "gamma");
        func.setAttribute("amplitude", String(amplitude));
        func.setAttribute("exponent", String(exponent));
        func.setAttribute("offset", String(offset));
        transfer.appendChild(func);
      }
      filter.appendChild(transfer);
    },
    signature,
  );

  return `url(#${filterId})`;
};

export const levelsEffect: EffectDefinition = {
  id: "levels",
  name: "Levels",
  category: "Color Correction",
  version: "1",
  description: "Remap tonal range with input/output levels and gamma.",
  parameters: [
    {
      id: "inputBlack",
      label: "Input black",
      type: "number",
      default: 0,
      min: 0,
      max: 255,
      step: 1,
    },
    {
      id: "inputWhite",
      label: "Input white",
      type: "number",
      default: 255,
      min: 0,
      max: 255,
      step: 1,
    },
    {
      id: "gamma",
      label: "Gamma",
      type: "number",
      default: 1,
      min: 0.1,
      max: 3,
      step: 0.01,
    },
    {
      id: "outputBlack",
      label: "Output black",
      type: "number",
      default: 0,
      min: 0,
      max: 255,
      step: 1,
    },
    {
      id: "outputWhite",
      label: "Output white",
      type: "number",
      default: 255,
      min: 0,
      max: 255,
      step: 1,
    },
  ],
  toCanvasFilter: (parameters, effectId) => {
    const inputBlack = Number(parameters.inputBlack) || 0;
    const inputWhiteRaw = Number(parameters.inputWhite);
    const inputWhite = Number.isFinite(inputWhiteRaw) ? inputWhiteRaw : 255;
    const gamma = Number(parameters.gamma) || 1;
    const outputBlack = Number(parameters.outputBlack) || 0;
    const outputWhiteRaw = Number(parameters.outputWhite);
    const outputWhite = Number.isFinite(outputWhiteRaw) ? outputWhiteRaw : 255;
    if (
      inputBlack === 0 &&
      inputWhite === 255 &&
      gamma === 1 &&
      outputBlack === 0 &&
      outputWhite === 255
    )
      return null;
    return ensureLevelsFilter(effectId, parameters);
  },
};
