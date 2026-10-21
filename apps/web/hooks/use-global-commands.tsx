"use client";

import { useEditorSelector } from "@workspace/editor-core/react";
import { useTheme } from "next-themes";
import "@/lib/actions";
import { paletteCommands } from "@/lib/actions/palette";
import { useMediaWorkflow } from "@/components/media-workflow";

/** Rebuilds palette rows when editor, workflow, or theme state changes. */
export const usePaletteCommands = () => {
  useMediaWorkflow();
  const { theme } = useTheme();
  const revision = useEditorSelector((state) => {
    const sequence = state.project?.sequences.find(
      (item) => item.id === state.session.activeSequenceId,
    );
    const selected = new Set(state.session.selectedItemIds);
    const clipState =
      sequence?.tracks
        .flatMap((track) =>
          track.items
            .filter((item) => selected.has(item.id))
            .map(
              (item) =>
                `${item.id}:${item.enabled}:${item.audio?.muted}:${item.transitionIn ? 1 : 0}:${item.transitionOut ? 1 : 0}`,
            ),
        )
        .join(",") ?? "";
    const trackState =
      sequence?.tracks
        .map(
          (track) =>
            `${track.id}:${track.order}:${track.name}:${track.visible}:${track.muted}:${track.locked}:${track.color ?? ""}`,
        )
        .join(",") ?? "";
    return [
      state.canUndo,
      state.canRedo,
      state.project?.id,
      state.project?.sequences.map((item) => `${item.id}:${item.name}`).join(","),
      state.project?.assets
        .map((item) => `${item.id}:${item.kind}:${item.name}`)
        .join(","),
      state.session.activeSequenceId,
      state.session.selectedItemIds.join(","),
      state.session.selectedKeyframeIds.join(","),
      state.session.focusedItemId,
      state.session.focusedTrackId,
      state.session.snapping,
      state.session.showRulers,
      state.session.playing,
      state.session.loopPlayback,
      state.session.activeTool,
      state.preferences.browserView,
      clipState,
      trackState,
    ].join("|");
  });
  void revision;
  void theme;
  return paletteCommands();
};
