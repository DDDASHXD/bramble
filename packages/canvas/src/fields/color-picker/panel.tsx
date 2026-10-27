"use client";

import React from "react";
import {
  defaultLinearPaint,
  defaultRadialPaint,
  normalizePaint,
  solidPaint,
  type Paint,
} from "@workspace/editor-core";
import { Button } from "@workspace/ui/components/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@workspace/ui/components/select";
import { paintCssBackground } from "@workspace/renderer";
import { PcNumber } from "../number-field";
import { PipetteIcon } from "lucide-react";
import {
  clamp,
  hexToRgb,
  hslToRgb,
  hsvToRgb,
  normalizeHex,
  rgbToHex,
  rgbToHsl,
  rgbToHsv,
  samplePageColor,
  type Rgb,
} from "./convert";
import { activeColorFromPaint, withActiveColor, withStopField } from "./paint";

export type ColorPickerMode = "solid" | "linear" | "radial";

type EyeDropperConstructor = new () => {
  open(): Promise<{ sRGBHex: string }>;
};

const MODE_ITEMS: Array<{ value: ColorPickerMode; label: string }> = [
  { value: "solid", label: "Solid" },
  { value: "linear", label: "Linear Gradient" },
  { value: "radial", label: "Radial Gradient" },
];

export const LabeledNumber = ({
  label,
  value,
  onChange,
  min,
  max,
  step = 1,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
}) => (
  <PcNumber
    value={Number.isFinite(value) ? value : 0}
    onChange={onChange}
    min={min}
    max={max}
    step={step}
    scrubContent={label}
  />
);

