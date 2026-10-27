import type { Paint } from "./paint";
import type {
  AssetId,
  EffectId,
  ItemId,
  JsonValue,
  MarkerId,
  MediaTime,
  ProjectId,
  Rational,
  SequenceId,
  StorageId,
  TimeRange,
  TrackId,
} from "./types";

export const PROJECT_SCHEMA_VERSION = 1;
export interface StorageRef {
  id: StorageId;
  namespace: "source" | "derived" | "project" | "temporary";
  path: string;
  contentHash?: string;
  size?: number;
}
export interface DerivedArtifact {
  kind: "thumbnail" | "waveform" | "proxy" | "preview";
  storage: StorageRef;
  sourceRevision: string;
  disposable: true;
}
export interface MediaMetadata {
  duration?: MediaTime;
  width?: number;
  height?: number;
  frameRate?: Rational;
  sampleRate?: number;
  channels?: number;
  codec?: string;
  mimeType?: string;
}
export interface AssetFolder {
  id: AssetId;
  kind: "folder";
  parentId: AssetId | null;
  name: string;
  order: number;
}
export interface MediaAsset {
  id: AssetId;
  kind: "media";
  parentId: AssetId | null;
  name: string;
  order: number;
  mediaKind: "video" | "audio" | "image" | "gif" | "svg" | "project" | "generated";
  source: StorageRef;
  metadata?: MediaMetadata;
  artifacts: DerivedArtifact[];
  status: "pending" | "ready" | "missing" | "failed";
  error?: string;
  /**
   * Editable vector document for an SVG. Present after the file is opened in
   * the vector workspace. Playback still uses the rewritten SVG blob.
   */
  vectorScene?: VectorScene;
}
/**
 * Shared text/shape/drawing definition shown in the media browser.
 * Timeline instances reference this via `assetId`; content edits update every instance.
 */
export interface GraphicAsset {
  id: AssetId;
  kind: "graphic";
  parentId: AssetId | null;
  name: string;
  order: number;
  graphicKind: "text" | "shape" | "drawing" | "vector";
  text?: TextContent;
  shape?: ShapeGeometry;
  drawing?: PenPath;
  vector?: VectorScene;
}
/**
 * Browser entry for a project sequence. Timeline composition items reference the
 * sequence via `TimelineItem.sequenceId` (and optionally this asset via `assetId`).
 */
export interface SequenceAsset {
  id: AssetId;
  kind: "sequence";
  parentId: AssetId | null;
  name: string;
  order: number;
  sequenceId: SequenceId;
}
export type AssetNode = AssetFolder | MediaAsset | GraphicAsset | SequenceAsset;
export interface Transform2D {
  position: { x: number; y: number };
  scale: { x: number; y: number };
  rotation: number;
  anchor: { x: number; y: number };
}
export interface Keyframe<T extends JsonValue = JsonValue> {
  time: MediaTime;
  value: T;
  easing:
    | "linear"
    | "hold"
    | "ease"
    | "ease-in"
    | "ease-out"
    | "ease-in-out"
    | "spring"
    | "spring-gentle"
    | "spring-bouncy";
}
export type ParameterValue = JsonValue;
export interface EffectInstance {
  id: EffectId;
  definitionId: string;
  definitionVersion: string;
  enabled: boolean;
  parameters: Record<string, ParameterValue>;
  keyframes?: Record<string, Keyframe[]>;
}
export interface TransitionInstance {
  definitionId: string;
  definitionVersion: string;
  duration: MediaTime;
  parameters: Record<string, ParameterValue>;
}
export interface Mask {
  id: string;
  kind: "rect" | "ellipse" | "path";
  inverted: boolean;
  feather: number;
  data: JsonValue;
}
export interface TextStyle {
  fontFamily: string;
  fontSize: number;
  fontWeight: number;
  /**
   * Fill paint. Prefer `{ type: "solid", color }` or a gradient;
   * legacy documents may store a bare `#rrggbb` string — normalize with `normalizePaint`.
   */
  color: Paint | string;
  align: "left" | "center" | "right";
  /** Vertical packing inside a fixed text box. Ignored for auto sizing. */
  verticalAlign?: "top" | "middle" | "bottom";
}
export type TextSizing = "auto" | "fixed";
export interface TextContent {
  content: string;
  style: TextStyle;
  /**
   * `auto` — outer box follows text length and font size (Figma auto width).
   * `fixed` — text wraps inside `boxWidth` × `boxHeight`.
   * Older documents may omit this; treat missing as `auto`.
   */
  sizing?: TextSizing;
  boxWidth?: number;
  boxHeight?: number;
}
export interface ShapeGeometry {
  kind: "rectangle" | "ellipse" | "polygon" | "line";
  data: JsonValue;
}
/** Anchor on a drawing path. `pressure === 0` starts a new subpath after a lift. */
export interface PenPoint {
  x: number;
  y: number;
  pressure?: number;
  /** Outgoing cubic handle, relative to the anchor. */
  handleOut?: { x: number; y: number };
  /** Incoming cubic handle, relative to the anchor. */
  handleIn?: { x: number; y: number };
  /** Independent handles (corner) instead of mirrored smooth. */
  corner?: boolean;
  /** Close the subpath that ends on this anchor. */
  closeSubpath?: boolean;
}
export type BrushKind = "round" | "square" | "soft";
export interface PenPath {
  points: PenPoint[];
  closed: boolean;
  color?: string;
  width?: number;
  brush?: BrushKind;
}

export type VectorStrokeCap = "butt" | "round" | "square";
export type VectorStrokeJoin = "miter" | "round" | "bevel";

export interface VectorStroke {
  paint: Paint;
  width: number;
  cap: VectorStrokeCap;
  join: VectorStrokeJoin;
  dash?: number[];
}

