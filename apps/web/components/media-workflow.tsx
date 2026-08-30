"use client";

import React from "react";
import {
  createId,
  defaultTransform,
  secondsToTime,
  timeToSeconds,
  validateProject,
  type AssetId,
  type MediaAsset,
  type EditorProject,
  type TrackId,
  type TimelineItem,
  type ProjectCommand,
} from "@workspace/editor-core";
import { useEditorSelector, useEditorStore } from "@workspace/editor-core/react";
import { FfmpegClient, fetchBytes, toBlobUrl } from "@/lib/ffmpeg-client";
import { VideoFrameSource } from "@/lib/video-frame-source";
import { AnimatedImageFrameSource } from "@/lib/animated-image-frame-source";
import { analyzeAudioWaveform, type AudioWaveform } from "@/lib/audio-waveform";
import { strFromU8, strToU8, unzip, zip } from "fflate";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@workspace/ui/components/alert-dialog";

export type RuntimeAsset = {
  file: File;
  url: string;
  duration: number;
  width: number;
  height: number;
  frameSource?: VideoFrameSource | AnimatedImageFrameSource;
  thumbnail?: string;
  waveform?: AudioWaveform;
};
type ExportAudioClip = {
  file: File;
  timelineStart: number;
  timelineDuration: number;
  sourceStart: number;
  playbackRate: number;
  volume: number;
  fadeIn: number;
  fadeOut: number;
};
type Workflow = {
  assets: Map<string, RuntimeAsset>;
  previewAssetId: AssetId | null;
  playerTab: "timeline" | "preview";
  setPlayerTab(tab: "timeline" | "preview"): void;
  previewAsset(assetId: AssetId): void;
  renameAsset(assetId: AssetId, name: string): void;
  removeAsset(assetId: AssetId): void;
  registerCanvas(canvas: HTMLCanvasElement | null): void;
  registerFrameRenderer(renderer: ((time: number) => Promise<void>) | null): void;
  importFiles(files: FileList | File[]): Promise<AssetId[]>;
  addAssetToTimeline(
    assetId: AssetId,
    placement?: { trackId?: TrackId; start?: number },
  ): void;
  createProject(project: EditorProject, files?: File[]): Promise<void>;
  saveProjectPackage(): Promise<Blob>;
  openProjectPackage(file: File): Promise<void>;
  recentProjects: Array<Pick<EditorProject, "id" | "name" | "updatedAt">>;
  openRecentProject(projectId: string): Promise<void>;
  addText(): void;
  addShape(
    preset: "circle" | "square" | "rectangle" | "triangle" | "polygon" | "arrow",
  ): void;
  addTrack(order?: number): TrackId | undefined;
  removeSelected(): void;
  splitSelected(): void;
  separateAudio(itemId?: string): Promise<void>;
  mergeAudioAndVideo(): Promise<void>;
  exportProject(options?: {
    format?: "mp4" | "gif";
    width?: number;
    height?: number;
    fps?: number;
    quality?: number;
    fileName?: string;
    gifColors?: number;
    gifDither?: "none" | "bayer" | "sierra2_4a";
  }): Promise<void>;
  exportFrame(): Promise<void>;
  cancelExport(): void;
  exporting: boolean;
  exportProgress: number;
  exportStatus: string;
};

const rationalFrameRate = (frameRate: number) => ({
  numerator: Math.round(frameRate * 1000),
  denominator: 1000,
});