export const ColorPickerPanel = ({
  draft,
  committed,
  onDraftChange,
  modes,
  onOk,
  onCancel,
  picking,
  onPickingChange,
}: {
  draft: Paint;
  committed: Paint;
  onDraftChange: (paint: Paint) => void;
  modes: ColorPickerMode[];
  onOk: () => void;
  onCancel: () => void;
  picking: boolean;
  onPickingChange: (picking: boolean) => void;
}) => {
  const [stopIndex, setStopIndex] = React.useState(0);
  const [channelMode, setChannelMode] = React.useState<"hsb" | "hsl" | "rgb">(
    "hsb",
  );
  const [hexDraft, setHexDraft] = React.useState("");

  const mode = draft.type;
  const allowedModes = modes.length ? modes : (["solid"] as ColorPickerMode[]);
  const gradient =
    draft.type === "linear" || draft.type === "radial" ? draft : null;
  const safeStopIndex = gradient
    ? clamp(stopIndex, 0, Math.max(0, gradient.stops.length - 1))
    : 0;
  const active = activeColorFromPaint(draft, safeStopIndex);
  const rgb = hexToRgb(active.color);
  const hsv = rgbToHsv(rgb);
  const hsl = rgbToHsl(rgb);

  React.useEffect(() => {
    setHexDraft(active.color.replace(/^#/, "").toUpperCase());
  }, [active.color]);

  React.useEffect(() => {
    if (!gradient) return;
    if (stopIndex >= gradient.stops.length)
      setStopIndex(Math.max(0, gradient.stops.length - 1));
  }, [gradient, stopIndex]);

  const setActiveColor = React.useCallback(
    (color: string, opacity?: number) => {
      onDraftChange(withActiveColor(draft, safeStopIndex, color, opacity));
    },
    [draft, onDraftChange, safeStopIndex],
  );

  React.useEffect(() => {
    if (!picking) return;
    const previousCursor = document.body.style.cursor;
    document.body.style.cursor = "crosshair";
    const onPointerDown = (event: PointerEvent) => {
      event.preventDefault();
      event.stopPropagation();
      const sampled = samplePageColor(event.clientX, event.clientY);
      if (sampled) setActiveColor(sampled);
      onPickingChange(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onPickingChange(false);
    };
    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.cursor = previousCursor;
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [onPickingChange, picking, setActiveColor]);

  const emitRgb = (next: Rgb) => {
    setActiveColor(rgbToHex(next));
  };

  const setMode = (next: ColorPickerMode) => {
    if (next === mode) return;
    if (next === "solid") {
      onDraftChange(solidPaint(active.color));
      return;
    }
    if (next === "linear") {
      const base =
        draft.type === "radial"
          ? { type: "linear" as const, angle: 90, stops: draft.stops }
          : defaultLinearPaint(active.color);
      onDraftChange(normalizePaint(base));
      setStopIndex(0);
      return;
    }
    const base =
      draft.type === "linear"
        ? { type: "radial" as const, stops: draft.stops }
        : defaultRadialPaint(active.color);
    onDraftChange(normalizePaint(base));
    setStopIndex(0);
  };

  const pickWithEyeDropper = async () => {
    const EyeDropperApi = (
      window as Window & { EyeDropper?: EyeDropperConstructor }
    ).EyeDropper;
    if (EyeDropperApi) {
      try {
        const result = await new EyeDropperApi().open();
        const hex = normalizeHex(result.sRGBHex);
        if (hex) setActiveColor(hex);
      } catch {
        // cancelled
      }
      return;
    }
    onPickingChange(true);
  };

  const updateSv = (event: React.PointerEvent<HTMLDivElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    emitRgb(
      hsvToRgb({
        h: hsv.h,
        s: clamp((event.clientX - bounds.left) / bounds.width, 0, 1),
        v: clamp(1 - (event.clientY - bounds.top) / bounds.height, 0, 1),
      }),
    );
  };

  const updateHue = (event: React.PointerEvent<HTMLDivElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    emitRgb(
      hsvToRgb({
        ...hsv,
        h: clamp((event.clientY - bounds.top) / bounds.height, 0, 0.9999) * 360,
      }),
    );
  };

  const addStop = (kind: "color" | "opacity") => {
    if (!gradient) return;
    const color =
      kind === "color" ? active.color : gradient.stops[safeStopIndex]?.color ?? "#ffffff";
    const opacity =
      kind === "opacity" ? active.opacity : gradient.stops[safeStopIndex]?.opacity ?? 1;
    const offset = 0.5;
    const stops = [...gradient.stops, { offset, color, opacity }].sort(
      (a, b) => a.offset - b.offset,
    );
    const nextIndex = stops.findIndex(
      (stop) =>
        stop.offset === offset && stop.color === color && stop.opacity === opacity,
    );
    onDraftChange({ ...gradient, stops });
    setStopIndex(Math.max(0, nextIndex));
  };

  const deleteStop = React.useCallback(() => {
    if (!gradient || gradient.stops.length <= 2) return;
    const stops = gradient.stops.filter((_, index) => index !== safeStopIndex);
    onDraftChange({ ...gradient, stops });
    setStopIndex(Math.max(0, safeStopIndex - 1));
  }, [gradient, onDraftChange, safeStopIndex]);

  React.useEffect(() => {
    if (!gradient) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Backspace" && event.key !== "Delete") return;
      const target = event.target;
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        (target instanceof HTMLElement && target.isContentEditable)
      )
        return;
      event.preventDefault();
      deleteStop();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [deleteStop, gradient]);

  const moveStop = (
    index: number,
    clientX: number,
    strip: HTMLElement,
  ) => {
    if (!gradient) return;
    const bounds = strip.getBoundingClientRect();
    const offset = clamp((clientX - bounds.left) / bounds.width, 0, 1);
    onDraftChange(withStopField(gradient, index, { offset }));
  };

  const modeLabel =
    MODE_ITEMS.find((item) => item.value === mode)?.label ?? "Solid";

  return (
    <div className="flex w-[340px] flex-col gap-2 text-[11px] text-foreground">
      <div className="flex items-center gap-2">
        {allowedModes.length > 1 ? (
          <Select
            value={mode}
            onValueChange={(value) => {
              if (value === "solid" || value === "linear" || value === "radial")
                setMode(value);
            }}
            items={MODE_ITEMS.filter((item) => allowedModes.includes(item.value))}
          >
            <SelectTrigger
              size="sm"
              className="h-7 min-w-0 flex-1 rounded-sm border-input bg-background px-2 text-[11px]"
            >
              <SelectValue>{modeLabel}</SelectValue>
            </SelectTrigger>
            <SelectContent className="z-[310]">
              {MODE_ITEMS.filter((item) => allowedModes.includes(item.value)).map(
                (item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ),
              )}
            </SelectContent>
          </Select>
        ) : (
          <span className="flex-1 text-muted-foreground">{modeLabel}</span>
        )}
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-7 rounded-sm px-2 text-[11px]"
          onClick={onCancel}
        >
          Cancel
        </Button>
        <Button
          type="button"
          size="sm"
          className="h-7 rounded-sm px-2 text-[11px]"
          onClick={onOk}
        >
          OK
        </Button>
      </div>

      {gradient ? (
        <div className="flex flex-col gap-1.5">
          <div
            className="relative h-8 touch-none rounded-sm border border-border"
            style={{ background: paintCssBackground(draft) }}
            onDoubleClick={(event) => {
              const bounds = event.currentTarget.getBoundingClientRect();
              const offset = clamp(
                (event.clientX - bounds.left) / bounds.width,
                0,
                1,
              );
              const stops = [
                ...gradient.stops,
                { offset, color: active.color, opacity: active.opacity },
              ].sort((a, b) => a.offset - b.offset);
              onDraftChange({ ...gradient, stops });
              setStopIndex(
                stops.findIndex(
                  (stop) =>
                    stop.offset === offset && stop.color === active.color,
                ),
              );
            }}
          >
            {gradient.stops.map((stop, index) => (
              <button
                key={`opacity-${index}`}
                type="button"
                aria-label={`Opacity stop ${index + 1}`}
                className={`absolute top-0 size-2.5 -translate-x-1/2 -translate-y-1/2 rotate-45 border border-black ${
                  index === safeStopIndex
                    ? "bg-primary"
                    : "bg-muted-foreground"
                }`}
                style={{ left: `${stop.offset * 100}%` }}
                onPointerDown={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  setStopIndex(index);
                  const strip = event.currentTarget.parentElement;
                  if (!strip) return;
                  const onMove = (moveEvent: PointerEvent) =>
                    moveStop(index, moveEvent.clientX, strip);
                  const onUp = () => {
                    window.removeEventListener("pointermove", onMove);
                    window.removeEventListener("pointerup", onUp);
                  };
                  window.addEventListener("pointermove", onMove);
                  window.addEventListener("pointerup", onUp);
                }}
              />
            ))}
            {gradient.stops.map((stop, index) => (
              <button
                key={`color-${index}`}
                type="button"
                aria-label={`Color stop ${index + 1}`}
                className={`absolute bottom-0 size-3 -translate-x-1/2 translate-y-1/2 rounded-sm border border-black ${
                  index === safeStopIndex ? "ring-1 ring-primary" : ""
                }`}
                style={{
                  left: `${stop.offset * 100}%`,
                  backgroundColor: stop.color,
                }}
                onPointerDown={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  setStopIndex(index);
                  const strip = event.currentTarget.parentElement;
                  if (!strip) return;
                  const onMove = (moveEvent: PointerEvent) =>
                    moveStop(index, moveEvent.clientX, strip);
                  const onUp = () => {
                    window.removeEventListener("pointermove", onMove);
                    window.removeEventListener("pointerup", onUp);
                  };
                  window.addEventListener("pointermove", onMove);
                  window.addEventListener("pointerup", onUp);
                }}
              />
            ))}
          </div>
          <div className="grid grid-cols-[1fr_1fr_1fr_auto] items-center gap-1.5">
            <LabeledNumber
              label="Opac"
              min={0}
              max={100}
              value={Math.round(active.opacity * 100)}
              onChange={(value) =>
                onDraftChange(
                  withStopField(gradient, safeStopIndex, {
                    opacity: value / 100,
                  }),
                )
              }
            />
            <LabeledNumber
              label="Loc"
              min={0}
              max={100}
              value={Math.round(
                (gradient.stops[safeStopIndex]?.offset ?? 0) * 100,
              )}
              onChange={(value) =>
                onDraftChange(
                  withStopField(gradient, safeStopIndex, {
                    offset: value / 100,
                  }),
                )
              }
            />
            {draft.type === "linear" ? (
              <LabeledNumber
                label="Angle"
                min={0}
                max={360}
                value={Math.round(draft.angle)}
                onChange={(value) =>
                  onDraftChange({ ...draft, angle: value })
                }
              />
            ) : (
              <div />
            )}
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-7 rounded-sm px-2 text-[11px]"
              disabled={gradient.stops.length <= 2}
              onClick={deleteStop}
              title="Delete stop (Backspace / Delete)"
            >
              Delete
            </Button>
          </div>
          <div className="flex gap-1.5">
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-6 rounded-sm px-1.5 text-[10px] text-muted-foreground"
              onClick={() => addStop("color")}
            >
              + Color stop
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-6 rounded-sm px-1.5 text-[10px] text-muted-foreground"
              onClick={() => addStop("opacity")}
            >
              + Opacity stop
            </Button>
          </div>
        </div>
      ) : null}

      <div className="flex items-stretch gap-2">
        <div
          role="slider"
          aria-label="Saturation and brightness"
          tabIndex={0}
          className="relative min-h-36 flex-1 cursor-crosshair touch-none self-stretch border border-border"
          style={{
            backgroundColor: `hsl(${hsv.h} 100% 50%)`,
            backgroundImage:
              "linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, transparent)",
          }}
          onPointerDown={(event) => {
            event.currentTarget.setPointerCapture(event.pointerId);
            updateSv(event);
          }}
          onPointerMove={(event) => {
            if (event.currentTarget.hasPointerCapture(event.pointerId))
              updateSv(event);
          }}
        >
          <span
            className="pointer-events-none absolute size-3 -translate-x-1/2 -translate-y-1/2 border-2 border-white shadow-[0_0_0_1px_#000]"
            style={{ left: `${hsv.s * 100}%`, top: `${(1 - hsv.v) * 100}%` }}
          />
        </div>
        <div
          role="slider"
          aria-label="Hue"
          tabIndex={0}
          className="relative w-3.5 min-h-36 shrink-0 cursor-ns-resize touch-none self-stretch border border-border bg-[linear-gradient(to_bottom,#f00,#ff0,#0f0,#0ff,#00f,#f0f,#f00)]"
          onPointerDown={(event) => {
            event.currentTarget.setPointerCapture(event.pointerId);
            updateHue(event);
          }}
          onPointerMove={(event) => {
            if (event.currentTarget.hasPointerCapture(event.pointerId))
              updateHue(event);
          }}
        >
          <span
            className="pointer-events-none absolute -left-0.5 h-1 w-5 -translate-y-1/2 border border-black bg-white"
            style={{ top: `${(hsv.h / 360) * 100}%` }}
          />
        </div>
        <div className="flex w-[118px] shrink-0 flex-col gap-1.5">
          <div className="flex h-10 overflow-hidden rounded-sm border border-border">
            <div
              className="w-1/2"
              style={{ background: paintCssBackground(draft) }}
              title="New"
            />
            <div
              className="w-1/2"
              style={{ background: paintCssBackground(committed) }}
              title="Current"
            />
          </div>
          <div className="flex gap-1">
            {(["hsb", "hsl", "rgb"] as const).map((entry) => (
              <button
                key={entry}
                type="button"
                className={`h-5 flex-1 rounded-sm text-[9px] uppercase ${
                  channelMode === entry
                    ? "bg-primary/20 text-foreground"
                    : "text-muted-foreground hover:bg-muted"
                }`}
                onClick={() => setChannelMode(entry)}
              >
                {entry}
              </button>
            ))}
          </div>
          {channelMode === "rgb" ? (
            <>
              <LabeledNumber
                label="R"
                min={0}
                max={255}
                value={Math.round(rgb.r)}
                onChange={(value) => emitRgb({ ...rgb, r: value })}
              />
              <LabeledNumber
                label="G"
                min={0}
                max={255}
                value={Math.round(rgb.g)}
                onChange={(value) => emitRgb({ ...rgb, g: value })}
              />
              <LabeledNumber
                label="B"
                min={0}
                max={255}
                value={Math.round(rgb.b)}
                onChange={(value) => emitRgb({ ...rgb, b: value })}
              />
            </>
          ) : null}
          {channelMode === "hsb" ? (
            <>
              <LabeledNumber
                label="H"
                min={0}
                max={360}
                value={Math.round(hsv.h)}
                onChange={(value) => emitRgb(hsvToRgb({ ...hsv, h: value }))}
              />
              <LabeledNumber
                label="S"
                min={0}
                max={100}
                value={Math.round(hsv.s * 100)}
                onChange={(value) =>
                  emitRgb(hsvToRgb({ ...hsv, s: value / 100 }))
                }
              />
              <LabeledNumber
                label="B"
                min={0}
                max={100}
                value={Math.round(hsv.v * 100)}
                onChange={(value) =>
                  emitRgb(hsvToRgb({ ...hsv, v: value / 100 }))
                }
              />
            </>
          ) : null}
          {channelMode === "hsl" ? (
            <>
              <LabeledNumber
                label="H"
                min={0}
                max={360}
                value={Math.round(hsl.h)}
                onChange={(value) => emitRgb(hslToRgb({ ...hsl, h: value }))}
              />
              <LabeledNumber
                label="S"
                min={0}
                max={100}
                value={Math.round(hsl.s * 100)}
                onChange={(value) =>
                  emitRgb(hslToRgb({ ...hsl, s: value / 100 }))
                }
              />
              <LabeledNumber
                label="L"
                min={0}
                max={100}
                value={Math.round(hsl.l * 100)}
                onChange={(value) =>
                  emitRgb(hslToRgb({ ...hsl, l: value / 100 }))
                }
              />
            </>
          ) : null}
        </div>
      </div>

      <div className="flex gap-1.5">
        <label className="flex h-7 min-w-0 flex-1 items-center rounded-sm border border-input bg-background px-2 focus-within:border-primary">
          <span className="pr-1 text-[10px] text-muted-foreground">#</span>
          <input
            aria-label="Hex color"
            value={hexDraft}
            onChange={(event) => {
              const next = event.currentTarget.value.toUpperCase();
              setHexDraft(next);
              const normalized = normalizeHex(next);
              if (normalized) setActiveColor(normalized);
            }}
            onBlur={() =>
              setHexDraft(active.color.replace(/^#/, "").toUpperCase())
            }
            className="min-w-0 flex-1 bg-transparent text-[11px] text-foreground outline-none"
          />
        </label>
        <button
          type="button"
          aria-label="Pick color from page"
          title={
            picking
              ? "Click anywhere to sample — Esc to cancel"
              : "Pick color from page or canvas"
          }
          aria-pressed={picking}
          onClick={() => void pickWithEyeDropper()}
          className={`flex h-7 items-center justify-center gap-1.5 rounded-sm border px-2 text-[11px] transition-colors ${
            picking
              ? "border-primary bg-primary/15 text-foreground"
              : "border-input bg-background text-muted-foreground hover:bg-muted hover:text-foreground"
          }`}
        >
          <PipetteIcon className="size-3.5" />
          Sample
        </button>
      </div>
    </div>
  );
};
