"use client";
import React from "react";
import {
  FileAudioIcon,
  FileImageIcon,
  FileVideoIcon,
  FolderUpIcon,
  EyeIcon,
  PencilIcon,
  Trash2Icon,
  BlendIcon,
} from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import { Input } from "@workspace/ui/components/input";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@workspace/ui/components/dialog";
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
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@workspace/ui/components/context-menu";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@workspace/ui/components/tabs";
import { useEditorSelector, useEditorStore } from "@workspace/editor-core/react";
import {
  selectActiveSequence,
  selectProjectTree,
  type MediaAsset,
} from "@workspace/editor-core";
import AppPane from "../app-pane";
import { useMediaWorkflow } from "../media-workflow";
import { TRANSITIONS, overlapSeconds, transitionPairCommands } from "@/lib/transitions";

export default function Browser() {
  const store = useEditorStore();
  const input = React.useRef<HTMLInputElement>(null);
  const [draggingFiles, setDraggingFiles] = React.useState(false);
  const [renameTarget, setRenameTarget] = React.useState<MediaAsset | null>(null);
  const [renameName, setRenameName] = React.useState("");
  const [deleteTarget, setDeleteTarget] = React.useState<MediaAsset | null>(null);
  const nodes = useEditorSelector(selectProjectTree);
  const sequence = useEditorSelector(selectActiveSequence);
  const selectedItemIds = useEditorSelector((state) => state.session.selectedItemIds);
  const { importFiles, previewAsset, renameAsset, removeAsset, assets } =
    useMediaWorkflow();
  const applyTransition = (definitionId: (typeof TRANSITIONS)[number]["id"]) => {
    if (!sequence) return;
    const match = sequence.tracks
      .map((track) => ({
        track,
        clips: track.items.filter(
          (item) => item.kind === "clip" && selectedItemIds.includes(item.id),
        ),
      }))
      .find(({ clips }) => clips.length === 2);
    if (!match || selectedItemIds.length !== 2) {
      window.alert("Select exactly two clips on the same track first.");
      return;
    }
    if (overlapSeconds(match.clips[0]!, match.clips[1]!) <= 0) {
      window.alert("The selected clips must overlap to define the transition length.");
      return;
    }
    store.transaction(
      transitionPairCommands(
        sequence,
        match.track.id,
        match.clips[0]!,
        match.clips[1]!,
        definitionId,
      ),
      {
        label: `Apply ${TRANSITIONS.find((item) => item.id === definitionId)?.name ?? "transition"}`,
      },
    );
  };
  return (
    <AppPane
      className={`relative h-full w-full gap-0 overflow-hidden border p-0 ${draggingFiles ? "border-primary" : "border-transparent"}`}
      onDragEnter={(e) => {
        if (e.dataTransfer.types.includes("Files")) setDraggingFiles(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setDraggingFiles(false);
      }}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) e.preventDefault();
      }}
      onDrop={(e) => {
        if (!e.dataTransfer.files.length) return;
        e.preventDefault();
        setDraggingFiles(false);
        void importFiles(e.dataTransfer.files);
      }}
    >
      {draggingFiles && (
        <div className="pointer-events-none absolute inset-0 z-50 flex items-center justify-center bg-primary/10 text-sm font-semibold text-white">
          <span className="rounded border border-primary bg-background/90 px-5 py-3">
            Drop files to import
          </span>
        </div>
      )}
      <Tabs defaultValue="media" className="min-h-0 flex-1">
        <TabsList className="shrink-0">
          <TabsTrigger value="media" className="px-3 text-xs">
            Media
          </TabsTrigger>
          <TabsTrigger value="transitions" className="px-3 text-xs">
            Transitions
          </TabsTrigger>
        </TabsList>
        <TabsContent
          value="media"
          className="flex min-h-0 flex-col gap-3 overflow-hidden rounded-sm rounded-tl-none bg-card p-3"
        >
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold text-foreground">Media</p>
              <p className="text-[10px] text-muted-foreground">Local project files</p>
            </div>
            <div className="flex gap-1">
              <Button
                size="icon-sm"
                variant="secondary"
                title="Import media"
                onClick={() => input.current?.click()}
              >
                <FolderUpIcon />
              </Button>
            </div>
          </div>
          <input
            ref={input}
            hidden
            multiple
            type="file"
            accept="video/*,audio/*,image/*,.svg"
            onChange={(e) => {
              if (e.target.files) void importFiles(e.target.files);
              e.target.value = "";
            }}
          />
          <div className="min-h-0 flex-1 overflow-y-auto">
            {nodes.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center gap-2 text-center text-muted-foreground">
                <FileVideoIcon size={25} />
                <p className="text-xs">No media yet</p>
                <p className="max-w-44 text-[10px]">
                  Import video, audio, GIF, SVG, or images.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                {nodes
                  .filter((n) => n.kind === "media")
                  .map((node) => {
                    const asset = node as MediaAsset;
                    const runtime = assets.get(asset.id);
                    const preview =
                      runtime?.thumbnail ??
                      (asset.mediaKind === "svg" ? runtime?.url : undefined);
                    const Icon =
                      asset.mediaKind === "audio"
                        ? FileAudioIcon
                        : asset.mediaKind === "video"
                          ? FileVideoIcon
                          : FileImageIcon;
                    const card = (
                      <button
                        type="button"
                        draggable
                        onDragStart={(e) =>
                          e.dataTransfer.setData("application/x-skx-asset", asset.id)
                        }
                        onDoubleClick={() => previewAsset(asset.id)}
                        className="group overflow-hidden rounded border border-border bg-background/50 text-left hover:border-primary"
                      >
                        <div className="flex aspect-video items-center justify-center overflow-hidden bg-black/25">
                          {preview ? (
                            // Blob/data URLs are local runtime media and cannot use next/image.
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={preview}
                              alt=""
                              className="h-full w-full object-cover"
                              draggable={false}
                            />
                          ) : (
                            <Icon
                              className="text-muted-foreground group-hover:text-primary"
                              size={26}
                            />
                          )}
                        </div>
                        <div className="flex items-center gap-1 p-2">
                          <span className="min-w-0 flex-1 truncate text-[10px]">
                            {asset.name}
                          </span>
                          <EyeIcon size={11} />
                        </div>
                      </button>
                    );
                    return (
                      <ContextMenu key={asset.id}>
                        <ContextMenuTrigger render={card} />
                        <ContextMenuContent>
                          <ContextMenuItem onClick={() => previewAsset(asset.id)}>
                            <EyeIcon /> Preview
                          </ContextMenuItem>
                          <ContextMenuItem
                            onClick={() => {
                              setRenameTarget(asset);
                              setRenameName(asset.name);
                            }}
                          >
                            <PencilIcon /> Rename
                          </ContextMenuItem>
                          <ContextMenuSeparator />
                          <ContextMenuItem
                            variant="destructive"
                            onClick={() => setDeleteTarget(asset)}
                          >
                            <Trash2Icon /> Delete
                          </ContextMenuItem>
                        </ContextMenuContent>
                      </ContextMenu>
                    );
                  })}
              </div>
            )}
          </div>
        </TabsContent>
        <TabsContent
          value="transitions"
          className="min-h-0 overflow-y-auto rounded-sm rounded-tl-none bg-card p-3"
        >
          <div className="mb-3">
            <p className="text-xs font-semibold text-foreground">Transitions</p>
            <p className="text-[10px] text-muted-foreground">
              Select two overlapping clips on one track, then choose an effect.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {TRANSITIONS.map((transition) => (
              <button
                key={transition.id}
                type="button"
                onClick={() => applyTransition(transition.id)}
                className="group overflow-hidden rounded border border-border bg-background/50 text-left hover:border-primary"
              >
                <div className="relative flex aspect-video items-center justify-center overflow-hidden bg-black/30">
                  <div className="absolute inset-y-2 left-3 w-1/2 rounded-sm bg-primary/45" />
                  <div className="absolute inset-y-2 right-3 w-1/2 rounded-sm bg-foreground/25" />
                  <BlendIcon className="relative text-foreground" size={22} />
                </div>
                <div className="p-2">
                  <p className="truncate text-[10px] font-medium">{transition.name}</p>
                  <p className="mt-1 text-[9px] leading-tight text-muted-foreground">
                    {transition.description}
                  </p>
                </div>
              </button>
            ))}
          </div>
        </TabsContent>
      </Tabs>
      <Dialog
        open={renameTarget !== null}
        onOpenChange={(open) => {
          if (!open) setRenameTarget(null);
        }}
      >
        <DialogContent>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              if (!renameTarget || !renameName.trim()) return;
              renameAsset(renameTarget.id, renameName);
              setRenameTarget(null);
            }}
          >
            <DialogHeader>
              <DialogTitle>Rename media</DialogTitle>
              <DialogDescription>
                Choose a new name for this media clip.
              </DialogDescription>
            </DialogHeader>
            <Input
              className="my-4"
              autoFocus
              aria-label="Media name"
              value={renameName}
              onChange={(event) => setRenameName(event.target.value)}
            />
            <DialogFooter>
              <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
              <Button type="submit" disabled={!renameName.trim()}>
                Rename
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <AlertDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete “{deleteTarget?.name}”?</AlertDialogTitle>
            <AlertDialogDescription>
              Clips using this media will also be deleted. This can be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                if (deleteTarget) removeAsset(deleteTarget.id);
                setDeleteTarget(null);
              }}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AppPane>
  );
}
