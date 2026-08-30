import type { BinaryEntry, BinaryStore, MetadataDatabase } from "./services";
import type { StorageRef } from "./model";
import type { Result } from "./types";
import { editorError, err, ok } from "./types";
export class MemoryMetadataDatabase implements MetadataDatabase {
  readonly version = 1; readonly #stores = new Map<string, Map<IDBValidKey, unknown>>(); async open() {}
  async get<T>(store: string, key: IDBValidKey) { return this.#stores.get(store)?.get(key) as T | undefined; }
  async put<T>(store: string, key: IDBValidKey, value: T) { let values = this.#stores.get(store); if (!values) { values = new Map(); this.#stores.set(store, values); } values.set(key, structuredClone(value)); }
  async delete(store: string, key: IDBValidKey) { this.#stores.get(store)?.delete(key); }
  async getAll<T>(store: string) { return [...(this.#stores.get(store)?.values() ?? [])].map(v => structuredClone(v)) as T[]; }
  async transaction<T>(_stores: string[], fn: () => Promise<T>) { return fn(); } close() {}
}
export class MemoryBinaryStore implements BinaryStore {
  readonly #data = new Map<string, { bytes: Uint8Array; ref: StorageRef; modified: number }>(); private key(ref: StorageRef) { return `${ref.namespace}/${ref.path}`; }
  async write(ref: StorageRef, data: Blob | ReadableStream<Uint8Array>, signal?: AbortSignal): Promise<Result<StorageRef>> { if (signal?.aborted) return err(editorError("CANCELLED", "Write cancelled")); const bytes = new Uint8Array(await new Response(data).arrayBuffer()); const saved = { ...ref, size: bytes.byteLength }; this.#data.set(this.key(ref), { bytes, ref: saved, modified: Date.now() }); return ok(saved); }
  async read(ref: StorageRef): Promise<Result<ReadableStream<Uint8Array>>> { const entry = this.#data.get(this.key(ref)); return entry ? ok(new Blob([entry.bytes as BlobPart]).stream()) : err(editorError("NOT_FOUND", "Stored object not found")); }
  async exists(ref: StorageRef) { return this.#data.has(this.key(ref)); }
  async copy(from: StorageRef, to: StorageRef) { const read = await this.read(from); return read.ok ? this.write(to, read.value) : read; }
  async move(from: StorageRef, to: StorageRef) { const result = await this.copy(from, to); if (result.ok) await this.delete(from); return result; }
  async delete(ref: StorageRef) { return this.#data.delete(this.key(ref)) ? ok(undefined) : err(editorError("NOT_FOUND", "Stored object not found")); }
  async list(namespace?: StorageRef["namespace"]): Promise<Result<BinaryEntry[]>> { return ok([...this.#data.values()].filter(e => !namespace || e.ref.namespace === namespace).map(e => ({ ref: e.ref, lastModified: e.modified }))); }
}
