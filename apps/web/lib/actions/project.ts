import type { ActionContext } from "@/lib/actions/types";
import { defineAction } from "@/lib/actions/define";
import { activeSequence, alertError, downloadBlob } from "@/lib/actions/helpers";

const hasProject = (ctx: ActionContext) => Boolean(ctx.store.getState().project);

const canExport = (ctx: ActionContext) =>
  Boolean(activeSequence(ctx)) && !ctx.workflow.exporting;

export const newProject = defineAction({
  id: "project.new",
  name: "New Project",
  description: "create",
  category: "File",
  shortcut: [{ key: "n", primary: true, alt: true }],
  run: (ctx) => ctx.ui.openOverlay("new"),
});

export const openProject = defineAction({
  id: "project.open",
  name: "Open Project…",
  category: "File",
  shortcut: [{ key: "o", primary: true }],
  run: async (ctx, file?: File) => {
    if (!file) {
      ctx.ui.pickProjectFile();
      return;
    }
    try {
      await ctx.workflow.openProjectPackage(file);
    } catch (error) {
      alertError(error, "Could not open project.");
    }
  },
});

export const openRecentProject = defineAction({
  id: "project.openRecent",
  name: "Open Recent Project",
  description: "recent open",
  category: "File",
  palette: false,
  run: async (ctx, projectId: string) => {
    try {
      await ctx.workflow.openRecentProject(projectId);
    } catch (error) {
      alertError(error, "Could not open project.");
    }
  },
});

export const saveProject = defineAction({
  id: "project.save",
  name: "Save Project",
  category: "File",
  shortcut: [{ key: "s", primary: true }],
  enabled: hasProject,
  run: async (ctx) => {
    const current = ctx.store.getState().project;
    if (!current) return;
    try {
      downloadBlob(
        `${current.name.replace(/[^a-z0-9-_]+/gi, "-") || "project"}.bramble`,
        await ctx.workflow.saveProjectPackage(),
      );
    } catch (error) {
      alertError(error, "Could not save project.");
    }
  },
});

export const projectSettings = defineAction({
  id: "project.settings",
  name: "Project Settings…",
  description: "preferences",
  category: "File",
  enabled: hasProject,
  run: (ctx) => ctx.ui.openOverlay("settings"),
});

export const exportProject = defineAction({
  id: "project.export",
  name: "Export…",
  description: "render movie",
  category: "File",
  group: "Export",
  shortcut: [{ key: "e", primary: true }],
  enabled: canExport,
  run: (ctx) => ctx.ui.openOverlay("export"),
});

export const exportMp4 = defineAction({
  id: "project.exportMp4",
  name: "Quick Export MP4",
  description: "render movie video",
  category: "File",
  group: "Export",
  enabled: canExport,
  run: (ctx) => void ctx.workflow.exportProject(),
});

export const exportGif = defineAction({
  id: "project.exportGif",
  name: "Quick Export Animated GIF",
  description: "render movie",
  category: "File",
  group: "Export",
  enabled: canExport,
  run: (ctx) => void ctx.workflow.exportProject({ format: "gif" }),
});

export const exportFrame = defineAction({
  id: "project.exportFrame",
  name: "Export Current Frame (PNG)",
  description: "still image snapshot render",
  category: "File",
  group: "Export",
  enabled: canExport,
  run: (ctx) => void ctx.workflow.exportFrame(),
});

export const cancelExport = defineAction({
  id: "project.cancelExport",
  name: "Cancel Export",
  category: "File",
  enabled: (ctx) => ctx.workflow.exporting,
  run: (ctx) => ctx.workflow.cancelExport(),
});