const Context = React.createContext<Workflow | null>(null);
const PROJECT_KEY = "bramble:recent-project:v1";
const RECENT_PROJECTS_KEY = "bramble:recent-projects:v1";
const RECENT_PROJECT_LIMIT = 10;
const MEDIA_DB = "bramble-media-v1";
const openMediaDb = () =>
  new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(MEDIA_DB, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains("files"))
        request.result.createObjectStore("files");
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
const storeMediaFile = async (id: string, file: File) => {
  const db = await openMediaDb();
  await new Promise<void>((resolve, reject) => {
    const request = db
      .transaction("files", "readwrite")
      .objectStore("files")
      .put(file, id);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
  db.close();
};
const readMediaFile = async (id: string) => {
  const db = await openMediaDb();
  const file = await new Promise<File | undefined>((resolve, reject) => {
    const request = db.transaction("files", "readonly").objectStore("files").get(id);
    request.onsuccess = () => resolve(request.result as File | undefined);
    request.onerror = () => reject(request.error);
  });
  db.close();
  return file;
};

type BrambleManifest = {
  format: "bramble";
  version: 1;
  project: EditorProject;
  media: Array<{
    assetId: AssetId;
    path: string;
    name: string;
    type: string;
    lastModified: number;
  }>;
};

const zipFiles = (files: Record<string, Uint8Array>) =>
  new Promise<Uint8Array>((resolve, reject) => {
    zip(files, { level: 0 }, (error, data) => (error ? reject(error) : resolve(data)));
  });

const unzipFiles = (data: Uint8Array) =>
  new Promise<Record<string, Uint8Array>>((resolve, reject) => {
    unzip(data, (error, files) => (error ? reject(error) : resolve(files)));
  });

const safeArchiveName = (name: string) =>
  name.replace(/[\\/\0]/g, "-").replace(/^\.+$/, "file") || "file";

const ffmpegRuntimeBase = "https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.10/dist/umd";

const atempoFilters = (playbackRate: number) => {
  const filters: string[] = [];
  let remaining = Math.max(0.05, Math.min(16, playbackRate));
  while (remaining < 0.5) {
    filters.push("atempo=0.5");
    remaining /= 0.5;
  }
  while (remaining > 2) {
    filters.push("atempo=2");
    remaining /= 2;
  }
  filters.push(`atempo=${remaining}`);
  return filters;
};

const frameSourceFor = async (file: File) => {
  if (file.type.startsWith("video/")) return VideoFrameSource.create(file);
  if (file.type === "image/gif") return AnimatedImageFrameSource.create(file);
  return undefined;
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

const thumbnailFor = async (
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
const inspectFile = (file: File) =>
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

export const MediaWorkflowProvider = ({ children }: { children: React.ReactNode }) => {
  const store = useEditorStore();
  const projectSnapshot = useEditorSelector((state) => state.project);
  const [assets, setAssets] = React.useState<Map<string, RuntimeAsset>>(new Map());
  const [previewAssetId, setPreviewAssetId] = React.useState<AssetId | null>(null);
  const [playerTab, setPlayerTab] = React.useState<"timeline" | "preview">("timeline");
  const [recentProjectSnapshots, setRecentProjectSnapshots] = React.useState<
    EditorProject[]
  >([]);
  const assetsRef = React.useRef(assets);
  const [exporting, setExporting] = React.useState(false);
  const [exportProgress, setExportProgress] = React.useState(0);
  const [exportStatus, setExportStatus] = React.useState("");
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const frameRendererRef = React.useRef<((time: number) => Promise<void>) | null>(null);
  const exportAbortRef = React.useRef<AbortController | null>(null);
  const ffmpegRef = React.useRef<FfmpegClient | null>(null);
  const [settingsMatch, setSettingsMatch] = React.useState<{
    fileName: string;
    width: number;
    height: number;
    frameRateLabel: string;
    resolve: (match: boolean) => void;
  } | null>(null);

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

  React.useEffect(() => {
    assetsRef.current = assets;
  }, [assets]);

  const previewAsset = React.useCallback((assetId: AssetId) => {
    setPreviewAssetId(assetId);
    setPlayerTab("preview");
  }, []);

  const renameAsset = React.useCallback(
    (assetId: AssetId, name: string) => {
      const nextName = name.trim();
      if (nextName) store.dispatch({ type: "asset/rename", assetId, name: nextName });
    },
    [store],
  );

  const removeAsset = React.useCallback(
    (assetId: AssetId) => {
      const project = store.getState().project;
      if (!project) return;
      const commands: ProjectCommand[] = project.sequences.flatMap((sequence) =>
        sequence.tracks.flatMap((track) =>
          track.items
            .filter((item) => item.assetId === assetId)
            .map((item) => ({
              type: "item/remove" as const,
              sequenceId: sequence.id,
              trackId: track.id,
              itemId: item.id,
            })),
        ),
      );
      commands.push({ type: "asset/remove", assetId });
      const result = store.transaction(commands, { label: "Delete media" });
      if (!result.ok) return window.alert(result.error.message);
      if (previewAssetId === assetId) {
        setPreviewAssetId(null);
        setPlayerTab("timeline");
      }
    },
    [previewAssetId, store],
  );

  const cancelExport = React.useCallback(() => {
    const controller = exportAbortRef.current;
    if (!controller) {
      if (!ffmpegRef.current) return;
      setExportStatus("Cancelling media operation…");
      ffmpegRef.current.terminate();
      ffmpegRef.current = null;
      setExporting(false);
      return;
    }
    if (controller.signal.aborted) return;
    setExportStatus("Cancelling export…");
    controller.abort();
    ffmpegRef.current?.terminate();
    ffmpegRef.current = null;
  }, []);

  React.useEffect(() => {
    if (store.getState().project) return;
    try {
      const saved = window.localStorage.getItem(PROJECT_KEY);
      if (saved) store.loadProject(JSON.parse(saved) as EditorProject);
    } catch {
      window.localStorage.removeItem(PROJECT_KEY);
    }
  }, [store]);

  React.useEffect(() => {
    const timeout = window.setTimeout(() => {
      try {
        const savedCurrent = window.localStorage.getItem(PROJECT_KEY);
        const savedRecent = window.localStorage.getItem(RECENT_PROJECTS_KEY);
        const parsedRecent = savedRecent
          ? (JSON.parse(savedRecent) as EditorProject[])
          : [];
        const current = savedCurrent
          ? (JSON.parse(savedCurrent) as EditorProject)
          : undefined;
        const projects = [
          ...(current ? [current] : []),
          ...parsedRecent.filter((project) => project.id !== current?.id),
        ]
          .filter(validateProject)
          .slice(0, RECENT_PROJECT_LIMIT);
        setRecentProjectSnapshots(projects);
        window.localStorage.setItem(RECENT_PROJECTS_KEY, JSON.stringify(projects));
      } catch {
        window.localStorage.removeItem(RECENT_PROJECTS_KEY);
        setRecentProjectSnapshots([]);
      }
    }, 0);
    return () => window.clearTimeout(timeout);
  }, []);

  React.useEffect(
    () =>
      store.subscribe(
        (state) => state.project,
        (project) => {
          if (project) {
            window.localStorage.setItem(PROJECT_KEY, JSON.stringify(project));
            setRecentProjectSnapshots((current) => {
              const next = [
                project,
                ...current.filter((candidate) => candidate.id !== project.id),
              ].slice(0, RECENT_PROJECT_LIMIT);
              window.localStorage.setItem(RECENT_PROJECTS_KEY, JSON.stringify(next));
              return next;
            });
          }
        },
      ),
    [askToMatchSettings, store],
  );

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
        recovered.set(asset.id, {
          file,
          url: URL.createObjectURL(file),
          frameSource,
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
    () => () =>
      assetsRef.current.forEach(({ url, frameSource }) => {
        URL.revokeObjectURL(url);
        frameSource?.dispose();
      }),
    [],
  );

  const importFiles = React.useCallback(
    async (input: FileList | File[]) => {
      const files = Array.from(input);
      const additions = new Map<string, RuntimeAsset>();
      const ids: AssetId[] = [];
      let offeredProjectMatch =
        store.getState().project?.assets.some((asset) => asset.kind === "media") ??
        true;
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
        store.dispatch({
          type: "asset/add",
          asset: {
            id,
            kind: "media",
            parentId: null,
            name: file.name,
            order: store.getState().project?.assets.length ?? order,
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

  const addAssetToTimeline = React.useCallback(
    (assetId: AssetId, placement?: { trackId?: TrackId; start?: number }) => {
      const state = store.getState();
      const sequence = state.project?.sequences.find(
        (s) => s.id === state.session.activeSequenceId,
      );
      const asset = state.project?.assets.find(
        (a) => a.id === assetId && a.kind === "media",
      ) as MediaAsset | undefined;
      if (!sequence || !asset) return;
      const target = placement?.trackId
        ? sequence.tracks.find(
            (track) => track.id === placement.trackId && !track.locked,
          )
        : [...sequence.tracks].sort((a, b) => a.order - b.order)[0];
      if (!target) return;
      const duration = asset.metadata?.duration ?? secondsToTime(5);
      const end =
        placement?.start ??
        Math.max(
          0,
          ...target.items.map(
            (i) => timeToSeconds(i.range.start) + timeToSeconds(i.range.duration),
          ),
        );
      const item: TimelineItem = {
        id: createId("ItemId"),
        kind: "clip",
        name: asset.name,
        assetId,
        range: { start: secondsToTime(end), duration },
        sourceRange: { start: secondsToTime(0), duration },
        enabled: true,
        transform: {
          ...defaultTransform(),
          position: { x: sequence.width / 2, y: sequence.height / 2 },
        },
        opacity: 1,
        blendMode: "source-over",
        effects: [],
        masks: [],
        audio: { volume: 1, muted: false, pan: 0 },
        playbackRate: 1,
      };
      store.dispatch({
        type: "item/add",
        sequenceId: sequence.id,
        trackId: target.id,
        item,
      });
      store.updateSession({ selectedItemIds: [item.id], focusedItemId: item.id });
    },
    [store],
  );

  const createProject = React.useCallback(
    async (project: EditorProject, files: File[] = []) => {
      store.loadProject(project);
      setAssets((current) => {
        current.forEach(({ url, frameSource }) => {
          URL.revokeObjectURL(url);
          frameSource?.dispose();
        });
        return new Map();
      });
      if (files.length) {
        const ids = await importFiles(files);
        ids.forEach((id, index) => addAssetToTimeline(id, { start: index * 0.25 }));
      }
    },
    [addAssetToTimeline, importFiles, store],
  );

  const saveProjectPackage = React.useCallback(async () => {
    const project = store.getState().project;
    if (!project) throw new Error("There is no project to save.");
    const entries: Record<string, Uint8Array> = {};
    const media: BrambleManifest["media"] = [];
    for (const asset of project.assets) {
      if (asset.kind !== "media") continue;
      const file =
        assetsRef.current.get(asset.id)?.file ?? (await readMediaFile(asset.id));
      if (!file)
        throw new Error(
          `The media file “${asset.name}” is missing and the project cannot be packaged.`,
        );
      const path = `media/${asset.id}/${safeArchiveName(file.name || asset.name)}`;
      entries[path] = new Uint8Array(await file.arrayBuffer());
      media.push({
        assetId: asset.id,
        path,
        name: file.name || asset.name,
        type: file.type || asset.metadata?.mimeType || "application/octet-stream",
        lastModified: file.lastModified,
      });
    }
    const manifest: BrambleManifest = { format: "bramble", version: 1, project, media };
    entries["project.json"] = strToU8(JSON.stringify(manifest, null, 2));
    const archive = await zipFiles(entries);
    return new Blob([archive as BlobPart], { type: "application/zip" });
  }, [store]);

  const openProjectPackage = React.useCallback(
    async (file: File) => {
      const bytes = new Uint8Array(await file.arrayBuffer());
      let project: EditorProject;
      let packagedMedia: Array<{ assetId: AssetId; file: File }> = [];
      const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b;
      if (isZip) {
        const entries = await unzipFiles(bytes);
        const manifestBytes = entries["project.json"];
        if (!manifestBytes)
          throw new Error("This Bramble archive does not contain project.json.");
        const manifest = JSON.parse(
          strFromU8(manifestBytes),
        ) as Partial<BrambleManifest>;
        if (
          manifest.format !== "bramble" ||
          manifest.version !== 1 ||
          !validateProject(manifest.project)
        ) {
          throw new Error("This is not a valid Bramble project archive.");
        }
        project = manifest.project;
        const projectAssetIds = new Set(
          project.assets
            .filter((asset) => asset.kind === "media")
            .map((asset) => asset.id),
        );
        packagedMedia = (manifest.media ?? []).map((entry) => {
          if (!projectAssetIds.has(entry.assetId) || !entry.path.startsWith("media/")) {
            throw new Error("The Bramble archive contains an invalid media entry.");
          }
          const data = entries[entry.path];
          if (!data)
            throw new Error(`The packaged media file “${entry.name}” is missing.`);
          return {
            assetId: entry.assetId,
            file: new File([data as BlobPart], entry.name, {
              type: entry.type,
              lastModified: entry.lastModified,
            }),
          };
        });
        if (packagedMedia.length !== projectAssetIds.size) {
          throw new Error("The Bramble archive is missing one or more media files.");
        }
      } else {
        const value: unknown = JSON.parse(strFromU8(bytes));
        if (!validateProject(value))
          throw new Error("This is not a valid Bramble project.");
        project = value;
      }

      assetsRef.current.forEach(({ url, frameSource }) => {
        URL.revokeObjectURL(url);
        frameSource?.dispose();
      });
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
        restored.set(entry.assetId, {
          file: entry.file,
          url: URL.createObjectURL(entry.file),
          frameSource,
          thumbnail: await thumbnailFor(entry.file, frameSource),
          waveform: await analyzeAudioWaveform(entry.file),
          ...details,
        });
      }
      store.loadProject(project);
      setAssets(restored);
    },
    [store],
  );

  const openRecentProject = React.useCallback(
    async (projectId: string) => {
      const project = recentProjectSnapshots.find(
        (candidate) => candidate.id === projectId,
      );
      if (!project) throw new Error("This recent project is no longer available.");

      assetsRef.current.forEach(({ url, frameSource }) => {
        URL.revokeObjectURL(url);
        frameSource?.dispose();
      });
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
        restored.set(asset.id, {
          file,
          url: URL.createObjectURL(file),
          frameSource,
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
    [recentProjectSnapshots, store],
  );

  const addText = React.useCallback(() => {
    const state = store.getState();
    const sequence = state.project?.sequences.find(
      (s) => s.id === state.session.activeSequenceId,
    );
    const track = sequence?.tracks.find((t) => t.kind !== "audio");
    if (!sequence || !track) return;
    const item: TimelineItem = {
      id: createId("ItemId"),
      kind: "text",
      name: "Title",
      range: { start: state.session.playhead, duration: secondsToTime(5) },
      enabled: true,
      transform: {
        ...defaultTransform(),
        position: { x: sequence.width / 2, y: sequence.height / 2 },
      },
      opacity: 1,
      blendMode: "source-over",
      effects: [],
      masks: [],
      text: {
        content: "Your title",
        style: {
          fontFamily: "Arial",
          fontSize: 96,
          fontWeight: 700,
          color: "#ffffff",
          align: "center",
        },
      },
    };
    store.dispatch({
      type: "item/add",
      sequenceId: sequence.id,
      trackId: track.id,
      item,
    });
    store.updateSession({ selectedItemIds: [item.id], focusedItemId: item.id });
  }, [store]);

  const addShape = React.useCallback(
    (preset: "circle" | "square" | "rectangle" | "triangle" | "polygon" | "arrow") => {
      const state = store.getState();
      const sequence = state.project?.sequences.find(
        (candidate) => candidate.id === state.session.activeSequenceId,
      );
      const track = sequence?.tracks.find((candidate) => candidate.kind !== "audio");
      if (!sequence || !track) return;
      const dimensions =
        preset === "rectangle" || preset === "arrow"
          ? { width: 480, height: 280 }
          : { width: 340, height: 340 };
      const names = {
        circle: "Circle",
        square: "Square",
        rectangle: "Rectangle",
        triangle: "Triangle",
        polygon: "Polygon",
        arrow: "Arrow",
      };
      const item: TimelineItem = {
        id: createId("ItemId"),
        kind: "shape",
        name: names[preset],
        range: { start: state.session.playhead, duration: secondsToTime(5) },
        enabled: true,
        transform: {
          ...defaultTransform(),
          position: { x: sequence.width / 2, y: sequence.height / 2 },
        },
        opacity: 1,
        blendMode: "source-over",
        effects: [],
        masks: [],
        shape: {
          kind:
            preset === "circle"
              ? "ellipse"
              : preset === "arrow"
                ? "line"
                : preset === "triangle" || preset === "polygon"
                  ? "polygon"
                  : "rectangle",
          data: {
            ...dimensions,
            fill: "#ffffff",
            stroke: preset === "arrow" ? "#ffffff" : "#000000",
            strokeWidth: preset === "arrow" ? 8 : 0,
            ...(preset === "arrow" ? { arrowEnd: true } : {}),
            ...(preset === "triangle"
              ? { sides: 3 }
              : preset === "polygon"
                ? { sides: 5 }
                : {}),
          },
        },
      };
      store.dispatch({
        type: "item/add",
        sequenceId: sequence.id,
        trackId: track.id,
        item,
      });
      store.updateSession({
        selectedItemIds: [item.id],
        focusedItemId: item.id,
        activeTool: "select",
      });
    },
    [store],
  );

  const addTrack = React.useCallback(
    (requestedOrder?: number) => {
      const state = store.getState();
      const sequence = state.project?.sequences.find(
        (s) => s.id === state.session.activeSequenceId,
      );
      if (!sequence) return undefined;
      const ordered = [...sequence.tracks].sort((a, b) => a.order - b.order);
      const order = Math.max(
        0,
        Math.min(requestedOrder ?? ordered.length, ordered.length),
      );
      const id = createId("TrackId");
      const commands: ProjectCommand[] = [
        ...ordered.map((track, index) => ({
          type: "track/update" as const,
          sequenceId: sequence.id,
          trackId: track.id,
          patch: { order: index >= order ? index + 1 : index },
        })),
        {
          type: "track/add",
          sequenceId: sequence.id,
          track: {
            id,
            name: `Track ${ordered.length + 1}`,
            kind: "mixed" as const,
            order,
            visible: true,
            muted: false,
            solo: false,
            locked: false,
            height: 72,
            items: [],
          },
        },
      ];
      store.transaction(commands, { label: "Add track" });
      return id;
    },
    [store],
  );
  const removeSelected = React.useCallback(() => {
    const state = store.getState();
    const sequence = state.project?.sequences.find(
      (s) => s.id === state.session.activeSequenceId,
    );
    if (!sequence) return;
    const commands = sequence.tracks.flatMap((t) =>
      t.items
        .filter((i) => state.session.selectedItemIds.includes(i.id))
        .map((i) => ({
          type: "item/remove" as const,
          sequenceId: sequence.id,
          trackId: t.id,
          itemId: i.id,
        })),
    );
    store.transaction(commands, { label: "Delete clips" });
    store.updateSession({ selectedItemIds: [], focusedItemId: null });
  }, [store]);
  const splitSelected = React.useCallback(() => {
    const state = store.getState();
    const sequence = state.project?.sequences.find(
      (s) => s.id === state.session.activeSequenceId,
    );
    if (!sequence) return;
    const commands = sequence.tracks.flatMap((t) =>
      t.items
        .filter((i) => state.session.selectedItemIds.includes(i.id))
        .map((i) => ({
          type: "item/split" as const,
          sequenceId: sequence.id,
          trackId: t.id,
          itemId: i.id,
          at: state.session.playhead,
          rightItemId: createId("ItemId"),
        })),
    );
    if (commands.length) store.transaction(commands, { label: "Split clips" });
  }, [store]);

  const createDerivedMedia = React.useCallback(
    async (file: File, mediaKind: "audio" | "video") => {
      const id = createId("AssetId");
      const details = await inspectFile(file);
      const runtime: RuntimeAsset = {
        file,
        url: URL.createObjectURL(file),
        waveform: await analyzeAudioWaveform(file),
        ...details,
      };
      if (mediaKind === "video") {
        runtime.frameSource = await frameSourceFor(file).catch(() => undefined);
        if (runtime.frameSource) {
          runtime.duration = runtime.frameSource.duration;
          runtime.width = runtime.frameSource.width;
          runtime.height = runtime.frameSource.height;
        }
        runtime.thumbnail = await thumbnailFor(file, runtime.frameSource);
      }
      await storeMediaFile(id, file).catch(() => undefined);
      setAssets((current) => new Map(current).set(id, runtime));
      return {
        id,
        kind: "media" as const,
        parentId: null,
        name: file.name,
        order: store.getState().project?.assets.length ?? 0,
        mediaKind,
        source: {
          id: createId("StorageId"),
          namespace: "derived" as const,
          path: file.name,
          size: file.size,
        },
        metadata: {
          duration: secondsToTime(runtime.duration),
          width: runtime.width,
          height: runtime.height,
          mimeType: file.type,
        },
        artifacts: [],
        status: "ready" as const,
      } satisfies MediaAsset;
    },
    [store],
  );

  const runMediaOperation = React.useCallback(
    async (status: string, inputFiles: File[], args: string[], output: string) => {
      if (ffmpegRef.current) throw new Error("Another media operation is in progress.");
      setExporting(true);
      setExportProgress(0);
      setExportStatus(status);
      const ffmpeg = new FfmpegClient();
      ffmpegRef.current = ffmpeg;
      let coreURL = "";
      let wasmURL = "";
      try {
        ffmpeg.onProgress((progress) => setExportProgress(Math.max(0, progress)));
        coreURL = await toBlobUrl(
          `${ffmpegRuntimeBase}/ffmpeg-core.js`,
          "text/javascript",
        );
        wasmURL = await toBlobUrl(
          `${ffmpegRuntimeBase}/ffmpeg-core.wasm`,
          "application/wasm",
        );
        await ffmpeg.load({ coreURL, wasmURL });
        for (const [index, file] of inputFiles.entries())
          await ffmpeg.writeFile(`input-${index}`, await fetchBytes(file));
        const exitCode = await ffmpeg.exec(args);
        if (exitCode !== 0)
          throw new Error("FFmpeg could not complete the media operation.");
        return await ffmpeg.readFile(output);
      } finally {
        if (coreURL) URL.revokeObjectURL(coreURL);
        if (wasmURL) URL.revokeObjectURL(wasmURL);
        if (ffmpegRef.current === ffmpeg) {
          ffmpeg.terminate();
          ffmpegRef.current = null;
        }
        setExporting(false);
      }
    },
    [],
  );

  const separateAudio = React.useCallback(
    async (itemId?: string) => {
      const state = store.getState();
      const sequence = state.project?.sequences.find(
        (candidate) => candidate.id === state.session.activeSequenceId,
      );
      const selectedId = itemId ?? state.session.focusedItemId;
      const sourceTrack = sequence?.tracks.find((track) =>
        track.items.some((item) => item.id === selectedId),
      );
      const item = sourceTrack?.items.find((candidate) => candidate.id === selectedId);
      const asset = item?.assetId
        ? state.project?.assets.find((candidate) => candidate.id === item.assetId)
        : undefined;
      const runtime = item?.assetId ? assetsRef.current.get(item.assetId) : undefined;
      if (
        !sequence ||
        !sourceTrack ||
        !item ||
        item.kind !== "clip" ||
        asset?.kind !== "media" ||
        asset.mediaKind !== "video" ||
        !runtime?.waveform
      )
        throw new Error("Select a video clip that contains audio.");

      const outputName = `${asset.name.replace(/\.[^.]+$/, "") || "audio"}-audio.m4a`;
      const data = await runMediaOperation(
        "Separating audio…",
        [runtime.file],
        [
          "-i",
          "input-0",
          "-map",
          "0:a:0",
          "-vn",
          "-c:a",
          "aac",
          "-b:a",
          "192k",
          outputName,
        ],
        outputName,
      );
      const derived = await createDerivedMedia(
        new File([new Uint8Array(data)], outputName, { type: "audio/mp4" }),
        "audio",
      );
      const ordered = [...sequence.tracks].sort((a, b) => a.order - b.order);
      const sourceIndex = ordered.findIndex((track) => track.id === sourceTrack.id);
      const audioTrackId = createId("TrackId");
      const audioItemId = createId("ItemId");
      const commands: ProjectCommand[] = [
        { type: "asset/add", asset: derived },
        ...ordered.slice(sourceIndex + 1).map((track) => ({
          type: "track/update" as const,
          sequenceId: sequence.id,
          trackId: track.id,
          patch: { order: track.order + 1 },
        })),
        {
          type: "track/add",
          sequenceId: sequence.id,
          track: {
            id: audioTrackId,
            name: `${item.name} Audio`,
            kind: "audio",
            order: sourceTrack.order + 1,
            visible: true,
            muted: false,
            solo: false,
            locked: false,
            height: sourceTrack.height,
            items: [],
          },
        },
        {
          type: "item/add",
          sequenceId: sequence.id,
          trackId: audioTrackId,
          item: {
            ...structuredClone(item),
            id: audioItemId,
            name: `${item.name} Audio`,
            assetId: derived.id,
            transform: defaultTransform(),
            audio: {
              ...(item.audio ?? { volume: 1, muted: false, pan: 0 }),
              muted: false,
            },
          },
        },
        {
          type: "item/update",
          sequenceId: sequence.id,
          trackId: sourceTrack.id,
          itemId: item.id,
          patch: {
            audio: {
              ...(item.audio ?? { volume: 1, muted: false, pan: 0 }),
              muted: true,
            },
          },
        },
      ];
      const result = store.transaction(commands, { label: "Separate audio" });
      if (!result.ok) throw new Error(result.error.message);
      store.updateSession({
        selectedItemIds: [audioItemId],
        focusedItemId: audioItemId,
      });
    },
    [createDerivedMedia, runMediaOperation, store],
  );

  const mergeAudioAndVideo = React.useCallback(async () => {
    const state = store.getState();
    const sequence = state.project?.sequences.find(
      (candidate) => candidate.id === state.session.activeSequenceId,
    );
    const selected = sequence?.tracks.flatMap((track) =>
      track.items
        .filter((item) => state.session.selectedItemIds.includes(item.id))
        .map((item) => ({ item, track })),
    );
    if (!sequence || selected?.length !== 2)
      throw new Error("Select exactly one video clip and one audio clip.");
    const withAssets = selected.map((entry) => ({
      ...entry,
      asset: entry.item.assetId
        ? state.project?.assets.find((asset) => asset.id === entry.item.assetId)
        : undefined,
      runtime: entry.item.assetId
        ? assetsRef.current.get(entry.item.assetId)
        : undefined,
    }));
    const video = withAssets.find(
      (entry) => entry.asset?.kind === "media" && entry.asset.mediaKind === "video",
    );
    const audio = withAssets.find(
      (entry) => entry.asset?.kind === "media" && entry.asset.mediaKind === "audio",
    );
    if (!video?.runtime || !audio?.runtime)
      throw new Error("Select exactly one video clip and one audio clip.");
    const videoStart = timeToSeconds(video.item.range.start);
    const videoDuration = timeToSeconds(video.item.range.duration);
    const audioStart = timeToSeconds(audio.item.range.start);
    const audioDuration = timeToSeconds(audio.item.range.duration);
    const overlapStart = Math.max(videoStart, audioStart);
    const overlapEnd = Math.min(videoStart + videoDuration, audioStart + audioDuration);
    if (overlapEnd <= overlapStart)
      throw new Error("The selected clips do not overlap.");
    const videoRate = video.item.playbackRate ?? 1;
    const audioRate = audio.item.playbackRate ?? 1;
    const videoSource = timeToSeconds(
      video.item.sourceRange?.start ?? secondsToTime(0),
    );
    const audioSource =
      timeToSeconds(audio.item.sourceRange?.start ?? secondsToTime(0)) +
      (overlapStart - audioStart) * audioRate;
    const delay = Math.round((overlapStart - videoStart) * 1000);
    const outputName = `${video.item.name.replace(/\.[^.]+$/, "") || "merged"}-merged.mp4`;
    const filter =
      `[0:v]trim=start=${videoSource}:duration=${videoDuration * videoRate},setpts=(PTS-STARTPTS)/${videoRate}[v];` +
      `[1:a]atrim=start=${audioSource}:duration=${(overlapEnd - overlapStart) * audioRate},asetpts=PTS-STARTPTS,${atempoFilters(audioRate).join(",")},volume=${audio.item.audio?.volume ?? 1},adelay=delays=${delay}:all=1[a]`;
    const data = await runMediaOperation(
      "Merging audio and video…",
      [video.runtime.file, audio.runtime.file],
      [
        "-i",
        "input-0",
        "-i",
        "input-1",
        "-filter_complex",
        filter,
        "-map",
        "[v]",
        "-map",
        "[a]",
        "-t",
        String(videoDuration),
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-crf",
        "18",
        "-c:a",
        "aac",
        "-b:a",
        "192k",
        "-pix_fmt",
        "yuv420p",
        "-movflags",
        "+faststart",
        outputName,
      ],
      outputName,
    );
    const derived = await createDerivedMedia(
      new File([new Uint8Array(data)], outputName, { type: "video/mp4" }),
      "video",
    );
    const result = store.transaction(
      [
        { type: "asset/add", asset: derived },
        {
          type: "item/update",
          sequenceId: sequence.id,
          trackId: video.track.id,
          itemId: video.item.id,
          patch: {
            assetId: derived.id,
            name: outputName,
            sourceRange: {
              start: secondsToTime(0),
              duration: video.item.range.duration,
            },
            playbackRate: 1,
            audio: { volume: 1, muted: false, pan: 0 },
          },
        },
        {
          type: "item/remove",
          sequenceId: sequence.id,
          trackId: audio.track.id,
          itemId: audio.item.id,
        },
      ],
      { label: "Merge audio and video" },
    );
    if (!result.ok) throw new Error(result.error.message);
    store.updateSession({
      selectedItemIds: [video.item.id],
      focusedItemId: video.item.id,
    });
  }, [createDerivedMedia, runMediaOperation, store]);

  const encodeCanvas = React.useCallback(
    async (
      canvas: HTMLCanvasElement,
      duration: number,
      frameRate: number,
      signal: AbortSignal,
      options?: {
        format?: "mp4" | "gif";
        width?: number;
        height?: number;
        quality?: number;
        fileName?: string;
        gifColors?: number;
        gifDither?: "none" | "bayer" | "sierra2_4a";
        audioClips?: ExportAudioClip[];
      },
    ) => {
      const format = options?.format ?? "mp4";
      setExporting(true);
      setExportProgress(0);
      setExportStatus("Loading video encoder…");
      const ffmpeg = new FfmpegClient();
      ffmpegRef.current = ffmpeg;
      let coreURL = "";
      let wasmURL = "";
      try {
        ffmpeg.onProgress((progress) => {
          const percent = Math.max(0, Math.min(1, progress));
          setExportProgress(0.75 + percent * 0.23);
          setExportStatus(
            `${format === "gif" ? "Encoding animated GIF" : "Encoding video"}… ${Math.round(percent * 100)}%`,
          );
        });
        coreURL = await toBlobUrl(
          `${ffmpegRuntimeBase}/ffmpeg-core.js`,
          "text/javascript",
        );
        signal.throwIfAborted();
        wasmURL = await toBlobUrl(
          `${ffmpegRuntimeBase}/ffmpeg-core.wasm`,
          "application/wasm",
        );
        signal.throwIfAborted();
        await ffmpeg.load({ coreURL, wasmURL });
        signal.throwIfAborted();
        setExportProgress(0.1);
        const frameCount = Math.max(1, Math.ceil(duration * frameRate));
        for (let frame = 0; frame < frameCount; frame += 1) {
          signal.throwIfAborted();
          setExportStatus(`Rendering frame ${frame + 1}/${frameCount}`);
          await frameRendererRef.current?.(frame / frameRate);
          signal.throwIfAborted();
          const blob = await new Promise<Blob | null>((resolve) =>
            canvas.toBlob(resolve, "image/jpeg", 0.95),
          );
          if (!blob) throw new Error(`Could not render frame ${frame}.`);
          signal.throwIfAborted();
          await ffmpeg.writeFile(
            `frame-${String(frame).padStart(6, "0")}.jpg`,
            await fetchBytes(blob),
          );
          setExportProgress(0.1 + ((frame + 1) / frameCount) * 0.65);
        }
        const requestedWidth = Math.max(16, Math.round(options?.width ?? canvas.width));
        const requestedHeight = Math.max(
          16,
          Math.round(options?.height ?? canvas.height),
        );
        const outputWidth =
          format === "mp4" ? requestedWidth - (requestedWidth % 2) : requestedWidth;
        const outputHeight =
          format === "mp4" ? requestedHeight - (requestedHeight % 2) : requestedHeight;
        const scale = `scale=${outputWidth}:${outputHeight}:flags=lanczos`;
        setExportStatus(
          format === "gif" ? "Encoding animated GIF…" : "Encoding video… 0%",
        );
        if (format === "gif") {
          const colors = Math.max(
            2,
            Math.min(256, Math.round(options?.gifColors ?? 128)),
          );
          const dither = options?.gifDither ?? "sierra2_4a";
          await ffmpeg.exec([
            "-framerate",
            String(frameRate),
            "-start_number",
            "0",
            "-i",
            "frame-%06d.jpg",
            "-vf",
            `${scale},palettegen=stats_mode=diff:max_colors=${colors}`,
            "palette.png",
          ]);
          signal.throwIfAborted();
          await ffmpeg.exec([
            "-framerate",
            String(frameRate),
            "-start_number",
            "0",
            "-i",
            "frame-%06d.jpg",
            "-i",
            "palette.png",
            "-lavfi",
            `${scale}[frames];[frames][1:v]paletteuse=dither=${dither}`,
            "-loop",
            "0",
            "bramble-export.gif",
          ]);
        } else {
          const audioClips = options?.audioClips ?? [];
          const audioInputArgs: string[] = [];
          for (const [index, clip] of audioClips.entries()) {
            const path = `audio-${index}-${safeArchiveName(clip.file.name)}`;
            await ffmpeg.writeFile(path, await fetchBytes(clip.file));
            audioInputArgs.push("-i", path);
          }
          const audioFilters = audioClips.flatMap((clip, index) => {
            const sourceDuration = clip.timelineDuration * clip.playbackRate;
            const delay = Math.max(0, Math.round(clip.timelineStart * 1000));
            const fades = [
              clip.fadeIn > 0 ? `afade=t=in:st=0:d=${clip.fadeIn}` : "",
              clip.fadeOut > 0
                ? `afade=t=out:st=${Math.max(0, clip.timelineDuration - clip.fadeOut)}:d=${clip.fadeOut}`
                : "",
            ].filter(Boolean);
            return [
              `[${index + 1}:a]atrim=start=${clip.sourceStart}:duration=${sourceDuration},asetpts=PTS-STARTPTS,${atempoFilters(clip.playbackRate).join(",")},volume=${clip.volume}${fades.length ? `,${fades.join(",")}` : ""},adelay=delays=${delay}:all=1[a${index}]`,
            ];
          });
          const filterComplex = audioClips.length
            ? `${audioFilters.join(";")};${audioClips.map((_, index) => `[a${index}]`).join("")}amix=inputs=${audioClips.length}:duration=longest:dropout_transition=0:normalize=0,atrim=duration=${duration}[aout]`
            : undefined;
          await ffmpeg.exec([
            "-framerate",
            String(frameRate),
            "-start_number",
            "0",
            "-i",
            "frame-%06d.jpg",
            ...audioInputArgs,
            ...(filterComplex ? ["-filter_complex", filterComplex] : []),
            "-map",
            "0:v:0",
            ...(filterComplex ? ["-map", "[aout]"] : []),
            "-vf",
            scale,
            "-c:v",
            "libx264",
            "-preset",
            "veryfast",
            "-crf",
            String(options?.quality ?? 18),
            "-r",
            String(frameRate),
            "-pix_fmt",
            "yuv420p",
            ...(filterComplex ? ["-c:a", "aac", "-b:a", "192k"] : []),
            "-movflags",
            "+faststart",
            "bramble-export.mp4",
          ]);
        }
        signal.throwIfAborted();
        setExportProgress(0.98);
        setExportStatus(
          format === "gif" ? "Preparing GIF download…" : "Preparing video download…",
        );
        const outputName = `bramble-export.${format}`;
        const data = await ffmpeg.readFile(outputName);
        signal.throwIfAborted();
        const blob = new Blob([new Uint8Array(data as Uint8Array)], {
          type: format === "gif" ? "image/gif" : "video/mp4",
        });
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement("a");
        anchor.href = url;
        anchor.download = `${(options?.fileName || "bramble-export").replace(/[^a-z0-9-_]+/gi, "-")}.${format}`;
        anchor.click();
        setExportStatus("Download started");
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        setExportProgress(1);
      } finally {
        if (coreURL) URL.revokeObjectURL(coreURL);
        if (wasmURL) URL.revokeObjectURL(wasmURL);
        if (ffmpegRef.current === ffmpeg) {
          ffmpeg.terminate();
          ffmpegRef.current = null;
        }
        setExporting(false);
      }
    },
    [],
  );

  const registerCanvas = React.useCallback((canvas: HTMLCanvasElement | null) => {
    canvasRef.current = canvas;
  }, []);

  const registerFrameRenderer = React.useCallback(
    (renderer: ((time: number) => Promise<void>) | null) => {
      frameRendererRef.current = renderer;
    },
    [],
  );

  const exportProject = React.useCallback(
    async (options?: {
      format?: "mp4" | "gif";
      width?: number;
      height?: number;
      fps?: number;
      quality?: number;
      fileName?: string;
      gifColors?: number;
      gifDither?: "none" | "bayer" | "sierra2_4a";
    }) => {
      const canvas = canvasRef.current;
      const state = store.getState();
      const sequence = state.project?.sequences.find(
        (candidate) => candidate.id === state.session.activeSequenceId,
      );
      if (!canvas || !sequence || exporting) return;
      const duration = Math.max(
        0,
        ...sequence.tracks.flatMap((track) =>
          track.items.map(
            (item) =>
              timeToSeconds(item.range.start) + timeToSeconds(item.range.duration),
          ),
        ),
      );
      if (duration <= 0) return;
      const controller = new AbortController();
      exportAbortRef.current = controller;
      setExporting(true);
      const sequenceFrameRate =
        sequence.frameRate.numerator / sequence.frameRate.denominator;
      const gifScale = Math.min(1, 640 / sequence.width);
      const effectiveOptions =
        options?.format === "gif"
          ? {
              width: Math.round(sequence.width * gifScale),
              height: Math.round(sequence.height * gifScale),
              fps: Math.min(15, sequenceFrameRate),
              gifColors: 128,
              gifDither: "sierra2_4a" as const,
              ...options,
            }
          : {
              ...options,
              audioClips: sequence.tracks.flatMap((track) =>
                track.muted
                  ? []
                  : track.items.flatMap((item) => {
                      if (!item.assetId || !item.enabled || item.audio?.muted)
                        return [];
                      const runtime = assetsRef.current.get(item.assetId);
                      if (!runtime?.waveform) return [];
                      return [
                        {
                          file: runtime.file,
                          timelineStart: timeToSeconds(item.range.start),
                          timelineDuration: timeToSeconds(item.range.duration),
                          sourceStart: timeToSeconds(
                            item.sourceRange?.start ?? secondsToTime(0),
                          ),
                          playbackRate: item.playbackRate ?? 1,
                          volume: Math.max(0, item.audio?.volume ?? 1),
                          fadeIn: timeToSeconds(
                            item.transitionIn?.duration ?? secondsToTime(0),
                          ),
                          fadeOut: timeToSeconds(
                            item.transitionOut?.duration ?? secondsToTime(0),
                          ),
                        },
                      ];
                    }),
              ),
            };
      const frameRate = effectiveOptions?.fps ?? sequenceFrameRate;
      store.updateSession({ playhead: secondsToTime(0), playing: false });
      try {
        await encodeCanvas(
          canvas,
          duration,
          frameRate,
          controller.signal,
          effectiveOptions,
        );
      } catch (error) {
        if (!controller.signal.aborted) throw error;
      } finally {
        if (exportAbortRef.current === controller) exportAbortRef.current = null;
        store.updateSession({ playing: false });
      }
    },
    [encodeCanvas, exporting, store],
  );

  const exportFrame = React.useCallback(async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const controller = new AbortController();
    exportAbortRef.current = controller;
    setExporting(true);
    setExportProgress(0.1);
    setExportStatus("Rendering current frame…");
    try {
      await frameRendererRef.current?.(
        timeToSeconds(store.getState().session.playhead),
      );
      controller.signal.throwIfAborted();
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/png"),
      );
      controller.signal.throwIfAborted();
      if (!blob) return;
      setExportProgress(0.9);
      setExportStatus("Preparing image download…");
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = "bramble-frame.png";
      anchor.click();
      setExportProgress(1);
      setExportStatus("Download started");
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      if (!controller.signal.aborted) throw error;
    } finally {
      if (exportAbortRef.current === controller) exportAbortRef.current = null;
      setExporting(false);
    }
  }, [store]);

  return (
    <Context.Provider
      value={{
        assets,
        previewAssetId,
        playerTab,
        setPlayerTab,
        previewAsset,
        renameAsset,
        removeAsset,
        registerCanvas,
        registerFrameRenderer,
        importFiles,
        addAssetToTimeline,
        createProject,
        saveProjectPackage,
        openProjectPackage,
        recentProjects: recentProjectSnapshots.map(({ id, name, updatedAt }) => ({
          id,
          name,
          updatedAt,
        })),
        openRecentProject,
        addText,
        addShape,
        addTrack,
        removeSelected,
        splitSelected,
        separateAudio,
        mergeAudioAndVideo,
        exportProject,
        exportFrame,
        cancelExport,
        exporting,
        exportProgress,
        exportStatus,
      }}
    >
      {children}
      <AlertDialog
        open={settingsMatch !== null}
        onOpenChange={(open) => {
          if (!open) resolveSettingsMatch(false);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Match project settings?</AlertDialogTitle>
            <AlertDialogDescription>
              Set the project to {settingsMatch?.width} × {settingsMatch?.height}
              {settingsMatch?.frameRateLabel} to match “{settingsMatch?.fileName}”.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep current settings</AlertDialogCancel>
            <AlertDialogAction onClick={() => resolveSettingsMatch(true)}>
              Match settings
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Context.Provider>
  );
};

export const useMediaWorkflow = () => {
  const value = React.useContext(Context);
  if (!value)
    throw new Error("useMediaWorkflow must be used inside MediaWorkflowProvider");
  return value;
};
