"use client";

import React from "react";
import { Button } from "@playcanvas/pcui/react";
import { normalizePaint, type Paint } from "@workspace/editor-core";
import { Input } from "@workspace/ui/components/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@workspace/ui/components/popover";
import { Textarea } from "@workspace/ui/components/textarea";
import {
  ColorPickerPanel,
  type ColorPickerMode,
} from "./color-picker";
import { paintCssBackground } from "@workspace/renderer";

export { PcNumber } from "./number-field";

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

export const PcColor = ({
  value,
  onChange,
  modes = ["solid", "linear", "radial"],
}: {
  value: Paint | string;
  onChange(paint: Paint): void;
  /** Allowed paint kinds. Effect/drawing callers pass `["solid"]`. */
  modes?: ColorPickerMode[];
}) => {
  const live = normalizePaint(value, "#000000");
  const [open, setOpen] = React.useState(false);
  const [picking, setPicking] = React.useState(false);
  const [draft, setDraft] = React.useState<Paint>(live);
  /** Snapshot taken when the popover opened; Cancel / dismiss restores it. */
  const baselineRef = React.useRef<Paint>(live);
  const [baseline, setBaseline] = React.useState<Paint>(live);
  /** How the popover is closing so dismiss vs OK don't fight live apply. */
  const closeActionRef = React.useRef<"commit" | "revert" | null>(null);

  const pushLive = React.useCallback(
    (paint: Paint) => {
      const next = normalizePaint(paint);
      setDraft(next);
      onChange(next);
    },
    [onChange],
  );

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (!next && picking) return;
        if (next) {
          const snap = normalizePaint(value, "#000000");
          baselineRef.current = snap;
          setBaseline(snap);
          setDraft(snap);
          closeActionRef.current = null;
          setOpen(true);
          return;
        }
        const action = closeActionRef.current ?? "revert";
        closeActionRef.current = null;
        setPicking(false);
        if (action === "revert") {
          onChange(baselineRef.current);
          setDraft(baselineRef.current);
        }
        setOpen(false);
      }}
    >
      <PopoverTrigger
        render={
          <button
            type="button"
            aria-label="Choose color"
            className="h-7 w-12 rounded-sm border border-input shadow-inner"
            style={{ background: paintCssBackground(live) }}
          />
        }
      />
      <PopoverContent
        align="start"
        side="bottom"
        sideOffset={6}
        className="w-auto rounded-sm border border-border bg-card p-2 shadow-2xl ring-0"
      >
        <ColorPickerPanel
          draft={draft}
          committed={baseline}
          onDraftChange={pushLive}
          modes={modes}
          picking={picking}
          onPickingChange={setPicking}
          onCancel={() => {
            closeActionRef.current = "revert";
            onChange(baselineRef.current);
            setDraft(baselineRef.current);
            setPicking(false);
            setOpen(false);
          }}
          onOk={() => {
            closeActionRef.current = "commit";
            onChange(normalizePaint(draft));
            setPicking(false);
            setOpen(false);
          }}
        />
      </PopoverContent>
    </Popover>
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
