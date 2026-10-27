import type {
  AssetNode,
  EditorProject,
  EffectInstance,
  GraphicAsset,
  Marker,
  VectorScene,
  ProjectSettings,
  Sequence,
  TimelineItem,
  Track,
} from "./model";
import type {
  AssetId,
  ItemId,
  JsonValue,
  MarkerId,
  MediaTime,
  Result,
  SequenceId,
  TrackId,
} from "./types";
import { editorError, err, ok, timeToSeconds } from "./types";

export type ProjectCommand =
  | { type: "project/rename"; name: string }
  | { type: "project/settings"; patch: Partial<ProjectSettings> }
  | { type: "asset/add"; asset: AssetNode }
  | { type: "asset/remove"; assetId: AssetId }
  | { type: "asset/rename"; assetId: AssetId; name: string }
  | { type: "asset/move"; assetId: AssetId; parentId: AssetId | null; order: number }
  | {
      type: "asset/update-graphic";
      assetId: AssetId;
      patch: Partial<
        Pick<GraphicAsset, "name" | "text" | "shape" | "drawing" | "graphicKind" | "vector">
      >;
    }
  | { type: "vector/set-scene"; assetId: AssetId; scene: VectorScene }
  | { type: "sequence/add"; sequence: Sequence }
  | { type: "sequence/remove"; sequenceId: SequenceId }
  | {
      type: "sequence/update";
      sequenceId: SequenceId;
      patch: Partial<Omit<Sequence, "id" | "tracks" | "markers">>;
    }
  | { type: "track/add"; sequenceId: SequenceId; track: Track }
  | { type: "track/remove"; sequenceId: SequenceId; trackId: TrackId }
  | {
      type: "track/update";
      sequenceId: SequenceId;
      trackId: TrackId;
      patch: Partial<Omit<Track, "id" | "items">>;
    }
  | { type: "item/add"; sequenceId: SequenceId; trackId: TrackId; item: TimelineItem }
  | { type: "item/remove"; sequenceId: SequenceId; trackId: TrackId; itemId: ItemId }
  | {
      type: "item/update";
      sequenceId: SequenceId;
      trackId: TrackId;
      itemId: ItemId;
      patch: Partial<Omit<TimelineItem, "id">>;
    }
  | {
      type: "item/move";
      sequenceId: SequenceId;
      fromTrackId: TrackId;
      toTrackId: TrackId;
      itemId: ItemId;
      start: MediaTime;
    }
  | {
      type: "item/trim";
      sequenceId: SequenceId;
      trackId: TrackId;
      itemId: ItemId;
      range: TimelineItem["range"];
      sourceRange?: TimelineItem["sourceRange"];
    }
  | {
      type: "item/split";
      sequenceId: SequenceId;
      trackId: TrackId;
      itemId: ItemId;
      at: MediaTime;
      rightItemId: ItemId;
    }
  | {
      type: "item/slip";
      sequenceId: SequenceId;
      trackId: TrackId;
      itemId: ItemId;
      sourceStart: MediaTime;
    }
  | {
      type: "item/roll";
      sequenceId: SequenceId;
      trackId: TrackId;
      leftItemId: ItemId;
      rightItemId: ItemId;
      boundary: MediaTime;
    }
  | {
      type: "effect/add";
      sequenceId: SequenceId;
      trackId: TrackId;
      itemId: ItemId;
      effect: EffectInstance;
    }
  | {
      type: "effect/remove";
      sequenceId: SequenceId;
      trackId: TrackId;
      itemId: ItemId;
      effectId: string;
    }
  | { type: "marker/add"; sequenceId: SequenceId; marker: Marker }
  | {
      type: "marker/update";
      sequenceId: SequenceId;
      markerId: MarkerId;
      patch: Partial<Omit<Marker, "id">>;
    }
  | { type: "marker/remove"; sequenceId: SequenceId; markerId: MarkerId };

export interface CommandEnvelope<C extends ProjectCommand = ProjectCommand> {
  id: string;
  command: C;
  label?: string;
  mergeKey?: string;
  timestamp: number;
  metadata?: Record<string, JsonValue>;
}
export interface CommandResult {
  project: EditorProject;
  affectedIds: string[];
  event: DomainEvent;
}
export interface DomainEvent {
  type: "project-changed";
  commandType: ProjectCommand["type"];
  revision: number;
  affectedIds: string[];
}

