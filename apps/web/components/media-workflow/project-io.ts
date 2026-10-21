"use client";

import React from "react";
import {
  loadRecentProjects,
  readCurrentProject,
  readMediaFile,
  readProjectPackage,
  rememberProject,
  storeMediaFile,
  writeProjectPackage,
  type AssetId,
  type EditorProject,
  type EditorStore,
  type TrackId,
} from "@workspace/editor-core";
import { analyzeAudioWaveform } from "@/lib/audio-waveform";
import type { PlayerTab, RuntimeAsset } from "./types";
import {
  disposeRuntimeAsset,
  frameSourceFor,
  inspectFile,
  thumbnailFor,
  videoPreviewFor,
} from "./runtime-assets";

export const useProjectIo = ({
  store,
  assetsRef,
  setAssets,
  importFiles,
  addAssetToTimeline,
  setPlayerTab,
  setPreviewAssetId,
  askToMatchSettings,
}: {
  store: EditorStore;
  assetsRef: React.RefObject<Map<string, RuntimeAsset>>;
  setAssets: React.Dispatch<React.SetStateAction<Map<string, RuntimeAsset>>>;
  importFiles: (input: FileList | File[], parentId?: AssetId | null) => Promise<AssetId[]>;
  addAssetToTimeline: (
    assetId: AssetId,
    placement?: { trackId?: TrackId; start?: number },
  ) => void;
  setPlayerTab: React.Dispatch<React.SetStateAction<PlayerTab>>;
  setPreviewAssetId: React.Dispatch<React.SetStateAction<AssetId | null>>;
  askToMatchSettings: (details: {
    fileName: string;
    width: number;
    height: number;
    frameRateLabel: string;
  }) => Promise<boolean>;
}) => {
  const [recentProjectSnapshots, setRecentProjectSnapshots] = React.useState<
    EditorProject[]
  >([]);

  const createProject = React.useCallback(
    async (project: EditorProject, files: File[] = []) => {
      store.loadProject(project);
      setAssets((current) => {
        current.forEach(disposeRuntimeAsset);
        return new Map();
      });
      if (files.length) {
        const ids = await importFiles(files);
        ids.forEach((id, index) => addAssetToTimeline(id, { start: index * 0.25 }));
      }
    },
    [addAssetToTimeline, importFiles, setAssets, store],
  );

  const saveProjectPackage = React.useCallback(async () => {
    const project = store.getState().project;
    if (!project) throw new Error("There is no project to save.");
    return writeProjectPackage(project, (assetId) => {
      return assetsRef.current.get(assetId)?.file ?? readMediaFile(assetId);
    });
  }, [assetsRef, store]);

  const openProjectPackage = React.useCallback(
    async (file: File) => {
      const { project, media: packagedMedia } = await readProjectPackage(file);

      assetsRef.current.forEach(disposeRuntimeAsset);
      const restored = new Map<string, RuntimeAsset>();
      for (const entry of packagedMedia) {
        await storeMediaFile(entry.assetId, entry.file);
        const frameSource = await frameSourceFor(entry.file).catch(() => undefined);
        const details = frameSource
          ? {
              duration: frameSource.duration,
              width: frameSource.width,
              height: frameSource.height,
            }
          : await inspectFile(entry.file);
        const url = URL.createObjectURL(entry.file);
        restored.set(entry.assetId, {
          file: entry.file,
          url,
          frameSource,
          videoPreview: videoPreviewFor(entry.file, url),
          thumbnail: await thumbnailFor(entry.file, frameSource),
          waveform: await analyzeAudioWaveform(entry.file),
          ...details,
        });
      }
      store.loadProject(project);
      setAssets(restored);
    },
    [assetsRef, setAssets, store],
  );

  const openRecentProject = React.useCallback(
    async (projectId: string) => {
      const project = recentProjectSnapshots.find(
        (candidate) => candidate.id === projectId,
      );
      if (!project) throw new Error("This recent project is no longer available.");

      assetsRef.current.forEach(disposeRuntimeAsset);
      const restored = new Map<string, RuntimeAsset>();
      for (const asset of project.assets) {
        if (asset.kind !== "media") continue;
        const file = await readMediaFile(asset.id).catch(() => undefined);
        if (!file) continue;
        const frameSource = await frameSourceFor(file).catch(() => undefined);
        const details = frameSource
          ? {
              duration: frameSource.duration,
              width: frameSource.width,
              height: frameSource.height,
            }
          : await inspectFile(file);
        const url = URL.createObjectURL(file);
        restored.set(asset.id, {
          file,
          url,
          frameSource,
          videoPreview: videoPreviewFor(file, url),
          thumbnail: await thumbnailFor(file, frameSource),
          waveform: await analyzeAudioWaveform(file),
          ...details,
        });
      }
      store.loadProject(project);
      setAssets(restored);
      setPlayerTab("timeline");
      setPreviewAssetId(null);
    },
    [assetsRef, recentProjectSnapshots, setAssets, setPlayerTab, setPreviewAssetId, store],
  );

  React.useEffect(() => {
    if (store.getState().project) return;
    const saved = readCurrentProject();
    if (saved) store.loadProject(saved);
  }, [store]);

  React.useEffect(() => {
    const timeout = window.setTimeout(() => {
      setRecentProjectSnapshots(loadRecentProjects());
    }, 0);
    return () => window.clearTimeout(timeout);
  }, []);

  React.useEffect(
    () =>
      store.subscribe(
        (state) => state.project,
        (project) => {
          if (project) {
            setRecentProjectSnapshots((current) => rememberProject(project, current));
          }
        },
      ),
    [askToMatchSettings, store],
  );

  return {
    recentProjectSnapshots,
    createProject,
    saveProjectPackage,
    openProjectPackage,
    openRecentProject,
  };
};
