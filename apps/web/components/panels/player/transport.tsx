"use client";

import { actions } from "@/lib/actions";
import type { EditorStore, Sequence } from "@workspace/editor-core";
import {
  FlagIcon,
  PauseIcon,
  PlayIcon,
  RepeatIcon,
  SkipBackIcon,
  SkipForwardIcon,
} from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@workspace/ui/components/select";
import { formatTimecode as format } from "@/lib/timecode";
import AppPane from "../../app-pane";

const playbackResolutionOptions = [
  { v: "1", t: "Full" },
  { v: "0.5", t: "1/2" },
  { v: "0.25", t: "1/4" },
  { v: "0.125", t: "1/8" },
  { v: "0.0625", t: "1/16" },
];

export const Transport = ({
  playhead,
  duration,
  sequenceFrameRate,
  sequence,
  playing,
  loopPlayback,
  playbackResolution,
  store,
}: {
  playhead: number;
  duration: number;
  sequenceFrameRate: number;
  sequence: Sequence | null;
  playing: boolean;
  loopPlayback: boolean;
  playbackResolution: number;
  store: EditorStore;
}) => (
  <AppPane className="z-20 flex h-11 w-full flex-row items-center justify-between gap-3 px-3 py-1">
    <p className="w-full font-mono text-[11px] text-primary">
      {format(playhead, sequenceFrameRate)}
    </p>
    <div className="flex w-full flex-1 items-center justify-center gap-1">
      <Button
        size="icon-sm"
        variant="ghost"
        aria-label="Place marker"
        disabled={!sequence}
        onClick={() => {
          actions.timeline.markers.place();
        }}
      >
        <FlagIcon />
      </Button>
      <Button
        size="icon-sm"
        variant="ghost"
        onClick={() => {
          actions.player.goToStart();
        }}
      >
        <SkipBackIcon />
      </Button>
      <Button
        size="icon-sm"
        variant="secondary"
        onClick={() => {
          actions.player.toggle();
        }}
      >
        {playing ? <PauseIcon /> : <PlayIcon />}
      </Button>
      <Button
        size="icon-sm"
        variant="ghost"
        onClick={() => {
          actions.player.goToEnd();
        }}
      >
        <SkipForwardIcon />
      </Button>
      <Button
        size="icon-sm"
        variant={loopPlayback ? "secondary" : "ghost"}
        aria-label="Toggle playback looping"
        aria-pressed={loopPlayback}
        onClick={() => {
          actions.player.loop();
        }}
      >
        <RepeatIcon />
      </Button>
    </div>
    <div className="flex w-full items-center justify-end gap-2">
      <span className="font-mono text-[10px] text-muted-foreground">
        {format(duration, sequenceFrameRate)} ·{" "}
        {sequenceFrameRate.toFixed(3).replace(/\.0+$/, "")} fps
      </span>
      <Select
        value={String(playbackResolution)}
        onValueChange={(value) => {
          if (value) store.updateSession({ playbackResolution: Number(value) });
        }}
      >
        <SelectTrigger size="sm" className="w-[70px]">
          <SelectValue>
            {(value) =>
              playbackResolutionOptions.find((option) => option.v === value)?.t ??
              String(value)
            }
          </SelectValue>
        </SelectTrigger>
        <SelectContent align="end">
          {playbackResolutionOptions.map((option) => (
            <SelectItem key={option.v} value={option.v}>
              {option.t}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  </AppPane>
);
