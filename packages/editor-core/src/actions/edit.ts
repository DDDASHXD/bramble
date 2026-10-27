import { filesFromDataTransfer, mediaPasteFocusForAction } from "../clipboard-media";
import type { ProjectCommand } from "../commands";
import { keyframePointId } from "../keyframes";
import { TRANSITIONS_ENABLED } from "../transitions";
import type { AssetId, ItemId } from "../types";
import { defineAction } from "./define";
import { deleteFiles } from "./files";
import { activeSequence, copyTimelineClips, pasteTimelineClips, selectedItems } from "./helpers";
import type { ActionContext } from "./types";

const browserFocused = () => mediaPasteFocusForAction().pane === "browser";

const hasClipOrBrowserSelection = (ctx: ActionContext) =>
  selectedItems(ctx).length > 0 || browserFocused();

const deleteKeyframes = (ctx: ActionContext) => {
  const sequence = activeSequence(ctx);
  const selected = ctx.store.getState().session.selectedKeyframeIds;
  if (!sequence || selected.length === 0) return false;
  const chosen = new Set(selected);
  const commands: ProjectCommand[] = [];
  for (const track of sequence.tracks) {
    for (const item of track.items) {
      let changed = false;
      const entries = Object.entries(item.keyframes ?? {}).flatMap(([path, frames]) => {
        const remaining = frames.filter((frame) => {
          const key = keyframePointId(item.id, path, frame.time);
          if (!chosen.has(key)) return true;
          changed = true;
          return false;
        });
        return remaining.length ? [[path, remaining] as const] : [];
      });
      if (changed) {
        commands.push({
          type: "item/update",
          sequenceId: sequence.id,
          trackId: track.id,
          itemId: item.id,
          patch: {
            keyframes: entries.length ? Object.fromEntries(entries) : undefined,
          },
        });
      }
    }
  }
  if (commands.length) ctx.store.transaction(commands, { label: "Delete keyframes" });
  ctx.store.updateSession({ selectedKeyframeIds: [] });
  return commands.length > 0;
};

export const undo = defineAction({
  id: "edit.undo",
  name: "Undo",
  category: "Edit",
  shortcut: [{ key: "z", primary: true }],
  enabled: (ctx) => ctx.store.getState().canUndo,
  run: (ctx) => ctx.store.undo(),
});

export const redo = defineAction({
  id: "edit.redo",
  name: "Redo",
  category: "Edit",
  shortcut: [{ key: "z", primary: true, shift: true }],
  enabled: (ctx) => ctx.store.getState().canRedo,
  run: (ctx) => ctx.store.redo(),
});

export const cut = defineAction({
  id: "edit.cut",
  name: "Cut",
  category: "Edit",
  shortcut: [{ key: "x", primary: true }],
  enabled: hasClipOrBrowserSelection,
  run: (ctx, assetIds?: AssetId[]) => {
    if (assetIds) {
      ctx.workflow.cutBrowserAssets(assetIds);
      return;
    }
    if (ctx.workflow.handleBrowserEditShortcut("cut")) return;
    copyTimelineClips(ctx);
    ctx.workflow.removeSelected();
  },
});

export const copy = defineAction({
  id: "edit.copy",
  name: "Copy",
  category: "Edit",
  shortcut: [{ key: "c", primary: true }],
  enabled: hasClipOrBrowserSelection,
  run: (ctx, assetIds?: AssetId[]) => {
    if (assetIds) {
      ctx.workflow.copyBrowserAssets(assetIds);
      return;
    }
    if (ctx.workflow.handleBrowserEditShortcut("copy")) return;
    copyTimelineClips(ctx);
  },
});

export const paste = defineAction({
  id: "edit.paste",
  name: "Paste",
  category: "Edit",
  shortcut: [{ key: "v", primary: true }],
  shortcutActive: false,
  enabled: (ctx) =>
    ctx.workflow.timelineClipboard.length > 0 ||
    Boolean(ctx.workflow.browserClipboard) ||
    browserFocused(),
  run: async (
    ctx,
    target?: ClipboardEvent | { parentId?: AssetId | null; assetIds?: AssetId[] },
  ) => {
    if (target && "parentId" in target) {
      await ctx.workflow.pasteBrowserAssets(target.parentId);
      return;
    }
    const event = target instanceof ClipboardEvent ? target : undefined;
    if (event && event.target instanceof Node) {
      const element = event.target;
      if (
        element instanceof HTMLInputElement ||
        element instanceof HTMLTextAreaElement ||
        element instanceof HTMLSelectElement ||
        (element instanceof HTMLElement && element.isContentEditable)
      ) {
        return;
      }
    }
    const media = event
      ? filesFromDataTransfer(event.clipboardData)
      : await ctx.workflow.readClipboardMedia();
    if (media.length) {
      event?.preventDefault();
      event?.stopPropagation();
      if (await ctx.workflow.pasteClipboardMedia(media)) return;
    }
    const browserPaste = ctx.workflow.handleBrowserEditShortcut("paste");
    if (browserPaste === true) {
      event?.preventDefault();
      event?.stopPropagation();
      return;
    }
    if (browserPaste instanceof Promise) {
      event?.preventDefault();
      event?.stopPropagation();
      if (await browserPaste) return;
    }
    if (pasteTimelineClips(ctx)) {
      event?.preventDefault();
      event?.stopPropagation();
    }
  },
});

