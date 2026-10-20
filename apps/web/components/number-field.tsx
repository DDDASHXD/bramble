"use client";

import React from "react";
import { MoveHorizontalIcon } from "lucide-react";

type PcNumberProps = {
  value: number;
  onChange(value: number): void;
  min?: number;
  max?: number;
  step?: number;
  /** `bare` drops the field chrome so only the scrub handle and value show. */
  variant?: "default" | "bare";
  /**
   * Content for the left scrub handle (icon or short label). Defaults to the
   * horizontal arrows. Still receives drag gestures (Shift = 10×, Alt = 0.1×).
   */
  scrubContent?: React.ReactNode;
};

const clampNumber = (value: number, min?: number, max?: number) =>
  Math.min(max ?? Infinity, Math.max(min ?? -Infinity, value));

const stepPrecision = (step: number) => {
  const text = String(step);
  if (text.includes("e-")) return Number(text.split("e-")[1]);
  return text.split(".")[1]?.length ?? 0;
};

/** Scrubbable number field (horizontal drag handle + typed value). */
export const PcNumber = ({
  value,
  onChange,
  min,
  max,
  step = 1,
  variant = "default",
  scrubContent,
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
      event.pointerType === "mouse" &&
      typeof target.requestPointerLock === "function";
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
      if (
        document.pointerLockElement !== target &&
        stopDragging.current === stop
      ) {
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
  const customScrub = scrubContent !== undefined;
  const scrubNode =
    scrubContent === undefined ? (
      <MoveHorizontalIcon className={bare ? "size-3" : "size-3.5"} />
    ) : typeof scrubContent === "string" ? (
      <span className="select-none text-[9px] font-medium uppercase tracking-wide">
        {scrubContent}
      </span>
    ) : (
      scrubContent
    );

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
            ? `z-10 flex h-full shrink-0 touch-none cursor-ew-resize items-center justify-center text-primary/80 hover:text-primary focus-visible:outline-none ${
                customScrub ? "gap-0.5 px-1" : "w-5"
              }`
            : `z-10 flex h-full shrink-0 touch-none cursor-ew-resize items-center justify-center text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary ${
                customScrub ? "gap-0.5 px-1.5" : "w-7"
              }`
        }
        onPointerDown={startDragging}
      >
        {scrubNode}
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
            ? "h-full min-w-0 flex-1 bg-transparent pr-0.5 text-right text-[11px] text-primary outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
            : "h-full min-w-0 flex-1 rounded-sm bg-transparent pr-2 text-xs text-foreground outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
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
          const next = Number.isFinite(parsed)
            ? clampNumber(parsed, min, max)
            : value;
          setDraft(String(next));
          if (next !== value) onChange(next);
        }}
      />
    </div>
  );
};
