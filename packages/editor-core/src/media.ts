import type { MediaMetadata, StorageRef, Transform2D } from "./model";
import type { EditorError, JobId, MediaTime, Rational, Result, SequenceId } from "./types";
import { editorError, err } from "./types";

export type MediaCapability = "probe" | "thumbnail" | "waveform" | "preview" | "proxy" | "gif" | "video-export" | "audio-export" | "image-export" | "project-export";
export interface MediaEngineCapabilities { id: string; capabilities: MediaCapability[]; codecs: string[]; formats: string[] }
export interface MediaProgress { jobId: JobId; phase: "queued" | "initializing" | "reading" | "processing" | "writing" | "complete"; progress: number; message?: string }
export interface ProbeRequest { source: StorageRef }
export interface ArtifactRequest { source: StorageRef; destination: StorageRef; width?: number; height?: number; samples?: number }
export interface PreviewRequest { sequenceId: SequenceId; sequenceRevision: number; time: MediaTime; resolutionScale: number; quality: "draft" | "balanced" | "full" }
export interface RenderSource { id: string; storage: StorageRef; sourceRange?: { start: MediaTime; duration: MediaTime } }
export interface RenderLayer { id: string; sourceId?: string; range: { start: MediaTime; duration: MediaTime }; transform: Transform2D; opacity: number; blendMode: string; effects: Array<{ id: string; parameters: Record<string, unknown> }> }
export interface RenderPlan { version: 1; sequenceId: SequenceId; revision: number; width: number; height: number; frameRate: Rational; sampleRate: number; duration: MediaTime; sources: RenderSource[]; layers: RenderLayer[]; audio: Array<{ sourceId: string; range: { start: MediaTime; duration: MediaTime }; gain: number; pan: number }> }
export interface ExportPreset { format: "mp4" | "webm" | "gif" | "png" | "jpeg" | "wav" | "skx"; videoCodec?: string; audioCodec?: string; width?: number; height?: number; frameRate?: Rational; quality: number; sampleRate?: number; loop?: number }
export interface ExportJob { id: JobId; plan: RenderPlan; preset: ExportPreset; destination: StorageRef }
export interface MediaEngine { initialize(signal?: AbortSignal): Promise<Result<MediaEngineCapabilities>>; capabilities(): MediaEngineCapabilities | null; probe(request: ProbeRequest, signal?: AbortSignal): Promise<Result<MediaMetadata>>; thumbnail(request: ArtifactRequest, signal?: AbortSignal): Promise<Result<StorageRef>>; waveform(request: ArtifactRequest, signal?: AbortSignal): Promise<Result<StorageRef>>; proxy(request: ArtifactRequest, signal?: AbortSignal): Promise<Result<StorageRef>>; preview(request: PreviewRequest, signal?: AbortSignal): Promise<Result<StorageRef>>; validateRenderPlan(plan: RenderPlan): Result<void>; export(job: ExportJob, onProgress: (event: MediaProgress) => void, signal?: AbortSignal): Promise<Result<StorageRef>>; cancel(jobId: JobId): Promise<void>; dispose(): Promise<void> }
export class UnavailableMediaEngine implements MediaEngine {
  initialize = async (): Promise<Result<MediaEngineCapabilities>> => err(editorError("ENGINE_UNAVAILABLE", "No media engine is registered")); capabilities = () => null;
  probe = async (): Promise<Result<MediaMetadata>> => err(editorError("ENGINE_UNAVAILABLE", "Media probing is unavailable"));
  thumbnail = this.unavailable; waveform = this.unavailable; proxy = this.unavailable; preview = this.unavailable;
  validateRenderPlan = (): Result<void> => err(editorError("ENGINE_UNAVAILABLE", "Render validation is unavailable"));
  export = async (): Promise<Result<StorageRef>> => err(editorError("ENGINE_UNAVAILABLE", "Media export is unavailable"));
  cancel = async () => {}; dispose = async () => {};
  private async unavailable(): Promise<Result<StorageRef>> { return err(editorError("ENGINE_UNAVAILABLE", "Media processing is unavailable")); }
}
export type MediaEngineLoader = () => Promise<MediaEngine>;
export class MediaEngineRegistry {
  readonly #loaders = new Map<string, MediaEngineLoader>(); readonly #instances = new Map<string, MediaEngine>();
  register(id: string, loader: MediaEngineLoader): Result<void> { if (this.#loaders.has(id)) return err(editorError("CONFLICT", `Media engine ${id} is already registered`)); this.#loaders.set(id, loader); return { ok: true, value: undefined }; }
  async resolve(id: string): Promise<Result<MediaEngine>> { const current = this.#instances.get(id); if (current) return { ok: true, value: current }; const loader = this.#loaders.get(id); if (!loader) return err(editorError("ENGINE_UNAVAILABLE", `Media engine ${id} is not registered`)); try { const engine = await loader(); this.#instances.set(id, engine); return { ok: true, value: engine }; } catch (cause) { return err(editorError("ENGINE_UNAVAILABLE", cause instanceof Error ? cause.message : "Media engine failed to load")); } }
  async dispose() { await Promise.all([...this.#instances.values()].map(engine => engine.dispose())); this.#instances.clear(); }
}
export type MediaWorkerRequest = { requestId: string; type: "initialize" | "probe" | "thumbnail" | "waveform" | "proxy" | "preview" | "export" | "cancel"; payload: unknown };
export type MediaWorkerResponse = { requestId: string; type: "result"; result: Result<unknown> } | { requestId: string; type: "progress"; progress: MediaProgress } | { requestId: string; type: "error"; error: EditorError };
export const validateRenderPlan = (plan: RenderPlan): Result<void> => plan.version === 1 && plan.width > 0 && plan.height > 0 && plan.frameRate.numerator > 0 && plan.frameRate.denominator > 0 ? { ok: true, value: undefined } : err(editorError("INVALID_ARGUMENT", "Invalid render plan"));
