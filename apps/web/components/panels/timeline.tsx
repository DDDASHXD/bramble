"use client";
import React from "react";
import {
  matchesShortcut,
  shortcutLabel,
  type ShortcutId,
} from "@/lib/keyboard-shortcuts";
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
  secondsToTime,
  selectActiveSequence,
  timeToSeconds,
  type ItemId,
  type TrackId,
  type AssetId,
} from "@workspace/editor-core";
import { useEditorSelector, useEditorStore } from "@workspace/editor-core/react";
import AppPane from "../app-pane";
import { useMediaWorkflow } from "../media-workflow";

const HEADER = 144;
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
const restrictTrackToVerticalAxis: Modifier = ({ transform }) => ({
  ...transform,
  x: 0,
});

/* dnd-kit exposes callback refs and reactive transform values as one hook result. */
/* eslint-disable react-hooks/refs */
const SortableTrackRow = ({
  id,
  height,
  children,
}: {
  id: TrackId;
  height: number;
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
      className={`flex border-b border-border ${sortable.isDragging ? "relative z-40 opacity-90 shadow-2xl ring-1 ring-primary" : ""}`}
      style={{
        height,
        transform: CSS.Transform.toString(sortable.transform),
        transition: sortable.transition,
      }}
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
  muted,
}: {
  peaks: Float32Array;
  samplesPerSecond: number;
  sourceStart: number;
  playbackRate: number;
  pixelsPerSecond: number;
  volume: number;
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
      context.fillStyle = "rgba(255,255,255,.58)";
      const center = element.height / 2;
      const gain = muted ? 0 : Math.max(0, volume);
      for (let x = 0; x < element.width; x += Math.max(1, Math.round(ratio))) {
        const timelineTime = x / ratio / pixelsPerSecond;
        const sourceTime = sourceStart + timelineTime * playbackRate;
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
    return () => observer.disconnect();
  }, [
    muted,
    peaks,
    pixelsPerSecond,
    playbackRate,
    samplesPerSecond,
    sourceStart,
    volume,
  ]);
  return (
    <canvas
      ref={canvas}
      className="pointer-events-none absolute inset-1 h-[calc(100%-0.5rem)] w-[calc(100%-0.5rem)] opacity-70"
    />
  );
};

