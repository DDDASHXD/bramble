import { getActionHost, requireActionHost } from "./host";
import type { Action, ActionSpec } from "./types";

// The registry stores every action shape. Call sites keep their own argument types.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const registry = new Map<string, Action<any, any>>();

const createAction = <Args extends unknown[], Result>(
  spec: ActionSpec<Args, Result>,
  register: boolean,
): Action<Args, Result> => {
  const call = (...args: Args) => {
    const ctx = requireActionHost();
    return spec.run(ctx, ...args);
  };
  const meta = {
    id: spec.id,
    name: spec.name,
    description: spec.description,
    shortcut: spec.shortcut,
    category: spec.category,
    group: spec.group,
    prompt: spec.prompt,
    opensCategory: spec.opensCategory,
    themePreview: spec.themePreview,
    themeScheme: spec.themeScheme,
    palette: spec.palette !== false,
    shortcutActive: spec.shortcutActive !== false && Boolean(spec.shortcut?.length),
    enabled: () => {
      const ctx = getActionHost();
      if (!ctx) return false;
      return spec.enabled ? spec.enabled(ctx) : true;
    },
    displayName: () => {
      const ctx = getActionHost();
      if (ctx && spec.label) return spec.label(ctx);
      return spec.name;
    },
    hint: () => {
      const ctx = getActionHost();
      if (!ctx || !spec.hint) return undefined;
      return spec.hint(ctx);
    },
  };
  const action = new Proxy(call, {
    get(target, prop, receiver) {
      if (prop in meta) return meta[prop as keyof typeof meta];
      return Reflect.get(target, prop, receiver);
    },
    apply(target, thisArg, args) {
      return Reflect.apply(target, thisArg, args as Args);
    },
  }) as Action<Args, Result>;
  if (register) registry.set(spec.id, action);
  return action;
};

export const defineAction = <Args extends unknown[], Result = void>(
  spec: ActionSpec<Args, Result>,
) => createAction(spec, true);

/** Palette rows that exist only while a project is open (sequences, recents). */
export const ephemeralAction = <Args extends unknown[], Result = void>(
  spec: ActionSpec<Args, Result>,
) => createAction(spec, false);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const listActions = (): Action<any, any>[] => [...registry.values()];
