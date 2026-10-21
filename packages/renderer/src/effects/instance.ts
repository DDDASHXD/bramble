import {
  createId,
  type EffectInstance,
  type ParameterValue,
} from "@workspace/editor-core";
import { getEffectDefinition } from "./registry";

export const createEffectInstance = (
  definitionId: string,
): EffectInstance | null => {
  const definition = getEffectDefinition(definitionId);
  if (!definition) return null;
  const parameters: Record<string, ParameterValue> = {};
  for (const parameter of definition.parameters)
    parameters[parameter.id] = parameter.default;
  return {
    id: createId("EffectId"),
    definitionId: definition.id,
    definitionVersion: definition.version,
    enabled: true,
    parameters,
  };
};

export const patchEffectParameter = (
  effects: EffectInstance[],
  effectId: string,
  parameterId: string,
  value: ParameterValue,
): EffectInstance[] =>
  effects.map((effect) =>
    effect.id !== effectId
      ? effect
      : {
          ...effect,
          parameters: { ...effect.parameters, [parameterId]: value },
        },
  );

export const setEffectEnabled = (
  effects: EffectInstance[],
  effectId: string,
  enabled: boolean,
): EffectInstance[] =>
  effects.map((effect) =>
    effect.id === effectId ? { ...effect, enabled } : effect,
  );

export const removeEffectInstance = (
  effects: EffectInstance[],
  effectId: string,
): EffectInstance[] => effects.filter((effect) => effect.id !== effectId);
