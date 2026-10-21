"use client";

import React from "react";
import {
  evaluateTimelineItem,
  secondsToTime,
  timeToSeconds,
  transitionProgress,
  type Sequence,
} from "@workspace/editor-core";
import { playbackAudioBus } from "@workspace/renderer";
import type { RuntimeAsset } from "../../media-workflow";
import { activeAt } from "./geometry";

export const usePlaybackAudio = ({
  assets,
  sequence,
  projectSequences,
  playhead,
  playing,
  sequenceFrameRate,
}: {
  assets: Map<string, RuntimeAsset>;
  sequence: Sequence | null;
  projectSequences: Sequence[];
  playhead: number;
  playing: boolean;
  sequenceFrameRate: number;
}) => {
  const audio = React.useRef(new Map<string, HTMLAudioElement>());
  React.useEffect(() => {
    type AudibleLeaf = {
      id: string;
      assetId: string;
      sourceOffset: number;
      playbackRate: number;
      volume: number;
      muted: boolean;
      pan: number;
    };
    const collectAudible = (
      host: NonNullable<typeof sequence>,
      time: number,
      gain: number,
      muted: boolean,
      pan: number,
      path: string,
      visited: Set<string>,
      out: AudibleLeaf[],
    ) => {
      if (visited.has(host.id)) return;
      visited.add(host.id);
      for (const track of host.tracks) {
        for (const sourceItem of track.items) {
          const item = evaluateTimelineItem(sourceItem, time);
          if (!item.enabled || !activeAt(item, time)) continue;
          if (item.kind === "composition" && item.sequenceId) {
            const nested = projectSequences.find(
              (candidate) => candidate.id === item.sequenceId,
            );
            if (!nested) continue;
            const nestedTime =
              timeToSeconds(item.sourceRange?.start ?? secondsToTime(0)) +
              (time - timeToSeconds(item.range.start)) * (item.playbackRate ?? 1);
            const nestedGain = gain * Math.min(2, item.audio?.volume ?? 1);
            const nestedMuted = muted || track.muted || (item.audio?.muted ?? false);
            const nestedPan = Math.max(-1, Math.min(1, pan + (item.audio?.pan ?? 0)));
            collectAudible(
              nested,
              nestedTime,
              nestedGain,
              nestedMuted,
              nestedPan,
              `${path}/${item.id}`,
              new Set(visited),
              out,
            );
            continue;
          }
          if (!item.assetId) continue;
          const runtime = assets.get(item.assetId);
          if (
            !runtime ||
            (!runtime.file.type.startsWith("audio/") &&
              !runtime.file.type.startsWith("video/"))
          )
            continue;
          const transition = transitionProgress(item, time, track);
          const leafVolume = Math.max(
            0,
            Math.min(2, item.audio?.volume ?? 1) *
              Math.min(transition.incoming, transition.outgoing) *
              gain,
          );
          const sourceOffset =
            timeToSeconds(item.sourceRange?.start ?? secondsToTime(0)) +
            (time - timeToSeconds(item.range.start)) * (item.playbackRate ?? 1);
          out.push({
            id: path ? `${path}/${item.id}` : item.id,
            assetId: item.assetId,
            sourceOffset,
            playbackRate: item.playbackRate ?? 1,
            volume: leafVolume,
            muted: muted || track.muted || (item.audio?.muted ?? false),
            pan: Math.max(-1, Math.min(1, pan + (item.audio?.pan ?? 0))),
          });
        }
      }
    };

    const activeIds = new Set<string>();
    playbackAudioBus.setPlaying(playing);
    if (playing && sequence) {
      void playbackAudioBus.resume();
      const leaves: AudibleLeaf[] = [];
      collectAudible(sequence, playhead, 1, false, 0, "", new Set(), leaves);
      for (const leaf of leaves) {
        const runtime = assets.get(leaf.assetId);
        if (!runtime) continue;
        activeIds.add(leaf.id);
        let element = audio.current.get(leaf.id);
        if (!element) {
          element = new Audio(runtime.url);
          element.preload = "auto";
          audio.current.set(leaf.id, element);
        }
        if (
          Math.abs(element.currentTime - leaf.sourceOffset) >
          Math.max(0.05, 2 / sequenceFrameRate)
        )
          element.currentTime = Math.max(0, leaf.sourceOffset);
        playbackAudioBus.sync(leaf.id, element, {
          volume: leaf.volume,
          muted: leaf.muted,
          pan: leaf.pan,
        });
        element.playbackRate = Math.max(0.05, Math.min(16, leaf.playbackRate));
        if (element.paused) void element.play().catch(() => undefined);
      }
    }
    audio.current.forEach((element, id) => {
      if (!activeIds.has(id)) {
        element.pause();
        playbackAudioBus.release(id);
        audio.current.delete(id);
      }
    });
  }, [assets, playhead, projectSequences, sequence, playing, sequenceFrameRate]);
  React.useEffect(
    () => () => {
      audio.current.forEach((element, id) => {
        element.pause();
        playbackAudioBus.release(id);
      });
      audio.current.clear();
      playbackAudioBus.setPlaying(false);
    },
    [],
  );
};
