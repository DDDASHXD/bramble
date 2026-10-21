import {
  createEmptyProject,
  createId,
  trackColorAt,
  type EditorProject,
  type ProjectSettings,
  type Sequence,
  type SequenceAsset,
  type Track,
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

export const makeEmptyTracks = (count = 2): Track[] =>
  Array.from({ length: count }, (_, index) => ({
    id: createId("TrackId"),
    name: `Track ${index + 1}`,
    kind: "mixed" as const,
    order: index,
    visible: true,
    muted: false,
    solo: false,
    locked: false,
    height: 72,
    color: trackColorAt(index),
    items: [],
  }));

export type SequenceSettingsSource = Pick<
  Sequence,
  "width" | "height" | "frameRate" | "sampleRate" | "background" | "transparentBackground"
>;

export const sequenceSettingsFromProject = (
  settings: Pick<
    ProjectSettings,
    "width" | "height" | "frameRate" | "sampleRate" | "background"
  >,
  transparentBackground = false,
): SequenceSettingsSource => ({
  width: settings.width,
  height: settings.height,
  frameRate: settings.frameRate,
  sampleRate: settings.sampleRate,
  background: settings.background,
  transparentBackground,
});

export const sequenceSettingsFromSequence = (
  sequence: Sequence,
): SequenceSettingsSource => ({
  width: sequence.width,
  height: sequence.height,
  frameRate: sequence.frameRate,
  sampleRate: sequence.sampleRate,
  background: sequence.background ?? "#000000",
  transparentBackground: sequence.transparentBackground ?? false,
});

export const makeSequence = (
  name: string,
  settings: SequenceSettingsSource,
): Sequence => ({
  id: createId("SequenceId"),
  name,
  frameRate: settings.frameRate,
  width: settings.width,
  height: settings.height,
  sampleRate: settings.sampleRate,
  background: settings.background,
  transparentBackground: settings.transparentBackground,
  markers: [],
  tracks: makeEmptyTracks(2),
});

export const makeProject = (draft: ProjectDraft): EditorProject => {
  const project = createEmptyProject(createId("ProjectId"), draft.name.trim() || "Untitled project");
  project.settings = { ...project.settings, ...draft };
  const main = makeSequence(
    "Main sequence",
    sequenceSettingsFromProject(draft, false),
  );
  const asset: SequenceAsset = {
    id: createId("AssetId"),
    kind: "sequence",
    parentId: null,
    name: main.name,
    order: 0,
    sequenceId: main.id,
  };
  project.sequences = [main];
  project.assets = [asset];
  return project;
};
