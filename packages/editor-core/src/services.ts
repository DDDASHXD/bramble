import type { CommandEnvelope, DomainEvent } from "./commands";
import type { EditorProject, StorageRef } from "./model";
import type { EventBus } from "./events";
import type { EditorError, ProjectId, Result } from "./types";

export interface ProjectSummary { id: ProjectId; name: string; updatedAt: string; revision: number; thumbnail?: StorageRef }
export interface OpenProjectResult { project: EditorProject; recovered: boolean; missingMedia: StorageRef[]; warnings: EditorError[] }
export interface ProjectRepository {
  create(project: EditorProject): Promise<Result<ProjectSummary>>; list(): Promise<Result<ProjectSummary[]>>;
  open(id: ProjectId): Promise<Result<OpenProjectResult>>; checkpoint(project: EditorProject): Promise<Result<void>>;
  recover(id: ProjectId): Promise<Result<OpenProjectResult>>; duplicate(id: ProjectId, newId: ProjectId, name: string): Promise<Result<ProjectSummary>>;
  rename(id: ProjectId, name: string): Promise<Result<void>>; delete(id: ProjectId): Promise<Result<void>>;
}
export interface MetadataDatabase {
  version: number; open(): Promise<void>; get<T>(store: string, key: IDBValidKey): Promise<T | undefined>;
  put<T>(store: string, key: IDBValidKey, value: T): Promise<void>; delete(store: string, key: IDBValidKey): Promise<void>;
  getAll<T>(store: string): Promise<T[]>; transaction<T>(stores: string[], fn: () => Promise<T>): Promise<T>; close(): void;
}
export interface BinaryEntry { ref: StorageRef; lastModified: number }
export interface BinaryStore {
  write(ref: StorageRef, data: Blob | ReadableStream<Uint8Array>, signal?: AbortSignal): Promise<Result<StorageRef>>;
  read(ref: StorageRef): Promise<Result<ReadableStream<Uint8Array>>>; exists(ref: StorageRef): Promise<boolean>;
  copy(from: StorageRef, to: StorageRef): Promise<Result<StorageRef>>; move(from: StorageRef, to: StorageRef): Promise<Result<StorageRef>>;
  delete(ref: StorageRef): Promise<Result<void>>; list(namespace?: StorageRef["namespace"]): Promise<Result<BinaryEntry[]>>;
}
export interface ExternalFile { name: string; type: string; size: number; stream(): ReadableStream<Uint8Array> }
export interface ExternalFileGateway { capabilities(): { directoryPicker: boolean; savePicker: boolean }; pickFiles(accept?: string[]): Promise<Result<ExternalFile[]>>; pickDirectory?(): Promise<Result<unknown>>; save(name: string, data: ReadableStream<Uint8Array>, mimeType: string): Promise<Result<void>> }
export interface StorageQuota { usage: number; quota: number; persisted: boolean; pressure: "normal" | "warning" | "critical" }
export interface StorageQuotaService { estimate(): Promise<Result<StorageQuota>>; requestPersistence(): Promise<Result<boolean>>; cleanupCandidates(entries: BinaryEntry[]): BinaryEntry[] }
export interface ObjectUrlRegistry { acquire(key: string, blob: Blob): string; release(key: string): void; clear(): void }
export interface JournalRecord { projectId: ProjectId; baseRevision: number; commands: CommandEnvelope[]; updatedAt: string }
export interface AutosaveService { start(projectId: ProjectId, getProject: () => EditorProject | null): void; record(command: CommandEnvelope): void; flush(): Promise<Result<void>>; stop(): Promise<Result<void>> }
export interface EditorServices { projects?: ProjectRepository; metadata?: MetadataDatabase; binaries?: BinaryStore; files?: ExternalFileGateway; quota?: StorageQuotaService; urls?: ObjectUrlRegistry; autosave?: AutosaveService; events?: EventBus<DomainEvent> }

export type Migration<T> = { from: number; to: number; migrate(value: unknown): T };
export class MigrationRegistry<T> {
  readonly #migrations = new Map<number, Migration<T>>();
  register(migration: Migration<T>) { if (migration.to !== migration.from + 1 || this.#migrations.has(migration.from)) throw new Error("Invalid migration"); this.#migrations.set(migration.from, migration); return this; }
  migrate(value: unknown, from: number, to: number): T { let current = value; for (let version = from; version < to; version++) { const migration = this.#migrations.get(version); if (!migration) throw new Error(`Missing migration ${version}`); current = migration.migrate(current); } return current as T; }
}
