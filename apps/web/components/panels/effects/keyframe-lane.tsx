"use client";

import React from "react";
import {
  keyframePointId,
  secondsToTime,
  timeToSeconds,
  type KeyframeEasing,
  type ProjectCommand,
  type Sequence,
  type TimelineItem,
} from "@workspace/editor-core";
import { useEditorStore } from "@workspace/editor-core/react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@workspace/ui/components/select";
import { ZoomScrollbar } from "../../zoom-scrollbar";
import { buildTimelineRulerTicks, formatTimecode } from "@/lib/timecode";
import {
  normalizeWheelDelta,
  zoomFactorFromWheelDelta,
} from "@/lib/wheel";
import { cn } from "@workspace/ui/lib/utils";
import {
  KEYFRAME_ZOOM_MAX,
  KEYFRAME_ZOOM_MIN,
  MARQUEE_THRESHOLD,
  RULER_HEIGHT,
  ROW_HEIGHT,
  rowHeight,
  type EffectNode,
} from "./schema";

type EditorStore = ReturnType<typeof useEditorStore>;

type KeyframeMarquee = {
  startX: number;
  startY: number;
  currentX: number;
  currentY: number;
};

const rectsIntersect = (
  a: { left: number; top: number; right: number; bottom: number },
  b: { left: number; top: number; right: number; bottom: number },
) =>
  a.left <= b.right &&
  a.right >= b.left &&
  a.top <= b.bottom &&
  a.bottom >= b.top;

const EASINGS: Array<{ value: KeyframeEasing; label: string }> = [
  { value: "linear", label: "Linear" },
  { value: "ease", label: "Ease" },
  { value: "ease-in", label: "Ease in" },
  { value: "ease-out", label: "Ease out" },
  { value: "ease-in-out", label: "Ease in out" },
  { value: "hold", label: "Hold" },
  { value: "spring", label: "Spring" },
  { value: "spring-gentle", label: "Spring gentle" },
  { value: "spring-bouncy", label: "Spring bouncy" },
];

