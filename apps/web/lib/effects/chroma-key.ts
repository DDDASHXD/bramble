import type { ParameterValue } from "@workspace/editor-core";
import type { EffectDefinition } from "./types";

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

const parseHex = (value: unknown): { r: number; g: number; b: number } => {
  const raw = String(value ?? "#00ff00").trim().replace(/^#/, "");
  const hex =
    raw.length === 3
      ? [...raw].map((digit) => digit + digit).join("")
      : raw.padEnd(6, "0").slice(0, 6);
  const parsed = Number.parseInt(hex, 16);
  if (!Number.isFinite(parsed)) return { r: 0, g: 255, b: 0 };
  return {
    r: (parsed >> 16) & 255,
    g: (parsed >> 8) & 255,
    b: parsed & 255,
  };
};

const applyChromaKey = (
  imageData: ImageData,
  parameters: Record<string, ParameterValue>,
) => {
  const key = parseHex(parameters.keyColor);
  const keyCb = 128 - 0.168736 * key.r - 0.331264 * key.g + 0.5 * key.b;
  const keyCr = 128 + 0.5 * key.r - 0.418688 * key.g - 0.081312 * key.b;
  const tolerance = clamp(Number(parameters.tolerance) || 0, 0, 100);
  const softness = clamp(Number(parameters.softness) || 0, 0, 100);
  const spill = clamp(Number(parameters.spill) || 0, 0, 100) / 100;
  // Map UI 0–100 onto CbCr distance roughly covering typical greenscreen ranges.
  const threshold = (tolerance / 100) * 90;
  const feather = (softness / 100) * 45;
  const inner = Math.max(0, threshold - feather);
  const outer = threshold + feather;
  const innerSq = inner * inner;
  const outerSq = outer * outer;
  const featherRange = Math.max(0.0001, outer - inner);
  const data = imageData.data;
  const hasSpill = spill > 0;

  for (let index = 0; index < data.length; index += 4) {
    const a = data[index + 3]!;
    if (a === 0) continue;

    const r = data[index]!;
    const g = data[index + 1]!;
    const b = data[index + 2]!;
    const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
    const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
    const dcb = cb - keyCb;
    const dcr = cr - keyCr;
    const distSq = dcb * dcb + dcr * dcr;

    let alphaScale = 1;
    if (distSq <= innerSq) alphaScale = 0;
    else if (distSq < outerSq) {
      const distance = Math.sqrt(distSq);
      alphaScale = (distance - inner) / featherRange;
    }

    if (hasSpill && alphaScale > 0) {
      // Pull keyed channel toward the other two to reduce color spill on edges.
      const average = (r + b) * 0.5;
      const spillAmount = (1 - alphaScale) * spill + spill * 0.35 * alphaScale;
      data[index + 1] = Math.round(g + (average - g) * spillAmount);
    }

    data[index + 3] = Math.round(a * alphaScale);
  }
};

export const chromaKeyEffect: EffectDefinition = {
  id: "chroma-key",
  name: "Chroma Key",
  category: "Keying",
  version: "1",
  description: "Keys out a chosen color (green/blue screen) with soft edges.",
  parameters: [
    {
      id: "keyColor",
      label: "Key color",
      type: "color",
      default: "#00ff00",
    },
    {
      id: "tolerance",
      label: "Tolerance",
      type: "number",
      default: 40,
      min: 0,
      max: 100,
      step: 1,
    },
    {
      id: "softness",
      label: "Softness",
      type: "number",
      default: 20,
      min: 0,
      max: 100,
      step: 1,
    },
    {
      id: "spill",
      label: "Spill",
      type: "number",
      default: 30,
      min: 0,
      max: 100,
      step: 1,
    },
  ],
  applyPixels: applyChromaKey,
};
