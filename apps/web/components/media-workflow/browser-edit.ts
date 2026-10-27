"use client";

import React from "react";
import {
  collectDescendantAssetIds,
  commandsForRemovingItems,
  compositionItemsReferencing,
  createId,
  defaultTransform,
  mediaPasteFocusForAction,
  readMediaFile,
  secondsToTime,
  storeMediaFile,
  timeToSeconds,
  type AssetFolder,
  type AssetId,
  type AssetNode,
  type EditorStore,
  type GraphicAsset,
  type ItemId,
  type ProjectCommand,
  type SequenceAsset,
  type SequenceId,
  type TimelineItem,
} from "@workspace/editor-core";
import {
  makeEmptyTracks,
  makeSequence,
  sequenceSettingsFromProject,
  sequenceSettingsFromSequence,
} from "../project-utils";
import type { BrowserSelectionHandlers, PlayerTab, RuntimeAsset, WorkspaceMode } from "./types";
import { videoPreviewFor } from "./runtime-assets";

export const useBrowserEdit = ({
  store,
  assetsRef,
  setAssets,
  previewAssetId,
  setPreviewAssetId,
  vectorAssetId,
  setVectorAssetId,
  setWorkspace,
  playerTab,
  setPlayerTab,
}: {
  store: EditorStore;
  assetsRef: React.RefObject<Map<string, RuntimeAsset>>;
  setAssets: React.Dispatch<React.SetStateAction<Map<string, RuntimeAsset>>>;
  previewAssetId: AssetId | null;
  setPreviewAssetId: React.Dispatch<React.SetStateAction<AssetId | null>>;
  vectorAssetId: AssetId | null;
  setVectorAssetId: React.Dispatch<React.SetStateAction<AssetId | null>>;
  setWorkspace: (mode: WorkspaceMode) => void;
  playerTab: PlayerTab;
  setPlayerTab: React.Dispatch<React.SetStateAction<PlayerTab>>;
}) => {
  const [pendingRenameAssetId, setPendingRenameAssetId] =
    React.useState<AssetId | null>(null);
  const requestAssetRename = React.useCallback((assetId: AssetId) => {
    setPendingRenameAssetId(assetId);
  }, []);
  const clearPendingRenameAsset = React.useCallback(() => {
    setPendingRenameAssetId(null);
  }, []);

  const renameAsset = React.useCallback(
    (assetId: AssetId, name: string) => {
      const nextName = name.trim();
      if (!nextName) return;
      const project = store.getState().project;
      if (!project) return;
      const asset = project.assets.find((candidate) => candidate.id === assetId);
      const commands: ProjectCommand[] = [
        { type: "asset/rename", assetId, name: nextName },
      ];
      if (asset?.kind === "graphic") {
        for (const sequence of project.sequences) {
          for (const track of sequence.tracks) {
            for (const item of track.items) {
              if (item.assetId !== assetId) continue;
              commands.push({
                type: "item/update",
                sequenceId: sequence.id,
                trackId: track.id,
                itemId: item.id,
                patch: { name: nextName },
              });
            }
          }
        }
      }
      if (asset?.kind === "sequence") {
        commands.push({
          type: "sequence/update",
          sequenceId: asset.sequenceId,
          patch: { name: nextName },
        });
        for (const ref of compositionItemsReferencing(project, asset.sequenceId)) {
          commands.push({
            type: "item/update",
            sequenceId: ref.sequenceId,
            trackId: ref.trackId,
            itemId: ref.item.id,
            patch: { name: nextName },
          });
        }
      }
      const result = store.transaction(commands, { label: "Rename asset" });
      if (!result.ok) window.alert(result.error.message);
    },
    [store],
  );

  const removeAssets = React.useCallback(
    (assetIds: AssetId[]) => {
      const project = store.getState().project;
      if (!project || !assetIds.length) return;
      const roots = assetIds.filter((id, index) => {
        if (assetIds.indexOf(id) !== index) return false;
        const path = project.assets.find((asset) => asset.id === id);
        if (!path) return false;
        return !assetIds.some(
          (other) =>
            other !== id &&
            collectDescendantAssetIds(project.assets, other).includes(id),
        );
      });
      if (!roots.length) return;
      const removedIds = new Set(
        roots.flatMap((id) => collectDescendantAssetIds(project.assets, id)),
      );
      const removedSequenceIds = new Set(
        project.assets
          .filter(
            (asset): asset is SequenceAsset =>
              asset.kind === "sequence" && removedIds.has(asset.id),
          )
          .map((asset) => asset.sequenceId),
      );
      const commands: ProjectCommand[] = [
        ...project.sequences.flatMap((sequence) =>
          commandsForRemovingItems(
            sequence,
            sequence.tracks.flatMap((track) =>
              track.items
                .filter(
                  (item) =>
                    (item.assetId && removedIds.has(item.assetId)) ||
                    (item.kind === "composition" &&
                      item.sequenceId &&
                      removedSequenceIds.has(item.sequenceId)),
                )
                .map((item) => ({ trackId: track.id, itemId: item.id })),
            ),
          ),
        ),
        ...roots.map(
          (assetId): ProjectCommand => ({ type: "asset/remove", assetId }),
        ),
        ...[...removedSequenceIds].map(
          (sequenceId): ProjectCommand => ({
            type: "sequence/remove",
            sequenceId,
          }),
        ),
      ];
      const label =
        roots.length > 1
          ? "Delete items"
          : project.assets.find((asset) => asset.id === roots[0])?.kind ===
              "folder"
            ? "Delete folder"
            : project.assets.find((asset) => asset.id === roots[0])?.kind ===
                "sequence"
              ? "Delete sequence"
              : "Delete media";
      const result = store.transaction(commands, { label });
      if (!result.ok) return window.alert(result.error.message);
      const session = store.getState().session;
      if (
        session.activeSequenceId &&
        removedSequenceIds.has(session.activeSequenceId)
      ) {
        const rootId = store.getState().project?.sequences[0]?.id ?? null;
        if (rootId) store.openSequence(rootId);
        else
          store.updateSession({
            activeSequenceId: null,
            sequenceOpenTabs: [],
          });
      } else if (removedSequenceIds.size > 0) {
        store.updateSession({
          sequenceOpenTabs: session.sequenceOpenTabs.filter(
            (id) => !removedSequenceIds.has(id),
          ),
        });
      }
      if (previewAssetId && removedIds.has(previewAssetId)) {
        setPreviewAssetId(null);
        if (playerTab === "preview") setPlayerTab("timeline");
      }
      if (vectorAssetId && removedIds.has(vectorAssetId)) {
        setVectorAssetId(null);
        setWorkspace("edit");
      }
    },
    [playerTab, previewAssetId, setPlayerTab, setPreviewAssetId, setVectorAssetId, setWorkspace, store, vectorAssetId],
  );

  const removeAsset = React.useCallback(
    (assetId: AssetId) => removeAssets([assetId]),
    [removeAssets],
  );

  const nextSequenceName = React.useCallback(() => {
    const project = store.getState().project;
    const used = new Set(
      (project?.sequences ?? []).map((sequence) => sequence.name),
    );
    let index = 1;
    while (used.has(`Sequence ${index}`)) index += 1;
    return `Sequence ${index}`;
  }, [store]);

  const createSequence = React.useCallback(
    (parentId: AssetId | null = null, name?: string): SequenceId | null => {
      const state = store.getState();
      const project = state.project;
      if (!project) return null;
      if (parentId !== null) {
        const parent = project.assets.find((asset) => asset.id === parentId);
        if (!parent || parent.kind !== "folder") return null;
      }
      const nextName = name?.trim() || nextSequenceName();
      const active = project.sequences.find(
        (candidate) => candidate.id === state.session.activeSequenceId,
      );
      const settings = active
        ? sequenceSettingsFromSequence(active)
        : sequenceSettingsFromProject(project.settings, true);
      // Match active/original sequence output; default new bins to transparent for nesting.
      const sequence = makeSequence(nextName, {
        ...settings,
        transparentBackground: true,
      });
      const siblings = project.assets.filter(
        (asset) => asset.parentId === parentId,
      );
      const order =
        siblings.reduce((max, asset) => Math.max(max, asset.order), -1) + 1;
      const asset: SequenceAsset = {
        id: createId("AssetId"),
        kind: "sequence",
        parentId,
        name: nextName,
        order,
        sequenceId: sequence.id,
      };
      const result = store.transaction(
        [
          { type: "sequence/add", sequence },
          { type: "asset/add", asset },
        ],
        { label: "New sequence" },
      );
      if (!result.ok) {
        window.alert(result.error.message);
        return null;
      }
      if (!name?.trim()) requestAssetRename(asset.id);
      return sequence.id;
    },
    [nextSequenceName, requestAssetRename, store],
  );

  const nestSelectionIntoNewSequence = React.useCallback(
    (itemIds?: ItemId[]): SequenceId | null => {
      const state = store.getState();
      const project = state.project;
      const hostId = state.session.activeSequenceId;
      if (!project || !hostId) return null;
      const host = project.sequences.find((sequence) => sequence.id === hostId);
      if (!host) return null;

      const selectedIds = new Set(
        itemIds?.length ? itemIds : state.session.selectedItemIds,
      );
      if (!selectedIds.size) return null;

      type Located = {
        track: (typeof host.tracks)[number];
        item: TimelineItem;
        trackOrder: number;
      };
      const located: Located[] = [];
      for (const track of host.tracks) {
        for (const item of track.items) {
          if (!selectedIds.has(item.id)) continue;
          if (item.kind === "transition") continue;
          located.push({ track, item, trackOrder: track.order });
        }
      }
      if (!located.length) return null;

      const minStart = Math.min(
        ...located.map((entry) => timeToSeconds(entry.item.range.start)),
      );
      const maxEnd = Math.max(
        ...located.map(
          (entry) =>
            timeToSeconds(entry.item.range.start) +
            timeToSeconds(entry.item.range.duration),
        ),
      );
      const span = Math.max(0.001, maxEnd - minStart);

      const trackOrders = [...new Set(located.map((entry) => entry.trackOrder))].sort(
        (a, b) => a - b,
      );
      const orderToIndex = new Map(
        trackOrders.map((order, index) => [order, index]),
      );

      const nextName = nextSequenceName();
      const nested = makeSequence(nextName, {
        ...sequenceSettingsFromSequence(host),
        transparentBackground: true,
      });
      nested.tracks = makeEmptyTracks(Math.max(2, trackOrders.length));
      for (let index = 0; index < trackOrders.length; index += 1) {
        const track = nested.tracks[index];
        if (!track) continue;
        const sourceOrder = trackOrders[index]!;
        const sourceTrack = located.find(
          (entry) => entry.trackOrder === sourceOrder,
        )?.track;
        if (sourceTrack) {
          track.name = sourceTrack.name;
          track.kind = sourceTrack.kind;
          track.height = sourceTrack.height;
          if (sourceTrack.color) track.color = sourceTrack.color;
        }
      }

      for (const entry of located) {
        const targetIndex = orderToIndex.get(entry.trackOrder) ?? 0;
        const targetTrack = nested.tracks[targetIndex];
        if (!targetTrack) continue;
        targetTrack.items.push({
          ...entry.item,
          id: createId("ItemId"),
          range: {
            start: secondsToTime(
              timeToSeconds(entry.item.range.start) - minStart,
            ),
            duration: entry.item.range.duration,
          },
        });
      }

      const rootSiblings = project.assets.filter(
        (candidate) => candidate.parentId === null,
      );
      const asset: SequenceAsset = {
        id: createId("AssetId"),
        kind: "sequence",
        parentId: null,
        name: nextName,
        order:
          rootSiblings.reduce((max, candidate) => Math.max(max, candidate.order), -1) +
          1,
        sequenceId: nested.id,
      };

      const compositionId = createId("ItemId");
      const compositionTrack =
        located[0]?.track ??
        host.tracks.find((track) => !track.locked) ??
        host.tracks[0];
      if (!compositionTrack) return null;

      const duration = secondsToTime(span);
      const composition: TimelineItem = {
        id: compositionId,
        kind: "composition",
        name: nextName,
        assetId: asset.id,
        sequenceId: nested.id,
        range: { start: secondsToTime(minStart), duration },
        sourceRange: { start: secondsToTime(0), duration },
        enabled: true,
        transform: {
          ...defaultTransform(),
          position: { x: host.width / 2, y: host.height / 2 },
        },
        opacity: 1,
        blendMode: "source-over",
        effects: [],
        masks: [],
        audio: { volume: 1, muted: false, pan: 0 },
        playbackRate: 1,
      };

      const removeCommands = commandsForRemovingItems(
        host,
        located.map((entry) => ({
          trackId: entry.track.id,
          itemId: entry.item.id,
        })),
      );

      const commands: ProjectCommand[] = [
        { type: "sequence/add", sequence: nested },
        { type: "asset/add", asset },
        ...removeCommands,
        {
          type: "item/add",
          sequenceId: host.id,
          trackId: compositionTrack.id,
          item: composition,
        },
      ];

      const result = store.transaction(commands, {
        label: "Add to new sequence",
      });
      if (!result.ok) {
        window.alert(result.error.message);
        return null;
      }
      store.updateSession({
        selectedItemIds: [compositionId],
        focusedItemId: compositionId,
        focusedTrackId: compositionTrack.id,
      });
      requestAssetRename(asset.id);
      return nested.id;
    },
    [nextSequenceName, requestAssetRename, store],
  );

  const createFolder = React.useCallback(
    (name: string, parentId: AssetId | null = null): AssetId | null => {
      const nextName = name.trim() || "Untitled Folder";
      const assets = store.getState().project?.assets ?? [];
      if (parentId !== null) {
        const parent = assets.find((asset) => asset.id === parentId);
        if (!parent || parent.kind !== "folder") return null;
      }
      const siblings = assets.filter((asset) => asset.parentId === parentId);
      const order =
        siblings.reduce((max, asset) => Math.max(max, asset.order), -1) + 1;
      const id = createId("AssetId");
      const folder: AssetFolder = {
        id,
        kind: "folder",
        parentId,
        name: nextName,
        order,
      };
      const result = store.dispatch(
        { type: "asset/add", asset: folder },        { label: "New folder" },
      );
      if (!result.ok) {
        window.alert(result.error.message);
        return null;
      }
      return id;
    },
    [store],
  );

  const moveAssets = React.useCallback(
    (assetIds: AssetId[], parentId: AssetId | null) => {
      const assets = store.getState().project?.assets ?? [];
      if (parentId !== null) {
        const parent = assets.find((candidate) => candidate.id === parentId);
        if (!parent || parent.kind !== "folder") return;
      }
      const unique = assetIds.filter(
        (id, index) => assetIds.indexOf(id) === index,
      );
      const movable = unique.filter((assetId) => {
        const asset = assets.find((candidate) => candidate.id === assetId);
        if (!asset || asset.parentId === parentId) return false;
        if (parentId === null) return true;
        let cursor: AssetId | null = parentId;
        while (cursor) {
          if (cursor === assetId) return false;
          cursor =
            assets.find((candidate) => candidate.id === cursor)?.parentId ??
            null;
        }
        return true;
      });
      if (!movable.length) return;
      const siblingMax = assets
        .filter(
          (candidate) =>
            candidate.parentId === parentId && !movable.includes(candidate.id),
        )
        .reduce((max, candidate) => Math.max(max, candidate.order), -1);
      const commands: ProjectCommand[] = movable.map((assetId, index) => ({
        type: "asset/move",
        assetId,
        parentId,
        order: siblingMax + 1 + index,
      }));
      const result = store.transaction(commands, {
        label: movable.length > 1 ? "Move items" : "Move asset",
      });
      if (!result.ok) window.alert(result.error.message);
    },
    [store],
  );

  const moveAsset = React.useCallback(
    (assetId: AssetId, parentId: AssetId | null) =>
      moveAssets([assetId], parentId),
    [moveAssets],
  );

  const [browserClipboard, setBrowserClipboard] = React.useState<{
    mode: "copy" | "cut";
    assetIds: AssetId[];
  } | null>(null);
  const [timelineClipboard, setTimelineClipboard] = React.useState<TimelineItem[]>(
    [],
  );
  const browserSelectionRef = React.useRef<BrowserSelectionHandlers | null>(null);

  const browserSelection = React.useCallback(
    () => browserSelectionRef.current?.getSelection() ?? [],
    [],
  );

  const registerBrowserSelection = React.useCallback(
    (handlers: BrowserSelectionHandlers | null) => {
      browserSelectionRef.current = handlers;
    },
    [],
  );

  const prepareAssetDelete = React.useCallback((assetIds: AssetId[]) => {
    browserSelectionRef.current?.prepareDelete?.(assetIds);
  }, []);

  const browserSelectionRoots = React.useCallback(
    (assetIds: AssetId[]) => {
      const assets = store.getState().project?.assets ?? [];
      const selected = new Set(
        assetIds.filter((id, index) => assetIds.indexOf(id) === index),
      );
      const isUnderSelectedAncestor = (id: AssetId) => {
        let parent = assets.find((asset) => asset.id === id)?.parentId ?? null;
        while (parent) {
          if (selected.has(parent)) return true;
          parent =
            assets.find((asset) => asset.id === parent)?.parentId ?? null;
        }
        return false;
      };
      return [...selected].filter((id) => !isUnderSelectedAncestor(id));
    },
    [store],
  );

  const collectBrowserSubtree = React.useCallback(
    (rootId: AssetId): AssetNode[] => {
      const assets = store.getState().project?.assets ?? [];
      const nodes: AssetNode[] = [];
      const walk = (id: AssetId) => {
        const node = assets.find((asset) => asset.id === id);
        if (!node) return;
        nodes.push(node);
        if (node.kind !== "folder") return;
        for (const child of assets) {
          if (child.parentId === id) walk(child.id);
        }
      };
      walk(rootId);
      return nodes;
    },
    [store],
  );

  const cloneBrowserAssetsInto = React.useCallback(
    async (rootIds: AssetId[], parentId: AssetId | null, label: string) => {
      const project = store.getState().project;
      if (!project || !rootIds.length) return [] as AssetId[];
      if (parentId !== null) {
        const parent = project.assets.find((asset) => asset.id === parentId);
        if (!parent || parent.kind !== "folder") return [];
      }
      const roots = browserSelectionRoots(rootIds);
      const commands: ProjectCommand[] = [];
      const runtimeAdditions = new Map<string, RuntimeAsset>();
      const newRootIds: AssetId[] = [];
      let nextOrder =
        project.assets
          .filter((asset) => asset.parentId === parentId)
          .reduce((max, asset) => Math.max(max, asset.order), -1) + 1;

      for (const rootId of roots) {
        const subtree = collectBrowserSubtree(rootId);
        if (!subtree.length) continue;
        const idMap = new Map<AssetId, AssetId>();
        for (const node of subtree) idMap.set(node.id, createId("AssetId"));
        for (const node of subtree) {
          const newId = idMap.get(node.id)!;
          const isRoot = node.id === rootId;
          if (isRoot) newRootIds.push(newId);
          const nextParent = isRoot
            ? parentId
            : node.parentId
              ? (idMap.get(node.parentId) ?? null)
              : null;
          const nextName = isRoot ? `${node.name} copy` : node.name;
          const order = isRoot ? nextOrder++ : node.order;
          if (node.kind === "folder") {
            commands.push({
              type: "asset/add",
              asset: {
                id: newId,
                kind: "folder",
                parentId: nextParent,
                name: nextName,
                order,
              },
            });
            continue;
          }
          if (node.kind === "graphic") {
            commands.push({
              type: "asset/add",
              asset: {
                ...structuredClone(node),
                id: newId,
                parentId: nextParent,
                name: nextName,
                order,
              },
            });
            continue;
          }
          if (node.kind === "sequence") {
            commands.push({
              type: "asset/add",
              asset: {
                id: newId,
                kind: "sequence",
                parentId: nextParent,
                name: nextName,
                order,
                sequenceId: node.sequenceId,
              },
            });
            continue;
          }
          const file =
            assetsRef.current.get(node.id)?.file ??
            (await readMediaFile(node.id).catch(() => undefined));
          if (!file) continue;
          await storeMediaFile(newId, file).catch(() => undefined);
          const runtime = assetsRef.current.get(node.id);
          const url = URL.createObjectURL(file);
          runtimeAdditions.set(newId, {
            file,
            url,
            duration: runtime?.duration ?? 0,
            width: runtime?.width ?? 0,
            height: runtime?.height ?? 0,
            thumbnail: runtime?.thumbnail,
            waveform: runtime?.waveform,
            frameSource: undefined,
            videoPreview: videoPreviewFor(file, url),
          });
          commands.push({
            type: "asset/add",
            asset: {
              ...node,
              id: newId,
              parentId: nextParent,
              name: nextName,
              order,
              source: {
                ...node.source,
                id: createId("StorageId"),
              },
            },
          });
        }
      }

      if (!commands.length) return [];
      const result = store.transaction(commands, { label });
      if (!result.ok) {
        window.alert(result.error.message);
        return [];
      }
      if (runtimeAdditions.size) {
        setAssets((current) => new Map([...current, ...runtimeAdditions]));
      }
      return newRootIds;
    },
    [assetsRef, browserSelectionRoots, collectBrowserSubtree, setAssets, store],
  );

  const copyBrowserAssets = React.useCallback(
    (assetIds?: AssetId[]) => {
      const ids =
        assetIds ?? browserSelectionRef.current?.getSelection() ?? [];
      const roots = browserSelectionRoots(ids);
      if (!roots.length) return false;
      setBrowserClipboard({ mode: "copy", assetIds: roots });
      return true;
    },
    [browserSelectionRoots],
  );

  const cutBrowserAssets = React.useCallback(
    (assetIds?: AssetId[]) => {
      const ids =
        assetIds ?? browserSelectionRef.current?.getSelection() ?? [];
      const roots = browserSelectionRoots(ids);
      if (!roots.length) return false;
      setBrowserClipboard({ mode: "cut", assetIds: roots });
      return true;
    },
    [browserSelectionRoots],
  );

  const pasteBrowserAssets = React.useCallback(
    async (parentId?: AssetId | null) => {
      if (!browserClipboard?.assetIds.length) return false;
      const targetParent =
        parentId !== undefined
          ? parentId
          : (browserSelectionRef.current?.getPasteParent() ?? null);
      if (browserClipboard.mode === "cut") {
        moveAssets(browserClipboard.assetIds, targetParent);
        browserSelectionRef.current?.setSelection(browserClipboard.assetIds);
        setBrowserClipboard(null);
        return true;
      }
      const created = await cloneBrowserAssetsInto(
        browserClipboard.assetIds,
        targetParent,
        "Paste assets",
      );
      if (!created.length) return false;
      browserSelectionRef.current?.setSelection(created);
      return true;
    },
    [browserClipboard, cloneBrowserAssetsInto, moveAssets],
  );

  const duplicateBrowserAssets = React.useCallback(
    async (assetIds?: AssetId[]) => {
      const ids =
        assetIds ?? browserSelectionRef.current?.getSelection() ?? [];
      const roots = browserSelectionRoots(ids);
      if (!roots.length) return false;
      const projectAssets = store.getState().project?.assets ?? [];
      const parentId =
        projectAssets.find((asset) => asset.id === roots[0])?.parentId ?? null;
      const created = await cloneBrowserAssetsInto(
        roots,
        parentId,
        "Duplicate assets",
      );
      if (!created.length) return false;
      browserSelectionRef.current?.setSelection(created);
      return true;
    },
    [browserSelectionRoots, cloneBrowserAssetsInto, store],
  );

  const handleBrowserEditShortcut = React.useCallback(
    (action: "cut" | "copy" | "paste" | "duplicate" | "selectAll") => {
      if (mediaPasteFocusForAction().pane !== "browser") return false;
      if (action === "selectAll") {
        browserSelectionRef.current?.selectAll();
        return true;
      }
      if (action === "cut") return cutBrowserAssets();
      if (action === "copy") return copyBrowserAssets();
      if (action === "paste") return pasteBrowserAssets();
      return duplicateBrowserAssets();
    },
    [
      copyBrowserAssets,
      cutBrowserAssets,
      duplicateBrowserAssets,
      pasteBrowserAssets,
    ],
  );

  return {
    pendingRenameAssetId,
    requestAssetRename,
    clearPendingRenameAsset,
    renameAsset,
    removeAsset,
    removeAssets,
    createFolder,
    createSequence,
    nestSelectionIntoNewSequence,
    moveAsset,
    moveAssets,
    browserClipboard,
    timelineClipboard,
    setTimelineClipboard,
    registerBrowserSelection,
    browserSelection,
    prepareAssetDelete,
    copyBrowserAssets,
    cutBrowserAssets,
    pasteBrowserAssets,
    duplicateBrowserAssets,
    handleBrowserEditShortcut,
  };
};
