"use client";

import React from "react";
import { ClapperboardIcon, PenToolIcon } from "lucide-react";
import { useEditorSelector } from "@workspace/editor-core/react";
import {
  Menubar,
  MenubarCheckboxItem,
  MenubarContent,
  MenubarGroup,
  MenubarItem,
  MenubarMenu,
  MenubarSeparator,
  MenubarShortcut,
  MenubarSub,
  MenubarSubContent,
  MenubarSubTrigger,
  MenubarTrigger,
} from "@workspace/ui/components/menubar";
import { actions } from "@/lib/actions";
import type { Action } from "@workspace/editor-core";
import { effectiveBindings, getActionHost } from "@workspace/editor-core";
import AppPane from "./app-pane";
import { useMediaWorkflow } from "./media-workflow";
import { BrambleMark } from "./bramble-mark";
import { ShortcutLabel } from "./shortcut-label";
import {
  SegmentedControl,
  SegmentedControlItem,
} from "@workspace/ui/components/segmented-control";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@workspace/ui/components/tooltip";

const ActionShortcut = ({ action }: { action: Action<any, any> }) =>
  effectiveBindings(action).length ? (
    <MenubarShortcut>
      <ShortcutLabel action={action} />
    </MenubarShortcut>
  ) : null;

const Item = ({
  action,
  label,
  disabled,
}: {
  action: Action<any, any>;
  label?: string;
  disabled?: boolean;
}) => (
  <MenubarItem
    disabled={disabled ?? !action.enabled()}
    onClick={() => {
      const ctx = getActionHost();
      if (action.prompt && ctx) {
        ctx.ui.prompt({
          title: action.displayName(),
          placeholder: action.prompt.placeholder,
          value: action.prompt.initialValue?.(ctx) ?? "",
          select: Boolean(action.prompt.initialValue),
          preview: action.prompt.preview?.(ctx),
          icon: action.prompt.icon,
          submit: (value) => {
            void action(value);
          },
        });
        return;
      }
      void action();
    }}
  >
    {label ?? action.displayName()}
    <ActionShortcut action={action} />
  </MenubarItem>
);

