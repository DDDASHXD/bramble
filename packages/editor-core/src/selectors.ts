import type { EditorState } from "./store";
import type { AssetNode } from "./model";
import { timeEnd } from "./types";

const EMPTY_ASSETS: AssetNode[] = [];
const sortedProjectTree = new WeakMap<AssetNode[], AssetNode[]>();
export const selectProject = (s: EditorState) => s.project;
export const selectActiveSequence = (s: EditorState) => s.project?.sequences.find(q => q.id === s.session.activeSequenceId) ?? null;
/**
 * Canonical main sequence for the project. New projects always create Main as
 * `sequences[0]`; nested sequences are appended after. Prefer that over the nav
 * stack so export never follows a nested editing context.
 */
export const selectRootSequence = (s: EditorState) =>
  s.project?.sequences[0] ?? null;
/** Sequence used for export dialogs and encode (always the main sequence). */
export const selectExportSequence = selectRootSequence;
export const selectOrderedTracks = (s: EditorState) => [...(selectActiveSequence(s)?.tracks ?? [])].sort((a, b) => a.order - b.order);
export const selectVisibleItems = (s: EditorState) => selectOrderedTracks(s).filter(t => t.visible).flatMap(t => t.items).filter(i => i.enabled).sort((a, b) => timeEnd(a.range) - timeEnd(b.range));
export const selectSelection = (s: EditorState) => { const ids = new Set(s.session.selectedItemIds); return s.project?.sequences.flatMap(q => q.tracks.flatMap(t => t.items.filter(i => ids.has(i.id)))) ?? []; };
export const selectFocusedItem = (s: EditorState) => s.session.focusedItemId ? s.project?.sequences.flatMap(q => q.tracks.flatMap(t => t.items)).find(i => i.id === s.session.focusedItemId) ?? null : null;
export const selectFocusedTrack = (s: EditorState) => {
  const id = s.session.focusedTrackId;
  const sequence = selectActiveSequence(s);
  if (!id || !sequence) return null;
  return sequence.tracks.find((track) => track.id === id) ?? null;
};
export const selectDestinationTrack = (s: EditorState) => {
  const sequence = selectActiveSequence(s);
  if (!sequence) return null;
  const focused = selectFocusedTrack(s);
  if (focused && !focused.locked) return focused;
  return sequence.tracks.find((track) => !track.locked) ?? null;
};
const assetKindRank = (kind: AssetNode["kind"]) => {
  if (kind === "folder") return 0;
  if (kind === "sequence") return 1;
  return 2;
};

const compareAssetNodes = (a: AssetNode, b: AssetNode) => {
  const rankDelta = assetKindRank(a.kind) - assetKindRank(b.kind);
  if (rankDelta !== 0) return rankDelta;
  if (a.order !== b.order) return a.order - b.order;
  return a.name.localeCompare(b.name);
};

export const selectProjectTree = (s: EditorState) => {
  const assets = s.project?.assets;
  if (!assets?.length) return EMPTY_ASSETS;
  const cached = sortedProjectTree.get(assets);
  if (cached) return cached;
  const sorted = assets.slice().sort(compareAssetNodes);
  sortedProjectTree.set(assets, sorted);
  return sorted;
};

export const selectBrowserView = (s: EditorState) => s.preferences.browserView;

export const selectAssetChildren = (
  assets: AssetNode[],
  parentId: AssetNode["parentId"],
) => assets.filter((asset) => asset.parentId === parentId).sort(compareAssetNodes);

export const selectAssetPath = (
  assets: AssetNode[],
  assetId: AssetNode["id"] | null,
): AssetNode[] => {
  if (!assetId) return [];
  const byId = new Map(assets.map((asset) => [asset.id, asset]));
  const path: AssetNode[] = [];
  let current = byId.get(assetId) ?? null;
  while (current) {
    path.unshift(current);
    current = current.parentId ? (byId.get(current.parentId) ?? null) : null;
  }
  return path;
};

export const collectDescendantAssetIds = (
  assets: AssetNode[],
  rootId: AssetNode["id"],
): AssetNode["id"][] => {
  const ids: AssetNode["id"][] = [];
  const walk = (id: AssetNode["id"]) => {
    ids.push(id);
    for (const asset of assets) {
      if (asset.parentId === id) walk(asset.id);
    }
  };
  walk(rootId);
  return ids;
};
export const selectSequenceTimeRange = (s: EditorState) => ({ start: 0, end: Math.max(0, ...selectOrderedTracks(s).flatMap(t => t.items.map(i => timeEnd(i.range)))) });
export const selectJobStatus = (jobId: string) => (s: EditorState) => s.runtime.activeJobs.includes(jobId as never) ? "active" as const : "idle" as const;
