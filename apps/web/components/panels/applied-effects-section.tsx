"use client";

import React from "react";
import {
  ChevronDownIcon,
  EyeIcon,
  EyeOffIcon,
  Trash2Icon,
} from "lucide-react";
import {
  stripEffectKeyframes,
  type EffectInstance,
  type ParameterValue,
  type TimelineItem,
} from "@workspace/editor-core";
import { Button } from "@workspace/ui/components/button";
import { PcColor, PcField, PcNumber } from "../pcui-fields";
import {
  getEffectDefinition,
  patchEffectParameter,
  removeEffectInstance,
  setEffectEnabled,
} from "@/lib/effects";

type AppliedEffectsSectionProps = {
  /** Evaluated item at the playhead (for displayed values). */
  item: TimelineItem;
  /** Source item used for animation state and keyframe writes. */
  sourceItem: TimelineItem;
  onChange: (patch: Partial<Omit<TimelineItem, "id">>) => void;
  onParameterChange: (
    effectId: string,
    parameterId: string,
    value: ParameterValue,
  ) => void;
};

const EffectBlock = ({
  effect,
  sourceItem,
  effects,
  onChange,
  onParameterChange,
}: {
  effect: EffectInstance;
  sourceItem: TimelineItem;
  effects: EffectInstance[];
  onChange: (patch: Partial<Omit<TimelineItem, "id">>) => void;
  onParameterChange: (
    effectId: string,
    parameterId: string,
    value: ParameterValue,
  ) => void;
}) => {
  const definition = getEffectDefinition(effect.definitionId);
  const [open, setOpen] = React.useState(true);
  const contentId = React.useId();

  if (!definition) return null;

  return (
    <section className="w-full">
      <div className="flex h-8 w-full items-center gap-0.5 bg-muted px-1 text-xs font-semibold text-foreground">
        <button
          type="button"
          className="flex min-w-0 flex-1 items-center gap-2 px-1 text-left transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
          aria-expanded={open}
          aria-controls={contentId}
          onClick={() => setOpen((current) => !current)}
        >
          <span className="flex size-3.5 shrink-0 items-center justify-center rounded-full border border-primary text-primary">
            <ChevronDownIcon
              className={`size-2.5 transition-transform ${open ? "" : "-rotate-90"}`}
            />
          </span>
          <span className={`truncate ${effect.enabled ? "" : "text-muted-foreground line-through"}`}>
            {definition.name}
          </span>
        </button>
        <Button
          type="button"
          size="icon-xs"
          variant="ghost"
          className="size-6 shrink-0"
          aria-label={effect.enabled ? `Disable ${definition.name}` : `Enable ${definition.name}`}
          title={effect.enabled ? "Disable effect" : "Enable effect"}
          onClick={() =>
            onChange({
              effects: setEffectEnabled(effects, effect.id, !effect.enabled),
            })
          }
        >
          {effect.enabled ? (
            <EyeIcon className="size-3.5" />
          ) : (
            <EyeOffIcon className="size-3.5 text-muted-foreground" />
          )}
        </Button>
        <Button
          type="button"
          size="icon-xs"
          variant="ghost"
          className="size-6 shrink-0 text-muted-foreground hover:text-destructive"
          aria-label={`Delete ${definition.name}`}
          title={`Delete ${definition.name}`}
          onClick={() =>
            onChange({
              effects: removeEffectInstance(effects, effect.id),
              keyframes: stripEffectKeyframes(sourceItem.keyframes, effect.id),
            })
          }
        >
          <Trash2Icon className="size-3.5" />
        </Button>
      </div>
      <div id={contentId} hidden={!open} className="py-1.5">
        {definition.parameters.map((parameter) => {
          if (parameter.type === "color") {
            const color =
              typeof effect.parameters[parameter.id] === "string"
                ? (effect.parameters[parameter.id] as string)
                : String(parameter.default);
            return (
              <PcField key={parameter.id} label={parameter.label}>
                <PcColor
                  value={color}
                  onChange={(next) =>
                    onParameterChange(effect.id, parameter.id, next)
                  }
                />
              </PcField>
            );
          }
          if (parameter.type === "boolean") {
            const checked =
              typeof effect.parameters[parameter.id] === "boolean"
                ? (effect.parameters[parameter.id] as boolean)
                : Boolean(parameter.default);
            return (
              <PcField key={parameter.id} label={parameter.label}>
                <input
                  type="checkbox"
                  className="size-3.5 accent-primary"
                  checked={checked}
                  aria-label={parameter.label}
                  onChange={(event) =>
                    onParameterChange(
                      effect.id,
                      parameter.id,
                      event.target.checked,
                    )
                  }
                />
              </PcField>
            );
          }
          const raw = Number(effect.parameters[parameter.id]);
          const value = Number.isFinite(raw)
            ? raw
            : Number(parameter.default) || 0;
          const display =
            parameter.displayScale != null
              ? value * parameter.displayScale
              : value;
          return (
            <PcField key={parameter.id} label={parameter.label}>
              <PcNumber
                min={parameter.min}
                max={parameter.max}
                step={parameter.step ?? 1}
                value={
                  parameter.displayScale != null ? Math.round(display) : display
                }
                onChange={(next) => {
                  const stored =
                    parameter.displayScale != null
                      ? next / parameter.displayScale
                      : next;
                  onParameterChange(effect.id, parameter.id, stored);
                }}
              />
            </PcField>
          );
        })}
      </div>
    </section>
  );
};

export const AppliedEffectsSection = ({
  item,
  sourceItem,
  onChange,
  onParameterChange,
}: AppliedEffectsSectionProps) => {
  const effects = item.effects ?? [];
  if (!effects.length) return null;

  return (
    <>
      {effects.map((effect) => (
        <EffectBlock
          key={effect.id}
          effect={effect}
          sourceItem={sourceItem}
          effects={sourceItem.effects ?? []}
          onChange={onChange}
          onParameterChange={onParameterChange}
        />
      ))}
    </>
  );
};
