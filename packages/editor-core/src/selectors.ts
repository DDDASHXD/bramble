import type { EditorState } from "./store";
import type { AssetNode } from "./model";
import { timeEnd } from "./types";

const EMPTY_ASSETS: AssetNode[] = [];
const sortedProjectTree = new WeakMap<AssetNode[], AssetNode[]>();
export const selectProject = (s: EditorState) => s.project;
export const selectActiveSequence = (s: EditorState) => s.project?.sequences.find(q => q.id === s.session.activeSequenceId) ?? null;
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
export const selectProjectTree = (s: EditorState) => {
  const assets = s.project?.assets;
  if (!assets?.length) return EMPTY_ASSETS;
  const cached = sortedProjectTree.get(assets);
  if (cached) return cached;
  const sorted = assets.slice().sort((a, b) => a.order - b.order);
  sortedProjectTree.set(assets, sorted);
  return sorted;
};
export const selectSequenceTimeRange = (s: EditorState) => ({ start: 0, end: Math.max(0, ...selectOrderedTracks(s).flatMap(t => t.items.map(i => timeEnd(i.range)))) });
export const selectJobStatus = (jobId: string) => (s: EditorState) => s.runtime.activeJobs.includes(jobId as never) ? "active" as const : "idle" as const;
