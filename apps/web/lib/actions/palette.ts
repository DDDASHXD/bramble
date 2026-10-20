import type { AssetId, MediaAsset, SequenceId } from "@workspace/editor-core";
import { timeToSeconds } from "@workspace/editor-core";
import type { AppCommand, PaletteItemRef } from "@/lib/app-commands";
import { previewForAsset } from "@/lib/asset-preview";
import { ephemeralAction, listActions } from "@/lib/actions/define";
import { deleteFiles, previewFile } from "@/lib/actions/files";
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

const addAtPlayhead = (assetId: AssetId) => {
  const ctx = getActionHost();
  if (!ctx) return;
  const start = timeToSeconds(ctx.store.getState().session.playhead);
  ctx.workflow.addAssetToTimeline(assetId, { start });
};

const itemAction = (
  ref: PaletteItemRef,
  id: string,
  label: string,
  run: () => void,
  argument?: AppCommand["argument"],
): AppCommand => ({
  id,
  label,
  category: ref.subject === "file" ? "Media" : "Subsequences",
  itemAction: ref,
  argument,
  run,
});

const fileCommands = (asset: MediaAsset): AppCommand[] => {
  const ref: PaletteItemRef = { subject: "file", id: asset.id };
  const preview = previewForAsset(asset);
  return [
    {
      id: `file.${asset.id}`,
      label: asset.name,
      category: "Media",
      keywords: `file import media ${asset.mediaKind}`,
      itemMenu: ref,
      run: () => previewFile(asset.id),
    },
    itemAction(ref, `file.preview.${asset.id}`, "Preview", () => previewFile(asset.id)),
    itemAction(ref, `file.rename.${asset.id}`, "Rename", () => {}, {
      placeholder: "Name",
      initialValue: asset.name,
      preview,
      submit: (value) => {
        const ctx = getActionHost();
        const next = value.trim();
        if (!ctx || !next) return;
        ctx.workflow.renameAsset(asset.id, next);
      },
    }),
    itemAction(ref, `file.delete.${asset.id}`, "Delete", () => deleteFiles([asset.id])),
    itemAction(ref, `file.add.${asset.id}`, "Add to Timeline", () => addAtPlayhead(asset.id)),
  ];
};

const sequenceCommands = (
  sequence: { id: SequenceId; name: string },
  asset: { id: AssetId; name: string } | undefined,
  preview: NonNullable<AppCommand["argument"]>["preview"],
  activeId: string | null,
): AppCommand[] => {
  const ref: PaletteItemRef = { subject: "sequence", id: sequence.id };
  const rows: AppCommand[] = [
    {
      id: `sequence.open.${sequence.id}`,
      label: sequence.name,
      category: "Subsequences",
      keywords: "subsequence nest bin",
      hint: sequence.id === activeId ? "Current" : undefined,
      itemMenu: ref,
      run: () => openSequence(sequence.id),
    },
    itemAction(ref, `sequence.menu.open.${sequence.id}`, "Open", () =>
      openSequence(sequence.id),
    ),
  ];
  if (!asset) return rows;
  rows.push(
    itemAction(ref, `sequence.menu.rename.${sequence.id}`, "Rename", () => {}, {
      placeholder: "Name",
      initialValue: sequence.name,
      preview,
      submit: (value) => {
        const ctx = getActionHost();
        const next = value.trim();
        if (!ctx || !next) return;
        ctx.workflow.renameAsset(asset.id, next);
      },
    }),
    itemAction(ref, `sequence.menu.delete.${sequence.id}`, "Delete", () =>
      deleteFiles([asset.id]),
    ),
    itemAction(ref, `sequence.menu.add.${sequence.id}`, "Add to Timeline", () =>
      addAtPlayhead(asset.id),
    ),
  );
  return rows;
};

const dynamicActions = (): AnyAction[] => {
  const ctx = getActionHost();
  if (!ctx) return [];
  const rows: AnyAction[] = [];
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

const libraryCommands = (): AppCommand[] => {
  const ctx = getActionHost();
  if (!ctx) return [];
  const state = ctx.store.getState();
  const activeId = state.session.activeSequenceId;
  const assets = state.project?.assets ?? [];
  const sequences = state.project?.sequences ?? [];
  const rows: AppCommand[] = [];
  for (const asset of assets) {
    if (asset.kind !== "media") continue;
    rows.push(...fileCommands(asset));
  }
  for (const sequence of sequences.slice(1)) {
    const asset = assets.find(
      (candidate) => candidate.kind === "sequence" && candidate.sequenceId === sequence.id,
    );
    rows.push(
      ...sequenceCommands(
        sequence,
        asset,
        asset ? previewForAsset(asset) : undefined,
        activeId,
      ),
    );
  }
  return rows;
};

export const paletteCommands = (): AppCommand[] => [
  ...listActions()
    .filter((action) => action.palette)
    .map(commandFromAction),
  ...dynamicActions().map(commandFromAction),
  ...libraryCommands(),
];
