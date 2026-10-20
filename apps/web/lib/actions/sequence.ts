import type { AssetId, ItemId, SequenceId } from "@workspace/editor-core";
import { defineAction } from "@/lib/actions/define";
import { selectedItems } from "@/lib/actions/helpers";
import type { ActionContext } from "@/lib/actions/types";

const nextSequenceName = (ctx: ActionContext) => {
  const used = new Set(
    (ctx.store.getState().project?.sequences ?? []).map((sequence) => sequence.name),
  );
  let index = 1;
  while (used.has(`Sequence ${index}`)) index += 1;
  return `Sequence ${index}`;
};

export const newSequence = defineAction({
  id: "sequence.new",
  name: "New Sequence",
  description: "subsequence bin",
  category: "Sequence",
  enabled: (ctx) => Boolean(ctx.store.getState().project),
  prompt: {
    placeholder: "Sequence name",
    initialValue: nextSequenceName,
    icon: "sequence",
  },
  run: (ctx, name?: string, parentId?: AssetId | null) => {
    const next = name?.trim();
    if (!next) {
      const parent = parentId ?? null;
      ctx.ui.prompt({
        title: "New sequence",
        placeholder: "Sequence name",
        value: nextSequenceName(ctx),
        select: true,
        icon: "sequence",
        submit: (value) => {
          ctx.workflow.createSequence(parent, value);
        },
      });
      return;
    }
    ctx.workflow.createSequence(parentId ?? null, next);
  },
});

export const nestSelection = defineAction({
  id: "sequence.nestSelection",
  name: "Nest Selection into New Sequence",
  description: "subsequence nest precompose group",
  category: "Sequence",
  enabled: (ctx) => selectedItems(ctx).some((item) => item.kind !== "transition"),
  run: (ctx, itemIds?: ItemId[]) => {
    ctx.workflow.nestSelectionIntoNewSequence(itemIds);
  },
});

export const openMainSequence = defineAction({
  id: "sequence.main",
  name: "Open Main Sequence",
  description: "root parent back",
  category: "Sequence",
  enabled: (ctx) => {
    const root = ctx.store.getState().project?.sequences[0]?.id ?? null;
    return Boolean(root) && ctx.store.getState().session.activeSequenceId !== root;
  },
  run: (ctx) => {
    const root = ctx.store.getState().project?.sequences[0]?.id;
    if (root) ctx.store.openSequence(root);
  },
});

export const openSubsequence = defineAction({
  id: "sequence.openList",
  name: "Open Subsequence…",
  description: "subsequence nest bin list",
  category: "Sequence",
  opensCategory: "Subsequences",
  enabled: (ctx) => (ctx.store.getState().project?.sequences.length ?? 0) > 1,
  run: (ctx) =>
    ctx.ui.openCommandPalette({ kind: "category", category: "Subsequences" }),
});

export const openSequence = defineAction({
  id: "sequence.open",
  name: "Open Sequence",
  description: "subsequence nest bin",
  category: "Sequence",
  palette: false,
  run: (ctx, sequenceId: SequenceId) => {
    ctx.store.openSequence(sequenceId);
  },
});

export const closeSequence = defineAction({
  id: "sequence.close",
  name: "Close Sequence",
  category: "Sequence",
  enabled: (ctx) => {
    const state = ctx.store.getState();
    const root = state.project?.sequences[0]?.id;
    return Boolean(
      state.session.activeSequenceId && state.session.activeSequenceId !== root,
    );
  },
  run: (ctx, sequenceId?: SequenceId) => {
    const id = sequenceId ?? ctx.store.getState().session.activeSequenceId;
    const root = ctx.store.getState().project?.sequences[0]?.id;
    if (id && id !== root) ctx.store.closeSequenceTab(id);
  },
});

export const reorderSequences = defineAction({
  id: "sequence.reorder",
  name: "Reorder Sequences",
  category: "Sequence",
  palette: false,
  run: (ctx, orderedIds: SequenceId[]) => {
    ctx.store.reorderSequenceTabs(orderedIds);
  },
});
