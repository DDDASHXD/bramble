"use client";

import React from "react";
import {
  createId,
  defaultTransform,
  emptyVectorScene,
  parseSvg,
  sceneFromDrawing,
  secondsToTime,
  serializeVectorScene,
  type AssetId,
  type EditorStore,
  type ProjectCommand,
  type VectorScene,
} from "@workspace/editor-core";
import { storeMediaFile } from "@workspace/editor-core/browser";
import type { RuntimeAsset } from "./types";

const fileToDataUrl = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });

const activeSize = (store: EditorStore) => {
  const state = store.getState();
  const sequence = state.project?.sequences.find(
    (candidate) => candidate.id === state.session.activeSequenceId,
  );
  return {
    sequence,
    width: sequence?.width ?? state.project?.settings.width ?? 1920,
    height: sequence?.height ?? state.project?.settings.height ?? 1080,
    playhead: state.session.playhead,
  };
};

const linkedItemCommands = (
  store: EditorStore,
  assetId: AssetId,
  scene: VectorScene,
): ProjectCommand[] => {
  const project = store.getState().project;
  if (!project) return [];
  const commands: ProjectCommand[] = [];
  for (const sequence of project.sequences) {
    for (const track of sequence.tracks) {
      for (const item of track.items) {
        if (item.assetId !== assetId) continue;
        commands.push({
          type: "item/update",
          sequenceId: sequence.id,
          trackId: track.id,
          itemId: item.id,
          patch: { kind: "vector", vector: scene },
        });
      }
    }
  }
  return commands;
};

export const useVectorDocument = ({
  store,
  assetsRef,
  setAssets,
  setWorkspace,
  setVectorAssetId,
}: {
  store: EditorStore;
  assetsRef: React.RefObject<Map<string, RuntimeAsset>>;
  setAssets: React.Dispatch<React.SetStateAction<Map<string, RuntimeAsset>>>;
  setWorkspace: (mode: "edit" | "vector") => void;
  setVectorAssetId: (assetId: AssetId | null) => void;
}) => {
  const rewriteSvg = React.useCallback(
    async (assetId: AssetId, name: string, scene: VectorScene) => {
      const hrefs = new Map<string, string>();
      for (const node of scene.nodes) {
        if (node.type !== "image" || hrefs.has(node.assetId)) continue;
        const runtime = assetsRef.current.get(node.assetId);
        if (!runtime) continue;
        hrefs.set(node.assetId, await fileToDataUrl(runtime.file).catch(() => ""));
      }
      const markup = serializeVectorScene(scene, {
        imageHref: (id) => hrefs.get(id) || null,
      });
      const file = new File([markup], name.toLowerCase().endsWith(".svg") ? name : `${name}.svg`, {
        type: "image/svg+xml",
      });
      await storeMediaFile(assetId, file).catch(() => undefined);
      const url = URL.createObjectURL(file);
      setAssets((current) => {
        const next = new Map(current);
        const previous = next.get(assetId);
        if (previous?.url) URL.revokeObjectURL(previous.url);
        next.set(assetId, {
          duration: previous?.duration ?? 0,
          width: scene.width,
          height: scene.height,
          thumbnail: previous?.thumbnail,
          file,
          url,
        });
        return next;
      });
    },
    [assetsRef, setAssets],
  );

  const patchVectorScene = React.useCallback(
    (
      assetId: AssetId,
      scene: VectorScene,
      options?: { mergeKey?: string; label?: string },
    ) => {
      const asset = store.getState().project?.assets.find((candidate) => candidate.id === assetId);
      if (!asset) return;
      const label = options?.label ?? "Edit vector";
      if (asset.kind === "graphic") {
        store.transaction(
          [{ type: "vector/set-scene", assetId, scene }, ...linkedItemCommands(store, assetId, scene)],
          { mergeKey: options?.mergeKey, label },
        );
        return;
      }
      if (asset.kind !== "media" || asset.mediaKind !== "svg") return;
      store.dispatch({ type: "vector/set-scene", assetId, scene }, { mergeKey: options?.mergeKey, label });
      void rewriteSvg(assetId, asset.name, scene);
    },
    [rewriteSvg, store],
  );

  const openVectorEditor = React.useCallback(
    (assetId: AssetId) => {
      const asset = store.getState().project?.assets.find((candidate) => candidate.id === assetId);
      if (!asset) return;
      const { width, height } = activeSize(store);
      setWorkspace("vector");
      setVectorAssetId(assetId);
      if (asset.kind === "graphic" && asset.graphicKind === "drawing") {
        const scene = sceneFromDrawing(
          asset.drawing ?? { points: [], closed: false, color: "#111111", width: 4 },
          width,
          height,
        );
        store.transaction(
          [
            {
              type: "asset/update-graphic",
              assetId,
              patch: { graphicKind: "vector", vector: scene },
            },
            ...linkedItemCommands(store, assetId, scene),
          ],
          { label: "Open drawing" },
        );
        return;
      }
      if (asset.kind === "graphic" && asset.graphicKind === "vector") return;
      if (asset.kind === "media" && asset.mediaKind === "svg") {
        if (asset.vectorScene) return;
        const file = assetsRef.current.get(assetId)?.file;
        if (!file) {
          store.dispatch({
            type: "vector/set-scene",
            assetId,
            scene: emptyVectorScene(width, height),
          });
          return;
        }
        void file.text().then((text) => {
          store.dispatch(
            { type: "vector/set-scene", assetId, scene: parseSvg(text) },
            { label: "Open SVG" },
          );
        });
      }
    },
    [assetsRef, setVectorAssetId, setWorkspace, store],
  );

  const createVectorDocument = React.useCallback(() => {
    const state = store.getState();
    const project = state.project;
    if (!project) return;
    const { sequence, width, height, playhead } = activeSize(store);
    const assetId = createId("AssetId");
    const scene = emptyVectorScene(width, height);
    const order =
      project.assets
        .filter((asset) => asset.parentId === null)
        .reduce((max, asset) => Math.max(max, asset.order), -1) + 1;
    const commands: ProjectCommand[] = [
      {
        type: "asset/add",
        asset: {
          id: assetId,
          kind: "graphic",
          parentId: null,
          name: "Vector",
          order,
          graphicKind: "vector",
          vector: scene,
        },
      },
    ];
    const track = sequence?.tracks.find((candidate) => !candidate.locked);
    if (sequence && track) {
      commands.push({
        type: "item/add",
        sequenceId: sequence.id,
        trackId: track.id,
        item: {
          id: createId("ItemId"),
          kind: "vector",
          name: "Vector",
          assetId,
          range: { start: playhead, duration: secondsToTime(5) },
          enabled: true,
          transform: {
            ...defaultTransform(),
            position: { x: width / 2, y: height / 2 },
          },
          opacity: 1,
          blendMode: "source-over",
          effects: [],
          masks: [],
          vector: scene,
        },
      });
    }
    store.transaction(commands, { label: "New vector" });
    setWorkspace("vector");
    setVectorAssetId(assetId);
  }, [setVectorAssetId, setWorkspace, store]);

  return { openVectorEditor, createVectorDocument, patchVectorScene };
};