export const duplicate = defineAction({
  id: "edit.duplicate",
  name: "Duplicate",
  category: "Edit",
  shortcut: [{ key: "d", primary: true }],
  enabled: (ctx) =>
    ctx.workflow.workspace === "vector"
      ? ctx.workflow.vectorLayers.selection().length > 0
      : hasClipOrBrowserSelection(ctx),
  run: (ctx, itemIds?: ItemId[]) => {
    if (!itemIds && ctx.workflow.workspace === "vector") {
      ctx.workflow.vectorLayers.duplicate();
      return;
    }
    if (itemIds) {
      ctx.workflow.duplicateSelected(itemIds);
      return;
    }
    const browserDuplicate = ctx.workflow.handleBrowserEditShortcut("duplicate");
    if (browserDuplicate === true) return;
    if (browserDuplicate instanceof Promise) {
      void browserDuplicate.then((handled) => {
        if (!handled) ctx.workflow.duplicateSelected();
      });
      return;
    }
    ctx.workflow.duplicateSelected();
  },
});

export const deleteSelection = defineAction({
  id: "edit.delete",
  name: "Delete",
  description: "remove clips files keyframes layers",
  category: "Edit",
  shortcut: [{ key: "Delete" }, { key: "Backspace" }],
  enabled: (ctx) => {
    if (ctx.workflow.workspace === "vector") {
      return ctx.workflow.vectorLayers.selection().length > 0;
    }
    const state = ctx.store.getState();
    return (
      state.session.selectedItemIds.length > 0 ||
      state.session.selectedKeyframeIds.length > 0 ||
      (browserFocused() && ctx.workflow.browserSelection().length > 0)
    );
  },
  run: (ctx, assetIds?: AssetId[]) => {
    if (assetIds) {
      deleteFiles(assetIds);
      return;
    }
    if (ctx.workflow.workspace === "vector") {
      if (ctx.workflow.vectorLayers.deletePoint()) return;
      ctx.workflow.vectorLayers.deleteSelection();
      return;
    }
    if (deleteKeyframes(ctx)) return;
    if (browserFocused() && ctx.workflow.browserSelection().length) {
      deleteFiles();
      return;
    }
    ctx.workflow.removeSelected();
  },
});

export const selectAll = defineAction({
  id: "edit.selectAll",
  name: "Select All",
  category: "Edit",
  shortcut: [{ key: "a", primary: true }],
  enabled: (ctx) =>
    ctx.workflow.workspace === "vector" || Boolean(activeSequence(ctx)) || browserFocused(),
  run: (ctx) => {
    if (ctx.workflow.workspace === "vector") {
      ctx.workflow.vectorLayers.selectAll();
      return;
    }
    if (ctx.workflow.handleBrowserEditShortcut("selectAll")) return;
    const sequence = activeSequence(ctx);
    if (!sequence) return;
    const ids = sequence.tracks.flatMap((track) =>
      track.items
        .filter((item) => TRANSITIONS_ENABLED || item.kind !== "transition")
        .map((item) => item.id),
    );
    ctx.store.updateSession({
      selectedItemIds: ids,
      focusedItemId: ids[0] ?? null,
      selectedKeyframeIds: [],
    });
  },
});

export const clearSelection = defineAction({
  id: "edit.clearSelection",
  name: "Clear Selection",
  description: "deselect escape",
  category: "Edit",
  shortcut: [{ key: "Escape" }],
  enabled: (ctx) => {
    if (ctx.workflow.workspace === "vector") return true;
    const state = ctx.store.getState();
    const root = state.project?.sequences[0]?.id ?? null;
    return (
      state.session.selectedItemIds.length > 0 ||
      state.session.selectedKeyframeIds.length > 0 ||
      state.session.activeTool === "shape" ||
      state.session.activeTool === "text" ||
      (Boolean(state.session.activeSequenceId) &&
        state.session.activeSequenceId !== root &&
        mediaPasteFocusForAction().pane === "timeline")
    );
  },
  run: (ctx) => {
    if (ctx.workflow.workspace === "vector") {
      ctx.workflow.vectorLayers.cancelDraft();
      ctx.workflow.vectorLayers.clearSelection();
      return;
    }
    const state = ctx.store.getState();
    const tool = state.session.activeTool;
    const hadItems = state.session.selectedItemIds.length > 0;
    ctx.store.updateSession({
      selectedItemIds: [],
      focusedItemId: null,
      selectedKeyframeIds: [],
      ...(tool === "shape" || tool === "text" ? { activeTool: "select" as const } : {}),
    });
    const root = state.project?.sequences[0]?.id ?? null;
    if (
      !hadItems &&
      state.session.activeSequenceId &&
      state.session.activeSequenceId !== root &&
      mediaPasteFocusForAction().pane === "timeline"
    ) {
      ctx.store.popSequence();
    }
  },
});
