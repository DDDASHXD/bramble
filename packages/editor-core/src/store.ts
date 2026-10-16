import type { EditorProject } from "./model";
import type { CommandEnvelope, DomainEvent, ProjectCommand } from "./commands";
import { executeCommand } from "./commands";
import type {
  EditorError,
  ItemId,
  JobId,
  MediaTime,
  Result,
  SequenceId,
  TrackId,
} from "./types";
import { editorError, err, ok } from "./types";
import type { EditorServices } from "./services";

export type EditorTool =
  | "select"
  | "track-select"
  | "razor"
  | "trim"
  | "slip"
  | "hand"
  | "zoom"
  | "marker"
  | "shape"
  | "text"
  | "mask"
  | "pen";
export interface PanelLayout {
  browser: number;
  properties: number;
  upper: number;
}
export interface SessionState {
  activeSequenceId: SequenceId | null;
  selectedItemIds: ItemId[];
  selectedKeyframeIds: string[];
  focusedItemId: ItemId | null;
  focusedTrackId: TrackId | null;
  activeTool: EditorTool;
  playhead: MediaTime;
  timelineZoom: number;
  timelineScroll: { x: number; y: number };
  snapping: boolean;
  dragPreview: unknown | null;
  playbackResolution: number;
  playing: boolean;
  loopPlayback: boolean;
}
export interface RuntimeState {
  hydrated: boolean;
  dirty: boolean;
  capabilities: Record<string, boolean>;
  storageUsage?: { usage: number; quota: number };
  mediaEngineAvailable: boolean;
  activeJobs: JobId[];
  errors: EditorError[];
  notifications: Array<{ id: string; message: string }>;
}
export interface UserPreferences {
  shortcuts: Record<string, string>;
  panelLayout: PanelLayout;
  browserView: "grid" | "tree";
  recentProjectIds: string[];
  autoTransition: boolean;
}
export interface EditorState {
  project: EditorProject | null;
  session: SessionState;
  runtime: RuntimeState;
  preferences: UserPreferences;
  canUndo: boolean;
  canRedo: boolean;
}
interface HistoryEntry {
  before: EditorProject;
  after: EditorProject;
  envelope: CommandEnvelope;
}
export interface DispatchOptions {
  mergeKey?: string;
  label?: string;
  transient?: boolean;
}
export type Selector<T> = (state: EditorState) => T;
export type Unsubscribe = () => void;
export interface EditorStore {
  getState(): EditorState;
  getServices(): EditorServices;
  subscribe<T>(
    selector: Selector<T>,
    listener: (value: T, previous: T) => void,
    equals?: (a: T, b: T) => boolean,
  ): Unsubscribe;
  dispatch(command: ProjectCommand, options?: DispatchOptions): Result<DomainEvent>;
  transaction(
    commands: ProjectCommand[],
    options?: DispatchOptions,
  ): Result<DomainEvent[]>;
  preview(mutator: (project: EditorProject) => EditorProject): Result<void>;
  cancelPreview(): void;
  undo(): Result<void>;
  redo(): Result<void>;
  loadProject(project: EditorProject): void;
  updateSession(patch: Partial<SessionState>): void;
  updateRuntime(patch: Partial<RuntimeState>): void;
  updatePreferences(patch: Partial<UserPreferences>): void;
}
export interface EditorStoreOptions {
  project?: EditorProject;
  historyLimit?: number;
  session?: Partial<SessionState>;
  preferences?: Partial<UserPreferences>;
}

const defaults = (): Omit<EditorState, "project"> => ({
  session: {
    activeSequenceId: null,
    selectedItemIds: [],
    selectedKeyframeIds: [],
    focusedItemId: null,
    focusedTrackId: null,
    activeTool: "select",
    playhead: { ticks: 0, timebase: 1_000_000 },
    timelineZoom: 1,
    timelineScroll: { x: 0, y: 0 },
    snapping: true,
    dragPreview: null,
    playbackResolution: 1,
    playing: false,
    loopPlayback: false,
  },
  runtime: {
    hydrated: false,
    dirty: false,
    capabilities: {},
    mediaEngineAvailable: false,
    activeJobs: [],
    errors: [],
    notifications: [],
  },
  preferences: {
    shortcuts: {},
    panelLayout: { browser: 0.24, properties: 0.23, upper: 0.66 },
    browserView: "grid",
    recentProjectIds: [],
    autoTransition: false,
  },
  canUndo: false,
  canRedo: false,
});