const AppMenu = ({ children }: { children?: React.ReactNode }) => {
  const projectId = useEditorSelector((snapshot) => snapshot.project?.id ?? null);
  const selectedCount = useEditorSelector(
    (snapshot) => snapshot.session.selectedItemIds.length,
  );
  const snapping = useEditorSelector((snapshot) => snapshot.session.snapping);
  const showRulers = useEditorSelector((snapshot) => snapshot.session.showRulers);
  const loopPlayback = useEditorSelector((snapshot) => snapshot.session.loopPlayback);
  const { recentProjects, exporting, exportProgress, workspace, vectorSelectionVersion } =
    useMediaWorkflow();
  void vectorSelectionVersion;

  React.useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      void actions.edit.paste(event);
    };
    window.addEventListener("paste", onPaste, true);
    return () => window.removeEventListener("paste", onPaste, true);
  }, []);

  return (
    <AppPane className="z-[300] overflow-visible p-0">
      <Menubar className="border-0">
        <MenubarMenu>
          <MenubarTrigger aria-label="Bramble" className="px-1.5 text-primary">
            <BrambleMark className="h-5 w-auto" />
          </MenubarTrigger>
          <MenubarContent className="w-52">
            <Item action={actions.help.about} />
          </MenubarContent>
        </MenubarMenu>
        <MenubarMenu>
          <MenubarTrigger>File</MenubarTrigger>
          <MenubarContent className="w-64">
            <MenubarGroup>
              <Item action={actions.project.new} />
              <Item action={actions.files.createVector} />
              <Item action={actions.project.open} />
              <MenubarSub>
                <MenubarSubTrigger disabled={!recentProjects.length}>
                  Recent Projects
                </MenubarSubTrigger>
                <MenubarSubContent className="w-64">
                  {recentProjects.map((recent) => (
                    <MenubarItem
                      key={recent.id}
                      disabled={recent.id === projectId}
                      onClick={() => {
                        void actions.project.openRecent(recent.id);
                      }}
                    >
                      <span className="truncate">{recent.name}</span>
                    </MenubarItem>
                  ))}
                </MenubarSubContent>
              </MenubarSub>
              <Item action={actions.project.save} />
            </MenubarGroup>
            <Item action={actions.project.settings} />
            <MenubarSeparator />
            <MenubarGroup>
              <Item action={actions.files.import} />
              <Item action={actions.project.export} />
              <MenubarSub>
                <MenubarSubTrigger disabled={!actions.project.export.enabled()}>
                  Quick Export
                  {exporting ? ` (${Math.round(exportProgress * 100)}%)` : ""}
                </MenubarSubTrigger>
                <MenubarSubContent className="w-52">
                  <Item action={actions.project.exportMp4} label="MP4" />
                  <Item action={actions.project.exportGif} label="Animated GIF" />
                  <Item action={actions.project.exportFrame} label="Current Frame (PNG)" />
                </MenubarSubContent>
              </MenubarSub>
            </MenubarGroup>
          </MenubarContent>
        </MenubarMenu>
        <MenubarMenu>
          <MenubarTrigger>Edit</MenubarTrigger>
          <MenubarContent className="w-56">
            <MenubarGroup>
              <Item action={actions.edit.undo} />
              <Item action={actions.edit.redo} />
            </MenubarGroup>
            <MenubarSeparator />
            <MenubarGroup>
              <Item action={actions.edit.cut} />
              <Item action={actions.edit.copy} />
              <Item action={actions.edit.paste} />
              <Item action={actions.edit.duplicate} />
              <Item action={actions.edit.delete} />
            </MenubarGroup>
            <MenubarSeparator />
            <Item action={actions.edit.selectAll} />
          </MenubarContent>
        </MenubarMenu>
        {workspace === "vector" ? (
          <MenubarMenu>
            <MenubarTrigger>Vector</MenubarTrigger>
            <MenubarContent className="w-56">
              <Item action={actions.vector.rename} />
              <Item action={actions.vector.group} />
              <Item action={actions.vector.ungroup} />
              <MenubarSeparator />
              <Item action={actions.vector.toggleVisible} />
              <Item action={actions.vector.toggleLocked} />
              <MenubarSeparator />
              <Item action={actions.vector.union} />
              <Item action={actions.vector.subtract} />
              <Item action={actions.vector.intersect} />
              <MenubarSeparator />
              <Item action={actions.timeline.clips.alignColumn} />
              <Item action={actions.timeline.clips.alignRow} />
              <Item action={actions.timeline.clips.distribute} />
            </MenubarContent>
          </MenubarMenu>
        ) : null}
        <MenubarMenu>
          <MenubarTrigger>Clip</MenubarTrigger>
          <MenubarContent className="w-60">
            <Item
              action={actions.timeline.clips.split}
              label={
                selectedCount > 1 ? "Split All Clips at Playhead" : "Split at Playhead"
              }
            />
            <Item action={actions.timeline.clips.stagger} label="Stagger Clips…" />
            <Item action={actions.timeline.clips.moveToTrackStart} />
            <Item action={actions.timeline.clips.trimStart} />
            <Item action={actions.timeline.clips.trimEnd} />
            <MenubarSeparator />
            <Item action={actions.timeline.clips.toggleEnabled} />
            <Item action={actions.timeline.clips.flipHorizontal} />
            <Item action={actions.timeline.clips.flipVertical} />
            <MenubarSeparator />
            <Item action={actions.timeline.clips.separateAudio} />
          </MenubarContent>
        </MenubarMenu>
        <MenubarMenu>
          <MenubarTrigger>Sequence</MenubarTrigger>
          <MenubarContent className="w-60">
            <Item action={actions.timeline.tracks.manage} />
            <Item action={actions.timeline.tracks.add} />
            <Item action={actions.timeline.tracks.deleteEmpty} />
          </MenubarContent>
        </MenubarMenu>
        <MenubarMenu>
          <MenubarTrigger>View</MenubarTrigger>
          <MenubarContent className="w-64">
            <Item action={actions.view.chooseTheme} label="Choose Theme…" />
            <MenubarSeparator />
            <MenubarCheckboxItem
              checked={snapping}
              onCheckedChange={(checked) => {
                void actions.view.snapping(checked);
              }}
            >
              Snapping
            </MenubarCheckboxItem>
            <MenubarCheckboxItem
              checked={showRulers}
              onCheckedChange={(checked) => {
                void actions.view.rulers(checked);
              }}
            >
              Rulers
              <ActionShortcut action={actions.view.rulers} />
            </MenubarCheckboxItem>
            <MenubarSeparator />
            <Item action={actions.view.sequenceZoomIn} />
            <Item action={actions.view.sequenceZoomOut} />
            <Item action={actions.view.fitSequence} />
            <MenubarSeparator />
            <Item action={actions.view.canvasZoomIn} />
            <Item action={actions.view.canvasZoomOut} />
            <Item action={actions.view.canvasZoom100} />
            <Item action={actions.view.canvasFit} />
            <MenubarSeparator />
            <Item action={actions.view.editorWorkspace} />
            <Item action={actions.view.vectorWorkspace} />
          </MenubarContent>
        </MenubarMenu>
        <MenubarMenu>
          <MenubarTrigger>Playback</MenubarTrigger>
          <MenubarContent className="w-64">
            <MenubarGroup>
              <Item action={actions.player.toggle} />
              <Item action={actions.player.goToStart} />
              <Item action={actions.player.goToEnd} />
            </MenubarGroup>
            <MenubarSeparator />
            <MenubarGroup>
              <Item action={actions.player.previousFrame} />
              <Item action={actions.player.nextFrame} />
              <Item action={actions.player.seekBack} />
              <Item action={actions.player.seekForward} />
              <Item action={actions.player.seekBackFine} />
              <Item action={actions.player.seekForwardFine} />
            </MenubarGroup>
            <MenubarSeparator />
            <MenubarCheckboxItem
              checked={loopPlayback}
              onCheckedChange={(checked) => {
                void actions.player.loop(checked);
              }}
            >
              Loop Playback
              <ActionShortcut action={actions.player.loop} />
            </MenubarCheckboxItem>
          </MenubarContent>
        </MenubarMenu>
        <MenubarMenu>
          <MenubarTrigger>Help</MenubarTrigger>
          <MenubarContent className="w-52">
            <Item action={actions.view.commandPalette} />
            <Item action={actions.help.shortcuts} />
            <MenubarSeparator />
            <Item action={actions.help.about} />
          </MenubarContent>
        </MenubarMenu>
      </Menubar>
      <TooltipProvider>
        <div className="pointer-events-auto absolute top-1/2 right-1.5 z-[140] -translate-y-1/2">
          <SegmentedControl
            value={workspace}
            onValueChange={(value) => {
              if (value === "vector") void actions.view.vectorWorkspace();
              else void actions.view.editorWorkspace();
            }}
          >
            <Tooltip>
              <TooltipTrigger
                render={
                  <SegmentedControlItem value="edit" label="Editor">
                    <ClapperboardIcon />
                  </SegmentedControlItem>
                }
              />
              <TooltipContent side="bottom">Editor</TooltipContent>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger
                render={
                  <SegmentedControlItem value="vector" label="Vector">
                    <PenToolIcon />
                  </SegmentedControlItem>
                }
              />
              <TooltipContent side="bottom">Vector</TooltipContent>
            </Tooltip>
          </SegmentedControl>
        </div>
      </TooltipProvider>
      {children}
    </AppPane>
  );
};

export default AppMenu;
