"use client";

import React from "react";
import {
  createId,
  filesFromClipboardItems,
  mediaPasteFocusForAction,
  readMediaFile,
  rememberMediaPasteFocus,
  secondsToTime,
  selectOrderedTracks,
  storeMediaFile,
  timeToSeconds,
  type AssetId,
  type EditorProject,
  type EditorStore,
  type MediaAsset,
  type TrackId,
} from "@workspace/editor-core";
import {
  AnimatedImageFrameSource,
  VideoElementPreview,
  VideoFrameSource,
} from "@workspace/renderer";
import { analyzeAudioWaveform } from "@/lib/audio-waveform";
import type { RuntimeAsset, SettingsMatchPrompt } from "./types";

export const rationalFrameRate = (frameRate: number) => ({
  numerator: Math.round(frameRate * 1000),
  denominator: 1000,
});

export const frameSourceFor = async (file: File) => {
  if (file.type.startsWith("video/")) return VideoFrameSource.create(file);
  if (file.type === "image/gif") return AnimatedImageFrameSource.create(file);
  return undefined;
};

export const videoPreviewFor = (file: File, url: string) =>
  file.type.startsWith("video/") ? VideoElementPreview.create(url) : undefined;

export const disposeRuntimeAsset = (runtime: RuntimeAsset) => {
  URL.revokeObjectURL(runtime.url);
  runtime.frameSource?.dispose();
  runtime.videoPreview?.dispose();
};

const isSvgFile = (file: File) =>
  file.type === "image/svg+xml" || /\.svg$/i.test(file.name);

const isImageFile = (file: File) => file.type.startsWith("image/") || isSvgFile(file);

const loadImageFile = (file: File) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    const url = URL.createObjectURL(file);
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error(`Could not decode ${file.name}`));
    };
    image.src = url;
  });

export const thumbnailFor = async (
  file: File,
  source?: VideoFrameSource | AnimatedImageFrameSource,
) => {
  const canvas = document.createElement("canvas");
  canvas.width = 320;
  canvas.height = 180;
  const context = canvas.getContext("2d");
  if (!context) return undefined;
  try {
    if (source) {
      const thumbnailScale = Math.min(1, canvas.width / Math.max(1, source.width));
      const frame = await source.requestFrame(
        Math.min(0.05, Math.max(0, source.duration - 0.001)),
        thumbnailScale,
      );
      if (!frame) return undefined;
      const scale = Math.max(canvas.width / frame.width, canvas.height / frame.height);
      const width = frame.width * scale;
      const height = frame.height * scale;
      context.drawImage(
        frame,
        (canvas.width - width) / 2,
        (canvas.height - height) / 2,
        width,
        height,
      );
    } else if (isImageFile(file)) {
      if (isSvgFile(file)) {
        const image = await loadImageFile(file);
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
      } else {
        const bitmap = await createImageBitmap(file);
        context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        bitmap.close();
      }
    } else return undefined;
    return canvas.toDataURL("image/jpeg", 0.75);
  } catch {
    return undefined;
  }
};

export const inspectFile = (file: File) =>
  new Promise<Omit<RuntimeAsset, "file" | "url">>((resolve) => {
    if (!file.type.startsWith("audio/")) {
      const image = new Image();
      const url = URL.createObjectURL(file);
      image.onload = () => {
        resolve({
          duration: 5,
          width: image.naturalWidth,
          height: image.naturalHeight,
        });
        URL.revokeObjectURL(url);
      };
      image.onerror = () => {
        resolve({ duration: 5, width: 1920, height: 1080 });
        URL.revokeObjectURL(url);
      };
      image.src = url;
      return;
    }
    const media = document.createElement("audio");
    const url = URL.createObjectURL(file);
    media.preload = "metadata";
    media.onloadedmetadata = () => {
      resolve({
        duration: Number.isFinite(media.duration) ? media.duration : 5,
        width: 0,
        height: 0,
      });
      URL.revokeObjectURL(url);
    };
    media.onerror = () => {
      resolve({ duration: 5, width: 1920, height: 1080 });
      URL.revokeObjectURL(url);
    };
    media.src = url;
  });

