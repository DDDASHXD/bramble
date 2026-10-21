"use client";

import {
  AlignCenterHorizontalIcon,
  AlignCenterVerticalIcon,
  AlignEndHorizontalIcon,
  AlignEndVerticalIcon,
  AlignStartHorizontalIcon,
  AlignStartVerticalIcon,
  AudioLinesIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  DiamondIcon,
  EyeIcon,
  EyeOffIcon,
  FlipHorizontal2Icon,
  FlipVertical2Icon,
  TimerIcon,
  Trash2Icon,
  Volume2Icon,
  VolumeXIcon,
} from "lucide-react";
import {
  isPaintObject,
  isPathAnimated,
  normalizePaint,
  solidColor,
  timeToSeconds,
  TRANSITIONS,
  transitionFor,
  type FlipAxis,
  type JsonValue,
  type Paint,
  type Sequence,
  type TimelineItem,
} from "@workspace/editor-core";
import { useEditorStore } from "@workspace/editor-core/react";
import { fontEntryFor } from "@/lib/google-fonts";
import { actions } from "@/lib/actions";
import { Button } from "@workspace/ui/components/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@workspace/ui/components/select";
import { FontPicker } from "../../font-picker";
import { PcColor, PcNumber, PcText, PcTextArea } from "../../pcui-fields";
import { TransitionGrid } from "../transition-grid";
import {
  ROW_HEIGHT,
  TRANSITIONS_HEIGHT,
  VALUE_WIDTH_ANIMATED,
  VALUE_WIDTH_STATIC,
  rowHeight,
  type EffectGroup,
  type EffectNode,
  type EffectProperty,
} from "./schema";
import { readDisplayedValue, readSequenceValue } from "./values";

type EditorStore = ReturnType<typeof useEditorStore>;

