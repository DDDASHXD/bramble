import type { ParameterValue } from "@workspace/editor-core";
import { upsertSvgFilter } from "./svg-filters";
import type { EffectDefinition } from "./types";

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

/** Build a saturation matrix (CSS saturate equivalent) blended toward identity by vibrance. */
const saturationMatrix = (saturation: number): number[] => {
  const s = clamp(1 + saturation / 100, 0, 3);
  const inv = 1 - s;
  const r = 0.2126 * inv;
  const g = 0.7152 * inv;
  const b = 0.0722 * inv;
  return [
    r + s,
    g,
    b,
    0,
    0,
    r,
    g + s,
    b,
    0,
    0,
    r,
    g,
    b + s,
    0,
    0,
    0,
    0,
    0,
    1,
    0,
  ];
};

const mixMatrices = (a: number[], b: number[], t: number) =>
  a.map((value, index) => value * (1 - t) + (b[index] ?? value) * t);

const identity = [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0];

const ensureVibranceFilter = (
  effectId: string,
  parameters: Record<string, ParameterValue>,
) => {
  const saturation = Number(parameters.saturation) || 0;
  const vibrance = Number(parameters.vibrance) || 0;
  const filterId = `skx-fx-sat-${effectId}`;
  // Vibrance leans on saturation but keeps a lighter touch so skies/skin stay natural.
  const satMatrix = saturationMatrix(saturation);
  const vibAmount = clamp(vibrance / 100, -1, 1);
  const vibMatrix = saturationMatrix(vibrance * 0.65);
  const matrix =
    vibrance === 0
      ? satMatrix
      : mixMatrices(satMatrix, mixMatrices(identity, vibMatrix, Math.abs(vibAmount)), 0.55);

  const signature = `${saturation}:${vibrance}`;
  upsertSvgFilter(
    filterId,
    (filter) => {
      const colorMatrix = document.createElementNS(
        "http://www.w3.org/2000/svg",
        "feColorMatrix",
      );
      colorMatrix.setAttribute("type", "matrix");
      colorMatrix.setAttribute("values", matrix.join(" "));
      filter.appendChild(colorMatrix);
    },
    signature,
  );

  return `url(#${filterId})`;
};

export const saturationVibranceEffect: EffectDefinition = {
  id: "saturation-vibrance",
  name: "Saturation / Vibrance",
  category: "Color Correction",
  version: "1",
  description: "Boost or mute color intensity, with a softer vibrance control.",
  parameters: [
    {
      id: "saturation",
      label: "Saturation",
      type: "number",
      default: 0,
      min: -100,
      max: 100,
      step: 1,
    },
    {
      id: "vibrance",
      label: "Vibrance",
      type: "number",
      default: 0,
      min: -100,
      max: 100,
      step: 1,
    },
  ],
  toCanvasFilter: (parameters, effectId) => {
    const saturation = Number(parameters.saturation) || 0;
    const vibrance = Number(parameters.vibrance) || 0;
    if (saturation === 0 && vibrance === 0) return null;
    if (vibrance === 0) {
      const mul = clamp(1 + saturation / 100, 0, 3);
      return `saturate(${mul})`;
    }
    return ensureVibranceFilter(effectId, parameters);
  },
};