export const readClipboardMediaFiles = async () => {
  if (!navigator.clipboard?.read) return [];
  try {
    return await filesFromClipboardItems(await navigator.clipboard.read());
  } catch {
    return [];
  }
};

export const pasteClipboardMediaFiles = async (
  files: File[],
  deps: {
    store: EditorStore;
    importFiles: (input: FileList | File[], parentId?: AssetId | null) => Promise<AssetId[]>;
    addAssetToTimeline: (
      assetId: AssetId,
      placement?: { trackId?: TrackId; start?: number },
    ) => void;
    addTrack: (requestedOrder?: number) => TrackId | undefined;
  },
) => {
  if (!files.length) return false;
  const { store, importFiles, addAssetToTimeline, addTrack } = deps;
  const focus = mediaPasteFocusForAction();
  const ids = await importFiles(files);
  if (!ids.length) return true;
  if (focus.pane === "browser") return true;

  // Track-row focus pastes onto that track; otherwise use the first empty
  // unlocked track, or create one when the timeline pane itself is focused.
  let trackId = focus.trackId;
  if (trackId) {
    const state = store.getState();
    const sequence = state.project?.sequences.find(
      (s) => s.id === state.session.activeSequenceId,
    );
    const track = sequence?.tracks.find(
      (candidate) => candidate.id === trackId && !candidate.locked,
    );
    if (!track) trackId = undefined;
  }
  if (!trackId) {
    const empty = selectOrderedTracks(store.getState()).find(
      (track) => !track.locked && track.items.length === 0,
    );
    trackId = empty?.id ?? addTrack();
  }
  if (!trackId) return true;
  const start = timeToSeconds(store.getState().session.playhead);
  ids.forEach((assetId, index) =>
    addAssetToTimeline(assetId, {
      trackId,
      start: start + index * 0.25,
    }),
  );
  return true;
};

export const useSettingsMatch = () => {
  const [settingsMatch, setSettingsMatch] = React.useState<SettingsMatchPrompt | null>(
    null,
  );

  const askToMatchSettings = React.useCallback(
    (details: {
      fileName: string;
      width: number;
      height: number;
      frameRateLabel: string;
    }) => new Promise<boolean>((resolve) => setSettingsMatch({ ...details, resolve })),
    [],
  );

  const resolveSettingsMatch = React.useCallback((match: boolean) => {
    setSettingsMatch((current) => {
      current?.resolve(match);
      return null;
    });
  }, []);

  return { settingsMatch, askToMatchSettings, resolveSettingsMatch };
};