export const EffectPropertyRows = ({
  rows,
  animated,
  treeExpanded,
  toggleGroup,
  toggleAppliedEffect,
  removeAppliedEffect,
  item,
  settingsSequence,
  displayedItem,
  textSize,
  localTime,
  toggleAnimation,
  removeKeyframeAtPlayhead,
  putKeyframe,
  sequence,
  track,
  store,
  setPropertyValue,
  separateAudio,
  flipHorizontalShortcut,
  flipVerticalShortcut,
  flipClip,
  alignClip,
}: {
  rows: Array<{ node: EffectNode; depth: number }>;
  animated: boolean;
  treeExpanded: Set<string>;
  toggleGroup: (node: EffectGroup) => void;
  toggleAppliedEffect: (effectId: string, enabled: boolean) => void;
  removeAppliedEffect: (effectId: string) => void;
  item: TimelineItem | null;
  settingsSequence: Sequence | null;
  displayedItem: TimelineItem | null;
  textSize: { width: number; height: number };
  localTime: number;
  toggleAnimation: (path: string) => void;
  removeKeyframeAtPlayhead: (path: string) => void;
  putKeyframe: (path: string, value: JsonValue) => void;
  sequence: Sequence | null;
  track: Sequence["tracks"][number] | undefined;
  store: EditorStore;
  setPropertyValue: (property: EffectProperty, raw: JsonValue) => void;
  separateAudio: (itemId?: string) => Promise<void>;
  flipHorizontalShortcut: string;
  flipVerticalShortcut: string;
  flipClip: (axis: FlipAxis) => void;
  alignClip: (
    axis: "horizontal" | "vertical",
    alignment: "start" | "center" | "end",
  ) => void;
}) => {
const renderButtonGroup = (property: EffectProperty) => {
    if (!property.buttons) return null;
    if (property.buttons === "separate-audio") {
      return (
        <Button
          type="button"
          size="sm"
          variant="secondary"
          className="h-6 px-2 text-[10px]"
          onClick={() =>
            item &&
            separateAudio(item.id).catch((error) =>
              window.alert(
                error instanceof Error
                  ? error.message
                  : "Could not separate audio.",
              ),
            )
          }
        >
          <AudioLinesIcon className="size-3" /> Separate
        </Button>
      );
    }
    if (property.buttons === "mute") {
      const muted = item?.audio?.muted ?? false;
      return (
        <Button
          type="button"
          size="icon-xs"
          variant={muted ? "secondary" : "ghost"}
          className="size-5"
          aria-label={muted ? "Unmute clip" : "Mute clip"}
          onClick={() => {
            if (item) actions.timeline.clips.mute([item.id]);
          }}
        >
          {muted ? (
            <VolumeXIcon className="size-3" />
          ) : (
            <Volume2Icon className="size-3" />
          )}
        </Button>
      );
    }
    if (property.buttons === "flip") {
      const scale = displayedItem?.transform.scale ?? item?.transform.scale;
      return (
        <div className="flex overflow-hidden rounded-md bg-muted">
          <Button
            type="button"
            size="icon-xs"
            variant={scale && scale.x < 0 ? "secondary" : "ghost"}
            className="size-5 rounded-none"
            aria-label="Flip horizontal"
            title={`Flip horizontal (${flipHorizontalShortcut})`}
            onClick={() => flipClip("x")}
          >
            <FlipHorizontal2Icon className="size-3" />
          </Button>
          <Button
            type="button"
            size="icon-xs"
            variant={scale && scale.y < 0 ? "secondary" : "ghost"}
            className="size-5 rounded-none border-l"
            aria-label="Flip vertical"
            title={`Flip vertical (${flipVerticalShortcut})`}
            onClick={() => flipClip("y")}
          >
            <FlipVertical2Icon className="size-3" />
          </Button>
        </div>
      );
    }
    if (property.buttons === "align-h" || property.buttons === "align-v") {
      const horizontal = property.buttons === "align-h";
      const entries = horizontal
        ? ([
            ["start", "Align left", AlignStartVerticalIcon],
            ["center", "Align horizontal center", AlignCenterVerticalIcon],
            ["end", "Align right", AlignEndVerticalIcon],
          ] as const)
        : ([
            ["start", "Align top", AlignStartHorizontalIcon],
            ["center", "Align vertical center", AlignCenterHorizontalIcon],
            ["end", "Align bottom", AlignEndHorizontalIcon],
          ] as const);
      return (
        <div className="flex overflow-hidden rounded-md bg-muted">
          {entries.map(([alignment, label, Icon], index) => (
            <Button
              key={alignment}
              type="button"
              size="icon-xs"
              variant="ghost"
              className={`size-5 rounded-none ${index ? "border-l" : ""}`}
              aria-label={label}
              title={label}
              onClick={() =>
                alignClip(horizontal ? "horizontal" : "vertical", alignment)
              }
            >
              <Icon className="size-3" />
            </Button>
          ))}
        </div>
      );
    }
    if (property.buttons === "text-align") {
      const current = item?.text?.style.align ?? "left";
      return (
        <div className="flex overflow-hidden rounded-md bg-muted">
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
              size="icon-xs"
              variant={current === align ? "secondary" : "ghost"}
              className={`size-5 rounded-none ${index ? "border-l" : ""}`}
              aria-label={label}
              title={label}
              onClick={() => setPropertyValue(property, align)}
            >
              <Icon className="size-3" />
            </Button>
          ))}
        </div>
      );
    }
    if (property.buttons === "text-valign") {
      const current = item?.text?.style.verticalAlign ?? "top";
      return (
        <div className="flex overflow-hidden rounded-md bg-muted">
          {(
            [
              ["top", "Align text top", AlignStartHorizontalIcon],
              ["middle", "Align text middle", AlignCenterHorizontalIcon],
              ["bottom", "Align text bottom", AlignEndHorizontalIcon],
            ] as const
          ).map(([verticalAlign, label, Icon], index) => (
            <Button
              key={verticalAlign}
              type="button"
              size="icon-xs"
              variant={current === verticalAlign ? "secondary" : "ghost"}
              className={`size-5 rounded-none ${index ? "border-l" : ""}`}
              aria-label={label}
              title={label}
              onClick={() => setPropertyValue(property, verticalAlign)}
            >
              <Icon className="size-3" />
            </Button>
          ))}
        </div>
      );
    }
    return null;
  }
