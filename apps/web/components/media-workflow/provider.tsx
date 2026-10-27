"use client";

import React from "react";
import type { AssetId, EditorProject } from "@workspace/editor-core";
import { useEditorSelector, useEditorStore } from "@workspace/editor-core/react";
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
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@workspace/ui/components/dialog";
import { Button } from "@workspace/ui/components/button";
import { Input } from "@workspace/ui/components/input";
import { MediaWorkflowContext, type PlayerTab, type VectorTool, type WorkspaceMode } from "./types";
import { useVectorDocument } from "./vector-document";
import { pasteClipboardMediaFiles, useRuntimeAssets, useSettingsMatch } from "./runtime-assets";
import { useBrowserEdit } from "./browser-edit";
import { usePlacement } from "./placement";
import { useToolArming } from "./tool-arming";
import { useTimelineEdit } from "./timeline-edit";
import { useProjectIo } from "./project-io";
import { useExportSession } from "./export-session";
import { useVectorLayerBridge } from "./vector-layers";

export const MediaWorkflowProvider = ({ children }: { children: React.ReactNode }) => {
  const store = useEditorStore();
  const projectSnapshot = useEditorSelector((state) => state.project);
  const [previewAssetId, setPreviewAssetId] = React.useState<AssetId | null>(null);
  const [vectorAssetId, setVectorAssetId] = React.useState<AssetId | null>(null);
  const [playerTab, setPlayerTab] = React.useState<PlayerTab>("timeline");
  const [workspace, setWorkspace] = React.useState<WorkspaceMode>("edit");
  const [vectorSelectionVersion, setVectorSelectionVersion] = React.useState(0);
  const bumpVectorSelection = React.useCallback(() => {
    setVectorSelectionVersion((version) => version + 1);
  }, []);
  const vectorLayerBridge = useVectorLayerBridge();
  const vectorBootToolRef = React.useRef<VectorTool | null>(null);
  const { settingsMatch, askToMatchSettings, resolveSettingsMatch } = useSettingsMatch();
  const runtime = useRuntimeAssets({ store, projectSnapshot, askToMatchSettings });
  const vectorDoc = useVectorDocument({
    store,
    assetsRef: runtime.assetsRef,
    setAssets: runtime.setAssets,
    setWorkspace,
    setVectorAssetId,
  });
  const tools = useToolArming({ store, setPlayerTab });
  const placement = usePlacement({
    store,
    setShapeToolPreset: tools.setShapeToolPreset,
    onVectorCreated: (assetId) => {
      vectorBootToolRef.current = "pen";
      vectorDoc.openVectorEditor(assetId);
    },
  });
  const browser = useBrowserEdit({
    store,
    assetsRef: runtime.assetsRef,
    setAssets: runtime.setAssets,
    previewAssetId,
    setPreviewAssetId,
    vectorAssetId,
    setVectorAssetId,
    setWorkspace,
    playerTab,
    setPlayerTab,
  });
  const timeline = useTimelineEdit({ store, assetsRef: runtime.assetsRef });
  const project = useProjectIo({
    store,
    assetsRef: runtime.assetsRef,
    setAssets: runtime.setAssets,
    importFiles: runtime.importFiles,
    addAssetToTimeline: placement.addAssetToTimeline,
    setPlayerTab,
    setPreviewAssetId,
    askToMatchSettings,
  });
  const exportSession = useExportSession({ store, assetsRef: runtime.assetsRef });

  const previewAsset = React.useCallback((assetId: AssetId) => {
    setPreviewAssetId(assetId);
    setPlayerTab("preview");
  }, []);

  const peekVectorBootTool = React.useCallback(() => vectorBootToolRef.current, []);
  const takeVectorBootTool = React.useCallback(() => {
    const tool = vectorBootToolRef.current;
    vectorBootToolRef.current = null;
    return tool;
  }, []);

  const pasteClipboardMedia = React.useCallback(
    (files: File[]) =>
      pasteClipboardMediaFiles(files, {
        store,
        importFiles: runtime.importFiles,
        addAssetToTimeline: placement.addAssetToTimeline,
        addTrack: placement.addTrack,
      }),
    [placement.addAssetToTimeline, placement.addTrack, runtime.importFiles, store],
  );

  return (
    <MediaWorkflowContext.Provider
      value={{
        assets: runtime.assets,
        previewAssetId,
        vectorAssetId,
        playerTab,
        workspace,
        setWorkspace,
        vectorLayers: vectorLayerBridge.vectorLayers,
        registerVectorLayers: vectorLayerBridge.registerVectorLayers,
        registerVectorPointDelete: vectorLayerBridge.registerVectorPointDelete,
        registerVectorDraftCancel: vectorLayerBridge.registerVectorDraftCancel,
        vectorSelectionVersion,
        bumpVectorSelection,
        vectorBootTool: null,
        peekVectorBootTool,
        takeVectorBootTool,
        setPlayerTab,
        previewAsset,
        openVectorEditor: vectorDoc.openVectorEditor,
        createVectorDocument: vectorDoc.createVectorDocument,
        patchVectorScene: vectorDoc.patchVectorScene,
        getTimelineCanvas: exportSession.getTimelineCanvas,
        registerCompositeSnapshot: exportSession.registerCompositeSnapshot,
        patchDrawing: placement.patchDrawing,
        renameAsset: browser.renameAsset,
        removeAsset: browser.removeAsset,
        removeAssets: browser.removeAssets,
        createFolder: browser.createFolder,
        createSequence: browser.createSequence,
        nestSelectionIntoNewSequence: browser.nestSelectionIntoNewSequence,
        pendingRenameAssetId: browser.pendingRenameAssetId,
        requestAssetRename: browser.requestAssetRename,
        clearPendingRenameAsset: browser.clearPendingRenameAsset,
        moveAsset: browser.moveAsset,
        moveAssets: browser.moveAssets,
        browserClipboard: browser.browserClipboard,
        timelineClipboard: browser.timelineClipboard,
        setTimelineClipboard: browser.setTimelineClipboard,
        registerBrowserSelection: browser.registerBrowserSelection,
        browserSelection: browser.browserSelection,
        prepareAssetDelete: browser.prepareAssetDelete,
        copyBrowserAssets: browser.copyBrowserAssets,
        cutBrowserAssets: browser.cutBrowserAssets,
        pasteBrowserAssets: browser.pasteBrowserAssets,
        duplicateBrowserAssets: browser.duplicateBrowserAssets,
        handleBrowserEditShortcut: browser.handleBrowserEditShortcut,
        registerCanvas: exportSession.registerCanvas,
        registerFrameRenderer: exportSession.registerFrameRenderer,
        registerExportSetup: exportSession.registerExportSetup,
        registerExportTeardown: exportSession.registerExportTeardown,
        importFiles: runtime.importFiles,
        pasteClipboardMedia,
        readClipboardMedia: runtime.readClipboardMedia,
        addAssetToTimeline: placement.addAssetToTimeline,
        createProject: project.createProject,
        saveProjectPackage: project.saveProjectPackage,
        openProjectPackage: project.openProjectPackage,
        recentProjects: project.recentProjectSnapshots.map(
          ({ id, name, updatedAt }: Pick<EditorProject, "id" | "name" | "updatedAt">) => ({
            id,
            name,
            updatedAt,
          }),
        ),
        openRecentProject: project.openRecentProject,
        armTextTool: tools.armTextTool,
        armPenTool: tools.armPenTool,
        addText: placement.addText,
        shapeToolPreset: tools.shapeToolPreset,
        armShapeTool: tools.armShapeTool,
        addShape: placement.addShape,
        addDrawing: placement.addDrawing,
        patchItem: placement.patchItem,
        addTrack: placement.addTrack,
        removeSelected: timeline.removeSelected,
        splitSelected: timeline.splitSelected,
        openStaggerClips: timeline.openStaggerClips,
        packSelectedToTrackStart: timeline.packSelectedToTrackStart,
        duplicateSelected: timeline.duplicateSelected,
        separateAudio: timeline.separateAudio,
        exportProject: exportSession.exportProject,
        exportFrame: exportSession.exportFrame,
        cancelExport: exportSession.cancelExport,
        resumeAudio: exportSession.resumeAudio,
        exporting: exportSession.exporting,
        exportProgress: exportSession.exportProgress,
        exportStatus: exportSession.exportStatus,
      }}
    >
      {children}
      <Dialog open={timeline.staggerOpen} onOpenChange={timeline.setStaggerOpen}>
        <DialogContent>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              timeline.applyStaggerClips();
            }}
          >
            <DialogHeader>
              <DialogTitle>Stagger clips</DialogTitle>
              <DialogDescription>
                Offset each selected clip by a fixed amount, top track first,
                then down by line (and left-to-right on the same track).
              </DialogDescription>
            </DialogHeader>
            <div className="my-4 flex flex-col gap-3">
              <label className="flex flex-col gap-1.5 text-sm">
                <span className="text-muted-foreground">Offset (seconds)</span>
                <Input
                  type="number"
                  min={0.01}
                  step={0.01}
                  autoFocus
                  aria-label="Stagger offset in seconds"
                  value={timeline.staggerSeconds}
                  onChange={(event) => timeline.setStaggerSeconds(event.target.value)}
                />
              </label>
              <fieldset className="flex flex-col gap-1.5">
                <legend className="text-sm text-muted-foreground">Direction</legend>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant={timeline.staggerDirection === "forward" ? "secondary" : "outline"}
                    aria-pressed={timeline.staggerDirection === "forward"}
                    onClick={() => timeline.setStaggerDirection("forward")}
                  >
                    Forwards
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={timeline.staggerDirection === "backward" ? "secondary" : "outline"}
                    aria-pressed={timeline.staggerDirection === "backward"}
                    onClick={() => timeline.setStaggerDirection("backward")}
                  >
                    Backwards
                  </Button>
                </div>
              </fieldset>
            </div>
            <DialogFooter>
              <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
              <Button
                type="submit"
                disabled={
                  !Number.isFinite(Number.parseFloat(timeline.staggerSeconds.replace(",", "."))) ||
                  Number.parseFloat(timeline.staggerSeconds.replace(",", ".")) <= 0
                }
              >
                Stagger
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <AlertDialog
        open={settingsMatch !== null}
        onOpenChange={(open) => {
          if (!open) resolveSettingsMatch(false);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Match project settings?</AlertDialogTitle>
            <AlertDialogDescription>
              Set the project to {settingsMatch?.width} × {settingsMatch?.height}
              {settingsMatch?.frameRateLabel} to match “{settingsMatch?.fileName}”.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep current settings</AlertDialogCancel>
            <AlertDialogAction onClick={() => resolveSettingsMatch(true)}>
              Match settings
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </MediaWorkflowContext.Provider>
  );
};

export const useMediaWorkflow = () => {
  const value = React.useContext(MediaWorkflowContext);
  if (!value)
    throw new Error("useMediaWorkflow must be used inside MediaWorkflowProvider");
  return value;
};
