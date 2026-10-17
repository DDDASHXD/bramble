import { getEffectDefinition } from "./registry";

export const EFFECT_DRAG_TYPE = "application/x-skx-effect";
/** Fallback type some browsers expose more reliably during dragover. */
export const EFFECT_DRAG_TYPE_FALLBACK = "text/x-skx-effect";

export const hasDragType = (types: readonly string[], type: string) =>
  Array.from(types).some((entry) => entry.toLowerCase() === type.toLowerCase());

export const isEffectDrag = (types: readonly string[]) =>
  hasDragType(types, EFFECT_DRAG_TYPE) ||
  hasDragType(types, EFFECT_DRAG_TYPE_FALLBACK);

export const parseEffectDrag = (dataTransfer: DataTransfer) => {
  const typed = dataTransfer.getData(EFFECT_DRAG_TYPE);
  if (typed && getEffectDefinition(typed)) return typed;
  const fallback = dataTransfer.getData(EFFECT_DRAG_TYPE_FALLBACK);
  if (fallback && getEffectDefinition(fallback)) return fallback;
  const plain = dataTransfer.getData("text/plain");
  if (plain && getEffectDefinition(plain)) return plain;
  return null;
};

export const setEffectDragData = (
  dataTransfer: DataTransfer,
  definitionId: string,
) => {
  dataTransfer.setData(EFFECT_DRAG_TYPE, definitionId);
  dataTransfer.setData(EFFECT_DRAG_TYPE_FALLBACK, definitionId);
  dataTransfer.setData("text/plain", definitionId);
  dataTransfer.effectAllowed = "copy";
};
