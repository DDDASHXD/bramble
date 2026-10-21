import type { EditorProject } from "../model";
import { validateProject } from "../model";

export const CURRENT_PROJECT_KEY = "bramble:recent-project:v1";
export const RECENT_PROJECTS_KEY = "bramble:recent-projects:v1";
export const RECENT_PROJECT_LIMIT = 10;

export const readCurrentProject = (): EditorProject | null => {
  if (typeof window === "undefined") return null;
  try {
    const saved = window.localStorage.getItem(CURRENT_PROJECT_KEY);
    if (!saved) return null;
    return JSON.parse(saved) as EditorProject;
  } catch {
    window.localStorage.removeItem(CURRENT_PROJECT_KEY);
    return null;
  }
};

export const loadRecentProjects = (): EditorProject[] => {
  if (typeof window === "undefined") return [];
  try {
    const savedCurrent = window.localStorage.getItem(CURRENT_PROJECT_KEY);
    const savedRecent = window.localStorage.getItem(RECENT_PROJECTS_KEY);
    const parsedRecent = savedRecent ? (JSON.parse(savedRecent) as EditorProject[]) : [];
    const current = savedCurrent ? (JSON.parse(savedCurrent) as EditorProject) : undefined;
    const projects = [
      ...(current ? [current] : []),
      ...parsedRecent.filter((project) => project.id !== current?.id),
    ]
      .filter(validateProject)
      .slice(0, RECENT_PROJECT_LIMIT);
    window.localStorage.setItem(RECENT_PROJECTS_KEY, JSON.stringify(projects));
    return projects;
  } catch {
    window.localStorage.removeItem(RECENT_PROJECTS_KEY);
    return [];
  }
};

export const rememberProject = (
  project: EditorProject,
  current: readonly EditorProject[],
): EditorProject[] => {
  const next = [project, ...current.filter((candidate) => candidate.id !== project.id)].slice(
    0,
    RECENT_PROJECT_LIMIT,
  );
  if (typeof window !== "undefined") {
    window.localStorage.setItem(CURRENT_PROJECT_KEY, JSON.stringify(project));
    window.localStorage.setItem(RECENT_PROJECTS_KEY, JSON.stringify(next));
  }
  return next;
};
