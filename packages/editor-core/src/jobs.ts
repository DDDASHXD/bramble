import type { EditorError, JobId, Result } from "./types";
import { editorError, err, ok } from "./types";
export interface JobContext { signal: AbortSignal; progress(value: number, message?: string): void }
export interface Job<T> { id: JobId; priority: number; run(context: JobContext): Promise<T> }
export interface JobState<T = unknown> { id: JobId; status: "queued" | "running" | "completed" | "failed" | "cancelled"; progress: number; message?: string; value?: T; error?: EditorError }
export class JobScheduler {
  readonly #queue: Job<unknown>[] = []; readonly #states = new Map<JobId, JobState>(); readonly #controllers = new Map<JobId, AbortController>(); readonly #listeners = new Set<(state: JobState) => void>(); #running = 0;
  constructor(readonly concurrency = 2) {}
  subscribe(listener: (state: JobState) => void) { this.#listeners.add(listener); return () => this.#listeners.delete(listener); }
  enqueue<T>(job: Job<T>): Result<JobId> { if (this.#states.has(job.id)) return err(editorError("CONFLICT", "Job ID exists")); this.#queue.push(job as Job<unknown>); this.#queue.sort((a,b) => b.priority-a.priority); this.update({ id: job.id, status: "queued", progress: 0 }); void this.drain(); return ok(job.id); }
  cancel(id: JobId): Result<void> { const state = this.#states.get(id); if (!state) return err(editorError("NOT_FOUND", "Job not found")); this.#controllers.get(id)?.abort(); const index = this.#queue.findIndex(j => j.id === id); if (index >= 0) this.#queue.splice(index, 1); this.update({ ...state, status: "cancelled" }); return ok(undefined); }
  get(id: JobId) { return this.#states.get(id); }
  private update(state: JobState) { this.#states.set(state.id, state); this.#listeners.forEach(l => l(state)); }
  private async drain() { while (this.#running < this.concurrency && this.#queue.length) { const job = this.#queue.shift()!; const controller = new AbortController(); this.#controllers.set(job.id, controller); this.#running++; this.update({ id: job.id, status: "running", progress: 0 }); void job.run({ signal: controller.signal, progress: (progress, message) => this.update({ id: job.id, status: "running", progress: Math.max(0, Math.min(1, progress)), message }) }).then(value => { if (!controller.signal.aborted) this.update({ id: job.id, status: "completed", progress: 1, value }); }).catch(error => this.update({ id: job.id, status: controller.signal.aborted ? "cancelled" : "failed", progress: 0, error: editorError(controller.signal.aborted ? "CANCELLED" : "INTERNAL", error instanceof Error ? error.message : "Job failed") })).finally(() => { this.#running--; this.#controllers.delete(job.id); void this.drain(); }); } }
}
