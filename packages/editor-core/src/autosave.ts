import type { CommandEnvelope } from "./commands";
import type { AutosaveService, JournalRecord, MetadataDatabase, ProjectRepository } from "./services";
import type { EditorProject } from "./model";
import type { ProjectId, Result } from "./types";
import { editorError, err, ok } from "./types";
export class DebouncedAutosaveService implements AutosaveService {
  #projectId?: ProjectId; #getProject?: () => EditorProject | null; #commands: CommandEnvelope[] = []; #timer?: ReturnType<typeof setTimeout>;
  constructor(private db: MetadataDatabase, private projects: ProjectRepository, private debounceMs = 1000, private checkpointEvery = 20) {}
  start(projectId: ProjectId, getProject: () => EditorProject | null) { this.#projectId = projectId; this.#getProject = getProject; }
  record(command: CommandEnvelope) { this.#commands.push(command); if (this.#timer) clearTimeout(this.#timer); this.#timer = setTimeout(() => void this.flush(), this.debounceMs); }
  async flush(): Promise<Result<void>> { if (!this.#projectId || !this.#getProject) return err(editorError("INVALID_ARGUMENT", "Autosave was not started")); const project = this.#getProject(); if (!project) return err(editorError("NOT_FOUND", "No project to save")); try { const journal: JournalRecord = { projectId: this.#projectId, baseRevision: project.revision, commands: structuredClone(this.#commands), updatedAt: new Date().toISOString() }; await this.db.put("journals", this.#projectId, journal); if (this.#commands.length >= this.checkpointEvery) { const saved = await this.projects.checkpoint(project); if (!saved.ok) return saved; this.#commands = []; } return ok(undefined); } catch (cause) { return err(editorError("STORAGE_UNAVAILABLE", cause instanceof Error ? cause.message : "Autosave failed")); } }
  async stop() { if (this.#timer) clearTimeout(this.#timer); const result = this.#commands.length ? await this.flush() : ok(undefined); this.#projectId = undefined; this.#getProject = undefined; return result; }
}
