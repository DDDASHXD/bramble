"use client";

import React from "react";
import { ArrowDownIcon, ArrowLeftIcon, ArrowRightIcon, ArrowUpIcon } from "lucide-react";
import {
  effectiveBindings,
  isApplePlatform,
  primaryBinding,
  shortcutLabel,
  shortcutParts,
  type ShortcutPart,
} from "@workspace/editor-core";
import type { Action, ShortcutBinding } from "@workspace/editor-core";

const subscribe = () => () => undefined;

/** Hydration-safe Apple vs Windows/Linux detection for shortcut chrome. */
export const useApplePlatform = () =>
  React.useSyncExternalStore(subscribe, isApplePlatform, () => true);

export const useShortcutLabel = (action: Action<any, any>) =>
  shortcutLabel(primaryBinding(effectiveBindings(action)), useApplePlatform());

const KeyGlyph = ({ children }: { children: React.ReactNode }) => (
  <svg
    viewBox="0 0 16 16"
    width="1em"
    height="1em"
    className="size-[1em] shrink-0"
    aria-hidden
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    {children}
  </svg>
);

const CommandMark = () => (
  <KeyGlyph>
    <path d="M10 4.2v7.6a2 2 0 1 0 2-2H4a2 2 0 1 0 2 2V4.2a2 2 0 1 0-2 2h8a2 2 0 1 0-2-2" />
  </KeyGlyph>
);

const ShiftMark = () => (
  <svg viewBox="0 0 16 16" width="1em" height="1em" className="size-[1em] shrink-0" aria-hidden>
    <path fill="currentColor" d="M8 2.4 12.6 8H9.8v5.4H6.2V8H3.4L8 2.4z" />
  </svg>
);

const OptionMark = () => (
  <KeyGlyph>
    <path d="M2.8 4.4h3.1L9.6 11.6h3.6" />
    <path d="M8.8 4.4h4.4" />
  </KeyGlyph>
);

const partMark = (part: ShortcutPart) => {
  if (part.type === "key") return part.label;
  if (part.type === "arrow") {
    const Icon = {
      left: ArrowLeftIcon,
      right: ArrowRightIcon,
      up: ArrowUpIcon,
      down: ArrowDownIcon,
    }[part.direction];
    return <Icon className="size-[1em]" size="1em" strokeWidth={2} aria-hidden />;
  }
  if (part.type === "command") return <CommandMark />;
  if (part.type === "shift") return <ShiftMark />;
  if (part.type === "option") return <OptionMark />;
  if (part.type === "ctrl") return "Ctrl";
  return "Alt";
};

export const ShortcutLabel = ({
  action,
  bindings,
}: {
  action?: Action<any, any>;
  bindings?: readonly ShortcutBinding[];
}) => {
  const resolved = bindings ?? (action ? effectiveBindings(action) : []);
  const parts = shortcutParts(primaryBinding(resolved), useApplePlatform());
  if (!parts.length) return null;
  return (
    <span className="inline-flex items-center gap-[0.28em]">
      {parts.map((part, index) => (
        <kbd
          key={`${part.type}-${index}`}
          className="inline-flex h-[1.55em] min-w-[1.55em] items-center justify-center rounded-[0.32em] bg-current/10 px-[0.32em] font-sans text-[1em] leading-none font-medium"
        >
          {partMark(part)}
        </kbd>
      ))}
    </span>
  );
};
