import { describe, expect, it } from "vitest";
import {
  createEmptyProject,
  createId,
  defaultTransform,
  executeCommand,
  frameToTime,
  mediaTime,
  sequenceDurationSeconds,
  sequencesReferencing,
  timeToFrame,
  timeToSeconds,
  validateProject,
  wouldCreateSequenceCycle,
} from "./index";
import {
  createEditorStore,
  MemoryBinaryStore,
  PluginRegistry,
  selectDestinationTrack,
  selectFocusedTrack,
  validateParameters,
} from "./index";
import type {
  AssetId,
  ItemId,
  ProjectId,
  Sequence,
  SequenceId,
  StorageId,
  StorageRef,
  Track,
  TrackId,
} from "./index";

const projectId = "project_test" as ProjectId,
  sequenceId = "sequence_test" as SequenceId,
  trackId = "track_test" as TrackId,
  itemId = "item_test" as ItemId;
const track: Track = {
  id: trackId,
  name: "Video",
  kind: "video",
  order: 0,
  visible: true,
  muted: false,
  solo: false,
  locked: false,
  height: 80,
  items: [],
};
const sequence: Sequence = {
  id: sequenceId,
  name: "Main",
  frameRate: { numerator: 25, denominator: 1 },
  width: 1920,
  height: 1080,
  sampleRate: 48000,
  background: "#000000",
  transparentBackground: false,
  tracks: [track],
  markers: [],
};
const project = () => ({
  ...createEmptyProject(projectId, "Test", "2026-01-01T00:00:00.000Z"),
  sequences: [sequence],
});
const item = {
  id: itemId,
  kind: "clip" as const,
  name: "Clip",
  range: { start: mediaTime(0), duration: mediaTime(5_000_000) },
  enabled: true,
  transform: defaultTransform(),
  opacity: 1,
  blendMode: "normal",
  effects: [],
  masks: [],
};

describe("domain and time", () => {
  it("round-trips project JSON and validates it", () =>
    expect(validateProject(JSON.parse(JSON.stringify(project())))).toBe(true));
  it("creates prefixed IDs", () => expect(createId("asset")).toMatch(/^asset_/));
  it("converts exact frame boundaries", () => {
    const time = frameToTime(125, { numerator: 25, denominator: 1 });
    expect(time.ticks).toBe(5_000_000);
    expect(timeToFrame(time, { numerator: 25, denominator: 1 })).toBe(125);
  });
});

