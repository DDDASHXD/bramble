"use client";
import React from "react";
import {
  matchesShortcut,
  type ShortcutId,
} from "@/lib/keyboard-shortcuts";
import { ShortcutLabel } from "../shortcut-label";
import {
  PlusIcon,
  ScissorsIcon,
  Trash2Icon,
  ZoomInIcon,
  ZoomOutIcon,
  TypeIcon,
  ShapesIcon,
  PencilIcon,
  CircleIcon,
  SquareIcon,
  RectangleHorizontalIcon,
  TriangleIcon,
  PentagonIcon,
  MousePointer2Icon,
  ArrowRightIcon,
  PencilIcon as RenameIcon,
  ArrowUpIcon,
  ArrowDownIcon,
  CopyIcon,
  Volume2Icon,
  VolumeXIcon,
  EyeIcon,
  EyeOffIcon,
  AudioLinesIcon,
  BlendIcon,
  ClapperboardIcon,
  LockIcon,
  UnlockIcon,
} from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import { Input } from "@workspace/ui/components/input";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@workspace/ui/components/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@workspace/ui/components/alert-dialog";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuGroup,
  ContextMenuItem,
  ContextMenuLabel,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuTrigger,
} from "@workspace/ui/components/context-menu";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
  type Modifier,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@workspace/ui/components/tooltip";
import {
  createId,
  evaluateKeyframes,
  keyframePointId,
  secondsToTime,
  selectActiveSequence,
  sequenceDuration,
  timeToSeconds,
  type ItemId,
  type Track,
  type TrackId,
  type AssetId,
  type ProjectCommand,
  type Keyframe,
  type TimelineItem,
  type MarkerId,
  type SessionState,
  type AssetNode,
} from "@workspace/editor-core";
import { useEditorSelector, useEditorStore } from "@workspace/editor-core/react";
import AppPane from "../app-pane";
import { rememberMediaPasteFocus } from "@/lib/clipboard-media";
import { buildTimelineRulerTicks } from "@/lib/timecode";
import { useMediaWorkflow } from "../media-workflow";
import AudioMeter from "./audio-meter";
import SequenceTabs from "./sequence-tabs";
import { cn } from "@workspace/ui/lib/utils";
import {
  TRANSITION_DRAG_TYPE,
  TRANSITIONS_ENABLED,
  autoTransitionCommands,
  createTransitionItem,
  hasDragType,
  isTransitionItem,
  overlapSeconds,
  parseTransitionDrag,
  DEFAULT_TRANSITION_SECONDS,
  commandsForRemovingItems,
  stripAllTransitionCommands,
} from "@/lib/transitions";
import {
  createEffectInstance,
  getEffectDefinition,
  isEffectDrag,
  parseEffectDrag,
} from "@/lib/effects";
import { TransitionLines } from "./transition-lines";
import { ZoomScrollbar } from "../zoom-scrollbar";
import {
  normalizeWheelDelta,
  zoomFactorFromWheelDelta,
} from "@/lib/wheel";

const HEADER = 144;
const TIMELINE_PPS_BASE = 80;
const TIMELINE_ZOOM_MIN = 0.5;
const TIMELINE_ZOOM_MAX = 4;
const sessionEqualsIgnoringPlayhead = (a: SessionState, b: SessionState) =>
  a.activeSequenceId === b.activeSequenceId &&
  a.sequenceOpenTabs === b.sequenceOpenTabs &&
  a.selectedItemIds === b.selectedItemIds &&
  a.selectedKeyframeIds === b.selectedKeyframeIds &&
  a.focusedItemId === b.focusedItemId &&
  a.focusedTrackId === b.focusedTrackId &&
  a.activeTool === b.activeTool &&
  a.timelineZoom === b.timelineZoom &&
  a.timelineScroll === b.timelineScroll &&
  a.snapping === b.snapping &&
  a.dragPreview === b.dragPreview &&
  a.playbackResolution === b.playbackResolution &&
  a.playing === b.playing &&
  a.loopPlayback === b.loopPlayback;

const RULER_HEIGHT_CLASS = "h-8";

const TimelinePlayhead = ({ pixelsPerSecond }: { pixelsPerSecond: number }) => {
  const playhead = useEditorSelector((state) => state.session.playhead);
  return (
    <div
      className="pointer-events-none absolute inset-y-0 z-40"
      style={{ left: HEADER + timeToSeconds(playhead) * pixelsPerSecond }}
    >
      <div
        className={cn(
          "sticky top-0 z-40 flex w-0 items-end justify-center pb-px",
          RULER_HEIGHT_CLASS,
        )}
      >
        <span
          className="block border-x-[5px] border-t-[8px] border-x-transparent border-t-primary drop-shadow-sm"
          style={{ width: 0, height: 0 }}
        />
      </div>
      <div className="absolute top-0 bottom-0 w-px -translate-x-1/2 bg-primary" />
    </div>
  );
};

const TimelineSnapGuide = ({
  time,
  pixelsPerSecond,
}: {
  time: number;
  pixelsPerSecond: number;
}) => (
  <div
    className="pointer-events-none absolute inset-y-0 z-50 w-px -translate-x-1/2 bg-fuchsia-400"
    style={{ left: HEADER + time * pixelsPerSecond }}
    aria-hidden
  />
);
const CLIP_DRAG_THRESHOLD = 5;
const MARKER_DRAG_THRESHOLD = 3;
const NEW_TRACK_HOVER_MS = 250;
const TRACK_HEIGHT_DEFAULT = 72;
const TRACK_HEIGHT_MIN = 40;
const TRACK_HEIGHT_MAX = 160;
const TRACK_COLORS = [
  "#0ea5e9",
  "#6366f1",
  "#8b5cf6",
  "#d946ef",
  "#f43f5e",
  "#f97316",
  "#eab308",
  "#22c55e",
];
const trackSwatch = (color: string | undefined, index: number): string =>
  color ?? TRACK_COLORS[index % TRACK_COLORS.length] ?? TRACK_COLORS[0]!;
const clipFillColor = (hex: string, transition = false) =>
  `color-mix(in srgb, ${hex} calc(var(--timeline-clip-${transition ? "transition-fill" : "fill"}) * 100%), var(--background))`;
const MARKER_COLORS = [
  "#eab308",
  "#f97316",
  "#ef4444",
  "#ec4899",
  "#8b5cf6",
  "#3b82f6",
  "#06b6d4",
  "#22c55e",
];
const restrictTrackToVerticalAxis: Modifier = ({ transform }) => ({
  ...transform,
  x: 0,
});

const TrackResizeHandle = ({
  edge,
  label,
  onPointerDown,
  onDoubleClick,
}: {
  edge: "top" | "bottom";
  label: string;
  onPointerDown: (event: React.PointerEvent<HTMLDivElement>) => void;
  onDoubleClick: (event: React.MouseEvent<HTMLDivElement>) => void;
}) => (
  <div
    data-track-resize
    role="separator"
    aria-label={label}
    aria-orientation="horizontal"
    className={`group absolute inset-x-0 z-30 h-1.5 cursor-row-resize touch-none ${
      edge === "top" ? "top-0" : "bottom-0"
    }`}
    onPointerDown={onPointerDown}
    onDoubleClick={onDoubleClick}
  >
    <span className="absolute inset-x-0 top-1/2 h-0.5 -translate-y-1/2 bg-transparent transition-colors group-hover:bg-primary/50 group-active:bg-primary" />
  </div>
);

/* dnd-kit exposes callback refs and reactive transform values as one hook result. */
/* eslint-disable react-hooks/refs */
const SortableTrackRow = ({
  id,
  height,
  name,
  focused,
  onFocusTrack,
  children,
}: {
  id: TrackId;
  height: number;
  name: string;
  focused: boolean;
  onFocusTrack: () => void;
  children: (
    sortable: Pick<
      ReturnType<typeof useSortable>,
      "attributes" | "listeners" | "setActivatorNodeRef" | "isDragging"
    >,
  ) => React.ReactNode;
}) => {
  const sortable = useSortable({ id });
  return (
    <div
      ref={sortable.setNodeRef}
      tabIndex={0}
      role="group"
      aria-label={name}
      aria-current={focused ? "true" : undefined}
      data-timeline-track={id}
      data-focused-track={focused ? "" : undefined}
      className={`flex shrink-0 border-b border-border outline-none ${
        sortable.isDragging
          ? "relative z-40 opacity-90 shadow-2xl ring-1 ring-primary"
          : focused
            ? "ring-1 ring-inset ring-primary"
            : ""
      } focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring`}
      style={{
        height,
        transform: CSS.Transform.toString(sortable.transform),
        transition: sortable.transition,
      }}
      onFocus={onFocusTrack}
      onPointerDownCapture={onFocusTrack}
    >
      {children(sortable)}
    </div>
  );
};
/* eslint-enable react-hooks/refs */

const AudioWaveformPreview = ({
  peaks,
  samplesPerSecond,
  sourceStart,
  playbackRate,
  pixelsPerSecond,
  volume,
  volumeKeyframes,
  muted,
}: {
  peaks: Float32Array;
  samplesPerSecond: number;
  sourceStart: number;
  playbackRate: number;
  pixelsPerSecond: number;
  volume: number;
  volumeKeyframes?: Keyframe[];
  muted: boolean;
}) => {
  const canvas = React.useRef<HTMLCanvasElement>(null);
  React.useLayoutEffect(() => {
    const element = canvas.current;
    if (!element) return;
    const draw = () => {
      const bounds = element.getBoundingClientRect();
      const ratio = window.devicePixelRatio || 1;
      element.width = Math.max(1, Math.round(bounds.width * ratio));
      element.height = Math.max(1, Math.round(bounds.height * ratio));
      const context = element.getContext("2d");
      if (!context) return;
      context.clearRect(0, 0, element.width, element.height);
      context.fillStyle =
        getComputedStyle(element)
          .getPropertyValue("--timeline-clip-waveform")
          .trim() || "rgba(255,255,255,.42)";
      const center = element.height / 2;
      for (let x = 0; x < element.width; x += Math.max(1, Math.round(ratio))) {
        const timelineTime = x / ratio / pixelsPerSecond;
        const sourceTime = sourceStart + timelineTime * playbackRate;
        const evaluatedVolume = evaluateKeyframes(volumeKeyframes, timelineTime);
        const gain = muted
          ? 0
          : Math.max(0, typeof evaluatedVolume === "number" ? evaluatedVolume : volume);
        const peak =
          peaks[
            Math.min(
              peaks.length - 1,
              Math.max(0, Math.floor(sourceTime * samplesPerSecond)),
            )
          ] ?? 0;
        const amplitude = Math.min(center, peak * gain * center);
        context.fillRect(
          x,
          center - amplitude,
          Math.max(1, ratio),
          Math.max(1, amplitude * 2),
        );
      }
    };
    draw();
    const observer = new ResizeObserver(draw);
    observer.observe(element);
    const themeObserver = new MutationObserver(draw);
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    });
    return () => {
      observer.disconnect();
      themeObserver.disconnect();
    };
  }, [
    muted,
    peaks,
    pixelsPerSecond,
    playbackRate,
    samplesPerSecond,
    sourceStart,
    volume,
    volumeKeyframes,
  ]);
  return (
    <canvas
      ref={canvas}
      className="pointer-events-none absolute inset-1 z-[1] h-[calc(100%-0.5rem)] w-[calc(100%-0.5rem)]"
    />
  );
};