export interface VectorNodeBase {
  id: string;
  name: string;
  parentId: string | null;
  order: number;
  visible: boolean;
  locked: boolean;
  opacity: number;
  transform: Transform2D;
  fill: Paint | null;
  stroke: VectorStroke | null;
}

export interface VectorPathNode extends VectorNodeBase {
  type: "path";
  points: PenPoint[];
  closed: boolean;
  fillRule?: "nonzero" | "evenodd";
}
export interface VectorRectNode extends VectorNodeBase {
  type: "rectangle";
  width: number;
  height: number;
  cornerRadius: number;
}
export interface VectorEllipseNode extends VectorNodeBase {
  type: "ellipse";
  width: number;
  height: number;
}
export interface VectorPolygonNode extends VectorNodeBase {
  type: "polygon";
  width: number;
  height: number;
  sides: number;
}
export interface VectorLineNode extends VectorNodeBase {
  type: "line";
  x2: number;
  y2: number;
}
export interface VectorTextNode extends VectorNodeBase {
  type: "text";
  text: TextContent;
  width: number;
  height: number;
}
export interface VectorImageNode extends VectorNodeBase {
  type: "image";
  assetId: string;
  width: number;
  height: number;
}
export interface VectorGroupNode extends VectorNodeBase {
  type: "group";
}

export type VectorNode =
  | VectorPathNode
  | VectorRectNode
  | VectorEllipseNode
  | VectorPolygonNode
  | VectorLineNode
  | VectorTextNode
  | VectorImageNode
  | VectorGroupNode;

export interface VectorScene {
  width: number;
  height: number;
  nodes: VectorNode[];
}

export interface TimelineItem {
  id: ItemId;
  kind: "clip" | "shape" | "text" | "drawing" | "vector" | "adjustment" | "composition" | "transition";
  name: string;
  range: TimeRange;
  sourceRange?: TimeRange;
  assetId?: AssetId;
  sequenceId?: SequenceId;
  enabled: boolean;
  transform: Transform2D;
  opacity: number;
  blendMode: string;
  effects: EffectInstance[];
  masks: Mask[];
  audio?: { volume: number; muted: boolean; pan: number };
  playbackRate?: number;
  transitionIn?: TransitionInstance;
  transitionOut?: TransitionInstance;
  text?: TextContent;
  shape?: ShapeGeometry;
  drawing?: PenPath;
  vector?: VectorScene;
  /** Property paths map to clip-relative keyframes. */
  keyframes?: Record<string, Keyframe[]>;
}
export interface Track {
  id: TrackId;
  name: string;
  kind: "video" | "audio" | "mixed";
  order: number;
  visible: boolean;
  muted: boolean;
  solo: boolean;
  locked: boolean;
  height: number;
  color?: string;
  /** @deprecated Legacy track-level automation toggle; unused by the Effects panel. */
  keyframesEnabled?: boolean;
  /** @deprecated Legacy clip-envelope lane path; unused by the Effects panel. */
  keyframeLane?: string;
  items: TimelineItem[];
}
export interface Marker {
  id: MarkerId;
  time: MediaTime;
  name: string;
  color?: string;
  duration?: MediaTime;
}
export interface Sequence {
  id: SequenceId;
  name: string;
  frameRate: Rational;
  width: number;
  height: number;
  sampleRate: number;
  /**
   * Fill when `transparentBackground` is false.
   * Prefer a `Paint`; legacy docs may store `#rrggbb` — use `normalizePaint`.
   */
  background: Paint | string;
  /**
   * When true, the sequence clears to transparent so nested compositions do not
   * cover the parent with an opaque plate. Missing on older docs → false.
   */
  transparentBackground: boolean;
  tracks: Track[];
  markers: Marker[];
}
export interface ProjectSettings {
  frameRate: Rational;
  width: number;
  height: number;
  sampleRate: number;
  colorSpace: string;
  background: string;
  defaultDuration: MediaTime;
  snapping: boolean;
  /** Whether the player canvas rulers are visible. Persisted per project. */
  showRulers: boolean;
}
export interface PluginReference {
  id: string;
  version: string;
  state?: JsonValue;
}
export interface EditorProject {
  id: ProjectId;
  schemaVersion: number;
  name: string;
  createdAt: string;
  updatedAt: string;
  revision: number;
  settings: ProjectSettings;
  assets: AssetNode[];
  sequences: Sequence[];
  plugins: PluginReference[];
}

export const defaultTransform = (): Transform2D => ({
  position: { x: 0, y: 0 },
  scale: { x: 1, y: 1 },
  rotation: 0,
  anchor: { x: 0.5, y: 0.5 },
});
export const createEmptyProject = (
  id: ProjectId,
  name: string,
  now = new Date().toISOString(),
): EditorProject => ({
  id,
  schemaVersion: PROJECT_SCHEMA_VERSION,
  name,
  createdAt: now,
  updatedAt: now,
  revision: 0,
  assets: [],
  sequences: [],
  plugins: [],
  settings: {
    frameRate: { numerator: 25, denominator: 1 },
    width: 1920,
    height: 1080,
    sampleRate: 48_000,
    colorSpace: "srgb",
    background: "#000000",
    defaultDuration: { ticks: 5_000_000, timebase: 1_000_000 },
    snapping: true,
    showRulers: true,
  },
});

export const validateProject = (value: unknown): value is EditorProject => {
  if (!value || typeof value !== "object") return false;
  const p = value as Partial<EditorProject>;
  return (
    typeof p.id === "string" &&
    typeof p.name === "string" &&
    p.schemaVersion === PROJECT_SCHEMA_VERSION &&
    Number.isSafeInteger(p.revision) &&
    Array.isArray(p.assets) &&
    Array.isArray(p.sequences) &&
    !!p.settings
  );
};
