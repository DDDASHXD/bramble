"use client";
import React from "react";
import {
  evaluateTimelineItem,
  keyframePointId,
  secondsToTime,
  selectActiveSequence,
  selectFocusedItem,
  timeToSeconds,
  type JsonValue,
  type KeyframeEasing,
  type ProjectCommand,
  type TimelineItem,
} from "@workspace/editor-core";
import { useEditorSelector, useEditorStore } from "@workspace/editor-core/react";
import AppPane from "../app-pane";
import { PcColor, PcField, PcNumber, PcTextArea } from "../pcui-fields";
import { Button } from "@workspace/ui/components/button";
import { CollapsiblePanel } from "@workspace/ui/components/collapsible-panel";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@workspace/ui/components/select";
import {
  AlignCenterHorizontalIcon,
  AlignCenterVerticalIcon,
  AlignEndHorizontalIcon,
  AlignEndVerticalIcon,
  AlignStartHorizontalIcon,
  AlignStartVerticalIcon,
  FlipHorizontal2Icon,
  FlipVertical2Icon,
  Volume2Icon,
  VolumeXIcon,
  AudioLinesIcon,
  DiamondIcon,
} from "lucide-react";
import {
  TRANSITIONS,
  TRANSITIONS_ENABLED,
  isTransitionItem,
  transitionFor,
} from "@/lib/transitions";
import { flippedScalePatch, type FlipAxis } from "@/lib/item-flip";
import { fontEntryFor } from "@/lib/google-fonts";
import { measureTextBox, textItemSize } from "@/lib/text-layout";
import { FontPicker } from "../font-picker";
import { useShortcutLabel } from "../shortcut-label";
import { TransitionGrid } from "./transition-grid";
import { useMediaWorkflow } from "../media-workflow";

const TEXT_WEIGHTS = [
  { value: 100, label: "Thin" },
  { value: 200, label: "Extra light" },
  { value: 300, label: "Light" },
  { value: 400, label: "Regular" },
  { value: 500, label: "Medium" },
  { value: 600, label: "Semi bold" },
  { value: 700, label: "Bold" },
  { value: 800, label: "Extra bold" },
  { value: 900, label: "Black" },
] as const;

const EASINGS: Array<{ value: KeyframeEasing; label: string }> = [
  { value: "linear", label: "Linear" },
  { value: "ease", label: "Ease" },
  { value: "ease-in", label: "Ease in" },
  { value: "ease-out", label: "Ease out" },
  { value: "ease-in-out", label: "Ease in out" },
  { value: "hold", label: "Hold" },
  { value: "spring", label: "Spring" },
  { value: "spring-gentle", label: "Spring gentle" },
  { value: "spring-bouncy", label: "Spring bouncy" },
];

const KeyframeFieldContext = React.createContext<{
  enabled: boolean;
  localTime: number;
  keyframes: TimelineItem["keyframes"];
  put(path: string, value: JsonValue): void;
  remove(path: string): void;
} | null>(null);

const KeyframeField = ({
  label,
  path,
  value,
  children,
}: {
  label: string;
  path: string;
  value: JsonValue;
  children: React.ReactNode;
}) => {
  const context = React.useContext(KeyframeFieldContext);
  const hasPoint = Boolean(
    context?.keyframes?.[path]?.some(
      (frame) => Math.abs(timeToSeconds(frame.time) - context.localTime) < 0.0005,
    ),
  );
  return (
    <PcField
      label={label}
      action={
        context?.enabled ? (
          <Button
            type="button"
            size="icon-sm"
            variant={hasPoint ? "secondary" : "ghost"}
            aria-label={
              hasPoint ? `Remove ${label} keyframe` : `Add ${label} keyframe`
            }
            title={
              hasPoint
                ? `Remove ${label} keyframe at playhead`
                : `Add ${label} keyframe at playhead`
            }
            onClick={() =>
              hasPoint ? context.remove(path) : context.put(path, value)
            }
          >
            <DiamondIcon />
          </Button>
        ) : undefined
      }
    >
      {children}
    </PcField>
  );
};

