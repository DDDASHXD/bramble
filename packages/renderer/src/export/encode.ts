import { safeArchiveName } from "@workspace/editor-core";
import { FfmpegClient, fetchBytes, toBlobUrl } from "../ffmpeg-client";

export const FFMPEG_RUNTIME_BASE =
  "https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.10/dist/umd";

export type ExportAudioClip = {
  file: File;
  timelineStart: number;
  timelineDuration: number;
  sourceStart: number;
  playbackRate: number;
  volume: number;
  fadeIn: number;
  fadeOut: number;
};

export type GifDither = "none" | "bayer" | "sierra2_4a";

export type EncodeOptions = {
  format?: "mp4" | "gif";
  width?: number;
  height?: number;
  quality?: number;
  fileName?: string;
  gifColors?: number;
  gifDither?: GifDither;
  audioClips?: ExportAudioClip[];
  workerUrl?: string;
  runtimeBase?: string;
  onProgress?: (progress: number, status: string) => void;
  onClient?: (client: FfmpegClient) => void;
  /** Runs after the encoder loads and before the first frame is painted. */
  prepareFrames?: () => void;
  releaseClient?: (client: FfmpegClient) => void;
};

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

const downloadBlob = (blob: Blob, fileName: string) => {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

export const encodeCanvas = async (
  canvas: HTMLCanvasElement,
  duration: number,
  frameRate: number,
  renderFrame: (time: number) => Promise<void>,
  signal: AbortSignal,
  options: EncodeOptions = {},
) => {
  const format = options.format ?? "mp4";
  const report = options.onProgress ?? (() => {});
  report(0, "Loading video encoder…");
  const ffmpeg = new FfmpegClient(options.workerUrl);
  options.onClient?.(ffmpeg);
  const runtimeBase = options.runtimeBase ?? FFMPEG_RUNTIME_BASE;
  let coreURL = "";
  let wasmURL = "";
  try {
    ffmpeg.onProgress((progress) => {
      const percent = Math.max(0, Math.min(1, progress));
      report(
        0.75 + percent * 0.23,
        `${format === "gif" ? "Encoding animated GIF" : "Encoding video"}… ${Math.round(percent * 100)}%`,
      );
    });
    coreURL = await toBlobUrl(`${runtimeBase}/ffmpeg-core.js`, "text/javascript");
    signal.throwIfAborted();
    wasmURL = await toBlobUrl(`${runtimeBase}/ffmpeg-core.wasm`, "application/wasm");
    signal.throwIfAborted();
    await ffmpeg.load({ coreURL, wasmURL });
    signal.throwIfAborted();
    report(0.1, "Loading video encoder…");
    options.prepareFrames?.();
    const frameCount = Math.max(1, Math.ceil(duration * frameRate));
    for (let frame = 0; frame < frameCount; frame += 1) {
      signal.throwIfAborted();
      report(0.1 + (frame / frameCount) * 0.65, `Rendering frame ${frame + 1}/${frameCount}`);
      await renderFrame(frame / frameRate);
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
      report(
        0.1 + ((frame + 1) / frameCount) * 0.65,
        `Rendering frame ${frame + 1}/${frameCount}`,
      );
    }
    const requestedWidth = Math.max(16, Math.round(options.width ?? canvas.width));
    const requestedHeight = Math.max(16, Math.round(options.height ?? canvas.height));
    const outputWidth =
      format === "mp4" ? requestedWidth - (requestedWidth % 2) : requestedWidth;
    const outputHeight =
      format === "mp4" ? requestedHeight - (requestedHeight % 2) : requestedHeight;
    const scale = `scale=${outputWidth}:${outputHeight}:flags=lanczos`;
    report(0.75, format === "gif" ? "Encoding animated GIF…" : "Encoding video… 0%");
    if (format === "gif") {
      const colors = Math.max(2, Math.min(256, Math.round(options.gifColors ?? 128)));
      const dither = options.gifDither ?? "sierra2_4a";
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
      const audioClips = options.audioClips ?? [];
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
        String(options.quality ?? 18),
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
    report(0.98, format === "gif" ? "Preparing GIF download…" : "Preparing video download…");
    const outputName = `bramble-export.${format}`;
    const data = await ffmpeg.readFile(outputName);
    signal.throwIfAborted();
    const blob = new Blob([new Uint8Array(data)], {
      type: format === "gif" ? "image/gif" : "video/mp4",
    });
    downloadBlob(
      blob,
      `${(options.fileName || "bramble-export").replace(/[^a-z0-9-_]+/gi, "-")}.${format}`,
    );
    report(1, "Download started");
  } finally {
    if (coreURL) URL.revokeObjectURL(coreURL);
    if (wasmURL) URL.revokeObjectURL(wasmURL);
    options.releaseClient?.(ffmpeg);
  }
};

export const exportStill = async (
  canvas: HTMLCanvasElement,
  renderFrame: () => Promise<void>,
  signal: AbortSignal,
  options?: {
    fileName?: string;
    onProgress?: (progress: number, status: string) => void;
  },
) => {
  const report = options?.onProgress ?? (() => {});
  report(0.1, "Rendering current frame…");
  await renderFrame();
  signal.throwIfAborted();
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/png"),
  );
  signal.throwIfAborted();
  if (!blob) return;
  report(0.9, "Preparing image download…");
  downloadBlob(blob, options?.fileName ?? "bramble-frame.png");
  report(1, "Download started");
};
