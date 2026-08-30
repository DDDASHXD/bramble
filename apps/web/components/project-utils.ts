import {
  createEmptyProject,
  createId,
  type EditorProject,
  type ProjectSettings,
  type Sequence,
} from "@workspace/editor-core";

export type ProjectDraft = Pick<
  ProjectSettings,
  "width" | "height" | "frameRate" | "sampleRate" | "colorSpace" | "background" | "snapping"
> & { name: string };

export const defaultProjectDraft = (): ProjectDraft => ({
  name: "Untitled project",
  width: 1920,
  height: 1080,
  frameRate: { numerator: 25, denominator: 1 },
  sampleRate: 48_000,
  colorSpace: "srgb",
  background: "#000000",
  snapping: true,
});

export const makeProject = (draft: ProjectDraft): EditorProject => {
  const project = createEmptyProject(createId("ProjectId"), draft.name.trim() || "Untitled project");
  project.settings = { ...project.settings, ...draft };
  const sequence: Sequence = {
    id: createId("SequenceId"),
    name: "Main sequence",
    frameRate: draft.frameRate,
    width: draft.width,
    height: draft.height,
    sampleRate: draft.sampleRate,
    markers: [],
    tracks: [
      { id: createId("TrackId"), name: "Track 1", kind: "mixed", order: 0, visible: true, muted: false, solo: false, locked: false, height: 72, items: [] },
      { id: createId("TrackId"), name: "Track 2", kind: "mixed", order: 1, visible: true, muted: false, solo: false, locked: false, height: 72, items: [] },
    ],
  };
  project.sequences = [sequence];
  return project;
};