describe("commands and history", () => {
  it("updates project defaults without rewriting sequence output settings", () => {
    const frameRate = { numerator: 30_000, denominator: 1001 };
    const result = executeCommand(project(), {
      type: "project/settings",
      patch: { width: 1080, height: 1920, frameRate, sampleRate: 44_100 },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.project.settings).toMatchObject({
      width: 1080,
      height: 1920,
      frameRate,
      sampleRate: 44_100,
    });
    expect(result.value.project.sequences[0]).toMatchObject({
      width: 1920,
      height: 1080,
      frameRate: { numerator: 25, denominator: 1 },
      sampleRate: 48000,
    });
  });
  it("adds, updates, splits, and removes timeline items", () => {
    const added = executeCommand(project(), {
      type: "item/add",
      sequenceId,
      trackId,
      item,
    });
    expect(added.ok).toBe(true);
    if (!added.ok) return;
    const split = executeCommand(added.value.project, {
      type: "item/split",
      sequenceId,
      trackId,
      itemId,
      at: mediaTime(2_000_000),
      rightItemId: "item_right" as ItemId,
    });
    expect(split.ok && split.value.project.sequences[0]?.tracks[0]?.items).toHaveLength(
      2,
    );
  });
  it("advances the source start of the right-hand split clip", () => {
    const sourceItem = {
      ...item,
      sourceRange: { start: mediaTime(2_000_000), duration: mediaTime(5_000_000) },
    };
    const added = executeCommand(project(), {
      type: "item/add",
      sequenceId,
      trackId,
      item: sourceItem,
    });
    expect(added.ok).toBe(true);
    if (!added.ok) return;
    const split = executeCommand(added.value.project, {
      type: "item/split",
      sequenceId,
      trackId,
      itemId,
      at: mediaTime(2_000_000),
      rightItemId: "item_right" as ItemId,
    });
    expect(split.ok).toBe(true);
    if (!split.ok) return;
    const [left, right] = split.value.project.sequences[0]!.tracks[0]!.items;
    expect(timeToSeconds(left!.sourceRange!.start)).toBe(2);
    expect(timeToSeconds(left!.sourceRange!.duration)).toBe(2);
    expect(timeToSeconds(right!.sourceRange!.start)).toBe(4);
    expect(timeToSeconds(right!.sourceRange!.duration)).toBe(3);
  });
  it("keeps an item when moving it within the same track", () => {
    const added = executeCommand(project(), {
      type: "item/add",
      sequenceId,
      trackId,
      item,
    });
    expect(added.ok).toBe(true);
    if (!added.ok) return;
    const moved = executeCommand(added.value.project, {
      type: "item/move",
      sequenceId,
      fromTrackId: trackId,
      toTrackId: trackId,
      itemId,
      start: mediaTime(2_000_000),
    });
    expect(moved.ok).toBe(true);
    if (!moved.ok) return;
    expect(moved.value.project.sequences[0]?.tracks[0]?.items).toHaveLength(1);
    expect(
      moved.value.project.sequences[0]?.tracks[0]?.items[0]?.range.start.ticks,
    ).toBe(2_000_000);
  });
  it("undoes, redoes, invalidates redo, and coalesces", () => {
    const store = createEditorStore({}, { project: project() });
    store.dispatch({ type: "project/rename", name: "A" }, { mergeKey: "rename" });
    store.dispatch({ type: "project/rename", name: "B" }, { mergeKey: "rename" });
    expect(store.getState().project?.name).toBe("B");
    store.undo();
    expect(store.getState().project?.name).toBe("Test");
    store.redo();
    expect(store.getState().project?.name).toBe("B");
    store.undo();
    store.dispatch({ type: "project/rename", name: "C" });
    expect(store.getState().canRedo).toBe(false);
  });
  it("keeps separate gesture merge groups as separate undo steps", () => {
    const store = createEditorStore({}, { project: project() });
    store.dispatch(
      { type: "project/rename", name: "First" },
      { mergeKey: "gesture:1" },
    );
    store.dispatch(
      { type: "project/rename", name: "First final" },
      { mergeKey: "gesture:1" },
    );
    store.dispatch(
      { type: "project/rename", name: "Second" },
      { mergeKey: "gesture:2" },
    );
    store.undo();
    expect(store.getState().project?.name).toBe("First final");
    store.undo();
    expect(store.getState().project?.name).toBe("Test");
    store.redo();
    expect(store.getState().project?.name).toBe("First final");
    store.redo();
    expect(store.getState().project?.name).toBe("Second");
  });
  it("prefers the focused unlocked track as the destination", () => {
    const otherId = "track_other" as TrackId;
    const other: Track = { ...track, id: otherId, name: "Other", order: 1 };
    const store = createEditorStore(
      {},
      {
        project: { ...project(), sequences: [{ ...sequence, tracks: [track, other] }] },
        session: { activeSequenceId: sequenceId },
      },
    );
    expect(selectDestinationTrack(store.getState())?.id).toBe(trackId);
    store.updateSession({ focusedTrackId: otherId });
    expect(selectFocusedTrack(store.getState())?.id).toBe(otherId);
    expect(selectDestinationTrack(store.getState())?.id).toBe(otherId);
    store.loadProject({
      ...project(),
      sequences: [{ ...sequence, tracks: [{ ...other, locked: true }, track] }],
    });
    expect(store.getState().session.focusedTrackId).toBe(null);
    store.updateSession({ focusedTrackId: otherId });
    expect(selectDestinationTrack(store.getState())?.id).toBe(trackId);
  });
  it("commits transactions atomically", () => {
    const store = createEditorStore({}, { project: project() });
    const result = store.transaction([
      { type: "project/rename", name: "Changed" },
      { type: "item/add", sequenceId, trackId, item },
    ]);
    expect(result.ok).toBe(true);
    store.undo();
    expect(store.getState().project?.name).toBe("Test");
    expect(store.getState().project?.sequences[0]?.tracks[0]?.items).toHaveLength(0);
  });
  it("merges adjacent transactions that share a mergeKey", () => {
    const store = createEditorStore({}, { project: project() });
    store.transaction([{ type: "item/add", sequenceId, trackId, item }], {
      mergeKey: "group-move",
    });
    store.transaction(
      [
        {
          type: "item/update",
          sequenceId,
          trackId,
          itemId,
          patch: {
            transform: {
              ...item.transform,
              position: { x: 40, y: 10 },
            },
          },
        },
      ],
      { mergeKey: "group-move" },
    );
    expect(
      store.getState().project?.sequences[0]?.tracks[0]?.items[0]?.transform.position.x,
    ).toBe(40);
    store.undo();
    expect(store.getState().project?.sequences[0]?.tracks[0]?.items).toHaveLength(0);
  });
  it("prevents asset folder cycles", () => {
    const parent = {
      id: "asset_a" as AssetId,
      kind: "folder" as const,
      parentId: null,
      name: "A",
      order: 0,
    };
    const child = {
      id: "asset_b" as AssetId,
      kind: "folder" as const,
      parentId: parent.id,
      name: "B",
      order: 0,
    };
    const p = { ...project(), assets: [parent, child] };
    expect(
      executeCommand(p, {
        type: "asset/move",
        assetId: parent.id,
        parentId: child.id,
        order: 0,
      }).ok,
    ).toBe(false);
  });
  it("removes nested folder descendants", () => {
    const root = {
      id: "asset_a" as AssetId,
      kind: "folder" as const,
      parentId: null,
      name: "A",
      order: 0,
    };
    const nested = {
      id: "asset_b" as AssetId,
      kind: "folder" as const,
      parentId: root.id,
      name: "B",
      order: 0,
    };
    const leaf = {
      id: "asset_c" as AssetId,
      kind: "folder" as const,
      parentId: nested.id,
      name: "C",
      order: 0,
    };
    const p = { ...project(), assets: [root, nested, leaf] };
    const result = executeCommand(p, {
      type: "asset/remove",
      assetId: root.id,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.project.assets).toHaveLength(0);
  });
  it("rejects moves onto non-folder parents", () => {
    const media = {
      id: "asset_m" as AssetId,
      kind: "media" as const,
      parentId: null,
      name: "clip.mp4",
      order: 0,
      mediaKind: "video" as const,
      source: {
        id: "storage_a" as StorageId,
        namespace: "source" as const,
        path: "clip.mp4",
      },
      artifacts: [],
      status: "ready" as const,
    };
    const folder = {
      id: "asset_f" as AssetId,
      kind: "folder" as const,
      parentId: null,
      name: "Folder",
      order: 1,
    };
    const p = { ...project(), assets: [media, folder] };
    expect(
      executeCommand(p, {
        type: "asset/move",
        assetId: folder.id,
        parentId: media.id,
        order: 0,
      }).ok,
    ).toBe(false);
  });
});

describe("storage and plugins", () => {
  it("conforms to binary CRUD", async () => {
    const store = new MemoryBinaryStore();
    const ref: StorageRef = {
      id: "storage_a" as StorageId,
      namespace: "source",
      path: "a.bin",
    };
    expect((await store.write(ref, new Blob(["abc"]))).ok).toBe(true);
    expect(await store.exists(ref)).toBe(true);
    const read = await store.read(ref);
    expect(read.ok && (await new Response(read.value).text())).toBe("abc");
    expect((await store.delete(ref)).ok).toBe(true);
  });
  it("registers typed plugins and validates parameters", () => {
    const registry = new PluginRegistry();
    expect(
      registry.register({
        id: "blur",
        version: "1.0.0",
        kind: "effect",
        name: "Blur",
        capabilities: [],
        parameters: { radius: { type: "number", default: 0, min: 0, max: 100 } },
      }).ok,
    ).toBe(true);
    expect(
      registry.register({
        id: "blur",
        version: "1.0.0",
        kind: "effect",
        name: "Blur",
        capabilities: [],
      }).ok,
    ).toBe(false);
    expect(
      validateParameters(
        { radius: { type: "number", default: 0, min: 0 } },
        { radius: -1 },
      ).ok,
    ).toBe(false);
  });
});

describe("nested sequences", () => {
  const nestedId = "sequence_nested" as SequenceId;
  const nested: Sequence = {
    ...sequence,
    id: nestedId,
    name: "Nested",
    tracks: [{ ...track, id: "track_nested" as TrackId, items: [] }],
  };

  it("computes sequence duration from item extents", () => {
    const withItem: Sequence = {
      ...sequence,
      tracks: [
        {
          ...track,
          items: [
            {
              ...item,
              range: {
                start: mediaTime(1_000_000),
                duration: mediaTime(4_000_000),
              },
            },
          ],
        },
      ],
    };
    expect(sequenceDurationSeconds(withItem)).toBe(5);
    expect(sequenceDurationSeconds(sequence)).toBe(0);
  });

  it("detects composition cycles", () => {
    const hostWithNested: Sequence = {
      ...sequence,
      tracks: [
        {
          ...track,
          items: [
            {
              ...item,
              id: "item_comp" as ItemId,
              kind: "composition",
              sequenceId: nestedId,
            },
          ],
        },
      ],
    };
    const project = {
      ...createEmptyProject(projectId, "Test", "2026-01-01T00:00:00.000Z"),
      sequences: [hostWithNested, nested],
    };
    expect(wouldCreateSequenceCycle(project, nestedId, sequenceId)).toBe(true);
    expect(wouldCreateSequenceCycle(project, sequenceId, nestedId)).toBe(false);
    expect(wouldCreateSequenceCycle(project, sequenceId, sequenceId)).toBe(true);
    expect(sequencesReferencing(project, nestedId)).toEqual([sequenceId]);
  });

  it("opens sequence tabs, reorders them, and restores playheads", () => {
    const store = createEditorStore();
    const otherId = "seq_other" as SequenceId;
    const other: Sequence = {
      ...nested,
      id: otherId,
      name: "Other",
    };
    store.loadProject({
      ...createEmptyProject(projectId, "Test", "2026-01-01T00:00:00.000Z"),
      sequences: [sequence, nested, other],
    });
    expect(store.getState().session.sequenceOpenTabs).toEqual([]);
    store.updateSession({ playhead: mediaTime(2_000_000) });
    store.openSequence(nestedId);
    expect(store.getState().session.activeSequenceId).toBe(nestedId);
    expect(store.getState().session.sequenceOpenTabs).toEqual([nestedId]);
    expect(store.getState().session.playhead.ticks).toBe(0);
    store.openSequence(otherId);
    expect(store.getState().session.sequenceOpenTabs).toEqual([
      nestedId,
      otherId,
    ]);
    store.reorderSequenceTabs([otherId, nestedId]);
    expect(store.getState().session.sequenceOpenTabs).toEqual([
      otherId,
      nestedId,
    ]);
    store.updateSession({ playhead: mediaTime(3_000_000) });
    store.popSequence();
    expect(store.getState().session.activeSequenceId).toBe(nestedId);
    expect(store.getState().session.sequenceOpenTabs).toEqual([nestedId]);
    expect(store.getState().session.playhead.ticks).toBe(0);
    expect(store.getState().session.playheadBySequenceId[otherId]?.ticks).toBe(
      3_000_000,
    );
    store.closeSequenceTab(nestedId);
    expect(store.getState().session.activeSequenceId).toBe(sequenceId);
    expect(store.getState().session.sequenceOpenTabs).toEqual([]);
    expect(store.getState().session.playhead.ticks).toBe(2_000_000);
    store.closeSequenceTab(sequenceId);
    expect(store.getState().session.sequenceOpenTabs).toEqual([]);
  });
});
