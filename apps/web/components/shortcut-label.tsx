"use client";

import React from "react";
import {
  isApplePlatform,
  shortcutLabel,
  type ShortcutId,
} from "@/lib/keyboard-shortcuts";

const subscribe = () => () => undefined;

/** Hydration-safe Apple vs Windows/Linux detection for shortcut chrome. */
export const useApplePlatform = () =>
  React.useSyncExternalStore(subscribe, isApplePlatform, () => true);

export const useShortcutLabel = (id: ShortcutId) =>
  shortcutLabel(id, useApplePlatform());

export const ShortcutLabel = ({ id }: { id: ShortcutId }) => (
  <>{useShortcutLabel(id)}</>
);
