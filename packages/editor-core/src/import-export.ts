import type { AssetId, JsonValue, ProjectId, Result } from "./types";
import type { EditorProject, MediaAsset, PluginReference, StorageRef } from "./model";
import type { ExternalFile } from "./services";
export interface ImportContext { projectId: ProjectId; parentId: AssetId | null; writeSource(file: ExternalFile): Promise<Result<StorageRef>>; reportProgress(value: number): void }
export interface Importer { id: string; supports(file: Pick<ExternalFile, "name" | "type">): boolean; import(file: ExternalFile, context: ImportContext, signal?: AbortSignal): Promise<Result<MediaAsset[]>> }
export interface ProjectPackageManifest { format: "skx"; version: 1; project: EditorProject; plugins: PluginReference[]; sources: Array<{ ref: StorageRef; embeddedPath?: string; externalHint?: string }>; artifacts?: Array<{ ref: StorageRef; embeddedPath: string }>; metadata?: Record<string, JsonValue> }
export interface ProjectPackageReader { read(stream: ReadableStream<Uint8Array>, signal?: AbortSignal): Promise<Result<ProjectPackageManifest>> }
export interface ProjectPackageWriter { write(manifest: ProjectPackageManifest, destination: WritableStream<Uint8Array>, signal?: AbortSignal): Promise<Result<void>> }