const mutateItem = (
  project: EditorProject,
  sequenceId: SequenceId,
  trackId: TrackId,
  itemId: ItemId,
  fn: (item: TimelineItem) => TimelineItem,
): Result<EditorProject> => {
  let found = false;
  const sequences = project.sequences.map((sequence) =>
    sequence.id !== sequenceId
      ? sequence
      : {
          ...sequence,
          tracks: sequence.tracks.map((track) =>
            track.id !== trackId
              ? track
              : {
                  ...track,
                  items: track.items.map((item) => {
                    if (item.id !== itemId) return item;
                    found = true;
                    return fn(item);
                  }),
                },
          ),
        },
  );
  return found
    ? ok({ ...project, sequences })
    : err(editorError("NOT_FOUND", "Timeline item not found"));
};
const findSequence = (p: EditorProject, id: SequenceId) =>
  p.sequences.find((s) => s.id === id);
const findTrack = (p: EditorProject, sid: SequenceId, tid: TrackId) =>
  findSequence(p, sid)?.tracks.find((t) => t.id === tid);
const exists = (values: Array<{ id: string }>, id: string) =>
  values.some((v) => v.id === id);
const finalize = (
  before: EditorProject,
  project: EditorProject,
  command: ProjectCommand,
  ids: string[],
): CommandResult => {
  const revision = before.revision + 1;
  const next = { ...project, revision, updatedAt: new Date().toISOString() };
  return {
    project: next,
    affectedIds: ids,
    event: {
      type: "project-changed",
      commandType: command.type,
      revision,
      affectedIds: ids,
    },
  };
};