export default function Properties() {
  const store = useEditorStore();
  const { assets, separateAudio, patchItem } = useMediaWorkflow();
  const item = useEditorSelector(selectFocusedItem);
  const sequence = useEditorSelector(selectActiveSequence);
  const projectAssets = useEditorSelector((state) => state.project?.assets);
  const track = sequence?.tracks.find((candidate) =>
    candidate.items.some((entry) => entry.id === item?.id),
  );
  const playhead = useEditorSelector(
    (state) => ({
      time: timeToSeconds(state.session.playhead),
      playing: state.session.playing,
    }),
    (previous, next) =>
      (previous.playing && next.playing) ||
      (!previous.playing && !next.playing && previous.time === next.time),
  ).time;
  const selectedKeyframeIds = useEditorSelector(
    (state) => state.session.selectedKeyframeIds,
  );
  const setSelectedEasing = (easing: KeyframeEasing) => {
    if (!sequence || !selectedKeyframeIds.length) return;
    const selected = new Set(selectedKeyframeIds);
    const commands: ProjectCommand[] = [];
    for (const candidateTrack of sequence.tracks)
      for (const candidateItem of candidateTrack.items) {
        let changed = false;
        const keyframes = Object.fromEntries(
          Object.entries(candidateItem.keyframes ?? {}).map(([path, frames]) => {
            const selectedTimes = frames
              .filter((frame) =>
                  selected.has(keyframePointId(candidateItem.id, path, frame.time)),
                )
              .map((frame) => timeToSeconds(frame.time));
            if (!selectedTimes.length) return [path, frames];
            const minimum = Math.min(...selectedTimes);
            const maximum = Math.max(...selectedTimes);
            const next = frames.map((frame) => {
              const time = timeToSeconds(frame.time);
              const inSelectedInterval =
                selectedTimes.length > 1
                  ? time >= minimum && time < maximum
                  : selectedTimes.includes(time);
              if (!inSelectedInterval) return frame;
              changed = true;
              return { ...frame, easing };
            });
            return [path, next];
          }),
        );
        if (changed)
          commands.push({
            type: "item/update",
            sequenceId: sequence.id,
            trackId: candidateTrack.id,
            itemId: candidateItem.id,
            patch: { keyframes },
          });
      }
    if (commands.length)
      store.transaction(commands, { label: "Change keyframe easing" });
  };
  const patch = (next: Partial<Omit<TimelineItem, "id">>) => {
    if (item && sequence && track)
      patchItem(sequence.id, track.id, item.id, next, {
        mergeKey: `properties:${item.id}`,
      });
  };
  const flipHorizontalShortcut = useShortcutLabel("clip.flipHorizontal");
  const flipVerticalShortcut = useShortcutLabel("clip.flipVertical");
  if (!item)
    return (
      <AppPane className="h-full">
        <p className="text-xs font-semibold">Properties</p>
        <div className="flex flex-1 items-center justify-center text-center text-[11px] text-muted-foreground">
          Select a timeline or canvas element to edit it.
        </div>
      </AppPane>
    );
  const selectedItemTarget = [...selectedKeyframeIds]
    .reverse()
    .map((key) => key.split("|"))
    .find(([selectedItemId]) => selectedItemId === item.id);
  const selectedItemTime = selectedItemTarget
    ? Number(selectedItemTarget[2])
    : Number.NaN;
  const localTime = Number.isFinite(selectedItemTime)
    ? selectedItemTime
    : Math.max(
        0,
        Math.min(
          timeToSeconds(item.range.duration),
          playhead - timeToSeconds(item.range.start),
        ),
      );
  const displayedItem = evaluateTimelineItem(
    item,
    timeToSeconds(item.range.start) + localTime,
  );
  const selectedKeyframeSet = new Set(selectedKeyframeIds);
  const selectedEasings = [
    ...new Set(
      sequence?.tracks.flatMap((candidateTrack) =>
        candidateTrack.items.flatMap((candidateItem) =>
          Object.entries(candidateItem.keyframes ?? {}).flatMap(([path, frames]) =>
            frames.flatMap((frame) =>
              selectedKeyframeSet.has(
                keyframePointId(candidateItem.id, path, frame.time),
              )
                ? [frame.easing]
                : [],
            ),
          ),
        ),
      ) ?? [],
    ),
  ];
  const putKeyframe = (path: string, value: JsonValue) => {
    if (!sequence || !track?.keyframesEnabled) return;
    const selectedTarget = [...selectedKeyframeIds]
      .reverse()
      .map((key) => key.split("|"))
      .find(
        ([selectedItemId, selectedPath]) =>
          selectedItemId === item.id && selectedPath === path,
      );
    const selectedTime = selectedTarget ? Number(selectedTarget[2]) : Number.NaN;
    const targetTime = Number.isFinite(selectedTime) ? selectedTime : localTime;
    const frames = [...(item.keyframes?.[path] ?? [])];
    const existing = frames.findIndex(
      (frame) => Math.abs(timeToSeconds(frame.time) - targetTime) < 0.0005,
    );
    const frame = { time: secondsToTime(targetTime), value, easing: "linear" as const };
    if (existing >= 0) frames[existing] = { ...frames[existing]!, value };
    else frames.push(frame);
    frames.sort((a, b) => timeToSeconds(a.time) - timeToSeconds(b.time));
    patch({ keyframes: { ...item.keyframes, [path]: frames } });
  };
  const removeKeyframe = (path: string) => {
    if (!sequence || !track?.keyframesEnabled) return;
    const frames = (item.keyframes?.[path] ?? []).filter(
      (frame) => Math.abs(timeToSeconds(frame.time) - localTime) >= 0.0005,
    );
    const next = { ...item.keyframes };
    if (frames.length) next[path] = frames;
    else delete next[path];
    patch({ keyframes: Object.keys(next).length ? next : undefined });
    store.updateSession({
      selectedKeyframeIds: selectedKeyframeIds.filter(
        (key) => key !== keyframePointId(item.id, path, secondsToTime(localTime)),
      ),
    });
  };
  const keyframedPatch = (
    path: string,
    value: JsonValue,
    next: Partial<Omit<TimelineItem, "id">>,
  ) => {
    patch(next);
    if (track?.keyframesEnabled) putKeyframe(path, value);
  };
  const focusedAsset = item.assetId
    ? projectAssets?.find((asset) => asset.id === item.assetId)
    : undefined;
  const isAudioOnly =
    item.kind === "clip" &&
    (track?.kind === "audio" ||
      (focusedAsset?.kind === "media" && focusedAsset.mediaKind === "audio"));
  const canSeparateAudio =
    item.kind === "clip" &&
    track?.kind !== "audio" &&
    focusedAsset?.kind === "media" &&
    focusedAsset.mediaKind === "video" &&
    Boolean(item.assetId && assets.get(item.assetId)?.waveform);
  const transform = displayedItem.transform;
  const shapeData = displayedItem.shape?.data as
    | {
        width?: number;
        height?: number;
        fill?: string;
        stroke?: string;
        strokeWidth?: number;
        sides?: number;
      }
    | undefined;
  const drawingPoints = displayedItem.drawing?.points ?? [];
  const drawingWidth = drawingPoints.length
    ? Math.max(...drawingPoints.map((point) => point.x)) -
      Math.min(...drawingPoints.map((point) => point.x))
    : 0;
  const drawingHeight = drawingPoints.length
    ? Math.max(...drawingPoints.map((point) => point.y)) -
      Math.min(...drawingPoints.map((point) => point.y))
    : 0;
  const textSize =
    item.kind === "text" ? textItemSize(displayedItem) : { width: 0, height: 0 };
  const clipWidth =
    item.kind === "text"
      ? textSize.width
      : item.kind === "shape"
        ? (shapeData?.width ?? 340)
        : item.kind === "drawing"
          ? Math.max(20, drawingWidth)
          : focusedAsset?.kind === "media"
            ? (focusedAsset.metadata?.width ?? 400)
            : 400;
  const clipHeight =
    item.kind === "text"
      ? textSize.height
      : item.kind === "shape"
        ? (shapeData?.height ?? 340)
        : item.kind === "drawing"
          ? Math.max(20, drawingHeight)
          : focusedAsset?.kind === "media"
            ? (focusedAsset.metadata?.height ?? 225)
            : 225;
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
  const flipClip = (axis: FlipAxis) => {
    patch(flippedScalePatch(item, axis));
  };
  const crop = (displayedItem.masks.find((mask) => mask.id === "crop")?.data ?? {
    left: 0,
    top: 0,
    right: 0,
    bottom: 0,
  }) as { left: number; top: number; right: number; bottom: number };
  const patchCrop = (key: keyof typeof crop, value: number) =>
    keyframedPatch(`crop.${key}`, value, {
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
  const canAlign =
    ((item.kind === "clip" && !isAudioOnly) ||
      item.kind === "shape" ||
      item.kind === "drawing" ||
      item.kind === "text") &&
    !isTransitionItem(item);
  return (
    <KeyframeFieldContext.Provider
      value={{
        enabled: Boolean(track?.keyframesEnabled),
        localTime,
        keyframes: item.keyframes,
        put: putKeyframe,
        remove: removeKeyframe,
      }}
    >
      <AppPane className="h-full gap-3 overflow-y-auto p-3">
        <div>
          <p className="text-xs font-semibold text-foreground">{item.name}</p>
          <p className="text-[10px] uppercase text-muted-foreground">{item.kind}</p>
        </div>
        {selectedKeyframeIds.length > 0 && (
          <CollapsiblePanel title="Keyframes">
            <PcField label="Easing">
              <Select
                value={selectedEasings.length === 1 ? selectedEasings[0] : null}
                onValueChange={(value) =>
                  value && setSelectedEasing(value as KeyframeEasing)
                }
              >
                <SelectTrigger size="sm" className="w-full text-[11px]">
                  <SelectValue
                    placeholder={selectedEasings.length > 1 ? "Mixed" : "Choose easing"}
                  />
                </SelectTrigger>
                <SelectContent>
                  {EASINGS.map((easing) => (
                    <SelectItem key={easing.value} value={easing.value}>
                      {easing.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </PcField>
          </CollapsiblePanel>
        )}
        {TRANSITIONS_ENABLED && item.kind === "transition" && (
          <CollapsiblePanel title="Transitions">
            <TransitionGrid
              selectedId={
                item.transitionOut?.definitionId ??
                item.transitionIn?.definitionId ??
                "cross-dissolve"
              }
              onSelect={(definitionId) => {
                const definition = TRANSITIONS.find(
                  (entry) => entry.id === definitionId,
                );
                if (!definition || !sequence || !track) return;
                store.dispatch({
                  type: "item/update",
                  sequenceId: sequence.id,
                  trackId: track.id,
                  itemId: item.id,
                  patch: {
                    name: definition.name,
                    transitionOut: transitionFor(
                      definition.id,
                      timeToSeconds(item.range.duration),
                      item.transitionOut?.parameters.automatic === true,
                    ),
                    transitionIn: undefined,
                  },
                });
              }}
            />
          </CollapsiblePanel>
        )}
        {item.kind === "text" && item.text && (
          <CollapsiblePanel title="Text">
            <div className="px-2 py-1">
              <PcTextArea
                value={item.text.content}
                onChange={(content) =>
                  patch({ text: { ...item.text!, content } })
                }
              />
            </div>
            <PcField label="Font">
              <FontPicker
                value={item.text.style.fontFamily}
                onChange={(fontFamily) => {
                  const available =
                    fontEntryFor(fontFamily)?.weights ??
                    TEXT_WEIGHTS.map((weight) => weight.value);
                  const fontWeight = available.includes(item.text!.style.fontWeight)
                    ? item.text!.style.fontWeight
                    : (available.find((weight) => weight >= 700) ??
                      available[available.length - 1] ??
                      400);
                  patch({
                    text: {
                      ...item.text!,
                      style: { ...item.text!.style, fontFamily, fontWeight },
                    },
                  });
                }}
              />
            </PcField>
            <PcField label="Weight">
              <Select
                value={String(item.text.style.fontWeight)}
                onValueChange={(value) => {
                  if (!value) return;
                  patch({
                    text: {
                      ...item.text!,
                      style: {
                        ...item.text!.style,
                        fontWeight: Number(value),
                      },
                    },
                  });
                }}
              >
                <SelectTrigger className="h-7 w-full text-[11px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {TEXT_WEIGHTS.filter((weight) => {
                    const available = fontEntryFor(
                      item.text!.style.fontFamily,
                    )?.weights;
                    return !available || available.includes(weight.value);
                  }).map((weight) => (
                    <SelectItem key={weight.value} value={String(weight.value)}>
                      {weight.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </PcField>
            <KeyframeField
              label="Font size"
              path="text.style.fontSize"
              value={displayedItem.text?.style.fontSize ?? item.text.style.fontSize}
            >
              <PcNumber
                min={1}
                value={displayedItem.text?.style.fontSize ?? item.text.style.fontSize}
                onChange={(fontSize) =>
                  keyframedPatch("text.style.fontSize", fontSize, {
                    text: {
                      ...item.text!,
                      style: { ...item.text!.style, fontSize },
                    },
                  })
                }
              />
            </KeyframeField>
            <KeyframeField
              label="Color"
              path="text.style.color"
              value={displayedItem.text?.style.color ?? item.text.style.color}
            >
              <PcColor
                value={displayedItem.text?.style.color ?? item.text.style.color}
                onChange={(color) =>
                  keyframedPatch("text.style.color", color, {
                    text: {
                      ...item.text!,
                      style: { ...item.text!.style, color },
                    },
                  })
                }
              />
            </KeyframeField>
            <PcField label="Align">
              <div className="flex overflow-hidden rounded-lg bg-muted">
                {(
                  [
                    ["left", "Align text left", AlignStartVerticalIcon],
                    ["center", "Align text center", AlignCenterVerticalIcon],
                    ["right", "Align text right", AlignEndVerticalIcon],
                  ] as const
                ).map(([align, label, Icon], index) => (
                  <Button
                    key={align}
                    type="button"
                    size="icon-sm"
                    variant={
                      item.text!.style.align === align ? "secondary" : "ghost"
                    }
                    className={index ? "rounded-none border-l" : "rounded-none"}
                    aria-label={label}
                    title={label}
                    onClick={() =>
                      patch({
                        text: {
                          ...item.text!,
                          style: { ...item.text!.style, align },
                        },
                      })
                    }
                  >
                    <Icon />
                  </Button>
                ))}
              </div>
            </PcField>
            <PcField label="Sizing">
              <Select
                value={item.text.sizing ?? "auto"}
                onValueChange={(value) => {
                  if (!value) return;
                  const sizing = value === "fixed" ? "fixed" : "auto";
                  if (sizing === "fixed") {
                    const measured = measureTextBox({
                      ...item.text!,
                      sizing: "auto",
                    });
                    patch({
                      text: {
                        ...item.text!,
                        sizing,
                        boxWidth: item.text!.boxWidth ?? measured.width,
                        boxHeight: item.text!.boxHeight ?? measured.height,
                        style: {
                          ...item.text!.style,
                          verticalAlign: item.text!.style.verticalAlign ?? "top",
                        },
                      },
                    });
                    return;
                  }
                  patch({
                    text: {
                      ...item.text!,
                      sizing,
                      style: {
                        ...item.text!.style,
                        verticalAlign: "middle",
                      },
                    },
                  });
                }}
              >
                <SelectTrigger className="h-7 w-full text-[11px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="auto">Automatic</SelectItem>
                  <SelectItem value="fixed">Manual</SelectItem>
                </SelectContent>
              </Select>
            </PcField>
            {(item.text.sizing ?? "auto") === "fixed" && (
              <>
                <PcField label="Box width">
                  <PcNumber
                    min={8}
                    value={item.text.boxWidth ?? textSize.width}
                    onChange={(boxWidth) =>
                      patch({
                        text: {
                          ...item.text!,
                          sizing: "fixed",
                          boxWidth: Math.max(8, boxWidth),
                        },
                      })
                    }
                  />
                </PcField>
                <PcField label="Box height">
                  <PcNumber
                    min={8}
                    value={item.text.boxHeight ?? textSize.height}
                    onChange={(boxHeight) =>
                      patch({
                        text: {
                          ...item.text!,
                          sizing: "fixed",
                          boxHeight: Math.max(8, boxHeight),
                        },
                      })
                    }
                  />
                </PcField>
                <PcField label="V align">
                  <div className="flex overflow-hidden rounded-lg bg-muted">
                    {(
                      [
                        ["top", "Align text top", AlignStartHorizontalIcon],
                        [
                          "middle",
                          "Align text middle",
                          AlignCenterHorizontalIcon,
                        ],
                        ["bottom", "Align text bottom", AlignEndHorizontalIcon],
                      ] as const
                    ).map(([verticalAlign, label, Icon], index) => (
                      <Button
                        key={verticalAlign}
                        type="button"
                        size="icon-sm"
                        variant={
                          (item.text!.style.verticalAlign ?? "top") ===
                          verticalAlign
                            ? "secondary"
                            : "ghost"
                        }
                        className={
                          index ? "rounded-none border-l" : "rounded-none"
                        }
                        aria-label={label}
                        title={label}
                        onClick={() =>
                          patch({
                            text: {
                              ...item.text!,
                              style: {
                                ...item.text!.style,
                                verticalAlign,
                              },
                            },
                          })
                        }
                      >
                        <Icon />
                      </Button>
                    ))}
                  </div>
                </PcField>
              </>
            )}
          </CollapsiblePanel>
        )}
        {item.kind === "shape" && item.shape && shapeData && (
          <CollapsiblePanel title="Shape">
            <KeyframeField
              label="Width"
              path="shape.data.width"
              value={shapeData.width ?? 340}
            >
              <PcNumber
                min={1}
                value={shapeData.width ?? 340}
                onChange={(width) =>
                  keyframedPatch("shape.data.width", width, {
                    shape: { ...item.shape!, data: { ...shapeData, width } },
                  })
                }
              />
            </KeyframeField>
            <KeyframeField
              label="Height"
              path="shape.data.height"
              value={shapeData.height ?? 340}
            >
              <PcNumber
                min={1}
                value={shapeData.height ?? 340}
                onChange={(height) =>
                  keyframedPatch("shape.data.height", height, {
                    shape: { ...item.shape!, data: { ...shapeData, height } },
                  })
                }
              />
            </KeyframeField>
            {item.shape.kind === "polygon" && (
              <KeyframeField
                label="Sides"
                path="shape.data.sides"
                value={shapeData.sides ?? 5}
              >
                <PcNumber
                  min={3}
                  max={24}
                  value={shapeData.sides ?? 5}
                  onChange={(sides) =>
                    keyframedPatch("shape.data.sides", Math.round(sides), {
                      shape: {
                        ...item.shape!,
                        data: { ...shapeData, sides: Math.round(sides) },
                      },
                    })
                  }
                />
              </KeyframeField>
            )}
            {item.shape.kind !== "line" && (
              <KeyframeField
                label="Fill"
                path="shape.data.fill"
                value={shapeData.fill ?? "#ffffff"}
              >
                <PcColor
                  value={shapeData.fill ?? "#ffffff"}
                  onChange={(fill) =>
                    keyframedPatch("shape.data.fill", fill, {
                      shape: { ...item.shape!, data: { ...shapeData, fill } },
                    })
                  }
                />
              </KeyframeField>
            )}
            <KeyframeField
              label="Outline"
              path="shape.data.stroke"
              value={shapeData.stroke ?? "#000000"}
            >
              <PcColor
                value={shapeData.stroke ?? "#000000"}
                onChange={(stroke) =>
                  keyframedPatch("shape.data.stroke", stroke, {
                    shape: { ...item.shape!, data: { ...shapeData, stroke } },
                  })
                }
              />
            </KeyframeField>
            <KeyframeField
              label="Outline width"
              path="shape.data.strokeWidth"
              value={shapeData.strokeWidth ?? 0}
            >
              <PcNumber
                min={0}
                value={shapeData.strokeWidth ?? 0}
                onChange={(strokeWidth) =>
                  keyframedPatch("shape.data.strokeWidth", strokeWidth, {
                    shape: { ...item.shape!, data: { ...shapeData, strokeWidth } },
                  })
                }
              />
            </KeyframeField>
          </CollapsiblePanel>
        )}
        {item.kind === "drawing" && item.drawing && (
          <CollapsiblePanel title="Drawing">
            <KeyframeField
              label="Color"
              path="drawing.color"
              value={displayedItem.drawing?.color ?? "#ffffff"}
            >
              <PcColor
                value={displayedItem.drawing?.color ?? "#ffffff"}
                onChange={(color) =>
                  keyframedPatch("drawing.color", color, {
                    drawing: { ...item.drawing!, color },
                  })
                }
              />
            </KeyframeField>
            <KeyframeField
              label="Width"
              path="drawing.width"
              value={displayedItem.drawing?.width ?? 8}
            >
              <PcNumber
                min={1}
                max={200}
                value={displayedItem.drawing?.width ?? 8}
                onChange={(width) =>
                  keyframedPatch("drawing.width", width, {
                    drawing: { ...item.drawing!, width },
                  })
                }
              />
            </KeyframeField>
          </CollapsiblePanel>
        )}
        {item.kind === "clip" && (
          <CollapsiblePanel title="Audio">
            {canSeparateAudio && (
              <div className="px-2 py-1">
                <Button
                  className="w-full"
                  variant="secondary"
                  onClick={() =>
                    separateAudio(item.id).catch((error) =>
                      window.alert(
                        error instanceof Error
                          ? error.message
                          : "Could not separate audio.",
                      ),
                    )
                  }
                >
                  <AudioLinesIcon /> Separate audio
                </Button>
              </div>
            )}
            <KeyframeField
              label="Volume (%)"
              path="audio.volume"
              value={displayedItem.audio?.volume ?? 1}
            >
              <PcNumber
                min={0}
                max={200}
                step={1}
                value={(displayedItem.audio?.volume ?? 1) * 100}
                onChange={(volume) =>
                  keyframedPatch("audio.volume", volume / 100, {
                    audio: {
                      volume: volume / 100,
                      muted: item.audio?.muted ?? false,
                      pan: item.audio?.pan ?? 0,
                    },
                  })
                }
              />
            </KeyframeField>
            <KeyframeField
              label="Pan"
              path="audio.pan"
              value={displayedItem.audio?.pan ?? 0}
            >
              <PcNumber
                min={-1}
                max={1}
                step={0.05}
                value={displayedItem.audio?.pan ?? 0}
                onChange={(pan) =>
                  keyframedPatch("audio.pan", pan, {
                    audio: {
                      volume: item.audio?.volume ?? 1,
                      muted: item.audio?.muted ?? false,
                      pan,
                    },
                  })
                }
              />
            </KeyframeField>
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
        {canAlign && (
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
        {!isAudioOnly && item.kind !== "transition" && (
          <CollapsiblePanel key={item.id} title="Transform">
            <KeyframeField
              label="Position X"
              path="transform.position.x"
              value={transform.position.x}
            >
              <PcNumber
                value={transform.position.x}
                onChange={(x) =>
                  keyframedPatch("transform.position.x", x, {
                    transform: { ...transform, position: { ...transform.position, x } },
                  })
                }
              />
            </KeyframeField>
            <KeyframeField
              label="Position Y"
              path="transform.position.y"
              value={transform.position.y}
            >
              <PcNumber
                value={transform.position.y}
                onChange={(y) =>
                  keyframedPatch("transform.position.y", y, {
                    transform: { ...transform, position: { ...transform.position, y } },
                  })
                }
              />
            </KeyframeField>
            <KeyframeField
              label="Scale X"
              path="transform.scale.x"
              value={transform.scale.x}
            >
              <PcNumber
                step={0.05}
                value={transform.scale.x}
                onChange={(x) =>
                  keyframedPatch("transform.scale.x", x, {
                    transform: { ...transform, scale: { ...transform.scale, x } },
                  })
                }
              />
            </KeyframeField>
            <KeyframeField
              label="Scale Y"
              path="transform.scale.y"
              value={transform.scale.y}
            >
              <PcNumber
                step={0.05}
                value={transform.scale.y}
                onChange={(y) =>
                  keyframedPatch("transform.scale.y", y, {
                    transform: { ...transform, scale: { ...transform.scale, y } },
                  })
                }
              />
            </KeyframeField>
            <KeyframeField
              label="Rotation"
              path="transform.rotation"
              value={transform.rotation}
            >
              <PcNumber
                value={transform.rotation}
                onChange={(rotation) =>
                  keyframedPatch("transform.rotation", rotation, {
                    transform: { ...transform, rotation },
                  })
                }
              />
            </KeyframeField>
            <PcField label="Flip">
              <div className="flex overflow-hidden rounded-lg bg-muted">
                <Button
                  type="button"
                  size="icon-sm"
                  variant={transform.scale.x < 0 ? "secondary" : "ghost"}
                  className="rounded-none"
                  aria-label="Flip horizontal"
                  title={`Flip horizontal (${flipHorizontalShortcut})`}
                  onClick={() => flipClip("x")}
                >
                  <FlipHorizontal2Icon />
                </Button>
                <Button
                  type="button"
                  size="icon-sm"
                  variant={transform.scale.y < 0 ? "secondary" : "ghost"}
                  className="rounded-none border-l"
                  aria-label="Flip vertical"
                  title={`Flip vertical (${flipVerticalShortcut})`}
                  onClick={() => flipClip("y")}
                >
                  <FlipVertical2Icon />
                </Button>
              </div>
            </PcField>
            <KeyframeField label="Opacity" path="opacity" value={displayedItem.opacity}>
              <PcNumber
                min={0}
                max={100}
                step={1}
                value={Math.round(displayedItem.opacity * 100)}
                onChange={(percent) => {
                  const opacity = Math.min(1, Math.max(0, percent / 100));
                  keyframedPatch("opacity", opacity, { opacity });
                }}
              />
            </KeyframeField>
          </CollapsiblePanel>
        )}
        {item.kind === "clip" && !isAudioOnly && (
          <CollapsiblePanel title="Crop (%)">
            {(["left", "top", "right", "bottom"] as const).map((key) => (
              <KeyframeField
                key={key}
                label={key[0]!.toUpperCase() + key.slice(1)}
                path={`crop.${key}`}
                value={crop[key]}
              >
                <PcNumber
                  min={0}
                  max={90}
                  value={crop[key]}
                  onChange={(value) => patchCrop(key, value)}
                />
              </KeyframeField>
            ))}
          </CollapsiblePanel>
        )}
      </AppPane>
    </KeyframeFieldContext.Provider>
  );
}