export const KeyframeEasingSelect = ({
  animated,
  item,
  sequence,
  selectedKeyframeIds,
  store,
}: {
  animated: boolean;
  item: TimelineItem | null;
  sequence: Sequence | null;
  selectedKeyframeIds: string[];
  store: EditorStore;
}) => {
const setSelectedEasing = (easing: KeyframeEasing) => {
    if (!sequence || !selectedKeyframeIds.length) return;
    const selected = new Set(selectedKeyframeIds);
    const commands: ProjectCommand[] = [];
    for (const candidateTrack of sequence.tracks)
      for (const candidateItem of candidateTrack.items) {
        let changed = false;
        const keyframes = Object.fromEntries(
          Object.entries(candidateItem.keyframes ?? {}).map(([path, frames]) => {
            const selectedTimes = frames
              .filter((frame) =>
                selected.has(keyframePointId(candidateItem.id, path, frame.time)),
              )
              .map((frame) => timeToSeconds(frame.time));
            if (!selectedTimes.length) return [path, frames];
            const minimum = Math.min(...selectedTimes);
            const maximum = Math.max(...selectedTimes);
            const next = frames.map((frame) => {
              const time = timeToSeconds(frame.time);
              const inSelectedInterval =
                selectedTimes.length > 1
                  ? time >= minimum && time < maximum
                  : selectedTimes.includes(time);
              if (!inSelectedInterval) return frame;
              changed = true;
              return { ...frame, easing };
            });
            return [path, next];
          }),
        );
        if (changed)
          commands.push({
            type: "item/update",
            sequenceId: sequence.id,
            trackId: candidateTrack.id,
            itemId: candidateItem.id,
            patch: { keyframes },
          });
      }
    if (commands.length)
      store.transaction(commands, { label: "Change keyframe easing" });
  }
  const selectedKeyframeSet = new Set(selectedKeyframeIds);
  const selectedEasings = item
    ? [
        ...new Set(
          Object.entries(item.keyframes ?? {}).flatMap(([path, frames]) =>
            frames.flatMap((frame) =>
              selectedKeyframeSet.has(keyframePointId(item.id, path, frame.time))
                ? [frame.easing]
                : [],
            ),
          ),
        ),
      ]
    : [];
  if (!animated || selectedKeyframeIds.length === 0) return null;
  return (

          <div className="flex shrink-0 items-center gap-2">
            <span className="text-[10px] text-muted-foreground">Easing</span>
            <Select
              value={selectedEasings.length === 1 ? selectedEasings[0] : null}
              items={EASINGS}
              onValueChange={(value) =>
                value && setSelectedEasing(value as KeyframeEasing)
              }
            >
              <SelectTrigger size="sm" className="h-7 w-32 text-[11px]">
                <SelectValue>
                  {(value) =>
                    value
                      ? (EASINGS.find((easing) => easing.value === value)?.label ??
                        String(value))
                      : selectedEasings.length > 1
                        ? "Mixed"
                        : "Easing"
                  }
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {EASINGS.map((easing) => (
                  <SelectItem key={easing.value} value={easing.value}>
                    {easing.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        
  );
};

export const KeyframeLane = ({
  animated,
  item,
  duration,
  clipStart,
  playheadLocal,
  playheadInClip,
  sequenceFps,
  rows,
  selectedKeyframeIds,
  store,
  patch,
  treeScrollRef,
  keyframeScrollRef,
  syncVerticalScroll,
}: {
  animated: boolean;
  item: TimelineItem | null;
  duration: number;
  clipStart: number;
  playheadLocal: number;
  playheadInClip: boolean;
  sequenceFps: number;
  rows: Array<{ node: EffectNode; depth: number }>;
  selectedKeyframeIds: string[];
  store: EditorStore;
  patch: (next: Partial<Omit<TimelineItem, "id">>) => void;
  treeScrollRef: React.RefObject<HTMLDivElement | null>;
  keyframeScrollRef: React.RefObject<HTMLDivElement | null>;
  syncVerticalScroll: (source: "tree" | "keyframe", scrollTop: number) => void;
}) => {
  const [timelineWidth, setTimelineWidth] = React.useState(320);
  const [keyframeZoom, setKeyframeZoom] = React.useState(KEYFRAME_ZOOM_MIN);
  const [keyframeScrollLeft, setKeyframeScrollLeft] = React.useState(0);
  const timelineRef = React.useRef<HTMLDivElement>(null);
  const keyframeContentRef = React.useRef<HTMLDivElement>(null);
  const pendingKeyframeScrollLeft = React.useRef<number | null>(null);
  const lanesRef = React.useRef<HTMLDivElement>(null);
  const [drag, setDrag] = React.useState<{
    keys: string[];
    timeDelta: number;
  } | null>(null);
  const [marquee, setMarquee] = React.useState<KeyframeMarquee | null>(null);
  const contentWidth = timelineWidth * keyframeZoom;
  const pps = contentWidth / duration;
  const keyframeViewStart = keyframeScrollLeft / pps;
  const keyframeViewSize = timelineWidth / pps;
  const keyframeMinViewSize = duration / KEYFRAME_ZOOM_MAX;
  const keyframeMaxViewSize = duration;
  const formatClipTime = (seconds: number) =>
    formatTimecode(seconds, sequenceFps);

  React.useEffect(() => {
    if (!animated) return;
    const node = timelineRef.current;
    if (!node) return;
    const update = () => setTimelineWidth(Math.max(120, node.clientWidth));
    update();
    const observer = new ResizeObserver(update);
    observer.observe(node);
    return () => observer.disconnect();
  }, [animated, item?.id]);

  React.useEffect(() => {
    setKeyframeZoom(KEYFRAME_ZOOM_MIN);
    setKeyframeScrollLeft(0);
    pendingKeyframeScrollLeft.current = null;
    if (keyframeScrollRef.current) keyframeScrollRef.current.scrollLeft = 0;
  }, [item?.id]);

  React.useLayoutEffect(() => {
    const pane = keyframeScrollRef.current;
    if (!pane || pendingKeyframeScrollLeft.current === null) return;
    pane.scrollLeft = pendingKeyframeScrollLeft.current;
    setKeyframeScrollLeft(pane.scrollLeft);
    pendingKeyframeScrollLeft.current = null;
  }, [keyframeZoom, contentWidth]);

  React.useEffect(() => {
    if (!animated) return;
    const pane = keyframeScrollRef.current;
    if (!pane) return;
    const onWheel = (event: WheelEvent) => {
      const wheel = normalizeWheelDelta(event);
      if (event.ctrlKey || event.metaKey) {
        event.preventDefault();
        event.stopPropagation();
        setKeyframeZoom((currentZoom) => {
          const nextZoom = Math.min(
            KEYFRAME_ZOOM_MAX,
            Math.max(
              KEYFRAME_ZOOM_MIN,
              currentZoom * zoomFactorFromWheelDelta(wheel.deltaY),
            ),
          );
          if (Math.abs(nextZoom - currentZoom) < 0.0001) return currentZoom;
          const rect = pane.getBoundingClientRect();
          const pointerX = Math.max(0, event.clientX - rect.left);
          const currentPps = (timelineWidth * currentZoom) / duration;
          const timeAtPointer = (pane.scrollLeft + pointerX) / currentPps;
          const nextPps = (timelineWidth * nextZoom) / duration;
          pendingKeyframeScrollLeft.current = Math.max(
            0,
            timeAtPointer * nextPps - pointerX,
          );
          return nextZoom;
        });
        return;
      }
      if (wheel.deltaX === 0 && wheel.deltaY === 0) return;
      event.preventDefault();
      pane.scrollLeft += wheel.deltaX;
      pane.scrollTop += wheel.deltaY;
      setKeyframeScrollLeft(pane.scrollLeft);
      if (treeScrollRef.current)
        treeScrollRef.current.scrollTop = pane.scrollTop;
    };
    pane.addEventListener("wheel", onWheel, { passive: false });
    return () => pane.removeEventListener("wheel", onWheel);
  }, [animated, duration, item?.id, timelineWidth]);

const applyKeyframeView = React.useCallback(
    (viewStart: number, viewSize: number) => {
      const pane = keyframeScrollRef.current;
      const viewportPx = Math.max(1, timelineWidth);
      const nextZoom = Math.min(
        KEYFRAME_ZOOM_MAX,
        Math.max(KEYFRAME_ZOOM_MIN, duration / Math.max(1e-6, viewSize)),
      );
      const nextPps = (viewportPx * nextZoom) / duration;
      const actualViewSize = viewportPx / nextPps;
      const maxStart = Math.max(0, duration - actualViewSize);
      const nextStart = Math.min(Math.max(0, viewStart), maxStart);
      const scrollLeft = nextStart * nextPps;
      if (Math.abs(nextZoom - keyframeZoom) < 0.0001) {
        if (pane) {
          pane.scrollLeft = scrollLeft;
          setKeyframeScrollLeft(pane.scrollLeft);
        } else {
          setKeyframeScrollLeft(scrollLeft);
        }
        return;
      }
      pendingKeyframeScrollLeft.current = scrollLeft;
      setKeyframeZoom(nextZoom);
    },
    [duration, keyframeZoom, timelineWidth],
  );

  const beginKeyframeDrag = (
    event: React.PointerEvent<HTMLElement>,
    anchorKey: string,
    keys: string[],
  ) => {
    if (!item) return;
    event.preventDefault();
    event.stopPropagation();
    const selected = new Set(keys);
    const points = Object.entries(item.keyframes ?? {}).flatMap(([path, frames]) =>
      frames.flatMap((frame) => {
        const time = timeToSeconds(frame.time);
        return selected.has(keyframePointId(item.id, path, frame.time))
          ? [{ path, time }]
          : [];
      }),
    );
    if (!points.length) return;
    const minimumDelta = Math.max(...points.map(({ time }) => -time));
    const maximumDelta = Math.min(
      ...points.map(({ time }) => duration - time),
    );
    const startX = event.clientX;
    let timeDelta = 0;
    setDrag({ keys, timeDelta });
    const move = (moveEvent: PointerEvent) => {
      timeDelta = Math.max(
        minimumDelta,
        Math.min(maximumDelta, (moveEvent.clientX - startX) / pps),
      );
      setDrag({ keys, timeDelta });
    };
    const stop = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", stop);
      window.removeEventListener("pointercancel", stop);
      setDrag(null);
      if (Math.abs(timeDelta) < 0.000001) return;
      const movedKeys: string[] = [];
      const keyframes = Object.fromEntries(
        Object.entries(item.keyframes ?? {}).map(([path, frames]) => {
          const moved = frames.map((frame) => {
            const oldKey = keyframePointId(item.id, path, frame.time);
            if (!selected.has(oldKey)) return frame;
            const nextLocal = Math.max(
              0,
              Math.min(duration, timeToSeconds(frame.time) + timeDelta),
            );
            const next = { ...frame, time: secondsToTime(nextLocal) };
            movedKeys.push(keyframePointId(item.id, path, next.time));
            return next;
          });
          const unique = new Map(
            moved.map((frame) => [timeToSeconds(frame.time).toFixed(6), frame]),
          );
          return [
            path,
            [...unique.values()].sort(
              (a, b) => timeToSeconds(a.time) - timeToSeconds(b.time),
            ),
          ];
        }),
      );
      patch({ keyframes });
      store.updateSession({ selectedKeyframeIds: movedKeys });
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", stop, { once: true });
    window.addEventListener("pointercancel", stop, { once: true });
  }
  const seekLocal = (
    clientX: number,
    bounds: DOMRect,
    options?: { clearSelection?: boolean },
  ) => {
    const local = Math.max(
      0,
      Math.min(
        duration,
        ((clientX - bounds.left) / Math.max(1, bounds.width)) * duration,
      ),
    );
    store.updateSession({
      playhead: secondsToTime(clipStart + local),
      ...(options?.clearSelection ? { selectedKeyframeIds: [] } : {}),
    });
  };

  const seekLocalFromClientX = (
    clientX: number,
    options?: { clearSelection?: boolean },
  ) => {
    const content = keyframeContentRef.current;
    if (!content) return;
    seekLocal(clientX, content.getBoundingClientRect(), options);
  };

  const hitTestKeyframeMarquee = (
    left: number,
    right: number,
    top: number,
    bottom: number,
  ) =>
    [
      ...new Set(
        Array.from(
          lanesRef.current?.querySelectorAll<HTMLElement>("[data-keyframe-ids]") ??
            [],
        ).flatMap((element) => {
          const bounds = element.getBoundingClientRect();
          if (
            !rectsIntersect(
              { left, right, top, bottom },
              {
                left: bounds.left,
                right: bounds.right,
                top: bounds.top,
                bottom: bounds.bottom,
              },
            ) ||
            !element.dataset.keyframeIds
          )
            return [];
          try {
            return JSON.parse(element.dataset.keyframeIds) as string[];
          } catch {
            return [];
          }
        }),
      ),
    ];

  const beginKeyframeMarquee = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!item || event.button !== 0) return;
    if ((event.target as HTMLElement).closest("[data-keyframe-ids]")) return;
    event.preventDefault();
    event.stopPropagation();
    const startX = event.clientX;
    const startY = event.clientY;
    const additive = event.shiftKey || event.metaKey || event.ctrlKey;
    const baseline = additive ? [...selectedKeyframeIds] : [];
    let currentX = startX;
    let currentY = startY;
    setMarquee({ startX, startY, currentX, currentY });
    if (!additive)
      store.updateSession({
        selectedKeyframeIds: [],
        selectedItemIds: [item.id],
        focusedItemId: item.id,
      });

    const applyHits = () => {
      const left = Math.min(startX, currentX);
      const right = Math.max(startX, currentX);
      const top = Math.min(startY, currentY);
      const bottom = Math.max(startY, currentY);
      const hits = hitTestKeyframeMarquee(left, right, top, bottom);
      const selectedKeyframeIdsNext = additive
        ? [...new Set([...baseline, ...hits])]
        : hits;
      store.updateSession({
        selectedKeyframeIds: selectedKeyframeIdsNext,
        selectedItemIds: [item.id],
        focusedItemId: item.id,
      });
    };

    const move = (moveEvent: PointerEvent) => {
      currentX = moveEvent.clientX;
      currentY = moveEvent.clientY;
      setMarquee({ startX, startY, currentX, currentY });
      if (
        Math.abs(currentX - startX) >= MARQUEE_THRESHOLD ||
        Math.abs(currentY - startY) >= MARQUEE_THRESHOLD
      )
        applyHits();
    };
    const stop = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", stop);
      window.removeEventListener("pointercancel", stop);
      setMarquee(null);
      const dx = Math.abs(currentX - startX);
      const dy = Math.abs(currentY - startY);
      if (dx < MARQUEE_THRESHOLD && dy < MARQUEE_THRESHOLD) {
        seekLocalFromClientX(startX, { clearSelection: !additive });
        return;
      }
      applyHits();
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", stop, { once: true });
    window.addEventListener("pointercancel", stop, { once: true });
  }
const marqueeStyle = (() => {
    if (!marquee) return null;
    const width = Math.abs(marquee.currentX - marquee.startX);
    const height = Math.abs(marquee.currentY - marquee.startY);
    if (width < MARQUEE_THRESHOLD && height < MARQUEE_THRESHOLD) return null;
    return {
      left: Math.min(marquee.startX, marquee.currentX),
      top: Math.min(marquee.startY, marquee.currentY),
      width,
      height,
    };
  })();

  const rulerTicks = (() => {
    const ticks = buildTimelineRulerTicks(duration, pps, sequenceFps);
    const last = ticks[ticks.length - 1];
    const frame = 1 / Math.max(1, sequenceFps);
    if (!last || Math.abs(last.time - duration) > frame * 0.51) {
      ticks.push({
        time: duration,
        kind: "major",
        label: formatTimecode(duration, sequenceFps),
      });
    } else if (last.kind !== "major") {
      last.kind = "major";
      last.label = formatTimecode(last.time, sequenceFps);
    }
    return ticks;
  })();

  return animated && item ? (
          <div
            ref={timelineRef}
            className="relative flex w-0 min-w-0 flex-1 flex-col select-none overflow-hidden"
          >
            <div
              ref={keyframeScrollRef}
              className="skx-zoom-scroll relative min-h-0 min-w-0 flex-1 overflow-x-auto overflow-y-auto"
              onScroll={(event) => {
                setKeyframeScrollLeft(event.currentTarget.scrollLeft);
                syncVerticalScroll("keyframe", event.currentTarget.scrollTop);
              }}
            >
              <div
                ref={keyframeContentRef}
                className="relative min-h-full overflow-x-clip"
                style={{ width: contentWidth }}
              >
                <div
                  className="sticky top-0 z-30 overflow-x-clip border-b border-border bg-card"
                  style={{ height: RULER_HEIGHT }}
                  onPointerDown={(event) => {
                    if (event.button !== 0) return;
                    const bounds = event.currentTarget.getBoundingClientRect();
                    seekLocal(event.clientX, bounds, { clearSelection: true });
                    const move = (moveEvent: PointerEvent) =>
                      seekLocal(moveEvent.clientX, bounds);
                    const stop = () => {
                      window.removeEventListener("pointermove", move);
                      window.removeEventListener("pointerup", stop);
                    };
                    window.addEventListener("pointermove", move);
                    window.addEventListener("pointerup", stop, { once: true });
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
                            tick.time === 0
                              ? "left-0"
                              : tick.time >= duration - 1 / sequenceFps
                                ? "right-0 left-auto"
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
                  {playheadInClip && (
                    <div
                      className="pointer-events-none absolute inset-y-0 z-30 w-0"
                      style={{ left: playheadLocal * pps }}
                    >
                      <div className="absolute inset-y-0 left-0 w-px -translate-x-1/2 bg-primary" />
                      <div className="absolute bottom-px left-0 flex w-0 -translate-x-1/2 justify-center">
                        <span
                          className="block border-x-[5px] border-t-[8px] border-x-transparent border-t-primary drop-shadow-sm"
                          style={{ width: 0, height: 0 }}
                        />
                      </div>
                    </div>
                  )}
                </div>
                <div
                  ref={lanesRef}
                  className="relative"
                  onPointerDown={beginKeyframeMarquee}
                >
                  {marqueeStyle ? (
                    <div
                      className="pointer-events-none fixed z-[100] border border-primary bg-primary/15"
                      style={{
                        left: marqueeStyle.left,
                        top: marqueeStyle.top,
                        width: marqueeStyle.width,
                        height: marqueeStyle.height,
                      }}
                    />
                  ) : null}
                  {rows.map(({ node }) => {
                    if (node.kind === "group")
                      return (
                        <div
                          key={`lane-${node.id}`}
                          className="border-b border-border/60 bg-muted/10"
                          style={{ height: ROW_HEIGHT }}
                        />
                      );
                    const frames = (item.keyframes?.[node.path] ?? []).map(
                      (frame) => {
                        const id = keyframePointId(
                          item.id,
                          node.path,
                          frame.time,
                        );
                        if (!drag?.keys.includes(id)) return frame;
                        const nextTime = Math.max(
                          0,
                          Math.min(
                            duration,
                            timeToSeconds(frame.time) + drag.timeDelta,
                          ),
                        );
                        return { ...frame, time: secondsToTime(nextTime) };
                      },
                    );
                    return (
                      <div
                        key={`lane-${node.id}`}
                        className="relative border-b border-border/60"
                        style={{ height: rowHeight(node) }}
                      >
                        <div className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-border/80" />
                        {node.animatable !== false &&
                          frames.map((frame, index) => {
                            const source =
                              (item.keyframes?.[node.path] ?? [])[index] ??
                              frame;
                            const time = timeToSeconds(frame.time);
                            const id = keyframePointId(
                              item.id,
                              node.path,
                              source.time,
                            );
                            const selected =
                              selectedKeyframeIds.includes(id) ||
                              drag?.keys.includes(id);
                            const left = Math.max(
                              4,
                              Math.min(contentWidth - 4, time * pps),
                            );
                            return (
                              <button
                                key={id}
                                type="button"
                                data-keyframe-ids={JSON.stringify([id])}
                                aria-label={`${node.label} keyframe at ${formatClipTime(time)}`}
                                title={`${node.label} · ${formatClipTime(time)}`}
                                className="absolute top-1/2 z-10 flex size-4 -translate-x-1/2 -translate-y-1/2 items-center justify-center"
                                style={{ left }}
                                onPointerDown={(event) => {
                                  event.preventDefault();
                                  event.stopPropagation();
                                  const already =
                                    selectedKeyframeIds.includes(id);
                                  const nextSelection = event.shiftKey
                                    ? already
                                      ? selectedKeyframeIds.filter(
                                          (key) => key !== id,
                                        )
                                      : [...selectedKeyframeIds, id]
                                    : already && selectedKeyframeIds.length
                                      ? selectedKeyframeIds
                                      : [id];
                                  store.updateSession({
                                    selectedKeyframeIds: nextSelection,
                                    selectedItemIds: [item.id],
                                    focusedItemId: item.id,
                                  });
                                  if (event.shiftKey && already) return;
                                  beginKeyframeDrag(
                                    event,
                                    id,
                                    nextSelection.includes(id)
                                      ? nextSelection
                                      : [id],
                                  );
                                }}
                                onDoubleClick={(event) => {
                                  event.preventDefault();
                                  event.stopPropagation();
                                  store.updateSession({
                                    playhead: secondsToTime(clipStart + time),
                                    selectedKeyframeIds: [id],
                                    selectedItemIds: [item.id],
                                    focusedItemId: item.id,
                                  });
                                }}
                              >
                                <span
                                  className={`block size-2.5 rotate-45 border shadow-sm ${
                                    selected
                                      ? "border-background bg-primary"
                                      : "border-foreground/80 bg-background"
                                  }`}
                                />
                              </button>
                            );
                          })}
                      </div>
                    );
                  })}
                  {playheadInClip && (
                    <div
                      className="pointer-events-none absolute inset-y-0 z-20 w-px bg-primary"
                      style={{ left: playheadLocal * pps }}
                    />
                  )}
                </div>
              </div>
            </div>
            <ZoomScrollbar
              contentSize={duration}
              viewStart={keyframeViewStart}
              viewSize={keyframeViewSize}
              minViewSize={keyframeMinViewSize}
              maxViewSize={keyframeMaxViewSize}
              onChange={applyKeyframeView}
              aria-label="Effect controls timeline zoom and scroll"
              className="border-t border-border"
            />
          </div>
  ) : null;
};