export const useRuntimeAssets = ({
  store,
  projectSnapshot,
  askToMatchSettings,
}: {
  store: EditorStore;
  projectSnapshot: EditorProject | null;
  askToMatchSettings: (details: {
    fileName: string;
    width: number;
    height: number;
    frameRateLabel: string;
  }) => Promise<boolean>;
}) => {
  const [assets, setAssets] = React.useState<Map<string, RuntimeAsset>>(new Map());
  const assetsRef = React.useRef(assets);

  React.useEffect(() => {
    assetsRef.current = assets;
  }, [assets]);

  const importFiles = React.useCallback(
    async (input: FileList | File[], parentId: AssetId | null = null) => {
      const files = Array.from(input);
      const additions = new Map<string, RuntimeAsset>();
      const ids: AssetId[] = [];
      const projectAssets = store.getState().project?.assets ?? [];
      const resolvedParentId =
        parentId !== null &&
        projectAssets.some(
          (asset) => asset.id === parentId && asset.kind === "folder",
        )
          ? parentId
          : null;
      let offeredProjectMatch =
        projectAssets.some((asset) => asset.kind === "media") ?? true;
      for (const [order, file] of files.entries()) {
        const frameSource =
          file.type === "image/gif"
            ? await frameSourceFor(file).catch(() => undefined)
            : await frameSourceFor(file);
        const details = frameSource
          ? {
              duration: frameSource.duration,
              width: frameSource.width,
              height: frameSource.height,
            }
          : await inspectFile(file);
        if (!offeredProjectMatch && details.width > 0 && details.height > 0) {
          offeredProjectMatch = true;
          const sourceFrameRate = frameSource?.frameRate;
          const frameRateLabel = sourceFrameRate
            ? ` at ${sourceFrameRate.toFixed(3).replace(/\.0+$/, "")} fps`
            : "";
          const shouldMatch = await askToMatchSettings({
            fileName: file.name,
            width: details.width,
            height: details.height,
            frameRateLabel,
          });
          if (shouldMatch) {
            const patch = {
              width: details.width,
              height: details.height,
              ...(sourceFrameRate && Number.isFinite(sourceFrameRate)
                ? { frameRate: rationalFrameRate(sourceFrameRate) }
                : {}),
            };
            store.dispatch({ type: "project/settings", patch });
          }
        }
        const id = createId("AssetId");
        ids.push(id);
        await storeMediaFile(id, file).catch(() => undefined);
        const url = URL.createObjectURL(file);
        const thumbnail = await thumbnailFor(file, frameSource);
        additions.set(id, {
          file,
          url,
          frameSource,
          videoPreview: videoPreviewFor(file, url),
          thumbnail,
          waveform: await analyzeAudioWaveform(file),
          ...details,
        });
        const mediaKind: MediaAsset["mediaKind"] = file.type.startsWith("video/")
          ? "video"
          : file.type.startsWith("audio/")
            ? "audio"
            : file.type === "image/gif"
              ? "gif"
              : isSvgFile(file)
                ? "svg"
                : "image";
        const siblings =
          store
            .getState()
            .project?.assets.filter(
              (asset) => asset.parentId === resolvedParentId,
            ) ?? [];
        store.dispatch({
          type: "asset/add",
          asset: {
            id,
            kind: "media",
            parentId: resolvedParentId,
            name: file.name,
            order:
              siblings.reduce((max, asset) => Math.max(max, asset.order), -1) +
              1 +
              order,
            mediaKind,
            source: {
              id: createId("StorageId"),
              namespace: "source",
              path: file.name,
              size: file.size,
            },
            metadata: {
              duration: secondsToTime(details.duration),
              width: details.width,
              height: details.height,
              mimeType: file.type,
            },
            artifacts: [],
            status: "ready",
          },
        });
      }
      setAssets((current) => new Map([...current, ...additions]));
      return ids;
    },
    [askToMatchSettings, store],
  );

  const readClipboardMedia = React.useCallback(async () => readClipboardMediaFiles(), []);

  React.useEffect(() => {
    const project = projectSnapshot;
    if (!project || assets.size) return;
    let cancelled = false;
    void (async () => {
      const recovered = new Map<string, RuntimeAsset>();
      for (const asset of project.assets) {
        if (asset.kind !== "media") continue;
        const file = await readMediaFile(asset.id).catch(() => undefined);
        if (!file || cancelled) continue;
        const frameSource = await frameSourceFor(file).catch(() => undefined);
        const details = frameSource
          ? {
              duration: frameSource.duration,
              width: frameSource.width,
              height: frameSource.height,
            }
          : await inspectFile(file);
        const url = URL.createObjectURL(file);
        recovered.set(asset.id, {
          file,
          url,
          frameSource,
          videoPreview: videoPreviewFor(file, url),
          thumbnail: await thumbnailFor(file, frameSource),
          waveform: await analyzeAudioWaveform(file),
          ...details,
        });
      }
      if (!cancelled && recovered.size) setAssets(recovered);
    })();
    return () => {
      cancelled = true;
    };
  }, [assets.size, projectSnapshot]);

  React.useEffect(
    () => () => assetsRef.current.forEach(disposeRuntimeAsset),
    [],
  );

  React.useEffect(() => {
    const onFocusIn = (event: FocusEvent) => {
      if (event.target instanceof Element) rememberMediaPasteFocus(event.target);
    };
    window.addEventListener("focusin", onFocusIn);
    return () => window.removeEventListener("focusin", onFocusIn);
  }, []);

  return { assets, setAssets, assetsRef, importFiles, readClipboardMedia };
};
