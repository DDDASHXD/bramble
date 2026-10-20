"use client";

import React from "react";
import {
  EditorProvider,
  useEditorSelector,
  useEditorStore,
} from "@workspace/editor-core/react";
import {
  secondsToTime,
  selectRootSequence,
  solidColor,
  timeToSeconds,
} from "@workspace/editor-core";
import AppMenu from "./app-menu";
import { MediaWorkflowProvider, useMediaWorkflow } from "./media-workflow";
import ExportProgressOverlay from "./export-progress-overlay";
import {
  AboutOverlay,
  ExportSettingsOverlay,
  KeyboardShortcutsOverlay,
  NewProjectOverlay,
  ProjectSettingsOverlay,
  type OverlayKind,
} from "./editor-overlays";
import { CommandPalette } from "./command-palette";
import { makeProject } from "./project-utils";

export const AppProviders = ({ children }: { children: React.ReactNode }) => (
  <EditorProvider>
    <MediaWorkflowProvider>
      {children}
      <ExportProgressOverlay />
    </MediaWorkflowProvider>
  </EditorProvider>
);

export const AppChrome = ({ children }: { children: React.ReactNode }) => {
  const store = useEditorStore();
  const project = useEditorSelector((state) => state.project);
  const rootSequence = useEditorSelector(selectRootSequence);
  const { createProject, exportProject } = useMediaWorkflow();
  const [overlay, setOverlay] = React.useState<OverlayKind>(null);
  const [commandPaletteOpen, setCommandPaletteOpen] = React.useState(false);

  React.useEffect(() => {
    const timer = window.setTimeout(() => {
      if (!store.getState().project) setOverlay("new");
    }, 0);
    return () => window.clearTimeout(timer);
  }, [store]);

  return (
    <div className="flex h-screen min-h-0 flex-col gap-0.5 overflow-hidden overscroll-none">
      <AppMenu
        openOverlay={setOverlay}
        openCommandPalette={() => setCommandPaletteOpen(true)}
      />
      {children}
      <CommandPalette
        open={commandPaletteOpen}
        onOpenChange={setCommandPaletteOpen}
        openOverlay={setOverlay}
      />
      {overlay === "new" && (
        <NewProjectOverlay
          onClose={project ? () => setOverlay(null) : undefined}
          onCreate={(draft, files) => {
            void createProject(makeProject(draft), files);
            setOverlay(null);
          }}
        />
      )}
      {overlay === "settings" && project && (
        <ProjectSettingsOverlay
          settings={project.settings}
          name={project.name}
          onClose={() => setOverlay(null)}
          onApply={(draft) => {
            const settings = {
              width: draft.width,
              height: draft.height,
              frameRate: draft.frameRate,
              sampleRate: draft.sampleRate,
              colorSpace: draft.colorSpace,
              background: draft.background,
              snapping: draft.snapping,
            };
            store.dispatch({ type: "project/settings", patch: settings });
            const fps = settings.frameRate.numerator / settings.frameRate.denominator;
            const playhead = timeToSeconds(store.getState().session.playhead);
            store.updateSession({
              snapping: settings.snapping,
              playing: false,
              playhead: secondsToTime(Math.round(playhead * fps) / fps),
            });
            setOverlay(null);
          }}
        />
      )}
      {overlay === "export" && project && rootSequence && (
        <ExportSettingsOverlay
          settings={{
            width: rootSequence.width,
            height: rootSequence.height,
            frameRate: rootSequence.frameRate,
            sampleRate: rootSequence.sampleRate,
            colorSpace: project.settings.colorSpace,
            background: solidColor(
              rootSequence.background ?? project.settings.background,
            ),
            defaultDuration: project.settings.defaultDuration,
            snapping: project.settings.snapping,
            showRulers: project.settings.showRulers,
          }}
          name={project.name}
          onClose={() => setOverlay(null)}
          onExport={(settings) => {
            setOverlay(null);
            void exportProject(settings);
          }}
        />
      )}
      {overlay === "shortcuts" && (
        <KeyboardShortcutsOverlay onClose={() => setOverlay(null)} />
      )}
      {overlay === "about" && <AboutOverlay onClose={() => setOverlay(null)} />}
    </div>
  );
};
