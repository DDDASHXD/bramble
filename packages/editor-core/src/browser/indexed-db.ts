import type { MetadataDatabase } from "../services";
export interface IndexedDbOptions { name?: string; version?: number; stores?: string[] }
export class IndexedDbMetadataDatabase implements MetadataDatabase {
  readonly version: number; readonly #name: string; readonly #stores: string[]; #db?: IDBDatabase;
  constructor(options: IndexedDbOptions = {}) { this.#name = options.name ?? "skxedit"; this.version = options.version ?? 1; this.#stores = options.stores ?? ["projects", "journals", "preferences", "handles"]; }
  async open() { if (this.#db) return; this.#db = await new Promise<IDBDatabase>((resolve, reject) => { const request = indexedDB.open(this.#name, this.version); request.onupgradeneeded = () => this.#stores.forEach(store => { if (!request.result.objectStoreNames.contains(store)) request.result.createObjectStore(store); }); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); }); }
  async get<T>(store: string, key: IDBValidKey) { return this.request<T | undefined>(store, "readonly", objectStore => objectStore.get(key)); }
  async put<T>(store: string, key: IDBValidKey, value: T) { await this.request(store, "readwrite", objectStore => objectStore.put(value, key)); }
  async delete(store: string, key: IDBValidKey) { await this.request(store, "readwrite", objectStore => objectStore.delete(key)); }
  async getAll<T>(store: string) { return this.request<T[]>(store, "readonly", objectStore => objectStore.getAll()); }
  async transaction<T>(_stores: string[], fn: () => Promise<T>) { return fn(); }
  close() { this.#db?.close(); this.#db = undefined; }
  private async request<T>(store: string, mode: IDBTransactionMode, create: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> { await this.open(); return new Promise<T>((resolve, reject) => { const request = create(this.#db!.transaction(store, mode).objectStore(store)); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); }); }
}
