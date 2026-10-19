"use client";

import React from "react";
import {
  compositionItemsReferencing,
  type EditorStore,
  type ProjectCommand,
  type Rational,
  type Sequence,
} from "@workspace/editor-core";
import { useEditorStore } from "@workspace/editor-core/react";
import { PcColor, PcField, PcNumber, PcText } from "../pcui-fields";
import { CollapsiblePanel } from "@workspace/ui/components/collapsible-panel";

export type SequenceSettingsPatch = Partial<
  Pick<
    Sequence,
    | "name"
    | "width"
    | "height"
    | "frameRate"
    | "sampleRate"
    | "background"
    | "transparentBackground"
  >
>;

export const fpsFromRational = (rate: Rational) =>
  rate.denominator === 0 ? 0 : rate.numerator / rate.denominator;

export const patchSequenceSettings = (
  store: EditorStore,
  sequence: Sequence,
  next: SequenceSettingsPatch,
  label = "Update sequence",
) => {
  const project = store.getState().project;
  if (!project) return;
  const commands: ProjectCommand[] = [
    {
      type: "sequence/update",
      sequenceId: sequence.id,
      patch: next,
    },
  ];
  if (next.name !== undefined) {
    const asset = project.assets.find(
      (candidate) =>
        candidate.kind === "sequence" && candidate.sequenceId === sequence.id,
    );
    if (asset) {
      commands.push({
        type: "asset/rename",
        assetId: asset.id,
        name: next.name,
      });
    }
    for (const ref of compositionItemsReferencing(project, sequence.id)) {
      commands.push({
        type: "item/update",
        sequenceId: ref.sequenceId,
        trackId: ref.trackId,
        itemId: ref.item.id,
        patch: { name: next.name },
      });
    }
  }
  const result = store.transaction(commands, { label });
  if (!result.ok) window.alert(result.error.message);
};

export const SequencePropertiesForm = ({
  sequence,
  title = "Sequence",
}: {
  sequence: Sequence;
  title?: string;
}) => {
  const store = useEditorStore();
  const patch = React.useCallback(
    (next: SequenceSettingsPatch, label = "Update sequence") => {
      patchSequenceSettings(store, sequence, next, label);
    },
    [sequence, store],
  );

  const background = sequence.background ?? "#000000";
  const transparent = sequence.transparentBackground ?? false;

  return (
    <CollapsiblePanel title={title} defaultOpen>
      <div className="flex flex-col gap-2">
        <PcField label="Name">
          <PcText
            value={sequence.name}
            onChange={(name) => patch({ name }, "Rename sequence")}
          />
        </PcField>
        <div className="grid grid-cols-2 gap-2">
          <PcField label="Width">
            <PcNumber
              min={16}
              max={16384}
              value={sequence.width}
              onChange={(width) =>
                patch({ width: Math.round(width) }, "Sequence width")
              }
            />
          </PcField>
          <PcField label="Height">
            <PcNumber
              min={16}
              max={16384}
              value={sequence.height}
              onChange={(height) =>
                patch({ height: Math.round(height) }, "Sequence height")
              }
            />
          </PcField>
        </div>
        <PcField label="Frame rate">
          <PcNumber
            min={1}
            max={240}
            step={0.001}
            value={fpsFromRational(sequence.frameRate)}
            onChange={(fps) =>
              patch(
                {
                  frameRate: {
                    numerator: Math.round(fps * 1000),
                    denominator: 1000,
                  },
                },
                "Sequence frame rate",
              )
            }
          />
        </PcField>
        <PcField label="Audio rate">
          <PcNumber
            min={8000}
            max={192000}
            value={sequence.sampleRate}
            onChange={(sampleRate) =>
              patch(
                { sampleRate: Math.round(sampleRate) },
                "Sequence sample rate",
              )
            }
          />
        </PcField>
        <PcField label="Background">
          <PcColor
            value={background}
            onChange={(next) =>
              patch({ background: next }, "Sequence background")
            }
          />
        </PcField>
        <label className="flex h-8 cursor-pointer items-center gap-2 rounded-sm border border-input px-2 text-[11px]">
          <input
            type="checkbox"
            className="size-3.5 accent-primary"
            checked={transparent}
            onChange={(event) =>
              patch(
                { transparentBackground: event.target.checked },
                "Sequence transparency",
              )
            }
          />
          <span className="text-muted-foreground">Transparent background</span>
        </label>
        {transparent ? (
          <p className="text-[10px] leading-snug text-muted-foreground">
            Nested compositions clear to alpha so layers above the parent stay
            visible around this sequence&apos;s content. While you edit this
            sequence, the player shows a checkerboard behind transparent areas.
          </p>
        ) : null}
      </div>
    </CollapsiblePanel>
  );
};