const renderValueControl = (node: EffectProperty) => {
    if (node.control === "transitions" && item) {
      return (
        <div className="w-full overflow-y-auto py-1" style={{ maxHeight: TRANSITIONS_HEIGHT - 4 }}>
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
        </div>
      );
    }
    if (node.control === "buttons") return renderButtonGroup(node);

    const sourceItem = displayedItem ?? item;
    const raw =
      node.path.startsWith("sequence.") && settingsSequence
        ? readSequenceValue(settingsSequence, node.path)
        : sourceItem
          ? readDisplayedValue(sourceItem, node, textSize)
          : undefined;
    const displayValue =
      typeof raw === "number" && node.displayScale
        ? raw * node.displayScale
        : raw;

    if (node.control === "text" && typeof displayValue === "string") {
      return (
        <div className="min-w-0 flex-1 py-1 [&_textarea]:min-h-14">
          <PcTextArea
            value={displayValue}
            rows={2}
            onChange={(content) => setPropertyValue(node, content)}
          />
        </div>
      );
    }
    if (node.control === "string" && typeof displayValue === "string") {
      return (
        <div className="min-w-0 flex-1 [&_.pcui-element]:m-0 [&_.pcui-element]:w-full">
          <PcText
            value={displayValue}
            onChange={(next) => setPropertyValue(node, next)}
          />
        </div>
      );
    }
    if (node.control === "font" && typeof displayValue === "string") {
      return (
        <div className="min-w-0 flex-1">
          <FontPicker
            value={displayValue}
            onChange={(fontFamily) => setPropertyValue(node, fontFamily)}
          />
        </div>
      );
    }
    if (node.control === "select") {
      const stringValue =
        displayValue === undefined || displayValue === null
          ? null
          : String(displayValue);
      let options = node.options ?? [];
      if (node.path === "text.style.fontWeight" && item?.text) {
        const available = fontEntryFor(item.text.style.fontFamily)?.weights;
        if (available)
          options = options.filter((option) =>
            available.includes(Number(option.value)),
          );
      }
      return (
        <Select
          value={stringValue}
          items={options}
          onValueChange={(value) => value && setPropertyValue(node, value)}
        >
          <SelectTrigger size="sm" className="h-6 w-full min-w-0 text-[10px]">
            <SelectValue>
              {(value) =>
                options.find((option) => option.value === value)?.label ??
                (value == null ? null : String(value))
              }
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {options.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      );
    }
    if (node.control === "color") {
      const paintCapable =
        node.path === "text.style.color" ||
        node.path === "shape.data.fill" ||
        node.path === "shape.data.stroke" ||
        node.path === "sequence.background";
      const rawPaint =
        typeof displayValue === "string" || isPaintObject(displayValue)
          ? (displayValue as Paint | string)
          : "#000000";
      return (
        <div className="min-w-0 flex-1 [&_.pcui-element]:m-0 [&_.pcui-element]:w-full">
          <PcColor
            value={rawPaint}
            modes={paintCapable ? undefined : ["solid"]}
            onChange={(paint) =>
              setPropertyValue(
                node,
                paintCapable
                  ? (normalizePaint(paint) as unknown as JsonValue)
                  : solidColor(paint),
              )
            }
          />
        </div>
      );
    }
    if (node.control === "boolean") {
      return (
        <input
          type="checkbox"
          className="size-3.5 accent-primary"
          checked={Boolean(displayValue)}
          aria-label={node.label}
          onChange={(event) => setPropertyValue(node, event.target.checked)}
        />
      );
    }
    if (typeof displayValue === "number") {
      return (
        <div className="min-w-0 flex-1 [&_.pcui-element]:m-0 [&_.pcui-element]:w-full">
          <PcNumber
            variant="bare"
            min={node.min}
            max={node.max}
            step={node.step ?? 1}
            value={node.displayScale ? Math.round(displayValue) : displayValue}
            onChange={(next) => setPropertyValue(node, next)}
          />
        </div>
      );
    }
    return <span className="text-[10px] text-muted-foreground">—</span>;
  };

  return (
    <>
          {rows.map(({ node, depth }) => {
            const rowPadRight = animated ? "pr-2" : "pr-4";
            if (node.kind === "group") {
              const open = treeExpanded.has(node.id);
              const effectEnabled = node.appliedEffectEnabled !== false;
              return (
                <div
                  key={node.id}
                  className={`flex items-center gap-0.5 border-b border-border/60 ${rowPadRight}`}
                  style={{ height: ROW_HEIGHT, paddingLeft: 6 + depth * 10 }}
                >
                  <button
                    type="button"
                    className="flex min-w-0 flex-1 items-center gap-1 px-1.5 text-left text-[11px] hover:bg-muted/40"
                    style={{ height: ROW_HEIGHT }}
                    onClick={() => toggleGroup(node)}
                  >
                    {open ? (
                      <ChevronDownIcon className="size-3.5 shrink-0 text-muted-foreground" />
                    ) : (
                      <ChevronRightIcon className="size-3.5 shrink-0 text-muted-foreground" />
                    )}
                    <span
                      className={`truncate font-medium ${
                        node.appliedEffectId && !effectEnabled
                          ? "text-muted-foreground line-through"
                          : "text-foreground"
                      }`}
                    >
                      {node.label}
                    </span>
                  </button>
                  {node.appliedEffectId ? (
                    <>
                      <Button
                        type="button"
                        size="icon-xs"
                        variant="ghost"
                        className="size-5 shrink-0"
                        aria-label={
                          effectEnabled
                            ? `Disable ${node.label}`
                            : `Enable ${node.label}`
                        }
                        title={
                          effectEnabled ? "Disable effect" : "Enable effect"
                        }
                        onClick={() =>
                          toggleAppliedEffect(
                            node.appliedEffectId!,
                            !effectEnabled,
                          )
                        }
                      >
                        {effectEnabled ? (
                          <EyeIcon className="size-3" />
                        ) : (
                          <EyeOffIcon className="size-3 text-muted-foreground" />
                        )}
                      </Button>
                      <Button
                        type="button"
                        size="icon-xs"
                        variant="ghost"
                        className="size-5 shrink-0 text-muted-foreground hover:text-destructive"
                        aria-label={`Delete ${node.label}`}
                        title={`Delete ${node.label}`}
                        onClick={() =>
                          removeAppliedEffect(node.appliedEffectId!)
                        }
                      >
                        <Trash2Icon className="size-3" />
                      </Button>
                    </>
                  ) : null}
                </div>
              );
            }
            const animatable = animated && node.animatable !== false;
            const pathAnimated =
              animatable && item ? isPathAnimated(item, node.path) : false;
            const raw =
              node.path.startsWith("sequence.") && settingsSequence
                ? readSequenceValue(settingsSequence, node.path)
                : displayedItem
                  ? readDisplayedValue(displayedItem, node, textSize)
                  : undefined;
            const hasPoint = Boolean(
              item?.keyframes?.[node.path]?.some(
                (frame) =>
                  Math.abs(timeToSeconds(frame.time) - localTime) < 0.0005,
              ),
            );
            const tall =
              node.control === "text" || node.control === "transitions";
            const valueWidth = animated
              ? VALUE_WIDTH_ANIMATED
              : VALUE_WIDTH_STATIC;
            const controlWidth = tall
              ? "min-w-0 flex-1"
              : "flex shrink-0 items-center justify-end gap-0.5";
            return (
              <div
                key={node.id}
                className={`flex border-b border-border/60 px-1 ${rowPadRight} ${tall ? "items-start py-0.5" : "items-center gap-0.5"}`}
                style={{
                  height: rowHeight(node),
                  paddingLeft: 6 + depth * 10,
                }}
              >
                {animated ? (
                  animatable ? (
                    <Button
                      type="button"
                      size="icon-xs"
                      variant="ghost"
                      className="size-5 shrink-0"
                      aria-label={
                        pathAnimated
                          ? `Disable ${node.label} animation`
                          : `Enable ${node.label} animation`
                      }
                      title={
                        pathAnimated
                          ? "Stopwatch on — edits create keyframes"
                          : "Stopwatch off — static value"
                      }
                      onClick={() => toggleAnimation(node.path)}
                    >
                      <TimerIcon
                        className={`size-3 ${pathAnimated ? "text-primary" : "text-muted-foreground"}`}
                      />
                    </Button>
                  ) : (
                    <span className="size-5 shrink-0" aria-hidden />
                  )
                ) : null}
                {!tall ? (
                  <span className="min-w-0 flex-1 truncate text-[11px] text-foreground">
                    {node.label}
                  </span>
                ) : (
                  <span className="w-16 shrink-0 pt-1.5 text-[11px] text-foreground">
                    {node.label}
                  </span>
                )}
                <div
                  className={controlWidth}
                  style={tall ? undefined : { width: valueWidth }}
                >
                  {renderValueControl(node)}
                  {pathAnimated && (
                    <Button
                      type="button"
                      size="icon-xs"
                      variant="ghost"
                      className={`size-5 shrink-0 ${hasPoint ? "text-primary" : "text-muted-foreground"}`}
                      aria-label={
                        hasPoint
                          ? `Remove ${node.label} keyframe`
                          : `Add ${node.label} keyframe`
                      }
                      title={
                        hasPoint
                          ? "Remove keyframe at playhead"
                          : "Add keyframe at playhead"
                      }
                      onClick={() => {
                        if (hasPoint) removeKeyframeAtPlayhead(node.path);
                        else if (raw !== undefined) putKeyframe(node.path, raw);
                      }}
                    >
                      <DiamondIcon className="size-3" />
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
    </>
  );
};
