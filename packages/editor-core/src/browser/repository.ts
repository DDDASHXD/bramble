import type { BinaryStore, JournalRecord, MetadataDatabase, OpenProjectResult, ProjectRepository, ProjectSummary } from "../services";
import type { EditorProject, StorageRef } from "../model";
import { validateProject } from "../model";
import type { ProjectId, Result } from "../types";
import { editorError, err, ok } from "../types";
interface StoredProject { summary: ProjectSummary; project: EditorProject }
export class BrowserProjectRepository implements ProjectRepository {
  constructor(private db: MetadataDatabase, private binaries: BinaryStore) {}
  async create(project: EditorProject) { const existing = await this.db.get<StoredProject>("projects", project.id); if (existing) return err<ProjectSummary>(editorError("CONFLICT", "Project exists")); await this.db.put("projects", project.id, this.record(project)); return ok(this.summary(project)); }
  async list() { return ok((await this.db.getAll<StoredProject>("projects")).map(r => r.summary).sort((a,b) => b.updatedAt.localeCompare(a.updatedAt))); }
  async open(id: ProjectId): Promise<Result<OpenProjectResult>> { const record = await this.db.get<StoredProject>("projects", id); if (!record) return err(editorError("NOT_FOUND", "Project not found")); if (!validateProject(record.project)) return err(editorError("CORRUPT_DATA", "Project snapshot is invalid")); const journal = await this.db.get<JournalRecord>("journals", id); const missingMedia: StorageRef[] = []; for (const asset of record.project.assets) if (asset.kind === "media" && !(await this.binaries.exists(asset.source))) missingMedia.push(asset.source); return ok({ project: record.project, recovered: !!journal && journal.baseRevision > record.project.revision, missingMedia, warnings: missingMedia.length ? [editorError("MISSING_MEDIA", `${missingMedia.length} source files are missing`)] : [] }); }
  async checkpoint(project: EditorProject) { await this.db.put("projects", project.id, this.record(project)); await this.db.delete("journals", project.id); return ok(undefined); }
  recover(id: ProjectId) { return this.open(id); }
  async duplicate(id: ProjectId, newId: ProjectId, name: string) { const opened = await this.open(id); if (!opened.ok) return opened; const project = { ...structuredClone(opened.value.project), id: newId, name, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), revision: 0 }; return this.create(project); }
  async rename(id: ProjectId, name: string) { const opened = await this.open(id); if (!opened.ok) return opened; return this.checkpoint({ ...opened.value.project, name, updatedAt: new Date().toISOString(), revision: opened.value.project.revision + 1 }); }
  async delete(id: ProjectId) { await this.db.delete("projects", id); await this.db.delete("journals", id); return ok(undefined); }
  private summary(p: EditorProject): ProjectSummary { return { id: p.id, name: p.name, updatedAt: p.updatedAt, revision: p.revision }; }
  private record(p: EditorProject): StoredProject { return { summary: this.summary(p), project: structuredClone(p) }; }
}