export const executeCommand = (
  p: EditorProject,
  command: ProjectCommand,
): Result<CommandResult> => {
  let project: EditorProject = p;
  let ids: string[] = [];
  const missing = (message: string): Result<CommandResult> =>
    err(editorError("NOT_FOUND", message));
  switch (command.type) {
    case "project/rename":
      project = { ...p, name: command.name.trim() };
      break;
    case "project/settings": {
      // Project defaults only — sequences keep independent output settings.
      const settings = { ...p.settings, ...command.patch };
      project = { ...p, settings };
      break;
    }
    case "asset/add":
      if (exists(p.assets, command.asset.id))
        return err(editorError("CONFLICT", "Asset ID exists"));
      project = { ...p, assets: [...p.assets, command.asset] };
      ids = [command.asset.id];
      break;
    case "asset/remove": {
      const removeIds = new Set<AssetId>();
      const collect = (id: AssetId) => {
        removeIds.add(id);
        for (const asset of p.assets) {
          if (asset.parentId === id) collect(asset.id);
        }
      };
      collect(command.assetId);
      project = {
        ...p,
        assets: p.assets.filter((a) => !removeIds.has(a.id)),
      };
      ids = [...removeIds];
      break;
    }
    case "asset/rename":
      if (!exists(p.assets, command.assetId)) return missing("Asset not found");
      project = {
        ...p,
        assets: p.assets.map((a) =>
          a.id === command.assetId ? { ...a, name: command.name } : a,
        ),
      };
      ids = [command.assetId];
      break;
    case "asset/move": {
      const asset = p.assets.find((a) => a.id === command.assetId);
      if (!asset) return missing("Asset not found");
      if (command.parentId !== null) {
        const parentAsset = p.assets.find((a) => a.id === command.parentId);
        if (!parentAsset) return missing("Parent folder not found");
        if (parentAsset.kind !== "folder")
          return err(editorError("INVALID_ARGUMENT", "Parent must be a folder"));
      }
      let parent = command.parentId;
      while (parent) {
        if (parent === command.assetId)
          return err(editorError("INVALID_ARGUMENT", "Folder cycle"));
        parent = p.assets.find((a) => a.id === parent)?.parentId ?? null;
      }
      project = {
        ...p,
        assets: p.assets.map((a) =>
          a.id === command.assetId
            ? { ...a, parentId: command.parentId, order: command.order }
            : a,
        ),
      };
      ids = [command.assetId];
      break;
    }
    case "asset/update-graphic": {
      const asset = p.assets.find((a) => a.id === command.assetId);
      if (!asset) return missing("Asset not found");
      if (asset.kind !== "graphic")
        return err(editorError("INVALID_ARGUMENT", "Asset is not a graphic"));
      project = {
        ...p,
        assets: p.assets.map((a) =>
          a.id === command.assetId && a.kind === "graphic"
            ? { ...a, ...command.patch }
            : a,
        ),
      };
      ids = [command.assetId];
      break;
    }
    case "vector/set-scene": {
      const asset = p.assets.find((candidate) => candidate.id === command.assetId);
      if (!asset) return missing("Asset not found");
      if (asset.kind === "graphic") {
        project = {
          ...p,
          assets: p.assets.map((candidate) =>
            candidate.id === command.assetId && candidate.kind === "graphic"
              ? { ...candidate, graphicKind: "vector", vector: command.scene }
              : candidate,
          ),
        };
      } else if (asset.kind === "media" && asset.mediaKind === "svg") {
        project = {
          ...p,
          assets: p.assets.map((candidate) =>
            candidate.id === command.assetId && candidate.kind === "media"
              ? { ...candidate, vectorScene: command.scene }
              : candidate,
          ),
        };
      } else {
        return err(editorError("INVALID_ARGUMENT", "Asset cannot store a vector scene"));
      }
      ids = [command.assetId];
      break;
    }
    case "sequence/add":
      if (exists(p.sequences, command.sequence.id))
        return err(editorError("CONFLICT", "Sequence ID exists"));
      project = { ...p, sequences: [...p.sequences, command.sequence] };
      ids = [command.sequence.id];
      break;
    case "sequence/remove":
      project = {
        ...p,
        sequences: p.sequences.filter((s) => s.id !== command.sequenceId),
      };
      ids = [command.sequenceId];
      break;
    case "sequence/update":
      if (!findSequence(p, command.sequenceId)) return missing("Sequence not found");
      project = {
        ...p,
        sequences: p.sequences.map((s) =>
          s.id === command.sequenceId ? { ...s, ...command.patch } : s,
        ),
      };
      ids = [command.sequenceId];
      break;
    case "track/add":
      if (!findSequence(p, command.sequenceId)) return missing("Sequence not found");
      project = {
        ...p,
        sequences: p.sequences.map((s) =>
          s.id === command.sequenceId
            ? { ...s, tracks: [...s.tracks, command.track] }
            : s,
        ),
      };
      ids = [command.track.id];
      break;
    case "track/remove":
      project = {
        ...p,
        sequences: p.sequences.map((s) =>
          s.id === command.sequenceId
            ? { ...s, tracks: s.tracks.filter((t) => t.id !== command.trackId) }
            : s,
        ),
      };
      ids = [command.trackId];
      break;
    case "track/update":
      if (!findTrack(p, command.sequenceId, command.trackId))
        return missing("Track not found");
      project = {
        ...p,
        sequences: p.sequences.map((s) =>
          s.id !== command.sequenceId
            ? s
            : {
                ...s,
                tracks: s.tracks.map((t) =>
                  t.id === command.trackId ? { ...t, ...command.patch } : t,
                ),
              },
        ),
      };
      ids = [command.trackId];
      break;
    case "item/add": {
      const track = findTrack(p, command.sequenceId, command.trackId);
      if (!track) return missing("Track not found");
      if (track.locked) return err(editorError("LOCKED", "Track is locked"));
      project = {
        ...p,
        sequences: p.sequences.map((s) =>
          s.id !== command.sequenceId
            ? s
            : {
                ...s,
                tracks: s.tracks.map((t) =>
                  t.id !== command.trackId
                    ? t
                    : { ...t, items: [...t.items, command.item] },
                ),
              },
        ),
      };
      ids = [command.item.id];
      break;
    }
    case "item/remove": {
      const track = findTrack(p, command.sequenceId, command.trackId);
      if (!track) return missing("Track not found");
      if (track.locked) return err(editorError("LOCKED", "Track is locked"));
      project = {
        ...p,
        sequences: p.sequences.map((s) =>
          s.id !== command.sequenceId
            ? s
            : {
                ...s,
                tracks: s.tracks.map((t) =>
                  t.id !== command.trackId
                    ? t
                    : { ...t, items: t.items.filter((i) => i.id !== command.itemId) },
                ),
              },
        ),
      };
      ids = [command.itemId];
      break;
    }
    case "item/update": {
      const result = mutateItem(
        p,
        command.sequenceId,
        command.trackId,
        command.itemId,
        (item) => ({ ...item, ...command.patch }),
      );
      if (!result.ok) return result;
      project = result.value;
      ids = [command.itemId];
      break;
    }
    case "item/move": {
      const source = findTrack(p, command.sequenceId, command.fromTrackId);
      const target = findTrack(p, command.sequenceId, command.toTrackId);
      const item = source?.items.find((i) => i.id === command.itemId);
      if (!source || !item || !target) return missing("Item or track not found");
      if (source.locked || target.locked)
        return err(editorError("LOCKED", "Track is locked"));
      const movedItem = { ...item, range: { ...item.range, start: command.start } };
      project = {
        ...p,
        sequences: p.sequences.map((s) =>
          s.id !== command.sequenceId
            ? s
            : {
                ...s,
                tracks: s.tracks.map((t) =>
                  command.fromTrackId === command.toTrackId &&
                  t.id === command.fromTrackId
                    ? {
                        ...t,
                        items: t.items.map((i) => (i.id === item.id ? movedItem : i)),
                      }
                    : t.id === command.fromTrackId
                      ? { ...t, items: t.items.filter((i) => i.id !== item.id) }
                      : t.id === command.toTrackId
                        ? { ...t, items: [...t.items, movedItem] }
                        : t,
                ),
              },
        ),
      };
      ids = [item.id];
      break;
    }
    case "item/trim": {
      const result = mutateItem(
        p,
        command.sequenceId,
        command.trackId,
        command.itemId,
        (item) => ({
          ...item,
          range: command.range,
          sourceRange: command.sourceRange ?? item.sourceRange,
        }),
      );
      if (!result.ok) return result;
      project = result.value;
      ids = [command.itemId];
      break;
    }
    case "item/split": {
      const track = findTrack(p, command.sequenceId, command.trackId);
      const item = track?.items.find((i) => i.id === command.itemId);
      if (!item) return missing("Item not found");
      const start = timeToSeconds(item.range.start),
        end = start + timeToSeconds(item.range.duration),
        at = timeToSeconds(command.at);
      if (at <= start || at >= end)
        return err(editorError("INVALID_ARGUMENT", "Split must be inside item"));
      const elapsed = at - start;
      const remaining = end - at;
      const timelineTimebase = item.range.duration.timebase;
      const leftDuration = {
        ticks: Math.round(elapsed * timelineTimebase),
        timebase: timelineTimebase,
      };
      const rightDuration = {
        ticks: Math.round(remaining * timelineTimebase),
        timebase: timelineTimebase,
      };
      const sourceRange =
        item.sourceRange ??
        (item.kind === "clip"
          ? {
              start: { ticks: 0, timebase: timelineTimebase },
              duration: item.range.duration,
            }
          : undefined);
      const sourceTimebase = sourceRange?.start.timebase ?? timelineTimebase;
      const sourceStart = timeToSeconds(
        sourceRange?.start ?? { ticks: 0, timebase: sourceTimebase },
      );
      const leftSourceRange = sourceRange
        ? {
            ...sourceRange,
            duration: {
              ticks: Math.round(elapsed * sourceTimebase),
              timebase: sourceTimebase,
            },
          }
        : undefined;
      const rightSourceRange = sourceRange
        ? {
            start: {
              ticks: Math.round((sourceStart + elapsed) * sourceTimebase),
              timebase: sourceTimebase,
            },
            duration: {
              ticks: Math.round(remaining * sourceTimebase),
              timebase: sourceTimebase,
            },
          }
        : undefined;
      const left = {
        ...item,
        range: { ...item.range, duration: leftDuration },
        ...(leftSourceRange ? { sourceRange: leftSourceRange } : {}),
      };
      const right = {
        ...item,
        id: command.rightItemId,
        range: { start: command.at, duration: rightDuration },
        ...(rightSourceRange ? { sourceRange: rightSourceRange } : {}),
      };
      project = {
        ...p,
        sequences: p.sequences.map((s) =>
          s.id !== command.sequenceId
            ? s
            : {
                ...s,
                tracks: s.tracks.map((t) =>
                  t.id !== command.trackId
                    ? t
                    : {
                        ...t,
                        items: t.items.flatMap((i) =>
                          i.id === item.id ? [left, right] : [i],
                        ),
                      },
                ),
              },
        ),
      };
      ids = [item.id, right.id];
      break;
    }
    case "item/slip": {
      const result = mutateItem(
        p,
        command.sequenceId,
        command.trackId,
        command.itemId,
        (item) => ({
          ...item,
          sourceRange: {
            start: command.sourceStart,
            duration: item.sourceRange?.duration ?? item.range.duration,
          },
        }),
      );
      if (!result.ok) return result;
      project = result.value;
      ids = [command.itemId];
      break;
    }
    case "item/roll": {
      const track = findTrack(p, command.sequenceId, command.trackId);
      const left = track?.items.find((i) => i.id === command.leftItemId),
        right = track?.items.find((i) => i.id === command.rightItemId);
      if (!left || !right) return missing("Roll items not found");
      const boundary = timeToSeconds(command.boundary),
        leftStart = timeToSeconds(left.range.start),
        rightEnd =
          timeToSeconds(right.range.start) + timeToSeconds(right.range.duration);
      if (boundary <= leftStart || boundary >= rightEnd)
        return err(editorError("INVALID_ARGUMENT", "Invalid roll boundary"));
      project = {
        ...p,
        sequences: p.sequences.map((s) =>
          s.id !== command.sequenceId
            ? s
            : {
                ...s,
                tracks: s.tracks.map((t) =>
                  t.id !== command.trackId
                    ? t
                    : {
                        ...t,
                        items: t.items.map((i) =>
                          i.id === left.id
                            ? {
                                ...i,
                                range: {
                                  ...i.range,
                                  duration: {
                                    ticks: Math.round(
                                      (boundary - leftStart) *
                                        i.range.duration.timebase,
                                    ),
                                    timebase: i.range.duration.timebase,
                                  },
                                },
                              }
                            : i.id === right.id
                              ? {
                                  ...i,
                                  range: {
                                    start: command.boundary,
                                    duration: {
                                      ticks: Math.round(
                                        (rightEnd - boundary) *
                                          i.range.duration.timebase,
                                      ),
                                      timebase: i.range.duration.timebase,
                                    },
                                  },
                                }
                              : i,
                        ),
                      },
                ),
              },
        ),
      };
      ids = [left.id, right.id];
      break;
    }
    case "effect/add": {
      const result = mutateItem(
        p,
        command.sequenceId,
        command.trackId,
        command.itemId,
        (item) => ({
          ...item,
          effects: [...(item.effects ?? []), command.effect],
        }),
      );
      if (!result.ok) return result;
      project = result.value;
      ids = [command.itemId, command.effect.id];
      break;
    }
    case "effect/remove": {
      const result = mutateItem(
        p,
        command.sequenceId,
        command.trackId,
        command.itemId,
        (item) => {
          const prefix = `effects:${command.effectId}:`;
          const nextKeyframes = item.keyframes
            ? Object.fromEntries(
                Object.entries(item.keyframes).filter(
                  ([path]) => !path.startsWith(prefix),
                ),
              )
            : undefined;
          return {
            ...item,
            effects: (item.effects ?? []).filter(
              (e) => e.id !== command.effectId,
            ),
            keyframes:
              nextKeyframes && Object.keys(nextKeyframes).length
                ? nextKeyframes
                : undefined,
          };
        },
      );
      if (!result.ok) return result;
      project = result.value;
      ids = [command.itemId, command.effectId];
      break;
    }
    case "marker/add":
      project = {
        ...p,
        sequences: p.sequences.map((s) =>
          s.id === command.sequenceId
            ? { ...s, markers: [...s.markers, command.marker] }
            : s,
        ),
      };
      ids = [command.marker.id];
      break;
    case "marker/update": {
      const sequence = findSequence(p, command.sequenceId);
      if (!sequence?.markers.some((marker) => marker.id === command.markerId))
        return missing("Marker not found");
      project = {
        ...p,
        sequences: p.sequences.map((s) =>
          s.id === command.sequenceId
            ? {
                ...s,
                markers: s.markers.map((marker) =>
                  marker.id === command.markerId
                    ? { ...marker, ...command.patch }
                    : marker,
                ),
              }
            : s,
        ),
      };
      ids = [command.markerId];
      break;
    }
    case "marker/remove":
      project = {
        ...p,
        sequences: p.sequences.map((s) =>
          s.id === command.sequenceId
            ? { ...s, markers: s.markers.filter((m) => m.id !== command.markerId) }
            : s,
        ),
      };
      ids = [command.markerId];
      break;
  }
  return ok(finalize(p, project, command, ids));
};
