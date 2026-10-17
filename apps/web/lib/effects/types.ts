import type { ParameterValue } from "@workspace/editor-core";

export type EffectParameterType = "number" | "color" | "boolean";

export type EffectParameterDefinition = {
  id: string;
  label: string;
  type: EffectParameterType;
  default: number | string | boolean;
  min?: number;
  max?: number;
  step?: number;
  /** Multiply stored value for display (e.g. 0–1 → 0–100). */
  displayScale?: number;
  suffix?: string;
};

export type EffectDefinition = {
  id: string;
  name: string;
  category: string;
  version: string;
  description: string;
  parameters: EffectParameterDefinition[];
  /**
   * Build a CSS canvas `filter` fragment for this effect instance.
   * Return null when the effect is a no-op at the current values.
   */
  toCanvasFilter?: (
    parameters: Record<string, ParameterValue>,
    effectId: string,
  ) => string | null;
  /**
   * Optional CPU pixel pass (e.g. chroma key). Mutates `imageData` in place.
   * Applied after content is drawn to an offscreen canvas, before CSS filters.
   */
  applyPixels?: (
    imageData: ImageData,
    parameters: Record<string, ParameterValue>,
  ) => void;
};
