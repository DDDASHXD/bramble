"use client";

import React from "react";
import { useEditorStore } from "@workspace/editor-core/react";
import { useTheme } from "next-themes";
import type {
  PaletteConfirmRequest,
  PaletteLocation,
  PalettePromptRequest,
} from "@/lib/app-commands";
import { actions } from "@/lib/actions";
import { bindActionHost } from "@workspace/editor-core";
import { matchingShortcutActions } from "@workspace/editor-core";
import type { ActionUi } from "@workspace/editor-core";
import { isEditableEventTarget } from "@workspace/editor-core";
import type { OverlayKind } from "./editor-overlays";
import { useMediaWorkflow } from "./media-workflow";

export const ActionHost = ({
  children,
  openOverlay,
  overlayOpen,
  commandPaletteOpen,
  toggleCommandPalette,
  openCommandPalette,
  prompt,
  confirm,
  openAbout,
}: {
  children: React.ReactNode;
  openOverlay(kind: Exclude<OverlayKind, null>): void;
  overlayOpen: boolean;
  commandPaletteOpen: boolean;
  toggleCommandPalette(): void;
  openCommandPalette(location?: PaletteLocation): void;
  prompt(request: PalettePromptRequest): void;
  confirm(request: PaletteConfirmRequest): void;
  openAbout(): void;
}) => {
  const store = useEditorStore();
  const workflow = useMediaWorkflow();
  const { theme = "classic", setTheme } = useTheme();
  const mediaInput = React.useRef<HTMLInputElement>(null);
  const projectInput = React.useRef<HTMLInputElement>(null);
  const workflowRef = React.useRef(workflow);
  const uiRef = React.useRef<ActionUi>(null!);
  workflowRef.current = workflow;
  uiRef.current = {
    openOverlay,
    overlayOpen,
    commandPaletteOpen,
    toggleCommandPalette,
    openCommandPalette,
    prompt,
    confirm,
    openAbout,
    pickMediaFiles: () => mediaInput.current?.click(),
    pickProjectFile: () => projectInput.current?.click(),
    setTheme,
    getTheme: () => theme,
  };

  bindActionHost({
    store,
    get workflow() {
      return workflowRef.current;
    },
    get ui() {
      return uiRef.current;
    },
  });

  React.useEffect(() => () => bindActionHost(null), []);

  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const matches = matchingShortcutActions(event);
      const palette = matches.find((action) => action.id === "view.commandPalette");
      if (palette) {
        event.preventDefault();
        event.stopPropagation();
        void palette();
        return;
      }
      if (isEditableEventTarget(event.target)) return;
      if (uiRef.current.commandPaletteOpen || uiRef.current.overlayOpen) return;
      if (document.querySelector("[data-marker-menu]")) return;
      const action = matches.find((candidate) => candidate.enabled());
      if (!action) {
        if (matches.length) {
          event.preventDefault();
          event.stopPropagation();
        }
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      void action();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, []);

  return (
    <>
      <input
        ref={mediaInput}
        hidden
        multiple
        type="file"
        accept="video/*,audio/*,image/*,.svg"
        onChange={(event) => {
          const files = event.target.files;
          if (files?.length) void actions.files.import(files);
          event.target.value = "";
        }}
      />
      <input
        ref={projectInput}
        hidden
        type="file"
        accept=".bramble,.skx,application/json"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void actions.project.open(file);
          event.target.value = "";
        }}
      />
      {children}
    </>
  );
};
