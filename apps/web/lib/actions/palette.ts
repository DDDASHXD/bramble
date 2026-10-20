import type { AppCommand } from "@/lib/app-commands";
import { ephemeralAction, listActions } from "@/lib/actions/define";
import { getActionHost } from "@/lib/actions/host";
import { openRecentProject } from "@/lib/actions/project";
import { openSequence } from "@/lib/actions/sequence";
import { effectiveBindings } from "@/lib/actions/shortcuts";
import type { Action } from "@/lib/actions/types";

type AnyAction = Action<any, any>;

export const commandFromAction = (action: AnyAction): AppCommand => ({
  id: action.id,
  label: action.displayName(),
  category: action.category,
  group: action.group,
  keywords: action.description,
  enabled: action.enabled(),
  bindings: effectiveBindings(action),
  opensCategory: action.opensCategory,
  themePreview: action.themePreview,
  themeScheme: action.themeScheme,
  hint: action.hint(),
  argument: action.prompt
    ? {
        placeholder: action.prompt.placeholder,
        initialValue: (() => {
          const ctx = getActionHost();
          if (!ctx || !action.prompt?.initialValue) return undefined;
          return action.prompt.initialValue(ctx);
        })(),
        preview: (() => {
          const ctx = getActionHost();
          if (!ctx || !action.prompt?.preview) return undefined;
          return action.prompt.preview(ctx);
        })(),
        icon: action.prompt.icon,
        submit: (value) => {
          void action(value);
        },
      }
    : undefined,
  run: () => {
    void action();
  },
});

const dynamicActions = (): AnyAction[] => {
  const ctx = getActionHost();
  if (!ctx) return [];
  const state = ctx.store.getState();
  const activeId = state.session.activeSequenceId;
  const sequences = state.project?.sequences ?? [];
  const rows: AnyAction[] = sequences.map((sequence) =>
    ephemeralAction({
      id: `sequence.open.${sequence.id}`,
      name: `Open Sequence: ${sequence.name}`,
      description: "subsequence nest bin",
      category: "Sequence",
      group: "Open Sequence",
      enabled: () => sequence.id !== activeId,
      run: () => openSequence(sequence.id),
    }),
  );
  for (const recent of ctx.workflow.recentProjects) {
    rows.push(
      ephemeralAction({
        id: `project.recent.${recent.id}`,
        name: `Open Recent Project: ${recent.name}`,
        description: "recent open",
        category: "File",
        group: "Open Recent Project",
        run: () => {
          void openRecentProject(recent.id);
        },
      }),
    );
  }
  return rows;
};

export const paletteCommands = (): AppCommand[] => [
  ...listActions()
    .filter((action) => action.palette)
    .map(commandFromAction),
  ...dynamicActions().map(commandFromAction),
];
