import type { CanvasAlignMode, ActionContext, ActionUi } from "@/lib/actions/types";

let host: ActionContext | null = null;

export const getActionHost = () => host;

export const bindActionHost = (next: ActionContext | null) => {
  host = next;
};

export const requireActionHost = () => {
  if (!host) throw new Error("Action called before the action host is mounted.");
  return host;
};

type ActionBridge = {
  alignCanvas: ((mode: CanvasAlignMode) => void) | null;
};

const bridge: ActionBridge = { alignCanvas: null };

export const setActionBridge = (patch: Partial<ActionBridge>) => {
  Object.assign(bridge, patch);
};

export const getActionBridge = () => bridge;

export type { ActionUi };
