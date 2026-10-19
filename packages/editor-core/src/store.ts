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
export type CanvasGuide = {
  id: string;
  orientation: "horizontal" | "vertical";
  /** Sequence pixels; 0 is the clip/frame origin (top-left of the canvas). */
  position: number;
};

export interface SessionState {
  activeSequenceId: SequenceId | null;
  /** Breadcrumb from root sequence to the currently open sequence. */
  sequenceNavStack: SequenceId[];
  /** Last playhead per sequence while navigating nested sequences. */
  playheadBySequenceId: Record<string, MediaTime>;
  selectedItemIds: ItemId[];
  selectedKeyframeIds: string[];
  focusedItemId: ItemId | null;
  focusedTrackId: TrackId | null;
  activeTool: EditorTool;
  playhead: MediaTime;
  timelineZoom: number;
  timelineScroll: { x: number; y: number };
  snapping: boolean;
  showRulers: boolean;
  canvasGuides: CanvasGuide[];
  /**
   * Canvas display scale in CSS pixels per sequence pixel (1 = 100%).
   * Ignored while `canvasFit` is true.
   */
  canvasZoom: number;
  /** When true, the stage fits the sequence in view (centered). */
  canvasFit: boolean;
  /** Pan offset from the centered position, in CSS pixels. */
  canvasPan: { x: number; y: number };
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
  /** Open a sequence for editing (push or jump within the nav stack). */
  openSequence(sequenceId: SequenceId): void;
  /** Pop one level from the sequence nav stack. */
  popSequence(): void;
  /** Jump to a specific index in the sequence nav stack. */
  navigateSequenceStack(index: number): void;
}
export interface EditorStoreOptions {
  project?: EditorProject;
  historyLimit?: number;
  session?: Partial<SessionState>;
  preferences?: Partial<UserPreferences>;
}

const zeroPlayhead = (): MediaTime => ({ ticks: 0, timebase: 1_000_000 });

const defaults = (): Omit<EditorState, "project"> => ({
  session: {
    activeSequenceId: null,
    sequenceNavStack: [],
    playheadBySequenceId: {},
    selectedItemIds: [],
    selectedKeyframeIds: [],
    focusedItemId: null,
    focusedTrackId: null,
    activeTool: "select",
    playhead: zeroPlayhead(),
    timelineZoom: 1,
    timelineScroll: { x: 0, y: 0 },
    snapping: true,
    showRulers: true,
    canvasGuides: [],
    canvasZoom: 1,
    canvasFit: true,
    canvasPan: { x: 0, y: 0 },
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
      const before = previewBase ?? state.project;
      previewBase = null;
      let current = before;
      const events: DomainEvent[] = [];
      for (const command of commands) {
        const result = executeCommand(current, command);
        if (!result.ok) return result;
        current = result.value.project;
        events.push(result.value.event);
      }
      if (commands.length && !opts.transient) {
        const entry = {
          before,
          after: current,
          envelope: envelope(commands[0]!, opts),
        };
        const prior = undoStack.at(-1);
        if (opts.mergeKey && prior?.envelope.mergeKey === opts.mergeKey)
          undoStack[undoStack.length - 1] = { ...entry, before: prior.before };
        else undoStack.push(entry);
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
      } else if (commands.length && opts.transient) {
        setState({
          ...state,
          project: current,
          runtime: { ...state.runtime, dirty: true },
        });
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
      const showRulers = project.settings.showRulers ?? true;
      const normalized =
        project.settings.showRulers === showRulers
          ? project
          : {
              ...project,
              settings: { ...project.settings, showRulers },
            };
      const rootId = normalized.sequences[0]?.id ?? null;
      setState({
        ...state,
        project: normalized,
        canUndo: false,
        canRedo: false,
        session: {
          ...state.session,
          activeSequenceId: rootId,
          sequenceNavStack: rootId ? [rootId] : [],
          playheadBySequenceId: {},
          playhead: zeroPlayhead(),
          selectedItemIds: [],
          selectedKeyframeIds: [],
          focusedItemId: null,
          focusedTrackId: null,
          snapping: normalized.settings.snapping ?? state.session.snapping,
          showRulers,
          playing: false,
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
    openSequence: (sequenceId) => {
      const project = state.project;
      if (!project?.sequences.some((sequence) => sequence.id === sequenceId)) return;
      const session = state.session;
      const currentId = session.activeSequenceId;
      const playheadBySequenceId = { ...session.playheadBySequenceId };
      if (currentId) playheadBySequenceId[currentId] = session.playhead;

      const mainId = project.sequences[0]?.id ?? null;
      const existingIndex = session.sequenceNavStack.indexOf(sequenceId);
      let sequenceNavStack: SequenceId[];
      if (existingIndex >= 0) {
        sequenceNavStack = session.sequenceNavStack.slice(0, existingIndex + 1);
      } else if (session.sequenceNavStack.length > 0) {
        sequenceNavStack = [...session.sequenceNavStack, sequenceId];
      } else if (mainId && mainId !== sequenceId) {
        // Empty stack (e.g. after recovery): keep Main as breadcrumb root.
        sequenceNavStack = [mainId, sequenceId];
      } else {
        sequenceNavStack = [sequenceId];
      }

      setState({
        ...state,
        session: {
          ...session,
          activeSequenceId: sequenceId,
          sequenceNavStack,
          playheadBySequenceId,
          playhead: playheadBySequenceId[sequenceId] ?? zeroPlayhead(),
          selectedItemIds: [],
          selectedKeyframeIds: [],
          focusedItemId: null,
          focusedTrackId: null,
          playing: false,
        },
      });
    },
    popSequence: () => {
      const session = state.session;
      if (session.sequenceNavStack.length <= 1) return;
      store.navigateSequenceStack(session.sequenceNavStack.length - 2);
    },
    navigateSequenceStack: (index) => {
      const session = state.session;
      if (index < 0 || index >= session.sequenceNavStack.length) return;
      const sequenceId = session.sequenceNavStack[index];
      if (!sequenceId) return;
      const currentId = session.activeSequenceId;
      const playheadBySequenceId = { ...session.playheadBySequenceId };
      if (currentId) playheadBySequenceId[currentId] = session.playhead;
      setState({
        ...state,
        session: {
          ...session,
          activeSequenceId: sequenceId,
          sequenceNavStack: session.sequenceNavStack.slice(0, index + 1),
          playheadBySequenceId,
          playhead: playheadBySequenceId[sequenceId] ?? zeroPlayhead(),
          selectedItemIds: [],
          selectedKeyframeIds: [],
          focusedItemId: null,
          focusedTrackId: null,
          playing: false,
        },
      });
    },
  };
  return store;
};
