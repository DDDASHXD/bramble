import type { JsonValue, Result } from "./types";
import { editorError, err, ok } from "./types";

export type ParameterSchema =
  | { type: "number"; default: number; min?: number; max?: number; step?: number }
  | { type: "string"; default: string; enum?: string[] }
  | { type: "boolean"; default: boolean }
  | { type: "color"; default: string }
  | { type: "point"; default: { x: number; y: number } };
export type PluginKind = "effect" | "transition" | "importer" | "exporter" | "generator" | "media-engine";
export interface PluginContext { readBinary?: (path: string) => Promise<ReadableStream<Uint8Array>>; writeBinary?: (path: string, data: ReadableStream<Uint8Array>) => Promise<void>; reportProgress?: (progress: number, message?: string) => void }
export interface PluginDefinition { id: string; version: string; kind: PluginKind; name: string; description?: string; capabilities: string[]; parameters?: Record<string, ParameterSchema>; migrateState?: (state: JsonValue, fromVersion: string) => JsonValue; initialize?: (context: PluginContext) => Promise<void>; dispose?: () => Promise<void> }
export class PluginRegistry {
  readonly #items = new Map<string, PluginDefinition>();
  register(plugin: PluginDefinition): Result<void> { const key = `${plugin.kind}:${plugin.id}`; if (!plugin.id || !/^\d+\.\d+\.\d+/.test(plugin.version)) return err(editorError("PLUGIN_INVALID", "Plugin ID and semantic version are required")); if (this.#items.has(key)) return err(editorError("CONFLICT", "Plugin is already registered")); this.#items.set(key, plugin); return ok(undefined); }
  get(kind: PluginKind, id: string) { return this.#items.get(`${kind}:${id}`); }
  list(kind?: PluginKind) { return [...this.#items.values()].filter(item => !kind || item.kind === kind); }
  unregister(kind: PluginKind, id: string) { return this.#items.delete(`${kind}:${id}`); }
}
export const validateParameters = (schemas: Record<string, ParameterSchema>, values: Record<string, JsonValue>): Result<Record<string, JsonValue>> => {
  const output: Record<string, JsonValue> = {};
  for (const [key, schema] of Object.entries(schemas)) { const value = values[key] ?? schema.default; if (schema.type === "number" && (typeof value !== "number" || value < (schema.min ?? -Infinity) || value > (schema.max ?? Infinity))) return err(editorError("INVALID_ARGUMENT", `Invalid parameter: ${key}`)); if (schema.type === "boolean" && typeof value !== "boolean") return err(editorError("INVALID_ARGUMENT", `Invalid parameter: ${key}`)); if ((schema.type === "string" || schema.type === "color") && typeof value !== "string") return err(editorError("INVALID_ARGUMENT", `Invalid parameter: ${key}`)); output[key] = value; }
  return ok(output);
};
