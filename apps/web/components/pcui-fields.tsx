"use client";

import React from "react";
import { Button } from "@playcanvas/pcui/react";
import { Input } from "@workspace/ui/components/input";
import { Textarea } from "@workspace/ui/components/textarea";
import { MoveHorizontalIcon, PipetteIcon } from "lucide-react";

export const PcField = ({
  label,
  children,
  action,
}: {
  label: string;
  children: React.ReactNode;
  action?: React.ReactNode;
}) => (
  <div
    className={`grid ${action ? "grid-cols-[92px_1fr_28px]" : "grid-cols-[92px_1fr]"} items-center gap-2 px-2 py-1 text-[11px]`}
  >
    <span className="text-muted-foreground">{label}</span>
    <div className="min-w-0 [&_.pcui-element]:m-0 [&_.pcui-element]:w-full">
      {children}
    </div>
    {action}
  </div>
);

type PcNumberProps = {
  value: number;
  onChange(value: number): void;
  min?: number;
  max?: number;
  step?: number;
  /** `bare` drops the field chrome so only the scrub icon and value show. */
  variant?: "default" | "bare";
};

const clampNumber = (value: number, min?: number, max?: number) =>
  Math.min(max ?? Infinity, Math.max(min ?? -Infinity, value));

const stepPrecision = (step: number) => {
  const text = String(step);
  if (text.includes("e-")) return Number(text.split("e-")[1]);
  return text.split(".")[1]?.length ?? 0;
};

export const PcNumber = ({
  value,
  onChange,
  min,
  max,
  step = 1,
  variant = "default",
}: PcNumberProps) => {
  const [draft, setDraft] = React.useState(String(value));
  const editing = React.useRef(false);
  const stopDragging = React.useRef<(() => void) | null>(null);

  React.useEffect(() => {
    if (!editing.current) setDraft(String(value));
  }, [value]);

  React.useEffect(() => () => stopDragging.current?.(), []);

  const startDragging = (event: React.PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    const pointerId = event.pointerId;
    const target = event.currentTarget;
    let current = Number.isFinite(value) ? value : 0;
    let lastClientX = event.clientX;
    const precision = stepPrecision(step);
    const previousUserSelect = document.body.style.userSelect;
    document.body.style.userSelect = "none";

    const canPointerLock =
      event.pointerType === "mouse" && typeof target.requestPointerLock === "function";
    if (canPointerLock) {
      const request = target.requestPointerLock as (
        options?: PointerLockOptions,
      ) => Promise<void> | void;
      try {
        const result = request.call(target, { unadjustedMovement: true });
        if (result && typeof result.catch === "function") {
          void result.catch(() => {
            try {
              target.requestPointerLock();
            } catch {
              /* pointer lock unavailable */
            }
          });
        }
      } catch {
        try {
          target.requestPointerLock();
        } catch {
          /* pointer lock unavailable */
        }
      }
    }

    const applyDelta = (deltaX: number, speed: number) => {
      if (!deltaX) return;
      current = clampNumber(
        Number((current + deltaX * step * speed).toFixed(precision)),
        min,
        max,
      );
      editing.current = false;
      setDraft(String(current));
      onChange(current);
    };

    const move = (moveEvent: PointerEvent) => {
      if (moveEvent.pointerId !== pointerId) return;
      const speed = moveEvent.shiftKey ? 10 : moveEvent.altKey ? 0.1 : 1;
      if (document.pointerLockElement === target) {
        applyDelta(moveEvent.movementX, speed);
        return;
      }
      const deltaX = moveEvent.clientX - lastClientX;
      lastClientX = moveEvent.clientX;
      applyDelta(deltaX, speed);
    };
    const stop = (endEvent?: PointerEvent) => {
      if (endEvent && endEvent.pointerId !== pointerId) return;
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", stop);
      window.removeEventListener("pointercancel", stop);
      document.removeEventListener("pointerlockchange", onPointerLockChange);
      if (document.pointerLockElement === target) document.exitPointerLock();
      document.body.style.userSelect = previousUserSelect;
      stopDragging.current = null;
    };
    const onPointerLockChange = () => {
      if (document.pointerLockElement !== target && stopDragging.current === stop) {
        stop();
      }
    };
    stopDragging.current?.();
    stopDragging.current = stop;
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", stop);
    window.addEventListener("pointercancel", stop);
    document.addEventListener("pointerlockchange", onPointerLockChange);
  };

  const bare = variant === "bare";
  return (
    <div
      className={
        bare
          ? "relative flex h-6 w-full items-center"
          : "relative flex h-7 w-full items-center rounded-sm border border-input bg-background focus-within:border-primary"
      }
    >
      <button
        type="button"
        aria-label="Drag horizontally to change value"
        title="Drag to adjust · Shift for 10× · Option/Alt for 0.1×"
        className={
          bare
            ? "absolute inset-y-0 left-0 z-10 flex w-5 touch-none cursor-ew-resize items-center justify-center text-primary/80 hover:text-primary focus-visible:outline-none"
            : "absolute inset-y-0 left-0 z-10 flex w-7 touch-none cursor-ew-resize items-center justify-center text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary"
        }
        onPointerDown={startDragging}
      >
        <MoveHorizontalIcon className={bare ? "size-3" : "size-3.5"} />
      </button>
      <input
        type="number"
        inputMode="decimal"
        value={draft}
        min={min}
        max={max}
        step={step}
        className={
          bare
            ? "h-full w-full bg-transparent pr-0.5 pl-5 text-right text-[11px] text-primary outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
            : "h-full w-full rounded-sm bg-transparent pr-2 pl-7 text-xs text-foreground outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
        }
        onFocus={() => {
          editing.current = true;
        }}
        onChange={(event) => {
          const nextDraft = event.currentTarget.value;
          setDraft(nextDraft);
          const next = event.currentTarget.valueAsNumber;
          if (Number.isFinite(next)) onChange(next);
        }}
        onBlur={() => {
          editing.current = false;
          const parsed = draft.trim() === "" ? Number.NaN : Number(draft);
          const next = Number.isFinite(parsed) ? clampNumber(parsed, min, max) : value;
          setDraft(String(next));
          if (next !== value) onChange(next);
        }}
      />
    </div>
  );
};

