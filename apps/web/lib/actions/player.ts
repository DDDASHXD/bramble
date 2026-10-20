import { secondsToTime, timeToSeconds } from "@workspace/editor-core";
import { defineAction } from "@/lib/actions/define";
import { seekPlayhead, sequenceDurationSeconds, sequenceFps } from "@/lib/actions/helpers";
import { playbackAudioBus } from "@/lib/playback-audio-bus";
import type { ActionContext } from "@/lib/actions/types";

const toggle = (ctx: ActionContext) => {
  const current = ctx.store.getState().session;
  if (!current.playing) void playbackAudioBus.resume();
  const duration = sequenceDurationSeconds(ctx);
  if (!current.playing && timeToSeconds(current.playhead) >= duration) {
    ctx.store.updateSession({ playhead: secondsToTime(0), playing: true });
    return;
  }
  ctx.store.updateSession({ playing: !current.playing });
};

export const togglePlayback = defineAction({
  id: "player.toggle",
  name: "Play",
  description: "play pause toggle",
  category: "Playback",
  shortcut: [{ code: "Space" }],
  label: (ctx) => (ctx.store.getState().session.playing ? "Pause" : "Play"),
  run: toggle,
});

export const goToStart = defineAction({
  id: "player.goToStart",
  name: "Go to Start",
  category: "Playback",
  run: (ctx) => ctx.store.updateSession({ playing: false, playhead: secondsToTime(0) }),
});

export const goToEnd = defineAction({
  id: "player.goToEnd",
  name: "Go to End",
  category: "Playback",
  run: (ctx) =>
    ctx.store.updateSession({
      playing: false,
      playhead: secondsToTime(sequenceDurationSeconds(ctx)),
    }),
});

export const previousFrame = defineAction({
  id: "player.previousFrame",
  name: "Previous Frame",
  category: "Playback",
  shortcut: [{ key: "," }],
  run: (ctx) => seekPlayhead(ctx, -1 / sequenceFps(ctx)),
});

export const nextFrame = defineAction({
  id: "player.nextFrame",
  name: "Next Frame",
  category: "Playback",
  shortcut: [{ key: "." }],
  run: (ctx) => seekPlayhead(ctx, 1 / sequenceFps(ctx)),
});

export const seekBack = defineAction({
  id: "player.seekBack",
  name: "Seek Backward 10s",
  category: "Playback",
  shortcut: [{ key: "ArrowLeft" }],
  run: (ctx) => seekPlayhead(ctx, -10),
});

export const seekForward = defineAction({
  id: "player.seekForward",
  name: "Seek Forward 10s",
  category: "Playback",
  shortcut: [{ key: "ArrowRight" }],
  run: (ctx) => seekPlayhead(ctx, 10),
});

export const seekBackFine = defineAction({
  id: "player.seekBackFine",
  name: "Seek Backward 5s",
  category: "Playback",
  shortcut: [{ key: "ArrowLeft", shift: true }],
  run: (ctx) => seekPlayhead(ctx, -5),
});

export const seekForwardFine = defineAction({
  id: "player.seekForwardFine",
  name: "Seek Forward 5s",
  category: "Playback",
  shortcut: [{ key: "ArrowRight", shift: true }],
  run: (ctx) => seekPlayhead(ctx, 5),
});

export const loopPlayback = defineAction({
  id: "player.loop",
  name: "Loop Playback",
  category: "Playback",
  shortcut: [{ key: "l" }],
  label: (ctx) =>
    ctx.store.getState().session.loopPlayback
      ? "Disable Loop Playback"
      : "Enable Loop Playback",
  run: (ctx, next?: boolean) => {
    ctx.store.updateSession({
      loopPlayback: next ?? !ctx.store.getState().session.loopPlayback,
    });
  },
});
