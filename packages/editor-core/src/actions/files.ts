import { newFolderPreview, previewForAsset } from "../asset-preview";
import type { AssetNode } from "../model";
import type { AssetId } from "../types";
import { defineAction } from "./define";
import type { ActionContext } from "./types";

const hasProject = (ctx: ActionContext) => Boolean(ctx.store.getState().project);

const selectionOr = (ctx: ActionContext, assetIds?: AssetId[]) =>
  assetIds ?? ctx.workflow.browserSelection();

const deleteAssetsMessage = (assets: readonly AssetNode[]) => {
  if (assets.some((asset) => asset.kind === "folder")) {
    return "Folders and everything inside them will be deleted. Timeline items that use nested media, graphics, or sequences will also be deleted. This can be undone.";
  }
  if (assets.some((asset) => asset.kind === "sequence")) {
    return "The sequence and every composition clip that references it will also be deleted. This can be undone.";
  }
  if (assets.some((asset) => asset.kind === "graphic")) {
    return "Every timeline instance of this graphic component will also be deleted. This can be undone.";
  }
  return "Clips using this media will also be deleted. This can be undone.";
};

export const importMedia = defineAction({
  id: "files.import",
  name: "Import Media…",
  description: "add files video audio image",
  category: "File",
  shortcut: [{ key: "i", primary: true }],
  run: async (ctx, input?: FileList | File[], parentId?: AssetId | null) => {
    if (input && Array.from(input).length) {
      await ctx.workflow.importFiles(input, parentId);
      return;
    }
    ctx.ui.pickMediaFiles();
  },
});

export const createFolder = defineAction({
  id: "files.createFolder",
  name: "New Folder",
  description: "folder bin media browser directory",
  category: "File",
  enabled: hasProject,
  prompt: {
    placeholder: "Folder name",
    initialValue: () => "Untitled Folder",
    icon: "folder-plus",
    preview: () => newFolderPreview(),
  },
  run: (ctx, name?: string, parentId?: AssetId | null) =>
    ctx.workflow.createFolder(name?.trim() || "Untitled Folder", parentId),
});

export const duplicateFiles = defineAction({
  id: "files.duplicate",
  name: "Duplicate Files",
  description: "copy assets folder",
  category: "File",
  enabled: (ctx) => selectionOr(ctx).length > 0,
  run: (ctx, assetIds?: AssetId[]) => {
    void ctx.workflow.duplicateBrowserAssets(selectionOr(ctx, assetIds));
  },
});

export const deleteFiles = defineAction({
  id: "files.delete",
  name: "Delete Files",
  description: "remove assets folder bin",
  category: "File",
  enabled: (ctx) => selectionOr(ctx).length > 0,
  run: (ctx, assetIds?: AssetId[]) => {
    const ids = selectionOr(ctx, assetIds);
    if (!ids.length) return;
    const idSet = new Set(ids);
    const assets = (ctx.store.getState().project?.assets ?? []).filter((asset) =>
      idSet.has(asset.id),
    );
    const title =
      assets.length > 1
        ? `Delete ${assets.length} items?`
        : `Delete “${assets[0]?.name ?? "item"}”?`;
    ctx.ui.confirm({
      title,
      message: deleteAssetsMessage(assets),
      icon: "trash",
      choices: [
        { id: "cancel", label: "Cancel", run: () => {} },
        {
          id: "delete",
          label: "Delete",
          tone: "destructive",
          run: () => {
            ctx.workflow.prepareAssetDelete(ids);
            ctx.workflow.removeAssets(ids);
          },
        },
      ],
    });
  },
});

export const renameFile = defineAction({
  id: "files.rename",
  name: "Rename",
  description: "rename asset folder",
  category: "File",
  enabled: (ctx) => ctx.workflow.browserSelection().length === 1,
  prompt: {
    placeholder: "Name",
    initialValue: (ctx) => {
      const id = ctx.workflow.browserSelection()[0];
      return (
        ctx.store.getState().project?.assets.find((asset) => asset.id === id)?.name ??
        ""
      );
    },
    preview: (ctx) => {
      const id = ctx.workflow.browserSelection()[0];
      const asset = ctx.store.getState().project?.assets.find((item) => item.id === id);
      return asset ? previewForAsset(asset) : undefined;
    },
  },
  run: (ctx, name?: string, assetId?: AssetId) => {
    const id = assetId ?? ctx.workflow.browserSelection()[0];
    const next = name?.trim();
    if (!id || !next) return;
    ctx.workflow.renameAsset(id, next);
  },
});

export const moveFiles = defineAction({
  id: "files.move",
  name: "Move to Media",
  description: "move folder root bin",
  category: "File",
  enabled: (ctx) => selectionOr(ctx).length > 0,
  run: (ctx, assetIds?: AssetId[], parentId: AssetId | null = null) => {
    const ids = selectionOr(ctx, assetIds);
    if (ids.length) ctx.workflow.moveAssets(ids, parentId);
  },
});

export const addToTimeline = defineAction({
  id: "files.addToTimeline",
  name: "Add to Timeline",
  description: "place asset sequence",
  category: "File",
  enabled: (ctx) => ctx.workflow.browserSelection().length > 0,
  run: (ctx, assetId?: AssetId) => {
    const ids = assetId ? [assetId] : ctx.workflow.browserSelection();
    ids.forEach((id, index) =>
      ctx.workflow.addAssetToTimeline(id, { start: index * 0.25 }),
    );
  },
});

export const previewFile = defineAction({
  id: "files.preview",
  name: "Preview",
  description: "preview asset media",
  category: "File",
  enabled: (ctx) => ctx.workflow.browserSelection().length === 1,
  run: (ctx, assetId?: AssetId) => {
    const id = assetId ?? ctx.workflow.browserSelection()[0];
    if (id) ctx.workflow.previewAsset(id);
  },
});

export const createVectorFile = defineAction({
  id: "files.createVector",
  name: "New Vector",
  description: "create vector document svg artboard",
  category: "File",
  enabled: (ctx) => Boolean(ctx.store.getState().project),
  run: (ctx) => {
    ctx.workflow.createVectorDocument();
  },
});

export const editDrawing = defineAction({
  id: "files.editDrawing",
  name: "Edit Drawing",
  description: "vector pen path",
  category: "File",
  enabled: (ctx) => ctx.workflow.browserSelection().length === 1,
  run: (ctx, assetId?: AssetId) => {
    const id = assetId ?? ctx.workflow.browserSelection()[0];
    if (id) ctx.workflow.openVectorEditor(id);
  },
});
