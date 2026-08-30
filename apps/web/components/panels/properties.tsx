"use client";
import React from "react";
import {
  selectActiveSequence,
  selectFocusedItem,
  type TimelineItem,
} from "@workspace/editor-core";
import { useEditorSelector, useEditorStore } from "@workspace/editor-core/react";
import { TextAreaInput } from "@playcanvas/pcui/react";
import AppPane from "../app-pane";
import { PcColor, PcField, PcNumber } from "../pcui-fields";
import { Button } from "@workspace/ui/components/button";
import { CollapsiblePanel } from "@workspace/ui/components/collapsible-panel";
import {
  AlignCenterHorizontalIcon,
  AlignCenterVerticalIcon,
  AlignEndHorizontalIcon,
  AlignEndVerticalIcon,
  AlignStartHorizontalIcon,
  AlignStartVerticalIcon,
  Volume2Icon,
  VolumeXIcon,
} from "lucide-react";

export default function Properties() {
  const store = useEditorStore();
  const item = useEditorSelector(selectFocusedItem);
  const sequence = useEditorSelector(selectActiveSequence);
  const projectAssets = useEditorSelector((state) => state.project?.assets);
  const track = sequence?.tracks.find((candidate) =>
    candidate.items.some((entry) => entry.id === item?.id),
  );
  const patch = (next: Partial<Omit<TimelineItem, "id">>) => {
    if (item && sequence && track)
      store.dispatch(
        {
          type: "item/update",
          sequenceId: sequence.id,
          trackId: track.id,
          itemId: item.id,
          patch: next,
        },
        { mergeKey: `properties:${item.id}` },
      );
  };
  if (!item)
    return (
      <AppPane className="h-full">
        <p className="text-xs font-semibold">Properties</p>
        <div className="flex flex-1 items-center justify-center text-center text-[11px] text-muted-foreground">
          Select a timeline or canvas element to edit it.
        </div>
      </AppPane>
    );
  const focusedAsset = item.assetId
    ? projectAssets?.find((asset) => asset.id === item.assetId)
    : undefined;
  const isAudioOnly =
    item.kind === "clip" &&
    focusedAsset?.kind === "media" &&
    focusedAsset.mediaKind === "audio";
  const transform = item.transform;
  const clipWidth =
    focusedAsset?.kind === "media" ? (focusedAsset.metadata?.width ?? 400) : 400;
  const clipHeight =
    focusedAsset?.kind === "media" ? (focusedAsset.metadata?.height ?? 225) : 225;
  const rotation = (transform.rotation * Math.PI) / 180;
  const scaledWidth = clipWidth * Math.abs(transform.scale.x);
  const scaledHeight = clipHeight * Math.abs(transform.scale.y);
  const boundsWidth =
    scaledWidth * Math.abs(Math.cos(rotation)) +
    scaledHeight * Math.abs(Math.sin(rotation));
  const boundsHeight =
    scaledWidth * Math.abs(Math.sin(rotation)) +
    scaledHeight * Math.abs(Math.cos(rotation));
  const alignClip = (
    axis: "horizontal" | "vertical",
    alignment: "start" | "center" | "end",
  ) => {
    if (!sequence) return;
    const extent = axis === "horizontal" ? boundsWidth : boundsHeight;
    const canvasExtent = axis === "horizontal" ? sequence.width : sequence.height;
    const value =
      alignment === "start"
        ? extent / 2
        : alignment === "center"
          ? canvasExtent / 2
          : canvasExtent - extent / 2;
    patch({
      transform: {
        ...transform,
        position: {
          ...transform.position,
          [axis === "horizontal" ? "x" : "y"]: value,
        },
      },
    });
  };
  const crop = (item.masks.find((mask) => mask.id === "crop")?.data ?? {
    left: 0,
    top: 0,
    right: 0,
    bottom: 0,
  }) as { left: number; top: number; right: number; bottom: number };
  const patchCrop = (key: keyof typeof crop, value: number) =>
    patch({
      masks: [
        ...item.masks.filter((mask) => mask.id !== "crop"),
        {
          id: "crop",
          kind: "rect",
          inverted: false,
          feather: 0,
          data: { ...crop, [key]: Math.max(0, Math.min(90, value)) },
        },
      ],
    });
  const shapeData = item.shape?.data as
    | {
        width?: number;
        height?: number;
        fill?: string;
        stroke?: string;
        strokeWidth?: number;
        sides?: number;
      }
    | undefined;
  return (
    <AppPane className="h-full gap-3 overflow-y-auto p-3">
      <div>
        <p className="text-xs font-semibold text-foreground">{item.name}</p>
        <p className="text-[10px] uppercase text-muted-foreground">{item.kind}</p>
      </div>
      {item.kind === "text" && item.text && (
        <CollapsiblePanel title="Text">
          <div className="px-2 py-1 [&_.pcui-element]:m-0 [&_.pcui-element]:w-full">
            <TextAreaInput
              value={item.text.content}
              keyChange
              onChange={(content) =>
                patch({ text: { ...item.text!, content: String(content) } })
              }
            />
          </div>
          <PcField label="Font size">
            <PcNumber
              min={1}
              value={item.text.style.fontSize}
              onChange={(fontSize) =>
                patch({
                  text: { ...item.text!, style: { ...item.text!.style, fontSize } },
                })
              }
            />
          </PcField>
          <PcField label="Color">
            <PcColor
              value={item.text.style.color}
              onChange={(color) =>
                patch({
                  text: { ...item.text!, style: { ...item.text!.style, color } },
                })
              }
            />
          </PcField>
        </CollapsiblePanel>
      )}
      {item.kind === "shape" && item.shape && shapeData && (
        <CollapsiblePanel title="Shape">
          <PcField label="Width">
            <PcNumber
              min={1}
              value={shapeData.width ?? 340}
              onChange={(width) =>
                patch({ shape: { ...item.shape!, data: { ...shapeData, width } } })
              }
            />
          </PcField>
          <PcField label="Height">
            <PcNumber
              min={1}
              value={shapeData.height ?? 340}
              onChange={(height) =>
                patch({ shape: { ...item.shape!, data: { ...shapeData, height } } })
              }
            />
          </PcField>
          {item.shape.kind === "polygon" && (
            <PcField label="Sides">
              <PcNumber
                min={3}
                max={24}
                value={shapeData.sides ?? 5}
                onChange={(sides) =>
                  patch({
                    shape: {
                      ...item.shape!,
                      data: { ...shapeData, sides: Math.round(sides) },
                    },
                  })
                }
              />
            </PcField>
          )}
          {item.shape.kind !== "line" && (
            <PcField label="Fill">
              <PcColor
                value={shapeData.fill ?? "#ffffff"}
                onChange={(fill) =>
                  patch({ shape: { ...item.shape!, data: { ...shapeData, fill } } })
                }
              />
            </PcField>
          )}
          <PcField label="Outline">
            <PcColor
              value={shapeData.stroke ?? "#000000"}
              onChange={(stroke) =>
                patch({ shape: { ...item.shape!, data: { ...shapeData, stroke } } })
              }
            />
          </PcField>
          <PcField label="Outline width">
            <PcNumber
              min={0}
              value={shapeData.strokeWidth ?? 0}
              onChange={(strokeWidth) =>
                patch({
                  shape: { ...item.shape!, data: { ...shapeData, strokeWidth } },
                })
              }
            />
          </PcField>
        </CollapsiblePanel>
      )}
      {item.kind === "drawing" && item.drawing && (
        <CollapsiblePanel title="Drawing">
          <PcField label="Color">
            <PcColor
              value={item.drawing.color ?? "#ffffff"}
              onChange={(color) => patch({ drawing: { ...item.drawing!, color } })}
            />
          </PcField>
          <PcField label="Width">
            <PcNumber
              min={1}
              max={200}
              value={item.drawing.width ?? 8}
              onChange={(width) => patch({ drawing: { ...item.drawing!, width } })}
            />
          </PcField>
        </CollapsiblePanel>
      )}
      {item.kind === "clip" && (
        <CollapsiblePanel title="Audio">
          <PcField label="Volume (%)">
            <PcNumber
              min={0}
              max={200}
              step={1}
              value={(item.audio?.volume ?? 1) * 100}
              onChange={(volume) =>
                patch({
                  audio: {
                    volume: volume / 100,
                    muted: item.audio?.muted ?? false,
                    pan: item.audio?.pan ?? 0,
                  },
                })
              }
            />
          </PcField>
          <PcField label="Pan">
            <PcNumber
              min={-1}
              max={1}
              step={0.05}
              value={item.audio?.pan ?? 0}
              onChange={(pan) =>
                patch({
                  audio: {
                    volume: item.audio?.volume ?? 1,
                    muted: item.audio?.muted ?? false,
                    pan,
                  },
                })
              }
            />
          </PcField>
          <div className="flex items-center justify-between px-2 py-1">
            <span className="text-[11px] text-muted-foreground">Mute</span>
            <Button
              size="icon-sm"
              variant={item.audio?.muted ? "secondary" : "ghost"}
              aria-label={item.audio?.muted ? "Unmute clip" : "Mute clip"}
              onClick={() =>
                patch({
                  audio: {
                    volume: item.audio?.volume ?? 1,
                    muted: !(item.audio?.muted ?? false),
                    pan: item.audio?.pan ?? 0,
                  },
                })
              }
            >
              {item.audio?.muted ? <VolumeXIcon /> : <Volume2Icon />}
            </Button>
          </div>
        </CollapsiblePanel>
      )}
      {item.kind === "clip" && !isAudioOnly && (
        <CollapsiblePanel title="Alignment">
          <div className="flex gap-3 px-2 py-2">
            <div className="flex overflow-hidden rounded-lg bg-muted">
              {(
                [
                  ["start", "Align left", AlignStartVerticalIcon],
                  ["center", "Align horizontal center", AlignCenterVerticalIcon],
                  ["end", "Align right", AlignEndVerticalIcon],
                ] as const
              ).map(([alignment, label, Icon], index) => (
                <Button
                  key={alignment}
                  type="button"
                  size="icon-sm"
                  variant="ghost"
                  className={index ? "rounded-none border-l" : "rounded-none"}
                  aria-label={label}
                  title={label}
                  onClick={() => alignClip("horizontal", alignment)}
                >
                  <Icon />
                </Button>
              ))}
            </div>
            <div className="flex overflow-hidden rounded-lg bg-muted">
              {(
                [
                  ["start", "Align top", AlignStartHorizontalIcon],
                  ["center", "Align vertical center", AlignCenterHorizontalIcon],
                  ["end", "Align bottom", AlignEndHorizontalIcon],
                ] as const
              ).map(([alignment, label, Icon], index) => (
                <Button
                  key={alignment}
                  type="button"
                  size="icon-sm"
                  variant="ghost"
                  className={index ? "rounded-none border-l" : "rounded-none"}
                  aria-label={label}
                  title={label}
                  onClick={() => alignClip("vertical", alignment)}
                >
                  <Icon />
                </Button>
              ))}
            </div>
          </div>
        </CollapsiblePanel>
      )}
      {!isAudioOnly && (
        <CollapsiblePanel key={item.id} title="Transform">
          <PcField label="Position X">
            <PcNumber
              value={transform.position.x}
              onChange={(x) =>
                patch({
                  transform: { ...transform, position: { ...transform.position, x } },
                })
              }
            />
          </PcField>
          <PcField label="Position Y">
            <PcNumber
              value={transform.position.y}
              onChange={(y) =>
                patch({
                  transform: { ...transform, position: { ...transform.position, y } },
                })
              }
            />
          </PcField>
          <PcField label="Scale X">
            <PcNumber
              step={0.05}
              value={transform.scale.x}
              onChange={(x) =>
                patch({ transform: { ...transform, scale: { ...transform.scale, x } } })
              }
            />
          </PcField>
          <PcField label="Scale Y">
            <PcNumber
              step={0.05}
              value={transform.scale.y}
              onChange={(y) =>
                patch({ transform: { ...transform, scale: { ...transform.scale, y } } })
              }
            />
          </PcField>
          <PcField label="Rotation">
            <PcNumber
              value={transform.rotation}
              onChange={(rotation) => patch({ transform: { ...transform, rotation } })}
            />
          </PcField>
          <PcField label="Opacity">
            <PcNumber
              min={0}
              max={1}
              step={0.05}
              value={item.opacity}
              onChange={(opacity) => patch({ opacity })}
            />
          </PcField>
        </CollapsiblePanel>
      )}
      {item.kind === "clip" && !isAudioOnly && (
        <CollapsiblePanel title="Crop (%)">
          {(["left", "top", "right", "bottom"] as const).map((key) => (
            <PcField key={key} label={key[0]!.toUpperCase() + key.slice(1)}>
              <PcNumber
                min={0}
                max={90}
                value={crop[key]}
                onChange={(value) => patchCrop(key, value)}
              />
            </PcField>
          ))}
        </CollapsiblePanel>
      )}
    </AppPane>
  );
}