export default function Timeline() {
  const store = useEditorStore();
  const sequence = useEditorSelector(selectActiveSequence);
  const session = useEditorSelector((s) => s.session);
  const {
    addAssetToTimeline,
    addTrack,
    addText,
    addShape,
    removeSelected,
    splitSelected,
    importFiles,
    assets,
  } = useMediaWorkflow();
  const [shapeMenu, setShapeMenu] = React.useState(false);
  const [drag, setDrag] = React.useState<{
    anchorItemId: ItemId;
    anchorTrackId: TrackId;
    anchorStart: number;
    items: Array<{ itemId: ItemId; trackId: TrackId; start: number; duration: number }>;
    offset: number;
    targetTrackId: TrackId;
    previewStart: number;
  } | null>(null);
  const [assetPreview, setAssetPreview] = React.useState<{
    assetId?: AssetId;
    trackId: TrackId;
    start: number;
    duration: number;
    files?: File[];
  } | null>(null);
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
  const newTrackTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const internalNewTrackIndex = React.useRef<number | null>(null);
  const orderedTracks = React.useMemo(
    () => [...(sequence?.tracks ?? [])].sort((a, b) => a.order - b.order),
    [sequence],
  );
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
  const zoom = Math.max(0.5, session.timelineZoom);
  const pps = 80 * zoom;
  const duration =
    Math.max(
      15,
      ...(sequence?.tracks.flatMap((t) =>
        t.items.map(
          (i) => timeToSeconds(i.range.start) + timeToSeconds(i.range.duration),
        ),
      ) ?? [0]),
    ) + 2;
  const width = duration * pps;
  React.useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      )
        return;
      if (matchesShortcut(e, "edit.delete")) removeSelected();
      if (matchesShortcut(e, "edit.clearSelection"))
        store.updateSession({ selectedItemIds: [], focusedItemId: null });
      if (matchesShortcut(e, "tool.pointer"))
        store.updateSession({ activeTool: "select" });
      if (matchesShortcut(e, "tool.text")) addText();
      if (matchesShortcut(e, "tool.square")) addShape("square");
      if (matchesShortcut(e, "tool.circle")) addShape("circle");
      if (matchesShortcut(e, "tool.draw")) store.updateSession({ activeTool: "pen" });
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [addShape, addText, removeSelected, store]);

  const snapStart = React.useCallback(
    (
      raw: number,
      clipDuration: number,
      movingIds: ItemId[] = [],
      movingOffsets = [0, clipDuration],
    ) => {
      if (!session.snapping || !sequence) return Math.max(0, raw);
      const threshold = 10 / pps;
      const points = [
        0,
        timeToSeconds(session.playhead),
        ...sequence.tracks.flatMap((track) =>
          track.items
            .filter((item) => !movingIds.includes(item.id))
            .flatMap((item) => {
              const start = timeToSeconds(item.range.start);
              return [start, start + timeToSeconds(item.range.duration)];
            }),
        ),
      ];
      let best = Math.max(0, raw),
        distance = threshold;
      for (const point of points)
        for (const offset of movingOffsets) {
          const candidate = point - offset;
          const delta = Math.abs(candidate - raw);
          if (delta <= distance) {
            best = Math.max(0, candidate);
            distance = delta;
          }
        }
      return best;
    },
    [pps, sequence, session.playhead, session.snapping],
  );

  React.useEffect(() => {
    if (!drag || !sequence) return;
    const pointerMove = (event: PointerEvent) => {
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
      let insertionIndex = activeHotTarget
        ? Number(activeHotTarget.dataset.newTrackIndex)
        : null;
      if (insertionIndex === null && trackRows.length) {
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
      if (insertionIndex !== null && Number.isFinite(insertionIndex)) {
        internalNewTrackIndex.current = insertionIndex;
        setNewTrackIndex(insertionIndex);
        const anchor = drag.items.find((item) => item.itemId === drag.anchorItemId);
        const timelineBounds = trackRows[0]?.getBoundingClientRect();
        if (anchor && timelineBounds) {
          const movingOffsets = drag.items.flatMap((item) => {
            const relativeStart = item.start - drag.anchorStart;
            return [relativeStart, relativeStart + item.duration];
          });
          const snappedStart = snapStart(
            (event.clientX - timelineBounds.left - drag.offset) / pps,
            anchor.duration,
            drag.items.map((item) => item.itemId),
            movingOffsets,
          );
          const earliestStart = Math.min(...drag.items.map((item) => item.start));
          const previewStart = Math.max(
            snappedStart,
            drag.anchorStart - earliestStart,
          );
          setDrag((current) =>
            current ? { ...current, previewStart } : null,
          );
        }
        return;
      }
      if (internalNewTrackIndex.current !== null) {
        internalNewTrackIndex.current = null;
        setNewTrackIndex(null);
      }
      const row = pointedElement?.closest<HTMLElement>("[data-timeline-track]");
      const targetTrackId =
        (row?.dataset.timelineTrack as TrackId | undefined) ?? drag.targetTrackId;
      const bounds = row?.getBoundingClientRect();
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
        const destination = sequence.tracks[sourceIndex + trackDelta];
        return destination && !destination.locked;
      });
      if (!destinationsAreValid) return;
      const rawStart = (event.clientX - bounds.left - drag.offset) / pps;
      const movingOffsets = drag.items.flatMap((item) => {
        const relativeStart = item.start - drag.anchorStart;
        return [relativeStart, relativeStart + item.duration];
      });
      const snappedStart = snapStart(
        rawStart,
        anchor.duration,
        drag.items.map((item) => item.itemId),
        movingOffsets,
      );
      const earliestStart = Math.min(...drag.items.map((item) => item.start));
      const previewStart = Math.max(snappedStart, drag.anchorStart - earliestStart);
      setDrag((current) =>
        current ? { ...current, targetTrackId, previewStart } : null,
      );
    };
    const pointerUp = () => {
      const insertionIndex = internalNewTrackIndex.current;
      if (insertionIndex !== null) {
        const trackId = addTrack(insertionIndex);
        if (trackId)
          store.transaction(
            drag.items.map((item) => ({
              type: "item/move" as const,
              sequenceId: sequence.id,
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
        internalNewTrackIndex.current = null;
        setNewTrackIndex(null);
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
      setDrag(null);
    };
    window.addEventListener("pointermove", pointerMove);
    window.addEventListener("pointerup", pointerUp, { once: true });
    return () => {
      window.removeEventListener("pointermove", pointerMove);
      window.removeEventListener("pointerup", pointerUp);
    };
  }, [addTrack, drag, sequence, pps, snapStart, store]);
  if (!sequence)
    return (
      <AppPane className="h-full items-center justify-center text-xs">
        Preparing sequence…
      </AppPane>
    );
  const seek = (e: React.PointerEvent<HTMLElement>) => {
    const bounds = e.currentTarget.getBoundingClientRect();
    store.updateSession({
      playhead: secondsToTime(
        Math.max(0, Math.min(duration, (e.clientX - bounds.left) / pps)),
      ),
    });
  };
  const trim = (
    e: React.PointerEvent,
    itemId: ItemId,
    trackId: TrackId,
    side: "left" | "right",
  ) => {
    e.stopPropagation();
    const item = sequence.tracks
      .find((t) => t.id === trackId)
      ?.items.find((i) => i.id === itemId);
    if (!item) return;
    const stretch = e.shiftKey;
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
    const assetDuration =
      asset?.kind === "media"
        ? timeToSeconds(
            asset.metadata?.duration ?? secondsToTime(sourceStart + sourceLength),
          )
        : sourceStart + sourceLength;
    const snapPoints = [
      0,
      timeToSeconds(session.playhead),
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
    const snapEdge = (raw: number) => {
      if (!session.snapping) return raw;
      const threshold = 10 / pps;
      let best = raw;
      let distance = threshold;
      for (const point of snapPoints) {
        const delta = Math.abs(point - raw);
        if (delta <= distance) {
          best = point;
          distance = delta;
        }
      }
      return best;
    };
    const onMove = (event: PointerEvent) => {
      const delta = (event.clientX - startX) / pps;
      let nextStart =
        side === "left"
          ? Math.max(0, Math.min(start + length - 0.1, snapEdge(start + delta)))
          : start;
      let nextDuration =
        side === "left"
          ? Math.max(0.1, length - (nextStart - start))
          : Math.max(0.1, snapEdge(start + length + delta) - start);
      if (!stretch) {
        if (side === "left") {
          const consumed = (nextStart - start) * currentRate;
          if (sourceStart + consumed < 0) nextStart = start - sourceStart / currentRate;
          nextDuration = length - (nextStart - start);
        } else {
          nextDuration = Math.min(
            nextDuration,
            Math.max(0.1, (assetDuration - sourceStart) / currentRate),
          );
        }
      }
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
        { mergeKey: `trim:${itemId}` },
      );
    };
    const done = () => {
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
            {shortcutLabel(shortcut)}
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
            "Add text",
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label="Add text"
              onClick={addText}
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
                variant={shapeMenu ? "secondary" : "ghost"}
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
                        variant="ghost"
                        aria-label={label}
                        onClick={() => {
                          addShape(preset);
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
                store.updateSession({
                  activeTool: session.activeTool === "pen" ? "select" : "pen",
                })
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
            "Delete selected",
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label="Delete selected"
              onClick={removeSelected}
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
                store.updateSession({ timelineZoom: Math.max(0.5, zoom - 0.25) })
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
                store.updateSession({ timelineZoom: Math.min(4, zoom + 0.25) })
              }
            >
              <ZoomInIcon />
            </Button>,
            "view.zoomIn",
          )}
        </AppPane>
      </TooltipProvider>
      <AppPane className="z-10 h-full min-w-0 flex-1 overflow-auto border border-transparent p-0 select-none focus:border-primary focus:outline-none">
        <div className="sticky top-0 z-30 flex h-9 min-w-max border-b border-border bg-card">
          <div className="sticky left-0 z-40 flex w-36 items-center border-r border-border bg-card px-3 text-[10px] font-semibold">
            {sequence.name}
          </div>
          <div
            className="relative touch-none cursor-ew-resize"
            style={{ width }}
            onPointerDown={(e) => {
              seek(e);
              e.currentTarget.setPointerCapture(e.pointerId);
            }}
            onPointerMove={(e) => {
              if (e.currentTarget.hasPointerCapture(e.pointerId)) seek(e);
            }}
          >
            {Array.from({ length: Math.ceil(duration) + 1 }, (_, i) => (
              <span
                key={i}
                className="pointer-events-none absolute bottom-0 top-0 border-l border-border/60 pl-1 pt-1 font-mono text-[8px] text-muted-foreground"
                style={{ left: i * pps }}
              >
                {i % 5 === 0 ? `${i}s` : ""}
              </span>
            ))}
          </div>
        </div>
        <div className="relative min-w-max">
          <div
            data-new-track-index={0}
            className={`flex overflow-hidden border-b transition-all ${newTrackIndex === 0 ? "h-6 border-primary bg-primary/50" : "h-1 border-transparent"}`}
            onDragEnter={(e) => {
              e.preventDefault();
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
              const id = e.dataTransfer.getData("application/x-skx-asset");
              const asset = id
                ? store
                    .getState()
                    .project?.assets.find(
                      (candidate) =>
                        candidate.id === id && candidate.kind === "media",
                    )
                : undefined;
              const clipDuration =
                asset?.kind === "media"
                  ? timeToSeconds(asset.metadata?.duration ?? secondsToTime(5))
                  : 5;
              const start = snapStart(
                Math.max(0, (e.clientX - bounds.left - HEADER) / pps),
                clipDuration,
              );
              const trackId = addTrack(0);
              setNewTrackIndex(null);
              if (!trackId) return;
              if (id) addAssetToTimeline(id as AssetId, { trackId, start });
              else if (e.dataTransfer.files.length) {
                const ids = await importFiles(e.dataTransfer.files);
                ids.forEach((assetId, index) =>
                  addAssetToTimeline(assetId, {
                    trackId,
                    start: start + index * 0.25,
                  }),
                );
              }
            }}
          >
            {newTrackIndex === 0 && (
              <div className="sticky left-0 flex w-36 items-center justify-center gap-1 text-[10px] font-semibold text-primary-foreground">
                <PlusIcon size={12} /> New track
              </div>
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
                  <SortableTrackRow id={track.id} height={track.height}>
                    {({ attributes, listeners, setActivatorNodeRef }) => (
                      <>
                        <ContextMenu>
                          <ContextMenuTrigger
                            render={
                              <div
                                ref={setActivatorNodeRef}
                                {...attributes}
                                {...listeners}
                                className="sticky left-0 z-20 flex w-36 shrink-0 touch-none cursor-grab items-center gap-2 border-r border-border bg-card px-3 active:cursor-grabbing"
                              />
                            }
                          >
                            <span
                              className="size-2.5 shrink-0 rounded-full"
                              style={{
                                backgroundColor:
                                  track.color ??
                                  TRACK_COLORS[index % TRACK_COLORS.length],
                              }}
                            />
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-[11px]">{track.name}</p>
                            </div>
                            <Button
                              size="icon-xs"
                              variant="ghost"
                              aria-label="Delete track"
                              disabled={orderedTracks.length === 1}
                              onClick={() =>
                                store.dispatch({
                                  type: "track/remove",
                                  sequenceId: sequence.id,
                                  trackId: track.id,
                                })
                              }
                            >
                              <Trash2Icon />
                            </Button>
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
                              onClick={() =>
                                setDeleteTrack({ id: track.id, name: track.name })
                              }
                            >
                              <Trash2Icon /> Delete track
                            </ContextMenuItem>
                          </ContextMenuContent>
                        </ContextMenu>
                        <div
                          data-timeline-track={track.id}
                          className="relative bg-background/40"
                          style={{ width }}
                          onDragOver={(e) => {
                            e.preventDefault();
                            const bounds = e.currentTarget.getBoundingClientRect();
                            const id = e.dataTransfer.getData(
                              "application/x-skx-asset",
                            ) as AssetId;
                            const asset =
                              sequence && id
                                ? store
                                    .getState()
                                    .project?.assets.find(
                                      (candidate) =>
                                        candidate.id === id &&
                                        candidate.kind === "media",
                                    )
                                : undefined;
                            const clipDuration =
                              asset && asset.kind === "media"
                                ? timeToSeconds(
                                    asset.metadata?.duration ?? secondsToTime(5),
                                  )
                                : 5;
                            setAssetPreview({
                              assetId: id || undefined,
                              files: e.dataTransfer.files.length
                                ? Array.from(e.dataTransfer.files)
                                : undefined,
                              trackId: track.id,
                              start: snapStart(
                                (e.clientX - bounds.left) / pps,
                                clipDuration,
                              ),
                              duration: clipDuration,
                            });
                          }}
                          onDragLeave={(e) => {
                            if (!e.currentTarget.contains(e.relatedTarget as Node))
                              setAssetPreview(null);
                          }}
                          onDrop={async (e) => {
                            e.preventDefault();
                            const id = e.dataTransfer.getData(
                              "application/x-skx-asset",
                            );
                            const preview = assetPreview;
                            setAssetPreview(null);
                            if (id && preview)
                              addAssetToTimeline(id as AssetId, {
                                trackId: track.id,
                                start: preview.start,
                              });
                            else if (e.dataTransfer.files.length) {
                              const ids = await importFiles(e.dataTransfer.files);
                              ids.forEach((assetId, index) =>
                                addAssetToTimeline(assetId, {
                                  trackId: track.id,
                                  start: (preview?.start ?? 0) + index * 0.25,
                                }),
                              );
                            }
                          }}
                          onPointerDown={(e) => {
                            if (e.target !== e.currentTarget) return;
                            store.updateSession({
                              selectedItemIds: [],
                              focusedItemId: null,
                            });
                            seek(e);
                            e.currentTarget.setPointerCapture(e.pointerId);
                          }}
                          onPointerMove={(e) => {
                            if (e.currentTarget.hasPointerCapture(e.pointerId)) seek(e);
                          }}
                        >
                          {track.items.map((item) => {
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
                            return (
                              <ContextMenu key={item.id}>
                                <ContextMenuTrigger
                                  render={<div />}
                                  className={`absolute bottom-1 top-1 overflow-hidden rounded border ${selected ? "ring-1 ring-primary" : ""}`}
                                  style={{
                                    left,
                                    width: w,
                                    opacity:
                                      draggedItem && draggedDestination?.id !== track.id
                                        ? 0
                                        : 1,
                                    borderColor:
                                      track.color ??
                                      TRACK_COLORS[index % TRACK_COLORS.length],
                                    backgroundColor: `${track.color ?? TRACK_COLORS[index % TRACK_COLORS.length]}33`,
                                  }}
                                  onPointerDown={(e) => {
                                    if (e.button !== 0) return;
                                    if ((e.target as HTMLElement).dataset.trim) return;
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
                                    });
                                    const draggedItems = sequence.tracks.flatMap(
                                      (candidateTrack) =>
                                        candidateTrack.items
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
                                          })),
                                    );
                                    setDrag({
                                      anchorItemId: item.id,
                                      anchorTrackId: track.id,
                                      anchorStart: timeToSeconds(item.range.start),
                                      items: draggedItems,
                                      offset: e.nativeEvent.offsetX,
                                      targetTrackId: track.id,
                                      previewStart: timeToSeconds(item.range.start),
                                    });
                                  }}
                                  onContextMenu={() =>
                                    store.updateSession({
                                      selectedItemIds: [item.id],
                                      focusedItemId: item.id,
                                    })
                                  }
                                >
                                  <button
                                    data-trim="left"
                                    aria-label="Trim clip start"
                                    className="absolute bottom-0 left-0 top-0 z-10 w-2 cursor-ew-resize bg-white/5 hover:bg-primary/70"
                                    onPointerDown={(e) =>
                                      trim(e, item.id, track.id, "left")
                                    }
                                  />
                                  {item.assetId &&
                                    assets.get(item.assetId)?.thumbnail && (
                                      // Blob/data URLs are local runtime media and cannot use next/image.
                                      // eslint-disable-next-line @next/next/no-img-element
                                      <img
                                        src={assets.get(item.assetId)!.thumbnail}
                                        alt=""
                                        className="pointer-events-none absolute bottom-1 left-2 top-1 aspect-video rounded-sm object-cover opacity-70"
                                      />
                                    )}
                                  {item.assetId &&
                                    assets.get(item.assetId)?.waveform && (
                                      <AudioWaveformPreview
                                        peaks={
                                          assets.get(item.assetId)!.waveform!.peaks
                                        }
                                        samplesPerSecond={
                                          assets.get(item.assetId)!.waveform!
                                            .samplesPerSecond
                                        }
                                        sourceStart={timeToSeconds(
                                          item.sourceRange?.start ?? secondsToTime(0),
                                        )}
                                        playbackRate={item.playbackRate ?? 1}
                                        pixelsPerSecond={pps}
                                        volume={item.audio?.volume ?? 1}
                                        muted={item.audio?.muted ?? false}
                                      />
                                    )}
                                  <p
                                    className={`pointer-events-none relative truncate pr-3 pt-2 text-[10px] font-medium text-white ${item.assetId ? "pl-[4.5rem]" : "pl-3"}`}
                                  >
                                    {item.name}
                                  </p>
                                  <p
                                    className={`pointer-events-none text-[8px] text-white/60 ${item.assetId ? "pl-[4.5rem]" : "pl-3"}`}
                                  >
                                    {timeToSeconds(item.range.duration).toFixed(1)}s
                                  </p>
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
                                  <ContextMenuItem
                                    disabled={
                                      timeToSeconds(session.playhead) <=
                                        timeToSeconds(item.range.start) ||
                                      timeToSeconds(session.playhead) >=
                                        timeToSeconds(item.range.start) +
                                          timeToSeconds(item.range.duration)
                                    }
                                    onClick={() =>
                                      store.dispatch({
                                        type: "item/split",
                                        sequenceId: sequence.id,
                                        trackId: track.id,
                                        itemId: item.id,
                                        at: session.playhead,
                                        rightItemId: createId("ItemId"),
                                      })
                                    }
                                  >
                                    <ScissorsIcon /> Split at playhead
                                  </ContextMenuItem>
                                  <ContextMenuItem
                                    onClick={() =>
                                      store.dispatch({
                                        type: "item/add",
                                        sequenceId: sequence.id,
                                        trackId: track.id,
                                        item: {
                                          ...structuredClone(item),
                                          id: createId("ItemId"),
                                          range: {
                                            ...item.range,
                                            start: secondsToTime(
                                              timeToSeconds(item.range.start) +
                                                timeToSeconds(item.range.duration),
                                            ),
                                          },
                                        },
                                      })
                                    }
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
                                  <ContextMenuSeparator />
                                  <ContextMenuItem
                                    variant="destructive"
                                    onClick={() => {
                                      store.dispatch({
                                        type: "item/remove",
                                        sequenceId: sequence.id,
                                        trackId: track.id,
                                        itemId: item.id,
                                      });
                                      store.updateSession({
                                        selectedItemIds: session.selectedItemIds.filter(
                                          (id) => id !== item.id,
                                        ),
                                        focusedItemId:
                                          session.focusedItemId === item.id
                                            ? null
                                            : session.focusedItemId,
                                      });
                                    }}
                                  >
                                    <Trash2Icon /> Delete clip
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
                              const previewStart =
                                draggedItem.start +
                                drag.previewStart -
                                drag.anchorStart;
                              return (
                                <div
                                  key={draggedItem.itemId}
                                  className="pointer-events-none absolute bottom-1 top-1 z-30 overflow-hidden rounded border border-primary bg-primary/30 shadow-lg"
                                  style={{
                                    left: previewStart * pps,
                                    width: Math.max(18, draggedItem.duration * pps),
                                  }}
                                >
                                  <p className="truncate px-3 pt-2 text-[10px] font-medium text-white">
                                    Moving{" "}
                                    {drag.items.length > 1
                                      ? `${drag.items.length} clips`
                                      : "clip"}{" "}
                                    · {previewStart.toFixed(2)}s
                                  </p>
                                </div>
                              );
                            })}
                          {assetPreview?.trackId === track.id && (
                            <div
                              className="pointer-events-none absolute bottom-1 top-1 z-30 overflow-hidden rounded border-2 border-primary bg-primary/25"
                              style={{
                                left: assetPreview.start * pps,
                                width: Math.max(18, assetPreview.duration * pps),
                              }}
                            >
                              <p className="truncate px-3 pt-2 text-[10px] font-semibold text-white">
                                Place at {assetPreview.start.toFixed(2)}s
                              </p>
                            </div>
                          )}
                        </div>
                      </>
                    )}
                  </SortableTrackRow>
                  <div
                    data-new-track-index={index + 1}
                    className={`flex overflow-hidden border-b transition-all ${newTrackIndex === index + 1 ? "h-[22px] border-primary bg-primary/50" : "h-1 border-transparent"}`}
                    onDragEnter={(e) => {
                      e.preventDefault();
                      if (e.dataTransfer.types.includes("application/x-skx-track"))
                        return;
                      if (newTrackTimer.current) clearTimeout(newTrackTimer.current);
                      newTrackTimer.current = setTimeout(
                        () => setNewTrackIndex(index + 1),
                        250,
                      );
                    }}
                    onDragOver={(e) => e.preventDefault()}
                    onDragLeave={() => {
                      if (newTrackTimer.current) clearTimeout(newTrackTimer.current);
                      setNewTrackIndex(null);
                    }}
                    onDrop={async (e) => {
                      e.preventDefault();
                      const bounds = e.currentTarget.getBoundingClientRect();
                      if (newTrackTimer.current) clearTimeout(newTrackTimer.current);
                      if (newTrackIndex !== index + 1) return;
                      const id = e.dataTransfer.getData("application/x-skx-asset");
                      const asset = id
                        ? store
                            .getState()
                            .project?.assets.find(
                              (candidate) =>
                                candidate.id === id && candidate.kind === "media",
                            )
                        : undefined;
                      const clipDuration =
                        asset?.kind === "media"
                          ? timeToSeconds(
                              asset.metadata?.duration ?? secondsToTime(5),
                            )
                          : 5;
                      const start = snapStart(
                        Math.max(0, (e.clientX - bounds.left - HEADER) / pps),
                        clipDuration,
                      );
                      const trackId = addTrack(index + 1);
                      setNewTrackIndex(null);
                      if (!trackId) return;
                      if (id)
                        addAssetToTimeline(id as AssetId, { trackId, start });
                      else if (e.dataTransfer.files.length) {
                        const ids = await importFiles(e.dataTransfer.files);
                        ids.forEach((assetId, offset) =>
                          addAssetToTimeline(assetId, {
                            trackId,
                            start: start + offset * 0.25,
                          }),
                        );
                      }
                    }}
                  >
                    {newTrackIndex === index + 1 && (
                      <div className="sticky left-0 flex w-36 items-center justify-center gap-1 text-[10px] font-semibold text-primary-foreground">
                        <PlusIcon size={12} /> New track
                      </div>
                    )}
                  </div>
                </React.Fragment>
              ))}
            </SortableContext>
          </DndContext>
          <div
            className="pointer-events-none absolute bottom-0 top-0 z-20 w-px bg-red-500"
            style={{ left: HEADER + timeToSeconds(session.playhead) * pps }}
          >
            <span className="absolute -left-1 top-0 size-2 rotate-45 bg-red-500" />
          </div>
        </div>
      </AppPane>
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
            <AlertDialogTitle>Delete “{deleteTrack?.name}”?</AlertDialogTitle>
            <AlertDialogDescription>
              All clips on this track will also be deleted. This can be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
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
