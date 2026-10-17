import type { LucideIcon } from "lucide-react";
import {
  ApertureIcon,
  BlendIcon,
  ContrastIcon,
  DropletsIcon,
  EclipseIcon,
  FocusIcon,
  Grid2x2Icon,
  LampIcon,
  LayersIcon,
  OrbitIcon,
  PaletteIcon,
  PipetteIcon,
  Rotate3dIcon,
  SparklesIcon,
  SunIcon,
  ThermometerSunIcon,
  WavesIcon,
} from "lucide-react";

/** Per-effect browser icons — fall back to Sparkles for unknown ids. */
const EFFECT_ICONS: Record<string, LucideIcon> = {
  "gaussian-blur": ApertureIcon,
  sharpen: FocusIcon,
  "brightness-contrast": ContrastIcon,
  exposure: SunIcon,
  "saturation-vibrance": DropletsIcon,
  "hue-shift": PaletteIcon,
  levels: LayersIcon,
  "temperature-tint": ThermometerSunIcon,
  invert: BlendIcon,
  "chromatic-aberration": EclipseIcon,
  "wave-warp": WavesIcon,
  twirl: Rotate3dIcon,
  vignette: OrbitIcon,
  grain: SparklesIcon,
  pixelate: Grid2x2Icon,
  glow: LampIcon,
  "chroma-key": PipetteIcon,
};

export const getEffectIcon = (definitionId: string): LucideIcon =>
  EFFECT_ICONS[definitionId] ?? SparklesIcon;