const ClipFace = ({
  item,
  showThumbnail,
  pixelsPerSecond,
  thumbnail,
  waveform,
}: {
  item: TimelineItem;
  showThumbnail: boolean;
  pixelsPerSecond: number;
  thumbnail?: string;
  waveform?: { peaks: Float32Array; samplesPerSecond: number };
}) => {
  const hasThumb = Boolean(showThumbnail && thumbnail);
  return (
    <>
      {hasThumb && (
        <div className="pointer-events-none absolute bottom-1 left-1 top-1 z-0 aspect-video max-w-[4.5rem] overflow-hidden rounded-sm bg-black/40">
          {/* Blob/data URLs are local runtime media and cannot use next/image. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={thumbnail} alt="" className="size-full object-cover" />
        </div>
      )}
      {waveform && (
        <AudioWaveformPreview
          peaks={waveform.peaks}
          samplesPerSecond={waveform.samplesPerSecond}
          sourceStart={timeToSeconds(item.sourceRange?.start ?? secondsToTime(0))}
          playbackRate={item.playbackRate ?? 1}
          pixelsPerSecond={pixelsPerSecond}
          volume={item.audio?.volume ?? 1}
          volumeKeyframes={item.keyframes?.["audio.volume"]}
          muted={item.audio?.muted ?? false}
        />
      )}
      <p
        className={`pointer-events-none relative z-[2] truncate pr-3 pt-1.5 text-[10px] font-medium leading-tight text-[color:var(--timeline-clip-ink)] ${hasThumb ? "pl-[4.75rem]" : "pl-3"}`}
      >
        {item.name}
      </p>
      <p
        className={`pointer-events-none relative z-[2] text-[8px] leading-tight text-[color:var(--timeline-clip-ink-muted)] ${hasThumb ? "pl-[4.75rem]" : "pl-3"}`}
      >
        {timeToSeconds(item.range.duration).toFixed(1)}s
      </p>
    </>
  );
};

const NewTrackClipGhosts = ({
  drag,
  tracks,
  pixelsPerSecond,
}: {
  drag: {
    anchorStart: number;
    previewStart: number;
    items: Array<{
      itemId: ItemId;
      trackId: TrackId;
      start: number;
      duration: number;
      kind: TimelineItem["kind"];
    }>;
  };
  tracks: Track[];
  pixelsPerSecond: number;
}) => (
  <div className="pointer-events-none absolute top-0 right-0 bottom-0 left-36 z-20">
    {drag.items.map((draggedItem) => {
      const sourceIndex = tracks.findIndex(
        (candidate) => candidate.id === draggedItem.trackId,
      );
      const sourceTrack = sourceIndex >= 0 ? tracks[sourceIndex] : undefined;
      const sourceItem = sourceTrack?.items.find(
        (candidate) => candidate.id === draggedItem.itemId,
      );
      const previewStart =
        draggedItem.start + drag.previewStart - drag.anchorStart;
      return (
        <div
          key={draggedItem.itemId}
          className="absolute top-0.5 h-4 max-h-[calc(100%-4px)] overflow-hidden rounded border border-primary shadow-sm"
          style={{
            left: previewStart * pixelsPerSecond,
            width: Math.max(18, draggedItem.duration * pixelsPerSecond),
            backgroundColor: clipFillColor(
              trackSwatch(sourceTrack?.color, Math.max(0, sourceIndex)),
              draggedItem.kind === "transition",
            ),
          }}
        >
          <p className="truncate px-1.5 text-[9px] font-medium leading-4 text-[color:var(--timeline-clip-ink)]">
            {sourceItem?.name ?? "Clip"}
          </p>
        </div>
      );
    })}
  </div>
);

export default function Timeline() {
  const store = useEditorStore();
  const sequence = useEditorSelector(selectActiveSequence);
  const session = useEditorSelector((s) => s.session, sessionEqualsIgnoringPlayhead);
  const autoTransition = useEditorSelector((s) => s.preferences.autoTransition);
  const {
    addAssetToTimeline,
    addTrack,
    armTextTool,
    armPenTool,
    armShapeTool,
    shapeToolPreset,
    removeSelected,
    splitSelected,
    duplicateSelected,
    importFiles,
    assets,
    separateAudio,
    nestSelectionIntoNewSequence,
  } = useMediaWorkflow();
  const hasSequenceTabs = session.sequenceOpenTabs.length > 0;
  const [shapeMenu, setShapeMenu] = React.useState(false);
  const [drag, setDrag] = React.useState<{
    anchorItemId: ItemId;
    anchorTrackId: TrackId;
    anchorStart: number;
    items: Array<{
      itemId: ItemId;
      trackId: TrackId;
      start: number;
      duration: number;
      kind: TimelineItem["kind"];
    }>;
    offset: number;
    targetTrackId: TrackId;
    previewStart: number;
  } | null>(null);
  const [activeSnapGuide, setActiveSnapGuide] = React.useState<number | null>(null);
  const [transitionPreview, setTransitionPreview] = React.useState<{
    trackId: TrackId;
    start: number;
    duration: number;
  } | null>(null);
  const [assetPreview, setAssetPreview] = React.useState<{
    assetId?: AssetId;
    trackId: TrackId;
    start: number;
    duration: number;
    files?: File[];
  } | null>(null);
  /** Clip highlighted while dragging a video effect onto the timeline. */
  const [effectDropTargetId, setEffectDropTargetId] =
    React.useState<ItemId | null>(null);
  const [newTrackIndex, setNewTrackIndex] = React.useState<number | null>(null);
  const [renameTrack, setRenameTrack] = React.useState<{
    id: TrackId;
    name: string;
  } | null>(null);
  const [renameName, setRenameName] = React.useState("");
  const [deleteTrack, setDeleteTrack] = React.useState<{
    id: TrackId;
    name: string;
  } | null>(null);
  const [renameMarker, setRenameMarker] = React.useState<{
    id: MarkerId;
    name: string;
  } | null>(null);
  const [markerName, setMarkerName] = React.useState("");
  const [markerMenu, setMarkerMenu] = React.useState<{
    id: MarkerId;
    x: number;
    y: number;
  } | null>(null);
  const timelineContent = React.useRef<HTMLDivElement>(null);
  const timelinePane = React.useRef<HTMLDivElement>(null);
  const markerRuler = React.useRef<HTMLDivElement>(null);
  const pendingTimelineScrollLeft = React.useRef<number | null>(null);
  const [timelineScrollLeft, setTimelineScrollLeft] = React.useState(0);
  const [timelineViewportWidth, setTimelineViewportWidth] = React.useState(0);
  const selectedKeyframes = session.selectedKeyframeIds;
  const setSelectedKeyframes = React.useCallback(
    (next: string[] | ((current: string[]) => string[])) => {
      const current = store.getState().session.selectedKeyframeIds;
      store.updateSession({
        selectedKeyframeIds: typeof next === "function" ? next(current) : next,
      });
    },
    [store],
  );
  const newTrackTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const internalNewTrackIndex = React.useRef<number | null>(null);
  const pendingNewTrackIndex = React.useRef<number | null>(null);
  const lastPointerRef = React.useRef({ x: 0, y: 0 });
  const orderedTracks = React.useMemo(
    () => [...(sequence?.tracks ?? [])].sort((a, b) => a.order - b.order),
    [sequence],
  );
  React.useEffect(() => {
    if (!markerMenu) return;
    const close = (event: PointerEvent) => {
      if (!(event.target as HTMLElement).closest("[data-marker-menu]"))
        setMarkerMenu(null);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMarkerMenu(null);
    };
    window.addEventListener("pointerdown", close);
    window.addEventListener("keydown", escape);
    return () => {
      window.removeEventListener("pointerdown", close);
      window.removeEventListener("keydown", escape);
    };
  }, [markerMenu]);
  const deleteSelectedKeyframes = React.useCallback(() => {
    if (!sequence || !selectedKeyframes.length) return false;
    const selected = new Set(selectedKeyframes);
    const commands: ProjectCommand[] = [];
    for (const track of sequence.tracks)
      for (const item of track.items) {
        let changed = false;
        const entries = Object.entries(item.keyframes ?? {}).flatMap(
          ([path, frames]) => {
            const remaining = frames.filter((frame) => {
              const key = keyframePointId(item.id, path, frame.time);
              if (!selected.has(key)) return true;
              changed = true;
              return false;
            });
            return remaining.length ? [[path, remaining] as const] : [];
          },
        );
        if (changed)
          commands.push({
            type: "item/update",
            sequenceId: sequence.id,
            trackId: track.id,
            itemId: item.id,
            patch: {
              keyframes: entries.length ? Object.fromEntries(entries) : undefined,
            },
          });
      }
    if (commands.length) store.transaction(commands, { label: "Delete keyframes" });
    setSelectedKeyframes([]);
    return commands.length > 0;
  }, [selectedKeyframes, sequence, setSelectedKeyframes, store]);
  const refreshAutoTransitions = React.useCallback(() => {
    const current = store.getState();
    const active = current.project?.sequences.find(
      (candidate) => candidate.id === current.session.activeSequenceId,
    );
    if (!active) return;
    if (!TRANSITIONS_ENABLED) {
      const commands = stripAllTransitionCommands(active);
      for (const command of commands)
        store.dispatch(command, { transient: true, label: "Remove transitions" });
      if (commands.length) {
        const removed = new Set(
          commands
            .filter((command) => command.type === "item/remove")
            .map((command) => command.itemId),
        );
        if (removed.size) {
          const selectedItemIds = current.session.selectedItemIds.filter(
            (id) => !removed.has(id),
          );
          store.updateSession({
            selectedItemIds,
            focusedItemId:
              current.session.focusedItemId &&
              removed.has(current.session.focusedItemId)
                ? (selectedItemIds[0] ?? null)
                : current.session.focusedItemId,
          });
        }
      }
      return;
    }
    if (!autoTransition) return;
    const commands = autoTransitionCommands(active);
    if (commands.length)
      store.transaction(commands, { label: "Update automatic transitions" });
  }, [autoTransition, store]);
  React.useEffect(() => {
    if (!TRANSITIONS_ENABLED) refreshAutoTransitions();
  }, [sequence?.id, refreshAutoTransitions]);
  const trackSensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const reorderTracks = React.useCallback(
    (event: DragEndEvent) => {
      if (!sequence || event.active.id === event.over?.id) return;
      const from = orderedTracks.findIndex((track) => track.id === event.active.id);
      const to = orderedTracks.findIndex((track) => track.id === event.over?.id);
      if (from < 0 || to < 0) return;
      const reordered = arrayMove(orderedTracks, from, to);
      store.transaction(
        reordered.map((track, order) => ({
          type: "track/update" as const,
          sequenceId: sequence.id,
          trackId: track.id,
          patch: { order },
        })),
        { label: "Reorder tracks" },
      );
    },
    [orderedTracks, sequence, store],
  );
  const moveTrack = React.useCallback(
    (trackId: TrackId, direction: -1 | 1) => {
      if (!sequence) return;
      const from = orderedTracks.findIndex((track) => track.id === trackId);
      const to = Math.max(0, Math.min(orderedTracks.length - 1, from + direction));
      if (from < 0 || from === to) return;
      const reordered = arrayMove(orderedTracks, from, to);
      store.transaction(
        reordered.map((track, order) => ({
          type: "track/update" as const,
          sequenceId: sequence.id,
          trackId: track.id,
          patch: { order },
        })),
        { label: "Reorder tracks" },
      );
    },
    [orderedTracks, sequence, store],
  );
  const requestDeleteTrack = React.useCallback(
    (track: Track, shiftHeld: boolean) => {
      if (!sequence || orderedTracks.length === 1) return;
      if (shiftHeld || track.items.length === 0) {
        store.dispatch({
          type: "track/remove",
          sequenceId: sequence.id,
          trackId: track.id,
        });
        return;
      }
      setDeleteTrack({ id: track.id, name: track.name });
    },
    [orderedTracks.length, sequence, store],
  );
  const beginTrackResize = React.useCallback(
    (
      event: React.PointerEvent<HTMLDivElement>,
      track: Track,
      edge: "top" | "bottom",
    ) => {
      if (event.button !== 0 || event.detail >= 2 || !sequence) return;
      event.preventDefault();
      event.stopPropagation();
      const originY = event.clientY;
      const originHeight = track.height;
      const originScroll = timelinePane.current?.scrollTop ?? 0;
      const minHeight = TRACK_HEIGHT_MIN;
      const mergeKey = `track-height:${track.id}:${event.timeStamp}`;
      const move = (moveEvent: PointerEvent) => {
        const delta =
          edge === "bottom"
            ? moveEvent.clientY - originY
            : originY - moveEvent.clientY;
        const nextHeight = Math.round(
          Math.min(TRACK_HEIGHT_MAX, Math.max(minHeight, originHeight + delta)),
        );
        store.dispatch(
          {
            type: "track/update",
            sequenceId: sequence.id,
            trackId: track.id,
            patch: { height: nextHeight },
          },
          { mergeKey },
        );
        if (edge === "top") {
          const pane = timelinePane.current;
          if (pane) pane.scrollTop = originScroll + (nextHeight - originHeight);
        }
      };
      const stop = () => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", stop);
        window.removeEventListener("pointercancel", stop);
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", stop);
      window.addEventListener("pointercancel", stop);
    },
    [sequence, store],
  );
  const resetTrackHeight = React.useCallback(
    (event: React.MouseEvent<HTMLDivElement>, track: Track, edge: "top" | "bottom") => {
      if (!sequence || track.height === TRACK_HEIGHT_DEFAULT) return;
      event.preventDefault();
      event.stopPropagation();
      const originScroll = timelinePane.current?.scrollTop ?? 0;
      store.dispatch({
        type: "track/update",
        sequenceId: sequence.id,
        trackId: track.id,
        patch: { height: TRACK_HEIGHT_DEFAULT },
      });
      if (edge === "top") {
        const pane = timelinePane.current;
        if (pane) pane.scrollTop = originScroll + (TRACK_HEIGHT_DEFAULT - track.height);
      }
    },
    [sequence, store],
  );
  const zoom = Math.max(TIMELINE_ZOOM_MIN, session.timelineZoom);
  const pps = TIMELINE_PPS_BASE * zoom;
  const sequenceFps = sequence
    ? sequence.frameRate.numerator / Math.max(1, sequence.frameRate.denominator)
    : 25;
  const duration =
    Math.max(
      15,
      ...(sequence?.tracks.flatMap((t) =>
        t.items.map(
          (i) => timeToSeconds(i.range.start) + timeToSeconds(i.range.duration),
        ),
      ) ?? [0]),
      ...(sequence?.markers.map((marker) => timeToSeconds(marker.time)) ?? [0]),
    ) + 2;
  const width = duration * pps;
  const rulerTicks = buildTimelineRulerTicks(duration, pps, sequenceFps);
  React.useEffect(() => {
    const pane = timelinePane.current;
    if (!pane) return;
    const update = () => setTimelineViewportWidth(pane.clientWidth);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(pane);
    return () => observer.disconnect();
  }, [sequence?.id]);
  React.useEffect(() => {
    const pane = timelinePane.current;
    if (!pane) return;
    const onWheel = (event: WheelEvent) => {
      const wheel = normalizeWheelDelta(event);
      if (event.ctrlKey || event.metaKey) {
        event.preventDefault();
        event.stopPropagation();
        const currentZoom = Math.max(
          TIMELINE_ZOOM_MIN,
          store.getState().session.timelineZoom,
        );
        const nextZoom = Math.min(
          TIMELINE_ZOOM_MAX,
          Math.max(
            TIMELINE_ZOOM_MIN,
            currentZoom * zoomFactorFromWheelDelta(wheel.deltaY),
          ),
        );
        if (Math.abs(nextZoom - currentZoom) < 0.0001) return;
        const rect = pane.getBoundingClientRect();
        const pointerX = Math.max(HEADER, event.clientX - rect.left);
        const currentPps = TIMELINE_PPS_BASE * currentZoom;
        const timeAtPointer =
          (pane.scrollLeft + pointerX - HEADER) / currentPps;
        const nextPps = TIMELINE_PPS_BASE * nextZoom;
        const nextScrollLeft = Math.max(
          0,
          timeAtPointer * nextPps - (pointerX - HEADER),
        );
        pendingTimelineScrollLeft.current = nextScrollLeft;
        store.updateSession({
          timelineZoom: nextZoom,
          timelineScroll: { x: nextScrollLeft, y: pane.scrollTop },
        });
        return;
      }
      if (wheel.deltaX === 0 && wheel.deltaY === 0) return;
      event.preventDefault();
      pane.scrollLeft += wheel.deltaX;
      pane.scrollTop += wheel.deltaY;
      setTimelineScrollLeft(pane.scrollLeft);
    };
    pane.addEventListener("wheel", onWheel, { passive: false });
    return () => pane.removeEventListener("wheel", onWheel);
  }, [store]);
  React.useLayoutEffect(() => {
    const pane = timelinePane.current;
    if (!pane || pendingTimelineScrollLeft.current === null) return;
    pane.scrollLeft = pendingTimelineScrollLeft.current;
    setTimelineScrollLeft(pane.scrollLeft);
    pendingTimelineScrollLeft.current = null;
  }, [zoom, width]);
  const timelineViewportPx = Math.max(1, timelineViewportWidth - HEADER);
  const timelineViewStart = timelineScrollLeft / pps;
  const timelineViewSize = timelineViewportPx / pps;
  const timelineMinViewSize =
    timelineViewportPx / (TIMELINE_PPS_BASE * TIMELINE_ZOOM_MAX);
  const timelineMaxViewSize =
    timelineViewportPx / (TIMELINE_PPS_BASE * TIMELINE_ZOOM_MIN);
  const applyTimelineView = React.useCallback(
    (viewStart: number, viewSize: number) => {
      const pane = timelinePane.current;
      if (!pane) return;
      const viewportPx = Math.max(1, pane.clientWidth - HEADER);
      const nextZoom = Math.min(
        TIMELINE_ZOOM_MAX,
        Math.max(TIMELINE_ZOOM_MIN, viewportPx / (viewSize * TIMELINE_PPS_BASE)),
      );
      const nextPps = TIMELINE_PPS_BASE * nextZoom;
      const actualViewSize = viewportPx / nextPps;
      const maxStart = Math.max(0, duration - actualViewSize);
      const nextStart = Math.min(Math.max(0, viewStart), maxStart);
      const scrollLeft = nextStart * nextPps;
      if (Math.abs(nextZoom - zoom) < 0.0001) {
        pane.scrollLeft = scrollLeft;
        setTimelineScrollLeft(pane.scrollLeft);
        store.updateSession({
          timelineScroll: { x: pane.scrollLeft, y: pane.scrollTop },
        });
        return;
      }
      pendingTimelineScrollLeft.current = scrollLeft;
      store.updateSession({
        timelineZoom: nextZoom,
        timelineScroll: { x: scrollLeft, y: pane.scrollTop },
      });
    },
    [duration, store, zoom],
  );
  const placeTransition = (
    trackId: TrackId,
    start: number,
    definitionId: ReturnType<typeof parseTransitionDrag>,
  ) => {
    if (!TRANSITIONS_ENABLED || !sequence || !definitionId) return;
    const item = createTransitionItem(
      definitionId,
      start,
      DEFAULT_TRANSITION_SECONDS,
    );
    store.transaction(
      [
        {
          type: "item/add",
          sequenceId: sequence.id,
          trackId,
          item,
        },
      ],
      { label: `Place ${item.name}` },
    );
    store.updateSession({
      selectedItemIds: [item.id],
      focusedItemId: item.id,
      focusedTrackId: trackId,
    });
  };
  const dropTransitionAt = (
    event: React.DragEvent,
    track: Track,
    boundsLeft: number,
  ) => {
    const definitionId = parseTransitionDrag(event.dataTransfer);
    if (!definitionId || !sequence || track.locked) return Boolean(definitionId);
    const { start } = snapStart(
      Math.max(0, (event.clientX - boundsLeft) / pps),
      DEFAULT_TRANSITION_SECONDS,
      [],
      [0, DEFAULT_TRANSITION_SECONDS],
      { ignoreSnap: event.altKey },
    );
    placeTransition(track.id, start, definitionId);
    setActiveSnapGuide(null);
    return true;
  };
  const previewTransitionAt = (
    event: React.DragEvent,
    track: Track,
    boundsLeft: number,
  ) => {
    const { start, guide } = snapStart(
      Math.max(0, (event.clientX - boundsLeft) / pps),
      DEFAULT_TRANSITION_SECONDS,
      [],
      [0, DEFAULT_TRANSITION_SECONDS],
      { ignoreSnap: event.altKey },
    );
    setActiveSnapGuide(guide);
    setTransitionPreview({
      trackId: track.id,
      start,
      duration: DEFAULT_TRANSITION_SECONDS,
    });
  };
  const placementDurationForAsset = (asset: AssetNode | undefined) => {
    if (!asset) return 5;
    if (asset.kind === "media")
      return timeToSeconds(asset.metadata?.duration ?? secondsToTime(5));
    if (asset.kind === "sequence") {
      const nested = store
        .getState()
        .project?.sequences.find((candidate) => candidate.id === asset.sequenceId);
      if (!nested) return 5;
      const seconds = timeToSeconds(sequenceDuration(nested));
      return seconds > 0 ? seconds : 5;
    }
    return 5;
  };
  const dropMediaOnNewTrack = async (
    event: React.DragEvent,
    insertionIndex: number,
    bounds: DOMRect,
  ) => {
    const id = event.dataTransfer.getData("application/x-skx-asset");
    const asset = id
      ? store.getState().project?.assets.find((candidate) => candidate.id === id)
      : undefined;
    const definitionId = parseTransitionDrag(event.dataTransfer);
    const clipDuration = definitionId
      ? DEFAULT_TRANSITION_SECONDS
      : placementDurationForAsset(asset);
    const { start } = snapStart(
      Math.max(0, (event.clientX - bounds.left - HEADER) / pps),
      clipDuration,
      [],
      [0, clipDuration],
      { ignoreSnap: event.altKey },
    );
    setActiveSnapGuide(null);
    const trackId = addTrack(insertionIndex);
    setNewTrackIndex(null);
    internalNewTrackIndex.current = null;
    if (!trackId) return;
    if (definitionId) {
      placeTransition(trackId, start, definitionId);
      return;
    }
    if (id) addAssetToTimeline(id as AssetId, { trackId, start });
    else if (event.dataTransfer.files.length) {
      const ids = await importFiles(event.dataTransfer.files);
      ids.forEach((assetId, index) =>
        addAssetToTimeline(assetId, {
          trackId,
          start: start + index * 0.25,
        }),
      );
    }
  };
  React.useEffect(() => {
    const ruler = markerRuler.current;
    if (!ruler || !sequence) return;
    const openMarkerMenu = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Node) || !ruler.contains(target)) return;
      const bounds = ruler.getBoundingClientRect();
      const pointerX = event.clientX - bounds.left;
      const marker = sequence.markers
        .map((candidate) => ({
          marker: candidate,
          distance: Math.abs(timeToSeconds(candidate.time) * pps - pointerX),
        }))
        .filter((candidate) => candidate.distance <= 12)
        .sort((first, second) => first.distance - second.distance)[0]?.marker;
      if (!marker) return;
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      setMarkerMenu({ id: marker.id, x: event.clientX, y: event.clientY });
    };
    document.addEventListener("contextmenu", openMarkerMenu, true);
    return () => document.removeEventListener("contextmenu", openMarkerMenu, true);
  }, [pps, sequence]);
  React.useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      )
        return;
      if (matchesShortcut(e, "edit.delete")) {
        if (selectedKeyframes.length) deleteSelectedKeyframes();
        else removeSelected();
        e.preventDefault();
      }
      if (matchesShortcut(e, "edit.clearSelection")) {
        setSelectedKeyframes([]);
        const tool = store.getState().session.activeTool;
        store.updateSession({
          selectedItemIds: [],
          focusedItemId: null,
          ...(tool === "shape" || tool === "text"
            ? { activeTool: "select" as const }
            : {}),
        });
      }
      if (matchesShortcut(e, "tool.pointer"))
        store.updateSession({ activeTool: "select" });
      if (matchesShortcut(e, "tool.text")) armTextTool();
      if (matchesShortcut(e, "tool.square")) armShapeTool("square");
      if (matchesShortcut(e, "tool.circle")) armShapeTool("circle");
      if (matchesShortcut(e, "tool.draw")) armPenTool();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [
    armPenTool,
    armShapeTool,
    armTextTool,
    deleteSelectedKeyframes,
    removeSelected,
    selectedKeyframes.length,
    setSelectedKeyframes,
    store,
  ]);

  const snapStart = React.useCallback(
    (
      raw: number,
      clipDuration: number,
      movingIds: ItemId[] = [],
      movingOffsets = [0, clipDuration],
      options?: { ignoreSnap?: boolean },
    ): { start: number; guide: number | null } => {
      const clamped = Math.max(0, raw);
      if (!session.snapping || !sequence || options?.ignoreSnap)
        return { start: clamped, guide: null };
      const threshold = 10 / pps;
      const points = [
        0,
        timeToSeconds(store.getState().session.playhead),
        ...sequence.markers.map((marker) => timeToSeconds(marker.time)),
        ...sequence.tracks.flatMap((track) =>
          track.items
            .filter((item) => !movingIds.includes(item.id))
            .flatMap((item) => {
              const start = timeToSeconds(item.range.start);
              return [start, start + timeToSeconds(item.range.duration)];
            }),
        ),
      ];
      let best = clamped;
      let distance = threshold;
      let guide: number | null = null;
      for (const point of points)
        for (const offset of movingOffsets) {
          const candidate = point - offset;
          const delta = Math.abs(candidate - raw);
          if (delta <= distance) {
            best = Math.max(0, candidate);
            distance = delta;
            guide = point;
          }
        }
      return { start: best, guide };
    },
    [pps, sequence, session.snapping, store],
  );

  React.useEffect(() => {
    if (!drag || !sequence) return;
    const pointerMove = (event: PointerEvent) => {
      lastPointerRef.current = { x: event.clientX, y: event.clientY };
      const pointedElement = document.elementFromPoint(
        event.clientX,
        event.clientY,
      ) as HTMLElement | null;
      const activeHotTarget = pointedElement?.closest<HTMLElement>(
        "[data-new-track-index]",
      );
      const trackRows = Array.from(
        document.querySelectorAll<HTMLElement>("[data-timeline-track]"),
      );
      const trackCount = trackRows.length;
      const laneLeft = () => {
        const lane =
          pointedElement?.closest<HTMLElement>("[data-timeline-lane]") ??
          trackRows[0]?.querySelector<HTMLElement>("[data-timeline-lane]") ??
          null;
        return (
          lane?.getBoundingClientRect().left ??
          trackRows[0]?.getBoundingClientRect().left ??
          0
        );
      };
      let insertionIndex = activeHotTarget
        ? Number(activeHotTarget.dataset.newTrackIndex)
        : null;
      if (insertionIndex === null && trackCount) {
        const firstBounds = trackRows[0]!.getBoundingClientRect();
        if (Math.abs(event.clientY - firstBounds.top) <= 10) insertionIndex = 0;
        else {
          const boundaryIndex = trackRows.findIndex(
            (trackRow) =>
              Math.abs(event.clientY - trackRow.getBoundingClientRect().bottom) <= 10,
          );
          if (boundaryIndex >= 0) insertionIndex = boundaryIndex + 1;
        }
      }
      const updateGapPreview = () => {
        const anchor = drag.items.find((item) => item.itemId === drag.anchorItemId);
        if (!anchor) return;
        const movingOffsets = drag.items.flatMap((item) => {
          const relativeStart = item.start - drag.anchorStart;
          return [relativeStart, relativeStart + item.duration];
        });
        const { start: snappedStart, guide } = snapStart(
          (event.clientX - laneLeft() - drag.offset) / pps,
          anchor.duration,
          drag.items.map((item) => item.itemId),
          movingOffsets,
          { ignoreSnap: event.altKey },
        );
        const earliestStart = Math.min(...drag.items.map((item) => item.start));
        const previewStart = Math.max(snappedStart, drag.anchorStart - earliestStart);
        setActiveSnapGuide(previewStart === snappedStart ? guide : null);
        setDrag((current) => (current ? { ...current, previewStart } : null));
      };
      const clearPendingNewTrack = () => {
        if (newTrackTimer.current) {
          clearTimeout(newTrackTimer.current);
          newTrackTimer.current = null;
        }
        pendingNewTrackIndex.current = null;
      };
      const isBetweenTracks =
        insertionIndex !== null &&
        Number.isFinite(insertionIndex) &&
        insertionIndex > 0 &&
        insertionIndex < trackCount;
      if (isBetweenTracks) {
        updateGapPreview();
        if (pendingNewTrackIndex.current !== insertionIndex) {
          clearPendingNewTrack();
          pendingNewTrackIndex.current = insertionIndex;
          internalNewTrackIndex.current = null;
          setNewTrackIndex(null);
          newTrackTimer.current = setTimeout(() => {
            internalNewTrackIndex.current = insertionIndex;
            setNewTrackIndex(insertionIndex);
          }, NEW_TRACK_HOVER_MS);
        }
        return;
      }
      clearPendingNewTrack();
      if (insertionIndex !== null && Number.isFinite(insertionIndex)) {
        internalNewTrackIndex.current = insertionIndex;
        setNewTrackIndex(insertionIndex);
        updateGapPreview();
        return;
      }
      if (internalNewTrackIndex.current !== null) {
        internalNewTrackIndex.current = null;
        setNewTrackIndex(null);
      }
      const row = pointedElement?.closest<HTMLElement>("[data-timeline-track]");
      const targetTrackId =
        (row?.dataset.timelineTrack as TrackId | undefined) ?? drag.targetTrackId;
      const lane =
        pointedElement?.closest<HTMLElement>("[data-timeline-lane]") ??
        row?.querySelector<HTMLElement>("[data-timeline-lane]") ??
        null;
      const bounds = lane?.getBoundingClientRect() ?? row?.getBoundingClientRect();
      if (!bounds) return;
      const anchor = drag.items.find((item) => item.itemId === drag.anchorItemId);
      if (!anchor) return;
      const targetIndex = sequence.tracks.findIndex(
        (track) => track.id === targetTrackId,
      );
      const anchorIndex = sequence.tracks.findIndex(
        (track) => track.id === drag.anchorTrackId,
      );
      const trackDelta = targetIndex - anchorIndex;
      const destinationsAreValid = drag.items.every((item) => {
        const sourceIndex = sequence.tracks.findIndex(
          (track) => track.id === item.trackId,
        );
        const source = sequence.tracks[sourceIndex];
        const destination = sequence.tracks[sourceIndex + trackDelta];
        return (
          source &&
          !source.locked &&
          destination &&
          !destination.locked
        );
      });
      if (!destinationsAreValid) return;
      const rawStart = (event.clientX - bounds.left - drag.offset) / pps;
      const movingOffsets = drag.items.flatMap((item) => {
        const relativeStart = item.start - drag.anchorStart;
        return [relativeStart, relativeStart + item.duration];
      });
      const { start: snappedStart, guide } = snapStart(
        rawStart,
        anchor.duration,
        drag.items.map((item) => item.itemId),
        movingOffsets,
        { ignoreSnap: event.altKey },
      );
      const earliestStart = Math.min(...drag.items.map((item) => item.start));
      const previewStart = Math.max(snappedStart, drag.anchorStart - earliestStart);
      setActiveSnapGuide(previewStart === snappedStart ? guide : null);
      setDrag((current) =>
        current ? { ...current, targetTrackId, previewStart } : null,
      );
    };
    const pointerUp = () => {
      if (newTrackTimer.current) {
        clearTimeout(newTrackTimer.current);
        newTrackTimer.current = null;
      }
      pendingNewTrackIndex.current = null;
      let insertionIndex = internalNewTrackIndex.current;
      if (insertionIndex === null) {
        const pointed = document.elementFromPoint(
          lastPointerRef.current.x,
          lastPointerRef.current.y,
        ) as HTMLElement | null;
        const hot = pointed?.closest<HTMLElement>("[data-new-track-index]");
        if (hot) {
          const fromHot = Number(hot.dataset.newTrackIndex);
          if (Number.isFinite(fromHot)) insertionIndex = fromHot;
        }
      }
      if (insertionIndex !== null) {
        const activeSequenceId =
          store.getState().session.activeSequenceId ?? sequence.id;
        const trackId = addTrack(insertionIndex);
        if (trackId) {
          store.transaction(
            drag.items.map((item) => ({
              type: "item/move" as const,
              sequenceId: activeSequenceId,
              fromTrackId: item.trackId,
              toTrackId: trackId,
              itemId: item.itemId,
              start: secondsToTime(
                Math.max(0, item.start + (drag.previewStart - drag.anchorStart)),
              ),
            })),
            {
              label:
                drag.items.length > 1
                  ? `Move ${drag.items.length} clips to new track`
                  : "Move clip to new track",
            },
          );
          refreshAutoTransitions();
        }
        internalNewTrackIndex.current = null;
        setNewTrackIndex(null);
        setActiveSnapGuide(null);
        setDrag(null);
        return;
      }
      const targetIndex = sequence.tracks.findIndex(
        (track) => track.id === drag.targetTrackId,
      );
      const anchorIndex = sequence.tracks.findIndex(
        (track) => track.id === drag.anchorTrackId,
      );
      const trackDelta = targetIndex - anchorIndex;
      const timeDelta = drag.previewStart - drag.anchorStart;
      store.transaction(
        drag.items.map((item) => {
          const sourceIndex = sequence.tracks.findIndex(
            (track) => track.id === item.trackId,
          );
          const destination = sequence.tracks[sourceIndex + trackDelta];
          return {
            type: "item/move" as const,
            sequenceId: sequence.id,
            fromTrackId: item.trackId,
            toTrackId: destination?.id ?? item.trackId,
            itemId: item.itemId,
            start: secondsToTime(Math.max(0, item.start + timeDelta)),
          };
        }),
        {
          label:
            drag.items.length > 1 ? `Move ${drag.items.length} clips` : "Move clip",
        },
      );
      refreshAutoTransitions();
      setActiveSnapGuide(null);
      setDrag(null);
    };
    window.addEventListener("pointermove", pointerMove);
    window.addEventListener("pointerup", pointerUp, { once: true });
    return () => {
      window.removeEventListener("pointermove", pointerMove);
      window.removeEventListener("pointerup", pointerUp);
    };
  }, [addTrack, drag, sequence, pps, refreshAutoTransitions, snapStart, store]);
  if (!sequence)
    return (
      <AppPane className="h-full items-center justify-center text-xs">
        Preparing sequence…
      </AppPane>
    );
  const markerMenuTarget = markerMenu
    ? sequence.markers.find((marker) => marker.id === markerMenu.id)
    : undefined;
  const snapPlayhead = (raw: number, excludedMarkerId?: MarkerId) => {
    const frameRate =
      sequence.frameRate.numerator / Math.max(1, sequence.frameRate.denominator);
    const quantized = Math.round(Math.max(0, Math.min(duration, raw)) * frameRate) / frameRate;
    if (!session.snapping) return quantized;
    const points = [
      0,
      ...sequence.markers
        .filter((marker) => marker.id !== excludedMarkerId)
        .map((marker) => timeToSeconds(marker.time)),
      ...sequence.tracks.flatMap((track) =>
        track.items.flatMap((item) => {
          const start = timeToSeconds(item.range.start);
          return [start, start + timeToSeconds(item.range.duration)];
        }),
      ),
    ];
    let best = quantized;
    let distance = 8 / pps;
    for (const point of points) {
      const delta = Math.abs(point - quantized);
      if (delta <= distance) {
        best = point;
        distance = delta;
      }
    }
    return best;
  };
  const seek = (e: React.PointerEvent<HTMLElement>) => {
    const bounds = e.currentTarget.getBoundingClientRect();
    store.updateSession({
      playhead: secondsToTime(snapPlayhead((e.clientX - bounds.left) / pps)),
    });
  };
  const trim = (
    e: React.PointerEvent,
    itemId: ItemId,
    trackId: TrackId,
    side: "left" | "right",
  ) => {
    e.stopPropagation();
    const track = sequence.tracks.find((candidate) => candidate.id === trackId);
    if (!track || track.locked) return;
    const item = track.items.find((i) => i.id === itemId);
    if (!item) return;
    const startX = e.clientX,
      start = timeToSeconds(item.range.start),
      length = timeToSeconds(item.range.duration);
    const sourceStart = timeToSeconds(item.sourceRange?.start ?? secondsToTime(0));
    const sourceLength = timeToSeconds(
      item.sourceRange?.duration ?? item.range.duration,
    );
    const currentRate = item.playbackRate ?? 1;
    const asset = item.assetId
      ? store
          .getState()
          .project?.assets.find(
            (candidate) => candidate.id === item.assetId && candidate.kind === "media",
          )
      : undefined;
    // Stills and generated items have no real media window to trim against, so edge
    // drags freely retime duration. Video/audio/GIF stay source-bounded unless Shift.
    const freeStretch =
      item.kind === "text" ||
      item.kind === "shape" ||
      item.kind === "drawing" ||
      (asset?.kind === "media" &&
        (asset.mediaKind === "image" || asset.mediaKind === "svg"));
    const stretch = e.shiftKey || freeStretch;
    const assetDuration =
      asset?.kind === "media"
        ? timeToSeconds(
            asset.metadata?.duration ?? secondsToTime(sourceStart + sourceLength),
          )
        : sourceStart + sourceLength;
    const snapPoints = [
      0,
      timeToSeconds(store.getState().session.playhead),
      ...sequence.markers.map((marker) => timeToSeconds(marker.time)),
      ...sequence.tracks.flatMap((candidateTrack) =>
        candidateTrack.items
          .filter((candidate) => candidate.id !== itemId)
          .flatMap((candidate) => {
            const candidateStart = timeToSeconds(candidate.range.start);
            return [
              candidateStart,
              candidateStart + timeToSeconds(candidate.range.duration),
            ];
          }),
      ),
    ];
    const snapEdge = (
      raw: number,
      ignoreSnap: boolean,
    ): { value: number; guide: number | null } => {
      if (!session.snapping || ignoreSnap) return { value: raw, guide: null };
      const threshold = 10 / pps;
      let best = raw;
      let distance = threshold;
      let guide: number | null = null;
      for (const point of snapPoints) {
        const delta = Math.abs(point - raw);
        if (delta <= distance) {
          best = point;
          distance = delta;
          guide = point;
        }
      }
      return { value: best, guide };
    };
    const onMove = (event: PointerEvent) => {
      const delta = (event.clientX - startX) / pps;
      let guide: number | null = null;
      let nextStart = start;
      let nextDuration = length;
      if (side === "left") {
        const snapped = snapEdge(start + delta, event.altKey);
        nextStart = Math.max(0, Math.min(start + length - 0.1, snapped.value));
        nextDuration = Math.max(0.1, length - (nextStart - start));
        if (nextStart === snapped.value) guide = snapped.guide;
      } else {
        const snapped = snapEdge(start + length + delta, event.altKey);
        nextDuration = Math.max(0.1, snapped.value - start);
        if (Math.abs(start + nextDuration - snapped.value) < 0.000001)
          guide = snapped.guide;
      }
      if (!stretch) {
        if (side === "left") {
          const consumed = (nextStart - start) * currentRate;
          if (sourceStart + consumed < 0) {
            nextStart = start - sourceStart / currentRate;
            guide = null;
          }
          nextDuration = length - (nextStart - start);
        } else {
          const capped = Math.min(
            nextDuration,
            Math.max(0.1, (assetDuration - sourceStart) / currentRate),
          );
          if (capped !== nextDuration) guide = null;
          nextDuration = capped;
        }
      }
      setActiveSnapGuide(guide);
      const nextSourceRange = stretch
        ? item.sourceRange
        : {
            start:
              side === "left"
                ? secondsToTime(sourceStart + (nextStart - start) * currentRate)
                : (item.sourceRange?.start ?? secondsToTime(sourceStart)),
            duration: secondsToTime(nextDuration * currentRate),
          };
      store.dispatch(
        {
          type: "item/update",
          sequenceId: sequence.id,
          trackId,
          itemId,
          patch: {
            range: {
              start: secondsToTime(nextStart),
              duration: secondsToTime(nextDuration),
            },
            sourceRange: nextSourceRange,
            playbackRate: stretch ? sourceLength / nextDuration : currentRate,
          },
        },
        { mergeKey: `trim:${itemId}:${startX}` },
      );
    };
    const done = () => {
      setActiveSnapGuide(null);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", done);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", done);
  };
  const toolButton = (
    label: string,
    button: React.ReactElement,
    shortcut?: ShortcutId,
  ) => (
    <Tooltip>
      <TooltipTrigger render={button} />
      <TooltipContent side="right" className="flex items-center gap-2">
        <span>{label}</span>
        {shortcut && (
          <kbd className="font-mono text-[10px] opacity-70">
            <ShortcutLabel id={shortcut} />
          </kbd>
        )}
      </TooltipContent>
    </Tooltip>
  );
  return (
    <div className="flex h-full min-h-0 gap-0.5">
      <TooltipProvider>
        <AppPane className="flex h-full w-11 shrink-0 items-center gap-1 overflow-visible p-1.5">
          {toolButton(
            "Pointer",
            <Button
              size="icon-sm"
              variant={session.activeTool === "select" ? "secondary" : "ghost"}
              aria-label="Pointer"
              onClick={() => store.updateSession({ activeTool: "select" })}
            >
              <MousePointer2Icon />
            </Button>,
            "tool.pointer",
          )}
          <div className="h-px w-full bg-border" />
          {toolButton(
            "Text tool",
            <Button
              size="icon-sm"
              variant={session.activeTool === "text" ? "secondary" : "ghost"}
              aria-label="Text tool"
              onClick={() =>
                session.activeTool === "text"
                  ? store.updateSession({ activeTool: "select" })
                  : armTextTool()
              }
            >
              <TypeIcon />
            </Button>,
            "tool.text",
          )}
          <div className="relative">
            {toolButton(
              "Add shape",
              <Button
                size="icon-sm"
                variant={
                  shapeMenu || session.activeTool === "shape" ? "secondary" : "ghost"
                }
                aria-label="Add shape"
                onClick={() => setShapeMenu((current) => !current)}
              >
                <ShapesIcon />
              </Button>,
            )}
            {shapeMenu && (
              <div className="absolute left-9 top-0 z-50 flex gap-1 rounded border border-border bg-card p-1 shadow-xl">
                {(
                  [
                    ["circle", "Circle", CircleIcon, "tool.circle"],
                    ["square", "Square", SquareIcon, "tool.square"],
                    ["rectangle", "Rectangle", RectangleHorizontalIcon, undefined],
                    ["triangle", "Triangle", TriangleIcon, undefined],
                    ["polygon", "Polygon", PentagonIcon, undefined],
                    ["arrow", "Arrow", ArrowRightIcon, undefined],
                  ] as const
                ).map(([preset, label, Icon, shortcut]) => (
                  <React.Fragment key={preset}>
                    {toolButton(
                      label,
                      <Button
                        size="icon-sm"
                        variant={
                          session.activeTool === "shape" && shapeToolPreset === preset
                            ? "secondary"
                            : "ghost"
                        }
                        aria-label={label}
                        onClick={() => {
                          armShapeTool(preset);
                          setShapeMenu(false);
                        }}
                      >
                        <Icon />
                      </Button>,
                      shortcut,
                    )}
                  </React.Fragment>
                ))}
              </div>
            )}
          </div>
          {toolButton(
            "Draw",
            <Button
              size="icon-sm"
              variant={session.activeTool === "pen" ? "secondary" : "ghost"}
              aria-label="Draw"
              onClick={() =>
                session.activeTool === "pen"
                  ? store.updateSession({ activeTool: "select" })
                  : armPenTool()
              }
            >
              <PencilIcon />
            </Button>,
            "tool.draw",
          )}
          <div className="h-px w-full bg-border" />
          {toolButton(
            "Split at playhead",
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label="Split at playhead"
              onClick={splitSelected}
            >
              <ScissorsIcon />
            </Button>,
            "clip.split",
          )}
          {toolButton(
            selectedKeyframes.length ? "Delete selected keyframes" : "Delete selected",
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label={
                selectedKeyframes.length
                  ? "Delete selected keyframes"
                  : "Delete selected"
              }
              onClick={() => {
                if (selectedKeyframes.length) deleteSelectedKeyframes();
                else removeSelected();
              }}
            >
              <Trash2Icon />
            </Button>,
            "edit.delete",
          )}
          {toolButton(
            "Add track",
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label="Add track"
              onClick={() => addTrack()}
            >
              <PlusIcon />
            </Button>,
            "track.addVideo",
          )}
          <div className="flex-1" />
          {toolButton(
            "Zoom out",
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label="Zoom out"
              onClick={() =>
                store.updateSession({
                  timelineZoom: Math.max(TIMELINE_ZOOM_MIN, zoom - 0.25),
                })
              }
            >
              <ZoomOutIcon />
            </Button>,
            "view.zoomOut",
          )}
          {toolButton(
            "Zoom in",
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label="Zoom in"
              onClick={() =>
                store.updateSession({
                  timelineZoom: Math.min(TIMELINE_ZOOM_MAX, zoom + 0.25),
                })
              }
            >
              <ZoomInIcon />
            </Button>,
            "view.zoomIn",
          )}
        </AppPane>
      </TooltipProvider>
      <div className="flex h-full min-w-0 flex-1 flex-col">
      <SequenceTabs />
      <AppPane
        ref={timelinePane}
        data-editor-pane="timeline"
        className={`skx-zoom-scroll z-10 block min-h-0 min-w-0 flex-1 overflow-auto border border-transparent p-0 select-none focus:border-primary focus:after:ring-0 ${
          hasSequenceTabs ? "rounded-tl-none" : ""
        }`}
        onScroll={(event) => {
          setTimelineScrollLeft(event.currentTarget.scrollLeft);
        }}
        onPointerDownCapture={(event) => {
          if (!(event.target instanceof Element)) return;
          if (event.target.closest("[data-timeline-track]")) return;
          // Empty timeline chrome should own focus so media paste uses the first
          // empty track instead of a previously focused track row.
          event.currentTarget.focus({ preventScroll: true });
          rememberMediaPasteFocus(event.currentTarget);
        }}
        onFocusCapture={() => {
          const pane = timelinePane.current;
          if (pane) rememberMediaPasteFocus(pane);
        }}
      >
        <div
          className="relative flex min-h-full shrink-0 flex-col overflow-x-clip"
          style={{ width: HEADER + width }}
        >
        <div
          className={cn(
            "sticky top-0 z-30 flex border-b border-border bg-card",
            RULER_HEIGHT_CLASS,
          )}
        >
          <div className="sticky left-0 z-40 flex w-36 items-center gap-0.5 overflow-hidden border-r border-border bg-card px-2 text-[10px] font-semibold">
            {hasSequenceTabs ? null : (
              <span className="truncate px-1">{sequence.name}</span>
            )}
          </div>
          <div
            ref={markerRuler}
            data-marker-ruler
            className="relative overflow-x-clip touch-none cursor-ew-resize"
            style={{ width }}
            onPointerDown={(e) => {
              seek(e);
              e.currentTarget.setPointerCapture(e.pointerId);
            }}
            onPointerMove={(e) => {
              if (e.currentTarget.hasPointerCapture(e.pointerId)) seek(e);
            }}
          >
            <div
              className="pointer-events-none absolute inset-x-0 bottom-0 h-px bg-muted-foreground/45"
              aria-hidden
            />
            {rulerTicks.map((tick) => (
              <div
                key={`${tick.kind}-${tick.time}`}
                className="pointer-events-none absolute bottom-0 top-0"
                style={{ left: tick.time * pps }}
              >
                {tick.label ? (
                  <span
                    className={cn(
                      "absolute top-px whitespace-nowrap font-mono text-[8px] leading-none text-muted-foreground",
                      tick.time <= 0
                        ? "left-0"
                        : tick.time * pps > width - 40
                          ? "right-0 left-auto translate-x-0"
                          : "left-0 -translate-x-1/2",
                    )}
                  >
                    {tick.label}
                  </span>
                ) : null}
                <span
                  className={cn(
                    "absolute bottom-0 left-0 w-px bg-muted-foreground/55",
                    tick.kind === "major" && "h-2.5 bg-muted-foreground/80",
                    tick.kind === "minor" && "h-1.5",
                    tick.kind === "micro" && "h-1 bg-muted-foreground/40",
                  )}
                />
              </div>
            ))}
            {sequence.markers.map((marker) => {
              const markerTime = timeToSeconds(marker.time);
              const color = marker.color ?? MARKER_COLORS[0];
              return (
                <button
                  key={marker.id}
                  type="button"
                  aria-label={`${marker.name} at ${markerTime.toFixed(2)} seconds`}
                  className="absolute top-2.5 z-20 flex h-[calc(100%-0.625rem)] w-4 -translate-x-1/2 cursor-ew-resize items-start justify-center"
                  style={{ left: markerTime * pps }}
                  onContextMenu={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    setMarkerMenu({
                      id: marker.id,
                      x: event.clientX,
                      y: event.clientY,
                    });
                  }}
                  onPointerDown={(event) => {
                    if (event.button !== 0) return;
                    event.preventDefault();
                    event.stopPropagation();
                    const ruler =
                      event.currentTarget.closest<HTMLElement>("[data-marker-ruler]");
                    if (!ruler) return;
                    const bounds = ruler.getBoundingClientRect();
                    const mergeKey = `marker:${marker.id}:${event.timeStamp}`;
                    const originX = event.clientX;
                    let moved = false;
                    const move = (moveEvent: PointerEvent) => {
                      if (
                        !moved &&
                        Math.abs(moveEvent.clientX - originX) < MARKER_DRAG_THRESHOLD
                      )
                        return;
                      moved = true;
                      const next = snapPlayhead(
                        (moveEvent.clientX - bounds.left) / pps,
                        marker.id,
                      );
                      store.dispatch(
                        {
                          type: "marker/update",
                          sequenceId: sequence.id,
                          markerId: marker.id,
                          patch: { time: secondsToTime(next) },
                        },
                        { mergeKey },
                      );
                    };
                    const stop = () => {
                      window.removeEventListener("pointermove", move);
                      window.removeEventListener("pointerup", stop);
                      window.removeEventListener("pointercancel", stop);
                      if (!moved)
                        store.updateSession({
                          playhead: secondsToTime(markerTime),
                        });
                    };
                    window.addEventListener("pointermove", move);
                    window.addEventListener("pointerup", stop, { once: true });
                    window.addEventListener("pointercancel", stop, { once: true });
                  }}
                >
                  <span
                    className="mt-px block h-3 w-2.5 shadow-sm"
                    style={{
                      backgroundColor: color,
                      clipPath:
                        "polygon(0 0, 100% 0, 100% 58%, 50% 100%, 0 58%)",
                    }}
                  />
                </button>
              );
            })}
          </div>
        </div>
        <div
          ref={timelineContent}
          className="relative flex grow shrink-0 flex-col"
        >
          <div
            data-new-track-index={0}
            className={
              newTrackIndex === 0
                ? "relative z-10 flex h-6 shrink-0 overflow-hidden border-b border-primary bg-primary/50 transition-all"
                : "relative z-10 h-0 shrink-0"
            }
          >
            <div
              className={
                newTrackIndex === 0
                  ? "absolute inset-0"
                  : "absolute inset-x-0 top-0 h-2"
              }
              onDragEnter={(e) => {
                e.preventDefault();
                if (isEffectDrag(e.dataTransfer.types)) return;
                if (!e.dataTransfer.types.includes("application/x-skx-track"))
                  setNewTrackIndex(0);
              }}
              onDragOver={(e) => e.preventDefault()}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node))
                  setNewTrackIndex(null);
              }}
              onDrop={async (e) => {
                e.preventDefault();
                if (isEffectDrag(e.dataTransfer.types)) return;
                const bounds = e.currentTarget.getBoundingClientRect();
                const sourceId = e.dataTransfer.getData(
                  "application/x-skx-track",
                ) as TrackId;
                if (sourceId) {
                  const source = orderedTracks.find(
                    (candidate) => candidate.id === sourceId,
                  );
                  const first = orderedTracks[0];
                  if (source && first && source.id !== first.id)
                    store.transaction(
                      [
                        {
                          type: "track/update",
                          sequenceId: sequence.id,
                          trackId: source.id,
                          patch: { order: first.order },
                        },
                        {
                          type: "track/update",
                          sequenceId: sequence.id,
                          trackId: first.id,
                          patch: { order: source.order },
                        },
                      ],
                      { label: "Reorder tracks" },
                    );
                  return;
                }
                await dropMediaOnNewTrack(e, 0, bounds);
              }}
            />
            {newTrackIndex === 0 && (
              <div className="pointer-events-none sticky left-0 flex w-36 items-center justify-center gap-1 text-[10px] font-semibold text-primary-foreground">
                <PlusIcon size={12} /> New track
              </div>
            )}
            {drag && newTrackIndex === 0 && (
              <NewTrackClipGhosts
                drag={drag}
                tracks={orderedTracks}
                pixelsPerSecond={pps}
              />
            )}
          </div>
          <DndContext
            sensors={trackSensors}
            collisionDetection={closestCenter}
            modifiers={[restrictTrackToVerticalAxis]}
            onDragEnd={reorderTracks}
          >
            <SortableContext
              items={orderedTracks.map((track) => track.id)}
              strategy={verticalListSortingStrategy}
            >
              {orderedTracks.map((track, index) => (
                <React.Fragment key={track.id}>
                  <SortableTrackRow
                    id={track.id}
                    height={track.height}
                    name={track.name}
                    focused={session.focusedTrackId === track.id}
                    onFocusTrack={() => {
                      if (store.getState().session.focusedTrackId === track.id) return;
                      store.updateSession({ focusedTrackId: track.id });
                    }}
                  >
                    {({ attributes, listeners, setActivatorNodeRef }) => (
                      <>
                        <ContextMenu>
                          <ContextMenuTrigger
                            render={
                              <div
                                ref={setActivatorNodeRef}
                                {...attributes}
                                tabIndex={-1}
                                {...listeners}
                                className="sticky left-0 z-20 flex w-36 shrink-0 touch-none cursor-grab items-center gap-1 overflow-hidden border-r border-border bg-card px-2 py-1 active:cursor-grabbing"
                              />
                            }
                          >
                            <div className="flex min-h-0 min-w-0 flex-1 items-stretch gap-2.5">
                              <span
                                aria-hidden
                                className="w-0.5 shrink-0 self-stretch rounded-full"
                                style={{
                                  backgroundColor:
                                    track.color ??
                                    TRACK_COLORS[index % TRACK_COLORS.length],
                                }}
                              />
                              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                                <p className="min-w-0 truncate text-xs font-medium leading-tight">
                                  {track.name}
                                </p>
                                <div className="flex items-center gap-0.5">
                                  <Button
                                    size="icon-xs"
                                    variant="ghost"
                                    aria-label={
                                      track.visible ? "Hide track" : "Show track"
                                    }
                                    aria-pressed={!track.visible}
                                    className={
                                      track.visible
                                        ? "text-muted-foreground"
                                        : "text-primary"
                                    }
                                    onPointerDown={(event) =>
                                      event.stopPropagation()
                                    }
                                    onClick={(event) => {
                                      event.stopPropagation();
                                      store.dispatch({
                                        type: "track/update",
                                        sequenceId: sequence.id,
                                        trackId: track.id,
                                        patch: { visible: !track.visible },
                                      });
                                    }}
                                  >
                                    {track.visible ? (
                                      <EyeIcon />
                                    ) : (
                                      <EyeOffIcon />
                                    )}
                                  </Button>
                                  <Button
                                    size="icon-xs"
                                    variant="ghost"
                                    aria-label={
                                      track.muted ? "Unmute track" : "Mute track"
                                    }
                                    aria-pressed={track.muted}
                                    className={
                                      track.muted
                                        ? "text-primary"
                                        : "text-muted-foreground"
                                    }
                                    onPointerDown={(event) =>
                                      event.stopPropagation()
                                    }
                                    onClick={(event) => {
                                      event.stopPropagation();
                                      store.dispatch({
                                        type: "track/update",
                                        sequenceId: sequence.id,
                                        trackId: track.id,
                                        patch: { muted: !track.muted },
                                      });
                                    }}
                                  >
                                    {track.muted ? (
                                      <VolumeXIcon />
                                    ) : (
                                      <Volume2Icon />
                                    )}
                                  </Button>
                                  <Button
                                    size="icon-xs"
                                    variant="ghost"
                                    aria-label={
                                      track.locked ? "Unlock track" : "Lock track"
                                    }
                                    aria-pressed={track.locked}
                                    className={
                                      track.locked
                                        ? "text-primary"
                                        : "text-muted-foreground"
                                    }
                                    onPointerDown={(event) =>
                                      event.stopPropagation()
                                    }
                                    onClick={(event) => {
                                      event.stopPropagation();
                                      store.dispatch({
                                        type: "track/update",
                                        sequenceId: sequence.id,
                                        trackId: track.id,
                                        patch: { locked: !track.locked },
                                      });
                                    }}
                                  >
                                    {track.locked ? (
                                      <LockIcon />
                                    ) : (
                                      <UnlockIcon />
                                    )}
                                  </Button>
                                  <Button
                                    size="icon-xs"
                                    variant="ghost"
                                    aria-label="Delete track"
                                    disabled={orderedTracks.length === 1}
                                    className="ml-auto text-muted-foreground"
                                    onPointerDown={(event) =>
                                      event.stopPropagation()
                                    }
                                    onClick={(event) => {
                                      event.stopPropagation();
                                      requestDeleteTrack(track, event.shiftKey);
                                    }}
                                  >
                                    <Trash2Icon />
                                  </Button>
                                </div>
                              </div>
                            </div>
                            <TrackResizeHandle
                              edge="top"
                              label={`Resize ${track.name} from top`}
                              onPointerDown={(event) =>
                                beginTrackResize(event, track, "top")
                              }
                              onDoubleClick={(event) =>
                                resetTrackHeight(event, track, "top")
                              }
                            />
                            <TrackResizeHandle
                              edge="bottom"
                              label={`Resize ${track.name} from bottom`}
                              onPointerDown={(event) =>
                                beginTrackResize(event, track, "bottom")
                              }
                              onDoubleClick={(event) =>
                                resetTrackHeight(event, track, "bottom")
                              }
                            />
                          </ContextMenuTrigger>
                          <ContextMenuContent>
                            <ContextMenuGroup>
                              <ContextMenuLabel>{track.name}</ContextMenuLabel>
                            </ContextMenuGroup>
                            <ContextMenuItem
                              onClick={() => {
                                setRenameTrack({ id: track.id, name: track.name });
                                setRenameName(track.name);
                              }}
                            >
                              <RenameIcon /> Rename
                            </ContextMenuItem>
                            <ContextMenuSub>
                              <ContextMenuSubTrigger>
                                <span
                                  className="size-3 rounded-full"
                                  style={{
                                    backgroundColor:
                                      track.color ??
                                      TRACK_COLORS[index % TRACK_COLORS.length],
                                  }}
                                />{" "}
                                Color
                              </ContextMenuSubTrigger>
                              <ContextMenuSubContent>
                                <div className="grid grid-cols-4 gap-1 p-1">
                                  {TRACK_COLORS.map((color) => (
                                    <button
                                      key={color}
                                      type="button"
                                      aria-label={`Set track color ${color}`}
                                      className="size-7 rounded border border-white/20 hover:ring-2 hover:ring-ring"
                                      style={{ backgroundColor: color }}
                                      onClick={() =>
                                        store.dispatch({
                                          type: "track/update",
                                          sequenceId: sequence.id,
                                          trackId: track.id,
                                          patch: { color },
                                        })
                                      }
                                    />
                                  ))}
                                </div>
                              </ContextMenuSubContent>
                            </ContextMenuSub>
                            <ContextMenuSeparator />
                            <ContextMenuItem
                              disabled={index === 0}
                              onClick={() => moveTrack(track.id, -1)}
                            >
                              <ArrowUpIcon /> Move up
                            </ContextMenuItem>
                            <ContextMenuItem
                              disabled={index === orderedTracks.length - 1}
                              onClick={() => moveTrack(track.id, 1)}
                            >
                              <ArrowDownIcon /> Move down
                            </ContextMenuItem>
                            <ContextMenuSeparator />
                            <ContextMenuItem
                              variant="destructive"
                              disabled={orderedTracks.length === 1}
                              onClick={(event) =>
                                requestDeleteTrack(track, event.shiftKey)
                              }
                            >
                              <Trash2Icon /> Delete track
                            </ContextMenuItem>
                          </ContextMenuContent>
                        </ContextMenu>
                        <div
                          data-timeline-lane={track.id}
                          className={`relative overflow-x-clip bg-background/40 ${
                            track.visible ? "" : "opacity-40"
                          } ${track.locked ? "cursor-not-allowed" : ""}`}
                          style={{ width }}
                          onDragOver={(e) => {
                            e.preventDefault();
                            if (track.locked) {
                              setAssetPreview(null);
                              setTransitionPreview(null);
                              setEffectDropTargetId(null);
                              setActiveSnapGuide(null);
                              e.dataTransfer.dropEffect = "none";
                              return;
                            }
                            // Effects target clips, not empty track time — no place ghost.
                            if (isEffectDrag(e.dataTransfer.types)) {
                              setAssetPreview(null);
                              setTransitionPreview(null);
                              setActiveSnapGuide(null);
                              e.dataTransfer.dropEffect = "copy";
                              return;
                            }
                            const bounds = e.currentTarget.getBoundingClientRect();
                            if (
                              TRANSITIONS_ENABLED &&
                              hasDragType(
                                e.dataTransfer.types,
                                TRANSITION_DRAG_TYPE,
                              )
                            ) {
                              setAssetPreview(null);
                              setEffectDropTargetId(null);
                              previewTransitionAt(e, track, bounds.left);
                              return;
                            }
                            setTransitionPreview(null);
                            setEffectDropTargetId(null);
                            const id = e.dataTransfer.getData(
                              "application/x-skx-asset",
                            ) as AssetId;
                            const asset =
                              sequence && id
                                ? store
                                    .getState()
                                    .project?.assets.find(
                                      (candidate) => candidate.id === id,
                                    )
                                : undefined;
                            const clipDuration = placementDurationForAsset(asset);
                            const { start, guide } = snapStart(
                              (e.clientX - bounds.left) / pps,
                              clipDuration,
                              [],
                              [0, clipDuration],
                              { ignoreSnap: e.altKey },
                            );
                            setActiveSnapGuide(guide);
                            setAssetPreview({
                              assetId: id || undefined,
                              files: e.dataTransfer.files.length
                                ? Array.from(e.dataTransfer.files)
                                : undefined,
                              trackId: track.id,
                              start,
                              duration: clipDuration,
                            });
                          }}
                          onDragLeave={(e) => {
                            if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                              setAssetPreview(null);
                              setTransitionPreview(null);
                              setEffectDropTargetId(null);
                              setActiveSnapGuide(null);
                            }
                          }}
                          onDrop={async (e) => {
                            e.preventDefault();
                            const bounds = e.currentTarget.getBoundingClientRect();
                            const preview = assetPreview;
                            setAssetPreview(null);
                            setTransitionPreview(null);
                            setEffectDropTargetId(null);
                            setActiveSnapGuide(null);
                            if (track.locked) return;
                            if (isEffectDrag(e.dataTransfer.types)) return;
                            if (dropTransitionAt(e, track, bounds.left)) return;
                            const id = e.dataTransfer.getData(
                              "application/x-skx-asset",
                            );
                            const dropStart =
                              preview?.start ??
                              snapStart(
                                (e.clientX - bounds.left) / pps,
                                5,
                                [],
                                [0, 5],
                                { ignoreSnap: e.altKey },
                              ).start;
                            if (id)
                              addAssetToTimeline(id as AssetId, {
                                trackId: track.id,
                                start: dropStart,
                              });
                            else if (e.dataTransfer.files.length) {
                              const ids = await importFiles(e.dataTransfer.files);
                              ids.forEach((assetId, index) =>
                                addAssetToTimeline(assetId, {
                                  trackId: track.id,
                                  start: dropStart + index * 0.25,
                                }),
                              );
                            }
                          }}
                          onPointerDown={(e) => {
                            if (e.target !== e.currentTarget) return;
                            store.updateSession({
                              selectedItemIds: [],
                              focusedItemId: null,
                              selectedKeyframeIds: [],
                            });
                            seek(e);
                            e.currentTarget.setPointerCapture(e.pointerId);
                          }}
                          onPointerMove={(e) => {
                            if (e.currentTarget.hasPointerCapture(e.pointerId)) seek(e);
                          }}
                        >
                          {track.items.map((item) => {
                            if (!TRANSITIONS_ENABLED && item.kind === "transition")
                              return null;
                            const draggedItem = drag?.items.find(
                              (candidate) => candidate.itemId === item.id,
                            );
                            const dragTimeDelta = drag
                              ? drag.previewStart - drag.anchorStart
                              : 0;
                            const dragTrackDelta = drag
                              ? sequence.tracks.findIndex(
                                  (candidate) => candidate.id === drag.targetTrackId,
                                ) -
                                sequence.tracks.findIndex(
                                  (candidate) => candidate.id === drag.anchorTrackId,
                                )
                              : 0;
                            const draggedDestination = draggedItem
                              ? sequence.tracks[
                                  sequence.tracks.findIndex(
                                    (candidate) => candidate.id === draggedItem.trackId,
                                  ) + dragTrackDelta
                                ]
                              : undefined;
                            const left =
                                (draggedItem
                                  ? draggedItem.start + dragTimeDelta
                                  : timeToSeconds(item.range.start)) * pps,
                              w = Math.max(
                                18,
                                timeToSeconds(item.range.duration) * pps,
                              ),
                              selected = session.selectedItemIds.includes(item.id);
                            const transitionClip = item.kind === "transition";
                            const compositionClip = item.kind === "composition";
                            const orderedItems = track.items.filter(
                              (candidate) => !isTransitionItem(candidate),
                            );
                            const itemIndex = orderedItems.findIndex(
                              (candidate) => candidate.id === item.id,
                            );
                            const previousItem = orderedItems[itemIndex - 1];
                            const nextItem = orderedItems[itemIndex + 1];
                            const pairedIn =
                              Boolean(item.transitionIn) &&
                              previousItem &&
                              overlapSeconds(previousItem, item) > 0;
                            const pairedOut =
                              Boolean(item.transitionOut) &&
                              nextItem &&
                              overlapSeconds(item, nextItem) > 0;
                            return (
                              <ContextMenu key={item.id}>
                                <ContextMenuTrigger
                                  render={<div />}
                                  data-timeline-item={item.id}
                                  className={`absolute overflow-hidden rounded border ${transitionClip ? "top-1/2 z-20 h-1/2 -translate-y-1/2" : "bottom-1 top-1"} ${
                                    compositionClip ? "border-dashed" : ""
                                  } ${
                                    effectDropTargetId === item.id
                                      ? "ring-2 ring-primary ring-offset-1 ring-offset-background"
                                      : selected
                                        ? "ring-1 ring-primary"
                                        : ""
                                  }`}
                                  style={{
                                    left,
                                    width: w,
                                    opacity:
                                      draggedItem &&
                                      (newTrackIndex !== null ||
                                        draggedDestination?.id !== track.id)
                                        ? 0
                                        : 1,
                                    borderColor: trackSwatch(track.color, index),
                                    backgroundColor: clipFillColor(
                                      trackSwatch(track.color, index),
                                      transitionClip,
                                    ),
                                  }}
                                  onDoubleClick={(event) => {
                                    if (
                                      item.kind === "composition" &&
                                      item.sequenceId
                                    ) {
                                      event.stopPropagation();
                                      store.openSequence(item.sequenceId);
                                    }
                                  }}
                                  onPointerDown={(e) => {
                                    if (e.button !== 0) return;
                                    if ((e.target as HTMLElement).dataset.trim) return;
                                    if (
                                      (e.target as HTMLElement).closest(
                                        "[data-keyframe-ids]",
                                      )
                                    )
                                      return;
                                    e.stopPropagation();
                                    const selectedIds = selected
                                      ? session.selectedItemIds
                                      : e.shiftKey
                                        ? [
                                            ...new Set([
                                              ...session.selectedItemIds,
                                              item.id,
                                            ]),
                                          ]
                                        : [item.id];
                                    store.updateSession({
                                      selectedItemIds: selectedIds,
                                      focusedItemId: item.id,
                                      selectedKeyframeIds: [],
                                    });
                                    if (track.locked) return;
                                    const draggedItems = sequence.tracks.flatMap(
                                      (candidateTrack) => {
                                        if (candidateTrack.locked) return [];
                                        return candidateTrack.items
                                          .filter((candidate) =>
                                            selectedIds.includes(candidate.id),
                                          )
                                          .map((candidate) => ({
                                            itemId: candidate.id,
                                            trackId: candidateTrack.id,
                                            start: timeToSeconds(candidate.range.start),
                                            duration: timeToSeconds(
                                              candidate.range.duration,
                                            ),
                                            kind: candidate.kind,
                                          }));
                                      },
                                    );
                                    if (!draggedItems.length) return;
                                    const originX = e.clientX;
                                    const originY = e.clientY;
                                    const offset =
                                      e.clientX -
                                      e.currentTarget.getBoundingClientRect().left;
                                    const start = timeToSeconds(item.range.start);
                                    const move = (event: PointerEvent) => {
                                      if (
                                        Math.hypot(
                                          event.clientX - originX,
                                          event.clientY - originY,
                                        ) < CLIP_DRAG_THRESHOLD
                                      )
                                        return;
                                      window.removeEventListener("pointermove", move);
                                      window.removeEventListener("pointerup", stop);
                                      setDrag({
                                        anchorItemId: item.id,
                                        anchorTrackId: track.id,
                                        anchorStart: start,
                                        items: draggedItems,
                                        offset,
                                        targetTrackId: track.id,
                                        previewStart: start,
                                      });
                                    };
                                    const stop = () => {
                                      window.removeEventListener("pointermove", move);
                                      window.removeEventListener("pointerup", stop);
                                    };
                                    window.addEventListener("pointermove", move);
                                    window.addEventListener("pointerup", stop, {
                                      once: true,
                                    });
                                  }}
                                  onContextMenu={() =>
                                    store.updateSession({
                                      selectedItemIds: selected
                                        ? session.selectedItemIds
                                        : [item.id],
                                      focusedItemId: item.id,
                                    })
                                  }
                                  onDragOver={(event) => {
                                    if (track.locked || transitionClip) return;
                                    if (!isEffectDrag(event.dataTransfer.types))
                                      return;
                                    event.preventDefault();
                                    event.stopPropagation();
                                    event.dataTransfer.dropEffect = "copy";
                                    setAssetPreview(null);
                                    setTransitionPreview(null);
                                    setActiveSnapGuide(null);
                                    setEffectDropTargetId(item.id);
                                  }}
                                  onDragLeave={(event) => {
                                    if (
                                      !event.currentTarget.contains(
                                        event.relatedTarget as Node,
                                      )
                                    )
                                      setEffectDropTargetId((current) =>
                                        current === item.id ? null : current,
                                      );
                                  }}
                                  onDrop={(event) => {
                                    if (track.locked || transitionClip) return;
                                    const definitionId = parseEffectDrag(
                                      event.dataTransfer,
                                    );
                                    if (!definitionId) return;
                                    event.preventDefault();
                                    event.stopPropagation();
                                    const effect =
                                      createEffectInstance(definitionId);
                                    if (!effect) return;
                                    const definition =
                                      getEffectDefinition(definitionId);
                                    store.dispatch(
                                      {
                                        type: "effect/add",
                                        sequenceId: sequence.id,
                                        trackId: track.id,
                                        itemId: item.id,
                                        effect,
                                      },
                                      {
                                        label: `Add ${definition?.name ?? "effect"}`,
                                      },
                                    );
                                    store.updateSession({
                                      selectedItemIds: [item.id],
                                      focusedItemId: item.id,
                                    });
                                    setAssetPreview(null);
                                    setTransitionPreview(null);
                                    setEffectDropTargetId(null);
                                    setActiveSnapGuide(null);
                                  }}
                                >
                                  <button
                                    data-trim="left"
                                    aria-label="Trim clip start"
                                    className="absolute bottom-0 left-0 top-0 z-10 w-2 cursor-ew-resize bg-white/5 hover:bg-primary/70"
                                    onPointerDown={(e) =>
                                      trim(e, item.id, track.id, "left")
                                    }
                                  />
                                  <ClipFace
                                    item={item}
                                    showThumbnail={track.kind !== "audio"}
                                    pixelsPerSecond={pps}
                                    thumbnail={
                                      item.assetId
                                        ? assets.get(item.assetId)?.thumbnail
                                        : undefined
                                    }
                                    waveform={
                                      item.assetId
                                        ? assets.get(item.assetId)?.waveform
                                        : undefined
                                    }
                                  />
                                  {transitionClip && (
                                    <div className="pointer-events-none absolute inset-0 z-[5] text-primary">
                                      <TransitionLines
                                        definitionId={
                                          item.transitionOut?.definitionId ??
                                          item.transitionIn?.definitionId ??
                                          "cross-dissolve"
                                        }
                                        className="h-full w-full"
                                        title={item.name}
                                      />
                                    </div>
                                  )}
                                  {!transitionClip && item.transitionIn && !pairedIn && (
                                    <div
                                      className="pointer-events-none absolute bottom-1 left-0 top-1 z-[5] text-primary"
                                      style={{
                                        width: Math.min(
                                          w,
                                          timeToSeconds(item.transitionIn.duration) *
                                            pps,
                                        ),
                                      }}
                                    >
                                      <TransitionLines
                                        definitionId={item.transitionIn.definitionId}
                                        className="h-full w-full"
                                        side="in"
                                        title="Fade in"
                                      />
                                    </div>
                                  )}
                                  {item.transitionOut && !pairedOut && (
                                    <div
                                      className="pointer-events-none absolute bottom-1 right-0 top-1 z-[5] text-primary"
                                      style={{
                                        width: Math.min(
                                          w,
                                          timeToSeconds(item.transitionOut.duration) *
                                            pps,
                                        ),
                                      }}
                                    >
                                      <TransitionLines
                                        definitionId={item.transitionOut.definitionId}
                                        className="h-full w-full"
                                        side="out"
                                        title="Fade out"
                                      />
                                    </div>
                                  )}
                                  <button
                                    data-trim="right"
                                    aria-label="Trim clip end"
                                    className="absolute bottom-0 right-0 top-0 z-10 w-2 cursor-ew-resize bg-white/5 hover:bg-primary/70"
                                    onPointerDown={(e) =>
                                      trim(e, item.id, track.id, "right")
                                    }
                                  />
                                </ContextMenuTrigger>
                                <ContextMenuContent>
                                  <ContextMenuGroup>
                                    <ContextMenuLabel>{item.name}</ContextMenuLabel>
                                  </ContextMenuGroup>
                                  {compositionClip && item.sequenceId ? (
                                    <ContextMenuItem
                                      onClick={() => {
                                        if (item.sequenceId)
                                          store.openSequence(item.sequenceId);
                                      }}
                                    >
                                      <ClapperboardIcon /> Open sequence
                                    </ContextMenuItem>
                                  ) : null}
                                  <ContextMenuItem
                                    onClick={() =>
                                      nestSelectionIntoNewSequence(
                                        selected
                                          ? session.selectedItemIds
                                          : [item.id],
                                      )
                                    }
                                  >
                                    <ClapperboardIcon /> Add to new sequence
                                  </ContextMenuItem>
                                  <ContextMenuItem
                                    disabled={
                                      timeToSeconds(store.getState().session.playhead) <=
                                        timeToSeconds(item.range.start) ||
                                      timeToSeconds(store.getState().session.playhead) >=
                                        timeToSeconds(item.range.start) +
                                          timeToSeconds(item.range.duration)
                                    }
                                    onClick={() =>
                                      store.dispatch({
                                        type: "item/split",
                                        sequenceId: sequence.id,
                                        trackId: track.id,
                                        itemId: item.id,
                                        at: store.getState().session.playhead,
                                        rightItemId: createId("ItemId"),
                                      })
                                    }
                                  >
                                    <ScissorsIcon /> Split at playhead
                                  </ContextMenuItem>
                                  <ContextMenuItem
                                    onClick={() => duplicateSelected([item.id])}
                                  >
                                    <CopyIcon /> Duplicate
                                  </ContextMenuItem>
                                  <ContextMenuSeparator />
                                  <ContextMenuItem
                                    onClick={() =>
                                      store.dispatch({
                                        type: "item/update",
                                        sequenceId: sequence.id,
                                        trackId: track.id,
                                        itemId: item.id,
                                        patch: { enabled: !item.enabled },
                                      })
                                    }
                                  >
                                    {item.enabled ? <EyeOffIcon /> : <EyeIcon />}
                                    {item.enabled ? "Disable" : "Enable"}
                                  </ContextMenuItem>
                                  {item.audio && (
                                    <ContextMenuItem
                                      onClick={() =>
                                        store.dispatch({
                                          type: "item/update",
                                          sequenceId: sequence.id,
                                          trackId: track.id,
                                          itemId: item.id,
                                          patch: {
                                            audio: {
                                              ...item.audio!,
                                              muted: !item.audio!.muted,
                                            },
                                          },
                                        })
                                      }
                                    >
                                      {item.audio.muted ? (
                                        <Volume2Icon />
                                      ) : (
                                        <VolumeXIcon />
                                      )}
                                      {item.audio.muted ? "Unmute" : "Mute"}
                                    </ContextMenuItem>
                                  )}
                                  {track.kind !== "audio" &&
                                    item.assetId &&
                                    store
                                      .getState()
                                      .project?.assets.find(
                                        (asset) =>
                                          asset.id === item.assetId &&
                                          asset.kind === "media" &&
                                          asset.mediaKind === "video",
                                      ) &&
                                    assets.get(item.assetId)?.waveform && (
                                      <ContextMenuItem
                                        onClick={() =>
                                          separateAudio(item.id).catch((error) =>
                                            window.alert(
                                              error instanceof Error
                                                ? error.message
                                                : "Could not separate audio.",
                                            ),
                                          )
                                        }
                                      >
                                        <AudioLinesIcon /> Separate audio
                                      </ContextMenuItem>
                                    )}
                                  {!transitionClip &&
                                  (item.transitionIn || item.transitionOut) ? (
                                    <ContextMenuItem
                                      onClick={() =>
                                        store.transaction(
                                          [
                                            {
                                              type: "item/update",
                                              sequenceId: sequence.id,
                                              trackId: track.id,
                                              itemId: item.id,
                                              patch: {
                                                transitionIn: undefined,
                                                transitionOut: undefined,
                                              },
                                            },
                                            ...(previousItem && pairedIn
                                              ? [
                                                  {
                                                    type: "item/update" as const,
                                                    sequenceId: sequence.id,
                                                    trackId: track.id,
                                                    itemId: previousItem.id,
                                                    patch: { transitionOut: undefined },
                                                  },
                                                ]
                                              : []),
                                            ...(nextItem && pairedOut
                                              ? [
                                                  {
                                                    type: "item/update" as const,
                                                    sequenceId: sequence.id,
                                                    trackId: track.id,
                                                    itemId: nextItem.id,
                                                    patch: { transitionIn: undefined },
                                                  },
                                                ]
                                              : []),
                                          ],
                                          { label: "Remove transition" },
                                        )
                                      }
                                    >
                                      <BlendIcon /> Remove transition
                                    </ContextMenuItem>
                                  ) : null}
                                  <ContextMenuSeparator />
                                  <ContextMenuItem
                                    variant="destructive"
                                    onClick={() => {
                                      const commands = commandsForRemovingItems(
                                        sequence,
                                        [{ trackId: track.id, itemId: item.id }],
                                      );
                                      const removed = new Set(
                                        commands.flatMap((command) =>
                                          command.type === "item/remove"
                                            ? [command.itemId]
                                            : [],
                                        ),
                                      );
                                      store.transaction(commands, {
                                        label: transitionClip
                                          ? "Delete transition"
                                          : "Delete clip",
                                      });
                                      store.updateSession({
                                        selectedItemIds: session.selectedItemIds.filter(
                                          (id) => !removed.has(id),
                                        ),
                                        focusedItemId:
                                          session.focusedItemId &&
                                          removed.has(session.focusedItemId)
                                            ? null
                                            : session.focusedItemId,
                                      });
                                    }}
                                  >
                                    <Trash2Icon />{" "}
                                    {transitionClip ? "Delete transition" : "Delete clip"}
                                  </ContextMenuItem>
                                </ContextMenuContent>
                              </ContextMenu>
                            );
                          })}
                          {drag &&
                            drag.items.map((draggedItem) => {
                              const trackDelta =
                                sequence.tracks.findIndex(
                                  (candidate) => candidate.id === drag.targetTrackId,
                                ) -
                                sequence.tracks.findIndex(
                                  (candidate) => candidate.id === drag.anchorTrackId,
                                );
                              const sourceIndex = sequence.tracks.findIndex(
                                (candidate) => candidate.id === draggedItem.trackId,
                              );
                              const destination =
                                sequence.tracks[sourceIndex + trackDelta];
                              if (
                                destination?.id !== track.id ||
                                draggedItem.trackId === track.id
                              )
                                return null;
                              const sourceItem = sequence.tracks
                                .flatMap((candidate) => candidate.items)
                                .find(
                                  (candidate) => candidate.id === draggedItem.itemId,
                                );
                              if (!sourceItem) return null;
                              const previewStart =
                                draggedItem.start +
                                drag.previewStart -
                                drag.anchorStart;
                              const destIndex = orderedTracks.findIndex(
                                (candidate) => candidate.id === destination.id,
                              );
                              const destColor = trackSwatch(
                                destination.color,
                                Math.max(0, destIndex),
                              );
                              const runtime = sourceItem.assetId
                                ? assets.get(sourceItem.assetId)
                                : undefined;
                              return (
                                <div
                                  key={draggedItem.itemId}
                                  className={`pointer-events-none absolute z-30 overflow-hidden rounded border border-primary shadow-lg ${draggedItem.kind === "transition" ? "top-1/2 h-1/2 -translate-y-1/2" : "bottom-1 top-1"}`}
                                  style={{
                                    left: previewStart * pps,
                                    width: Math.max(18, draggedItem.duration * pps),
                                    backgroundColor: clipFillColor(
                                      destColor,
                                      draggedItem.kind === "transition",
                                    ),
                                  }}
                                >
                                  <ClipFace
                                    item={sourceItem}
                                    showThumbnail={destination.kind !== "audio"}
                                    pixelsPerSecond={pps}
                                    thumbnail={runtime?.thumbnail}
                                    waveform={runtime?.waveform}
                                  />
                                </div>
                              );
                            })}
                          {transitionPreview?.trackId === track.id && (
                            <div
                              className="pointer-events-none absolute top-1/2 z-30 h-1/2 -translate-y-1/2 overflow-hidden rounded border-2 border-primary bg-primary/20"
                              style={{
                                left: transitionPreview.start * pps,
                                width: Math.max(12, transitionPreview.duration * pps),
                              }}
                            >
                              <p className="truncate px-2 pt-1 text-[10px] font-semibold text-[color:var(--timeline-clip-ink)]">
                                Place transition
                              </p>
                            </div>
                          )}
                          {assetPreview?.trackId === track.id && (
                            <div
                              className="pointer-events-none absolute bottom-1 top-1 z-30 overflow-hidden rounded border-2 border-primary bg-primary/25"
                              style={{
                                left: assetPreview.start * pps,
                                width: Math.max(18, assetPreview.duration * pps),
                              }}
                            >
                              <p className="truncate px-3 pt-2 text-[10px] font-semibold text-[color:var(--timeline-clip-ink)]">
                                Place at {assetPreview.start.toFixed(2)}s
                              </p>
                            </div>
                          )}
                        </div>
                      </>
                    )}
                  </SortableTrackRow>
                  {index < orderedTracks.length - 1 && (
                    <div
                      data-new-track-index={index + 1}
                      className={
                        newTrackIndex === index + 1
                          ? "relative z-10 flex h-[22px] shrink-0 overflow-hidden border-b border-primary bg-primary/50 transition-all"
                          : "relative z-10 h-0 shrink-0"
                      }
                    >
                      <div
                        className={
                          newTrackIndex === index + 1
                            ? "absolute inset-0"
                            : "absolute inset-x-0 top-0 h-3 -translate-y-1/2"
                        }
                        onDragEnter={(e) => {
                          e.preventDefault();
                          if (isEffectDrag(e.dataTransfer.types)) return;
                          if (e.dataTransfer.types.includes("application/x-skx-track"))
                            return;
                          if (newTrackTimer.current) clearTimeout(newTrackTimer.current);
                          newTrackTimer.current = setTimeout(() => {
                            internalNewTrackIndex.current = index + 1;
                            setNewTrackIndex(index + 1);
                          }, NEW_TRACK_HOVER_MS);
                        }}
                        onDragOver={(e) => {
                          e.preventDefault();
                          e.dataTransfer.dropEffect = "copy";
                        }}
                        onDragLeave={(e) => {
                          if (e.currentTarget.contains(e.relatedTarget as Node))
                            return;
                          if (newTrackTimer.current) clearTimeout(newTrackTimer.current);
                          if (internalNewTrackIndex.current === index + 1)
                            internalNewTrackIndex.current = null;
                          setNewTrackIndex((current) =>
                            current === index + 1 ? null : current,
                          );
                        }}
                        onDrop={async (e) => {
                          e.preventDefault();
                          if (isEffectDrag(e.dataTransfer.types)) return;
                          const bounds = e.currentTarget.getBoundingClientRect();
                          if (newTrackTimer.current) clearTimeout(newTrackTimer.current);
                          // Dropping on the between-track gap is enough intent —
                          // do not require the 250ms reveal to still be latched
                          // (dragLeave flicker used to cancel sequence drops).
                          internalNewTrackIndex.current = null;
                          setNewTrackIndex(null);
                          await dropMediaOnNewTrack(e, index + 1, bounds);
                        }}
                      />
                      {newTrackIndex === index + 1 && (
                        <div className="pointer-events-none sticky left-0 flex w-36 items-center justify-center gap-1 text-[10px] font-semibold text-primary-foreground">
                          <PlusIcon size={12} /> New track
                        </div>
                      )}
                      {drag && newTrackIndex === index + 1 && (
                        <NewTrackClipGhosts
                          drag={drag}
                          tracks={orderedTracks}
                          pixelsPerSecond={pps}
                        />
                      )}
                    </div>
                  )}
                </React.Fragment>
              ))}
            </SortableContext>
          </DndContext>
          <div
            data-new-track-index={orderedTracks.length}
            className={`relative flex min-h-[4.5rem] flex-1 overflow-hidden border-b transition-colors ${
              newTrackIndex === orderedTracks.length
                ? "border-primary bg-primary/20"
                : "border-transparent"
            }`}
            onDragEnter={(e) => {
              e.preventDefault();
              if (isEffectDrag(e.dataTransfer.types)) return;
              if (e.dataTransfer.types.includes("application/x-skx-track")) return;
              if (newTrackTimer.current) clearTimeout(newTrackTimer.current);
              setNewTrackIndex(orderedTracks.length);
            }}
            onDragOver={(e) => {
              e.preventDefault();
              if (isEffectDrag(e.dataTransfer.types)) return;
              if (e.dataTransfer.types.includes("application/x-skx-track")) return;
              e.dataTransfer.dropEffect = "copy";
              setNewTrackIndex(orderedTracks.length);
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node))
                setNewTrackIndex(null);
            }}
            onDrop={async (e) => {
              e.preventDefault();
              if (isEffectDrag(e.dataTransfer.types)) return;
              if (newTrackTimer.current) clearTimeout(newTrackTimer.current);
              const sourceId = e.dataTransfer.getData("application/x-skx-track");
              if (sourceId) return;
              const bounds = e.currentTarget.getBoundingClientRect();
              await dropMediaOnNewTrack(e, orderedTracks.length, bounds);
            }}
          >
            {newTrackIndex === orderedTracks.length && (
              <div className="pointer-events-none sticky left-0 flex h-6 w-36 items-center justify-center gap-1 self-start text-[10px] font-semibold text-primary-foreground">
                <PlusIcon size={12} /> New track
              </div>
            )}
            {drag && newTrackIndex === orderedTracks.length && (
              <NewTrackClipGhosts
                drag={drag}
                tracks={orderedTracks}
                pixelsPerSecond={pps}
              />
            )}
          </div>
        </div>
          <TimelinePlayhead pixelsPerSecond={pps} />
          {activeSnapGuide !== null ? (
            <TimelineSnapGuide time={activeSnapGuide} pixelsPerSecond={pps} />
          ) : null}
        </div>
      </AppPane>
      <ZoomScrollbar
        contentSize={duration}
        viewStart={timelineViewStart}
        viewSize={timelineViewSize}
        minViewSize={timelineMinViewSize}
        maxViewSize={Math.max(timelineMaxViewSize, duration)}
        onChange={applyTimelineView}
        aria-label="Sequence timeline zoom and scroll"
        className="border-t border-border"
      />
      </div>
      <AudioMeter />
      {markerMenu && markerMenuTarget && (
        <div
          data-marker-menu
          role="menu"
          aria-label={`Actions for ${markerMenuTarget.name}`}
          className="fixed z-[100] w-48 rounded-lg bg-popover p-1 text-popover-foreground shadow-md ring-1 ring-foreground/10"
          style={{
            left: Math.min(markerMenu.x, window.innerWidth - 200),
            top: Math.min(markerMenu.y, window.innerHeight - 190),
          }}
          onContextMenu={(event) => event.preventDefault()}
        >
          <p className="px-1.5 py-1 text-xs font-medium text-muted-foreground">
            {markerMenuTarget.name}
          </p>
          <div className="my-1 h-px bg-border" />
          <button
            type="button"
            role="menuitem"
            className="flex w-full items-center gap-1.5 rounded-md px-1.5 py-1 text-left text-sm hover:bg-accent hover:text-accent-foreground"
            onClick={() => {
              setMarkerName(markerMenuTarget.name);
              setRenameMarker({
                id: markerMenuTarget.id,
                name: markerMenuTarget.name,
              });
              setMarkerMenu(null);
            }}
          >
            <RenameIcon className="size-4" /> Rename marker…
          </button>
          <p className="px-1.5 pb-0.5 pt-2 text-[10px] text-muted-foreground">
            Marker color
          </p>
          <div className="grid grid-cols-4 gap-1 p-1">
            {MARKER_COLORS.map((color) => (
              <button
                key={color}
                type="button"
                aria-label={`Set marker color ${color}`}
                aria-pressed={color === markerMenuTarget.color}
                className="size-7 rounded border border-white/20 hover:ring-2 hover:ring-ring aria-pressed:ring-2 aria-pressed:ring-ring"
                style={{ backgroundColor: color }}
                onClick={() => {
                  store.dispatch({
                    type: "marker/update",
                    sequenceId: sequence.id,
                    markerId: markerMenuTarget.id,
                    patch: { color },
                  });
                  setMarkerMenu(null);
                }}
              />
            ))}
          </div>
          <div className="my-1 h-px bg-border" />
          <button
            type="button"
            role="menuitem"
            className="flex w-full items-center gap-1.5 rounded-md px-1.5 py-1 text-left text-sm text-destructive hover:bg-destructive/10"
            onClick={() => {
              store.dispatch({
                type: "marker/remove",
                sequenceId: sequence.id,
                markerId: markerMenuTarget.id,
              });
              setMarkerMenu(null);
            }}
          >
            <Trash2Icon className="size-4" /> Delete marker
          </button>
        </div>
      )}
      <Dialog
        open={renameMarker !== null}
        onOpenChange={(open) => !open && setRenameMarker(null)}
      >
        <DialogContent>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              if (!renameMarker || !markerName.trim()) return;
              store.dispatch({
                type: "marker/update",
                sequenceId: sequence.id,
                markerId: renameMarker.id,
                patch: { name: markerName.trim() },
              });
              setRenameMarker(null);
            }}
          >
            <DialogHeader>
              <DialogTitle>Rename marker</DialogTitle>
              <DialogDescription>
                Choose a name for “{renameMarker?.name}”.
              </DialogDescription>
            </DialogHeader>
            <Input
              className="my-4"
              autoFocus
              aria-label="Marker name"
              value={markerName}
              onChange={(event) => setMarkerName(event.target.value)}
            />
            <DialogFooter>
              <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
              <Button type="submit" disabled={!markerName.trim()}>
                Rename
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <Dialog
        open={renameTrack !== null}
        onOpenChange={(open) => !open && setRenameTrack(null)}
      >
        <DialogContent>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              if (!sequence || !renameTrack || !renameName.trim()) return;
              store.dispatch({
                type: "track/update",
                sequenceId: sequence.id,
                trackId: renameTrack.id,
                patch: { name: renameName.trim() },
              });
              setRenameTrack(null);
            }}
          >
            <DialogHeader>
              <DialogTitle>Rename track</DialogTitle>
              <DialogDescription>
                Choose a new name for this timeline track.
              </DialogDescription>
            </DialogHeader>
            <Input
              className="my-4"
              autoFocus
              aria-label="Track name"
              value={renameName}
              onChange={(event) => setRenameName(event.target.value)}
            />
            <DialogFooter>
              <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
              <Button type="submit" disabled={!renameName.trim()}>
                Rename
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <AlertDialog
        open={deleteTrack !== null}
        onOpenChange={(open) => !open && setDeleteTrack(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Are you sure you want to delete “{deleteTrack?.name}”?
            </AlertDialogTitle>
            <AlertDialogDescription>
              All clips on this track will also be deleted. This can be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <p className="mr-auto self-center text-[10px] text-muted-foreground">
              Hold Shift to skip this confirmation.
            </p>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                if (sequence && deleteTrack)
                  store.dispatch({
                    type: "track/remove",
                    sequenceId: sequence.id,
                    trackId: deleteTrack.id,
                  });
                setDeleteTrack(null);
              }}
            >
              Delete track
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