export const createEditorStore = (
  services: EditorServices = {},
  options: EditorStoreOptions = {},
): EditorStore => {
  const base = defaults();
  let state: EditorState = {
    ...base,
    project: options.project ?? null,
    session: { ...base.session, ...options.session },
    preferences: { ...base.preferences, ...options.preferences },
  };
  let undoStack: HistoryEntry[] = [],
    redoStack: HistoryEntry[] = [],
    previewBase: EditorProject | null = null;
  const listeners = new Set<() => void>(),
    limit = options.historyLimit ?? 100;
  const emit = () => listeners.forEach((listener) => listener());
  const setState = (next: EditorState) => {
    state = next;
    emit();
  };
  const syncFlags = (next: EditorState) => ({
    ...next,
    canUndo: undoStack.length > 0,
    canRedo: redoStack.length > 0,
  });
  const envelope = (
    command: ProjectCommand,
    opts: DispatchOptions = {},
  ): CommandEnvelope => ({
    id: crypto.randomUUID(),
    command,
    label: opts.label,
    mergeKey: opts.mergeKey,
    timestamp: Date.now(),
  });

  const store: EditorStore = {
    getState: () => state,
    getServices: () => services,
    subscribe: (selector, listener, equals = Object.is) => {
      let previous = selector(state);
      const wrapped = () => {
        const next = selector(state);
        if (!equals(next, previous)) {
          const old = previous;
          previous = next;
          listener(next, old);
        }
      };
      listeners.add(wrapped);
      return () => listeners.delete(wrapped);
    },
    dispatch: (command, opts = {}) => {
      if (!state.project) return err(editorError("NOT_FOUND", "No project is loaded"));
      const before = previewBase ?? state.project;
      previewBase = null;
      const result = executeCommand(before, command);
      if (!result.ok) return result;
      const entry = {
        before,
        after: result.value.project,
        envelope: envelope(command, opts),
      };
      if (!opts.transient) {
        const prior = undoStack.at(-1);
        if (opts.mergeKey && prior?.envelope.mergeKey === opts.mergeKey)
          undoStack[undoStack.length - 1] = { ...entry, before: prior.before };
        else undoStack.push(entry);
        if (undoStack.length > limit) undoStack.shift();
        redoStack = [];
      }
      setState(
        syncFlags({
          ...state,
          project: result.value.project,
          runtime: { ...state.runtime, dirty: true },
        }),
      );
      services.events?.publish(result.value.event);
      return ok(result.value.event);
    },
    transaction: (commands, opts = {}) => {
      if (!state.project) return err(editorError("NOT_FOUND", "No project is loaded"));
      const before = state.project;
      let current = before;
      const events: DomainEvent[] = [];
      for (const command of commands) {
        const result = executeCommand(current, command);
        if (!result.ok) return result;
        current = result.value.project;
        events.push(result.value.event);
      }
      if (commands.length) {
        undoStack.push({
          before,
          after: current,
          envelope: envelope(commands[0]!, opts),
        });
        if (undoStack.length > limit) undoStack.shift();
        redoStack = [];
        setState(
          syncFlags({
            ...state,
            project: current,
            runtime: { ...state.runtime, dirty: true },
          }),
        );
        events.forEach((event) => services.events?.publish(event));
      }
      return ok(events);
    },
    preview: (mutator) => {
      if (!state.project) return err(editorError("NOT_FOUND", "No project is loaded"));
      previewBase ??= state.project;
      setState({ ...state, project: mutator(previewBase) });
      return ok(undefined);
    },
    cancelPreview: () => {
      if (previewBase) {
        const project = previewBase;
        previewBase = null;
        setState({ ...state, project });
      }
    },
    undo: () => {
      const entry = undoStack.pop();
      if (!entry) return err(editorError("NOT_FOUND", "Nothing to undo"));
      redoStack.push(entry);
      setState(
        syncFlags({
          ...state,
          project: entry.before,
          runtime: { ...state.runtime, dirty: true },
        }),
      );
      return ok(undefined);
    },
    redo: () => {
      const entry = redoStack.pop();
      if (!entry) return err(editorError("NOT_FOUND", "Nothing to redo"));
      undoStack.push(entry);
      setState(
        syncFlags({
          ...state,
          project: entry.after,
          runtime: { ...state.runtime, dirty: true },
        }),
      );
      return ok(undefined);
    },
    loadProject: (project) => {
      undoStack = [];
      redoStack = [];
      previewBase = null;
      setState({
        ...state,
        project,
        canUndo: false,
        canRedo: false,
        session: {
          ...state.session,
          activeSequenceId: project.sequences[0]?.id ?? null,
          selectedItemIds: [],
          selectedKeyframeIds: [],
          focusedItemId: null,
          focusedTrackId: null,
        },
        runtime: { ...state.runtime, hydrated: true, dirty: false },
      });
    },
    updateSession: (patch) =>
      setState({ ...state, session: { ...state.session, ...patch } }),
    updateRuntime: (patch) =>
      setState({ ...state, runtime: { ...state.runtime, ...patch } }),
    updatePreferences: (patch) =>
      setState({ ...state, preferences: { ...state.preferences, ...patch } }),
  };
  return store;
};
