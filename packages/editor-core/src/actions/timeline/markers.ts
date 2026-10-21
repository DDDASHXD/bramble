import type { ProjectCommand } from "../../commands";
import { drawingSize } from "../../drawing-path";
import { canFlipTimelineItem, flippedScalePatch, type FlipAxis } from "../../item-flip";
import { evaluateTimelineItem, isPathAnimated, upsertKeyframeAtTime } from "../../keyframes";
import type { TimelineItem } from "../../model";
import { commandsForRemovingItems, isTransitionItem, overlapSeconds } from "../../transitions";
import {
  createId,
  secondsToTime,
  timeToSeconds,
  type ItemId,
  type MarkerId,
  type SequenceId,
  type TrackId,
} from "../../types";
import { defineAction } from "../define";
import { activeSequence, alertError, itemIdsOrSelection, selectedItems } from "../helpers";
import { getActionBridge } from "../host";
import type { ActionContext } from "../types";


export const placeMarker = defineAction({
  id: "timeline.markers.place",
  name: "Place Marker",
  description: "flag marker",
  category: "Sequence",
  enabled: (ctx) => Boolean(activeSequence(ctx)),
  run: (ctx) => {
    const sequence = activeSequence(ctx);
    if (!sequence) return;
    ctx.store.dispatch({
      type: "marker/add",
      sequenceId: sequence.id,
      marker: {
        id: createId("MarkerId"),
        time: ctx.store.getState().session.playhead,
        name: `Marker ${sequence.markers.length + 1}`,
        color: "#eab308",
      },
    });
  },
});

export const renameMarker = defineAction({
  id: "timeline.markers.rename",
  name: "Rename Marker",
  category: "Sequence",
  prompt: {
    placeholder: "Marker name",
    initialValue: (ctx) => activeSequence(ctx)?.markers[0]?.name ?? "",
    preview: (ctx) => {
      const name = activeSequence(ctx)?.markers[0]?.name;
      if (!name) return undefined;
      return { icon: "marker", name, type: "Marker" };
    },
  },
  enabled: (ctx) => Boolean(activeSequence(ctx)?.markers.length),
  run: (ctx, name?: string, markerId?: MarkerId) => {
    const sequence = activeSequence(ctx);
    const next = name?.trim();
    const id = markerId ?? sequence?.markers[0]?.id;
    if (!sequence || !next || !id) return;
    ctx.store.dispatch({
      type: "marker/update",
      sequenceId: sequence.id,
      markerId: id,
      patch: { name: next },
    });
  },
});

export const deleteMarker = defineAction({
  id: "timeline.markers.delete",
  name: "Delete Marker",
  category: "Sequence",
  enabled: (ctx) => Boolean(activeSequence(ctx)?.markers.length),
  run: (ctx, markerId?: MarkerId) => {
    const sequence = activeSequence(ctx);
    const id = markerId ?? sequence?.markers[0]?.id;
    if (!sequence || !id) return;
    ctx.store.dispatch({
      type: "marker/remove",
      sequenceId: sequence.id,
      markerId: id,
    });
  },
});

export const setMarkerColor = defineAction({
  id: "timeline.markers.setColor",
  name: "Set Marker Color",
  category: "Sequence",
  palette: false,
  run: (ctx, color: string, markerId: MarkerId) => {
    const sequence = activeSequence(ctx);
    if (!sequence) return;
    ctx.store.dispatch({
      type: "marker/update",
      sequenceId: sequence.id,
      markerId,
      patch: { color },
    });
  },
});