export const PcText = ({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange(value: string): void;
  placeholder?: string;
}) => (
  <Input
    value={value}
    placeholder={placeholder}
    onChange={(event) => onChange(event.currentTarget.value)}
    className="h-7 rounded-sm text-xs md:text-xs"
  />
);

export const PcTextArea = ({
  value,
  onChange,
  placeholder,
  rows = 3,
}: {
  value: string;
  onChange(value: string): void;
  placeholder?: string;
  rows?: number;
}) => (
  <Textarea
    value={value}
    placeholder={placeholder}
    rows={rows}
    onChange={(event) => onChange(event.currentTarget.value)}
    className="min-h-16 rounded-sm px-2 py-1.5 text-xs md:text-xs"
  />
);

type Rgb = { r: number; g: number; b: number };
type Hsv = { h: number; s: number; v: number };

const normalizeHex = (input: string) => {
  const value = input.trim().replace(/^#/, "");
  if (/^[0-9a-f]{3}$/i.test(value))
    return `#${[...value]
      .map((digit) => digit + digit)
      .join("")
      .toLowerCase()}`;
  if (/^[0-9a-f]{6}$/i.test(value)) return `#${value.toLowerCase()}`;
  return null;
};
const hexToRgb = (hex: string): Rgb => {
  const normalized = normalizeHex(hex) ?? "#000000";
  return {
    r: parseInt(normalized.slice(1, 3), 16),
    g: parseInt(normalized.slice(3, 5), 16),
    b: parseInt(normalized.slice(5, 7), 16),
  };
};
const rgbToHex = ({ r, g, b }: Rgb) =>
  `#${[r, g, b]
    .map((channel) =>
      Math.round(clampNumber(channel, 0, 255))
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
const rgbToHsv = ({ r, g, b }: Rgb): Hsv => {
  const red = r / 255,
    green = g / 255,
    blue = b / 255;
  const maximum = Math.max(red, green, blue),
    minimum = Math.min(red, green, blue),
    delta = maximum - minimum;
  let hue = 0;
  if (delta) {
    if (maximum === red) hue = ((green - blue) / delta) % 6;
    else if (maximum === green) hue = (blue - red) / delta + 2;
    else hue = (red - green) / delta + 4;
    hue = (hue * 60 + 360) % 360;
  }
  return { h: hue, s: maximum ? delta / maximum : 0, v: maximum };
};
const hsvToRgb = ({ h, s, v }: Hsv): Rgb => {
  const chroma = v * s,
    section = h / 60,
    x = chroma * (1 - Math.abs((section % 2) - 1));
  const [red, green, blue] =
    section < 1
      ? [chroma, x, 0]
      : section < 2
        ? [x, chroma, 0]
        : section < 3
          ? [0, chroma, x]
          : section < 4
            ? [0, x, chroma]
            : section < 5
              ? [x, 0, chroma]
              : [chroma, 0, x];
  const match = v - chroma;
  return { r: (red + match) * 255, g: (green + match) * 255, b: (blue + match) * 255 };
};

type EyeDropperConstructor = new () => {
  open(): Promise<{ sRGBHex: string }>;
};

const sampleCanvasAt = (canvas: HTMLCanvasElement, clientX: number, clientY: number) => {
  const bounds = canvas.getBoundingClientRect();
  if (
    clientX < bounds.left ||
    clientX >= bounds.right ||
    clientY < bounds.top ||
    clientY >= bounds.bottom
  )
    return null;
  const scaleX = canvas.width / Math.max(1, bounds.width);
  const scaleY = canvas.height / Math.max(1, bounds.height);
  const x = Math.min(
    canvas.width - 1,
    Math.max(0, Math.floor((clientX - bounds.left) * scaleX)),
  );
  const y = Math.min(
    canvas.height - 1,
    Math.max(0, Math.floor((clientY - bounds.top) * scaleY)),
  );
  try {
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) return null;
    const [r, g, b] = context.getImageData(x, y, 1, 1).data;
    return rgbToHex({ r: r ?? 0, g: g ?? 0, b: b ?? 0 });
  } catch {
    return null;
  }
};

const samplePageColor = (clientX: number, clientY: number) => {
  const stack = document.elementsFromPoint(clientX, clientY);
  for (const node of stack) {
    if (node instanceof HTMLCanvasElement) {
      const sampled = sampleCanvasAt(node, clientX, clientY);
      if (sampled) return sampled;
    }
  }
  for (const node of stack) {
    if (!(node instanceof Element)) continue;
    const style = getComputedStyle(node);
    const fill =
      style.backgroundColor && style.backgroundColor !== "rgba(0, 0, 0, 0)"
        ? style.backgroundColor
        : style.color;
    const match = fill.match(
      /rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i,
    );
    if (match)
      return rgbToHex({
        r: Number(match[1]),
        g: Number(match[2]),
        b: Number(match[3]),
      });
  }
  return null;
};

export const PcColor = ({
  value,
  onChange,
}: {
  value: string;
  onChange(value: string): void;
}) => {
  const [open, setOpen] = React.useState(false);
  const [picking, setPicking] = React.useState(false);
  const [hexDraft, setHexDraft] = React.useState(value.replace(/^#/, "").toUpperCase());
  const root = React.useRef<HTMLDivElement>(null);
  const rgb = hexToRgb(value);
  const hsv = rgbToHsv(rgb);

  React.useEffect(() => {
    if (!open || picking) return;
    const close = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open, picking]);

  React.useEffect(() => {
    if (!picking) return;
    const previousCursor = document.body.style.cursor;
    document.body.style.cursor = "crosshair";
    const onPointerDown = (event: PointerEvent) => {
      event.preventDefault();
      event.stopPropagation();
      const sampled = samplePageColor(event.clientX, event.clientY);
      if (sampled) {
        setHexDraft(sampled.slice(1).toUpperCase());
        onChange(sampled);
      }
      setPicking(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPicking(false);
    };
    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.cursor = previousCursor;
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [onChange, picking]);

  const emitRgb = (next: Rgb) => {
    const hex = rgbToHex(next);
    setHexDraft(hex.slice(1).toUpperCase());
    onChange(hex);
  };

  const pickWithEyeDropper = async () => {
    const EyeDropperApi = (
      window as Window & { EyeDropper?: EyeDropperConstructor }
    ).EyeDropper;
    if (EyeDropperApi) {
      try {
        const result = await new EyeDropperApi().open();
        const hex = normalizeHex(result.sRGBHex);
        if (hex) {
          setHexDraft(hex.slice(1).toUpperCase());
          onChange(hex);
        }
      } catch {
        // User cancelled the system eyedropper.
      }
      return;
    }
    setPicking(true);
  };
  const updateSv = (event: React.PointerEvent<HTMLDivElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    emitRgb(
      hsvToRgb({
        h: hsv.h,
        s: clampNumber((event.clientX - bounds.left) / bounds.width, 0, 1),
        v: clampNumber(1 - (event.clientY - bounds.top) / bounds.height, 0, 1),
      }),
    );
  };
  const updateHue = (event: React.PointerEvent<HTMLDivElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    emitRgb(
      hsvToRgb({
        ...hsv,
        h: clampNumber((event.clientY - bounds.top) / bounds.height, 0, 0.9999) * 360,
      }),
    );
  };
  const channelInput = (channel: keyof Rgb) => (
    <label className="flex h-8 items-center rounded-sm border border-input bg-background px-2 focus-within:border-primary">
      <input
        aria-label={channel.toUpperCase()}
        type="number"
        min={0}
        max={255}
        value={Math.round(rgb[channel])}
        onChange={(event) =>
          emitRgb({
            ...rgb,
            [channel]: clampNumber(event.currentTarget.valueAsNumber || 0, 0, 255),
          })
        }
        className="min-w-0 flex-1 bg-transparent text-xs text-foreground outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
      />
      <span className="text-[10px] text-muted-foreground">{channel}</span>
    </label>
  );

  return (
    <div ref={root} className="relative">
      <button
        type="button"
        aria-label="Choose background color"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
        className="h-7 w-12 rounded-sm border border-input shadow-inner"
        style={{ backgroundColor: value }}
      />
      {open && (
        <div className="absolute left-0 top-9 z-[260] flex w-[300px] gap-2 border border-black bg-card p-2 shadow-2xl">
          <div
            role="slider"
            aria-label="Saturation and brightness"
            tabIndex={0}
            className="relative h-40 flex-1 cursor-crosshair touch-none border border-black"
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
            className="relative h-40 w-4 cursor-ns-resize touch-none border border-black bg-[linear-gradient(to_bottom,#f00,#ff0,#0f0,#0ff,#00f,#f0f,#f00)]"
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
              className="pointer-events-none absolute -left-1 h-1 w-6 -translate-y-1/2 border border-black bg-white"
              style={{ top: `${(hsv.h / 360) * 100}%` }}
            />
          </div>
          <div className="flex w-24 flex-col gap-1.5">
            {channelInput("r")}
            {channelInput("g")}
            {channelInput("b")}
            <label className="flex h-8 items-center rounded-sm border border-input bg-background px-2 focus-within:border-primary">
              <input
                aria-label="Hex color"
                value={hexDraft}
                onChange={(event) => {
                  const next = event.currentTarget.value.toUpperCase();
                  setHexDraft(next);
                  const normalized = normalizeHex(next);
                  if (normalized) onChange(normalized);
                }}
                onBlur={() => setHexDraft(value.replace(/^#/, "").toUpperCase())}
                className="min-w-0 flex-1 bg-transparent text-xs text-foreground outline-none"
              />
              <span className="text-[10px] text-muted-foreground">#</span>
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
              className={`flex h-8 items-center justify-center gap-1.5 rounded-sm border text-xs transition-colors ${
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
      )}
    </div>
  );
};

export const PcButton = ({
  text,
  onClick,
  enabled = true,
}: {
  text: string;
  onClick(): void;
  enabled?: boolean;
}) => {
  const onClickRef = React.useRef(onClick);
  React.useLayoutEffect(() => {
    onClickRef.current = onClick;
  }, [onClick]);
  return <Button text={text} enabled={enabled} onClick={() => onClickRef.current()} />;
};
