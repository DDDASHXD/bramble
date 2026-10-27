"use client";

import React from "react";
import {
  ClapperboardIcon,
  EyeIcon,
  FileAudioIcon,
  FileImageIcon,
  FileVideoIcon,
  FolderIcon,
  FolderPlusIcon,
  FolderUpIcon,
  PencilIcon,
  PenToolIcon,
  ShapesIcon,
  Trash2Icon,
  TypeIcon,
} from "lucide-react";
import { actions } from "@/lib/actions";
import {
  selectAssetChildren,
  type AssetFolder,
  type AssetId,
  type AssetNode,
  type GraphicAsset,
  type MediaAsset,
  type SequenceAsset,
} from "@workspace/editor-core";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@workspace/ui/components/context-menu";
import { ASSET_MIME } from "./dnd";

export type BrowserUi = {
  assets: { get: (id: string) => { thumbnail?: string; url?: string } | undefined };
  selectedIds: Set<AssetId>;
  draggingAssetId: AssetId | null;
  dropTargetId: AssetId | "root" | null;
  nodes: AssetNode[];
  expandedFolderIds: Set<AssetId>;
  prepareItemInteraction: (
    assetId: AssetId,
    event: { shiftKey: boolean; metaKey: boolean; ctrlKey: boolean },
  ) => void;
  selectWithModifiers: (
    assetId: AssetId,
    event: { shiftKey: boolean; metaKey: boolean; ctrlKey: boolean },
  ) => void;
  ensureContextSelection: (assetId: AssetId) => void;
  beginAssetDrag: (event: React.DragEvent, assetId: AssetId) => void;
  endAssetDrag: () => void;
  canDropOnto: (targetId: AssetId | "root") => boolean;
  setDropTargetId: React.Dispatch<React.SetStateAction<AssetId | "root" | null>>;
  handleAssetDrop: (event: React.DragEvent, targetParentId: AssetId | null) => boolean;
  handleFilesDrop: (event: React.DragEvent, parentId: AssetId | null) => boolean;
  promptRename: (asset: AssetNode) => void;
  requestDelete: (node: AssetNode) => void;
  clipboardMenuItems: (assetId?: AssetId) => React.ReactNode;
  openGraphic: (node: GraphicAsset) => void;
  openSequenceAsset: (node: SequenceAsset) => void;
  setCurrentFolderId: React.Dispatch<React.SetStateAction<AssetId | null>>;
  setExpandedFolderIds: React.Dispatch<React.SetStateAction<Set<AssetId>>>;
  setBrowserView: (view: "grid" | "tree") => void;
  openNewFolderDialog: (parentId: AssetId | null) => void;
  toggleExpanded: (folderId: AssetId) => void;
  /** Vector workspace media tab hides video, audio, and sequences. */
  library?: "vector";
  openMedia?: (node: MediaAsset) => void;
};

const graphicIcon = (graphic: GraphicAsset) =>
  graphic.graphicKind === "text"
    ? TypeIcon
    : graphic.graphicKind === "drawing" || graphic.graphicKind === "vector"
      ? graphic.graphicKind === "vector"
        ? PenToolIcon
        : PencilIcon
      : ShapesIcon;

const mediaIcon = (asset: MediaAsset) =>
  asset.mediaKind === "audio"
    ? FileAudioIcon
    : asset.mediaKind === "video"
      ? FileVideoIcon
      : FileImageIcon;

export { graphicIcon, mediaIcon };

const selectionClass = (selected: boolean, dragging: boolean) =>
  selected
    ? dragging
      ? "border-primary bg-primary/20 opacity-70 ring-1 ring-primary"
      : "border-primary bg-primary/15 ring-1 ring-primary"
    : dragging
      ? "border-primary opacity-60"
      : "border-border bg-background/50";

export const MediaCard = ({ asset, ui }: { asset: MediaAsset; ui: BrowserUi }) => {
  const { assets, selectedIds, draggingAssetId, prepareItemInteraction, selectWithModifiers, ensureContextSelection, beginAssetDrag, endAssetDrag, promptRename, requestDelete, clipboardMenuItems } = ui;

    const runtime = assets.get(asset.id);
    const preview =
      runtime?.thumbnail ?? (asset.mediaKind === "svg" ? runtime?.url : undefined);
    const Icon = mediaIcon(asset);
    const selected = selectedIds.has(asset.id);
    const dragging =
      draggingAssetId !== null &&
      (draggingAssetId === asset.id || (selectedIds.has(draggingAssetId) && selected));
    const card = (
      <button
        type="button"
        data-asset-id={asset.id}
        draggable
        onPointerDown={(e) => prepareItemInteraction(asset.id, e)}
        onClick={(e) => {
          e.stopPropagation();
          selectWithModifiers(asset.id, e);
        }}
        onContextMenu={() => ensureContextSelection(asset.id)}
        onDragStart={(e) => beginAssetDrag(e, asset.id)}
        onDragEnd={endAssetDrag}
        onDoubleClick={() => {
          if (asset.mediaKind === "svg") actions.files.editDrawing(asset.id);
          else actions.files.preview(asset.id);
        }}
        className={`group overflow-hidden rounded border text-left hover:border-primary ${selectionClass(selected, dragging)}`}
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
          <span className="min-w-0 flex-1 truncate text-[10px]">{asset.name}</span>
          <EyeIcon size={11} />
        </div>
      </button>
    );
    return (
      <ContextMenu key={asset.id}>
        <ContextMenuTrigger render={card} />
        <ContextMenuContent>
          {asset.mediaKind === "svg" ? (
            <ContextMenuItem onClick={() => actions.files.editDrawing(asset.id)}>
              <PenToolIcon /> Edit vectors
            </ContextMenuItem>
          ) : null}
          <ContextMenuItem onClick={() => actions.files.preview(asset.id)}>
            <EyeIcon /> Preview
          </ContextMenuItem>
          <ContextMenuItem
            onClick={() => {
              promptRename(asset);
            }}
          >
            <PencilIcon /> Rename
          </ContextMenuItem>
          <ContextMenuItem
            onClick={() => {
              actions.files.move(
                selectedIds.has(asset.id) && selectedIds.size > 1
                  ? [...selectedIds]
                  : [asset.id],
              );
            }}
          >
            <FolderUpIcon /> Move to Media
          </ContextMenuItem>
          <ContextMenuSeparator />
          {clipboardMenuItems(asset.id)}
          <ContextMenuSeparator />
          <ContextMenuItem variant="destructive" onClick={() => requestDelete(asset)}>
            <Trash2Icon />{" "}
            {selectedIds.has(asset.id) && selectedIds.size > 1
              ? `Delete ${selectedIds.size} items`
              : "Delete"}
          </ContextMenuItem>
        </ContextMenuContent>
      </ContextMenu>
    );
  };

export const FolderCard = ({ folder, ui }: { folder: AssetFolder; ui: BrowserUi }) => {
  const { selectedIds, draggingAssetId, dropTargetId, nodes, prepareItemInteraction, selectWithModifiers, ensureContextSelection, beginAssetDrag, endAssetDrag, canDropOnto, setDropTargetId, handleAssetDrop, handleFilesDrop, promptRename, requestDelete, clipboardMenuItems, setCurrentFolderId, setExpandedFolderIds, setBrowserView, openNewFolderDialog } = ui;

    const childCount = selectAssetChildren(nodes, folder.id).length;
    const isDropTarget = dropTargetId === folder.id;
    const selected = selectedIds.has(folder.id);
    const dragging =
      draggingAssetId !== null &&
      (draggingAssetId === folder.id || (selectedIds.has(draggingAssetId) && selected));
    const card = (
      <button
        type="button"
        data-asset-id={folder.id}
        draggable
        onPointerDown={(e) => prepareItemInteraction(folder.id, e)}
        onClick={(e) => {
          e.stopPropagation();
          selectWithModifiers(folder.id, e);
        }}
        onContextMenu={() => ensureContextSelection(folder.id)}
        onDragStart={(e) => beginAssetDrag(e, folder.id)}
        onDragEnd={endAssetDrag}
        onDragEnter={(e) => {
          if (
            e.dataTransfer.types.includes(ASSET_MIME) ||
            e.dataTransfer.types.includes("Files")
          ) {
            e.preventDefault();
            e.stopPropagation();
            if (canDropOnto(folder.id)) setDropTargetId(folder.id);
          }
        }}
        onDragOver={(e) => {
          if (
            e.dataTransfer.types.includes(ASSET_MIME) ||
            e.dataTransfer.types.includes("Files")
          ) {
            e.preventDefault();
            e.stopPropagation();
            e.dataTransfer.dropEffect = e.dataTransfer.types.includes(ASSET_MIME)
              ? "move"
              : "copy";
            if (canDropOnto(folder.id)) setDropTargetId(folder.id);
          }
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node)) {
            setDropTargetId((current) => (current === folder.id ? null : current));
          }
        }}
        onDrop={(e) => {
          setDropTargetId(null);
          if (handleAssetDrop(e, folder.id)) return;
          handleFilesDrop(e, folder.id);
        }}
        onDoubleClick={() => {
          setCurrentFolderId(folder.id);
          setExpandedFolderIds((current) => new Set(current).add(folder.id));
        }}
        className={`group overflow-hidden rounded border text-left hover:border-primary ${
          isDropTarget
            ? "border-primary bg-primary/10 ring-1 ring-primary"
            : selectionClass(selected, dragging)
        }`}
      >
        <div className="flex aspect-video items-center justify-center bg-muted/40">
          <FolderIcon
            className="text-muted-foreground group-hover:text-primary"
            size={28}
          />
        </div>
        <div className="flex items-center gap-1 p-2">
          <span className="min-w-0 flex-1 truncate text-[10px]">{folder.name}</span>
          <span className="text-[9px] text-muted-foreground">{childCount}</span>
        </div>
      </button>
    );
    return (
      <ContextMenu key={folder.id}>
        <ContextMenuTrigger render={card} />
        <ContextMenuContent>
          <ContextMenuItem
            onClick={() => {
              setCurrentFolderId(folder.id);
              setBrowserView("grid");
            }}
          >
            <FolderIcon /> Open
          </ContextMenuItem>
          <ContextMenuItem onClick={() => openNewFolderDialog(folder.id)}>
            <FolderPlusIcon /> New folder inside
          </ContextMenuItem>
          <ContextMenuItem onClick={() => actions.sequence.new(undefined, folder.id)}>
            <ClapperboardIcon /> New Sequence
          </ContextMenuItem>
          <ContextMenuItem
            onClick={() => {
              promptRename(folder);
            }}
          >
            <PencilIcon /> Rename
          </ContextMenuItem>
          <ContextMenuItem
            onClick={() =>
              actions.files.move(
                selectedIds.has(folder.id) && selectedIds.size > 1
                  ? [...selectedIds]
                  : [folder.id],
                null,
              )
            }
          >
            <FolderUpIcon /> Move to Media
          </ContextMenuItem>
          <ContextMenuSeparator />
          {clipboardMenuItems(folder.id)}
          <ContextMenuSeparator />
          <ContextMenuItem variant="destructive" onClick={() => requestDelete(folder)}>
            <Trash2Icon />{" "}
            {selectedIds.has(folder.id) && selectedIds.size > 1
              ? `Delete ${selectedIds.size} items`
              : "Delete"}
          </ContextMenuItem>
        </ContextMenuContent>
      </ContextMenu>
    );
  };

export const GraphicCard = ({ graphic, ui }: { graphic: GraphicAsset; ui: BrowserUi }) => {
  const { selectedIds, draggingAssetId, prepareItemInteraction, selectWithModifiers, ensureContextSelection, beginAssetDrag, endAssetDrag, promptRename, requestDelete, clipboardMenuItems, openGraphic } = ui;

    const Icon = graphicIcon(graphic);
    const selected = selectedIds.has(graphic.id);
    const dragging =
      draggingAssetId !== null &&
      (draggingAssetId === graphic.id ||
        (selectedIds.has(draggingAssetId) && selected));
    const card = (
      <button
        type="button"
        data-asset-id={graphic.id}
        draggable
        onPointerDown={(e) => prepareItemInteraction(graphic.id, e)}
        onClick={(e) => {
          e.stopPropagation();
          selectWithModifiers(graphic.id, e);
        }}
        onContextMenu={() => ensureContextSelection(graphic.id)}
        onDragStart={(e) => beginAssetDrag(e, graphic.id)}
        onDragEnd={endAssetDrag}
        onDoubleClick={() => openGraphic(graphic)}
        className={`group overflow-hidden rounded border text-left hover:border-primary ${selectionClass(selected, dragging)}`}
      >
        <div className="flex aspect-video items-center justify-center bg-muted/40">
          <Icon className="text-muted-foreground group-hover:text-primary" size={26} />
        </div>
        <div className="flex items-center gap-1 p-2">
          <span className="min-w-0 flex-1 truncate text-[10px]">{graphic.name}</span>
          <span className="text-[9px] uppercase text-muted-foreground">
            {graphic.graphicKind}
          </span>
        </div>
      </button>
    );
    return (
      <ContextMenu key={graphic.id}>
        <ContextMenuTrigger render={card} />
        <ContextMenuContent>
          {graphic.graphicKind === "drawing" || graphic.graphicKind === "vector" ? (
            <ContextMenuItem onClick={() => actions.files.editDrawing(graphic.id)}>
              <PencilIcon /> Edit vectors
            </ContextMenuItem>
          ) : null}
          <ContextMenuItem onClick={() => actions.files.addToTimeline(graphic.id)}>
            <Icon /> Add to timeline
          </ContextMenuItem>
          <ContextMenuItem
            onClick={() => {
              promptRename(graphic);
            }}
          >
            <PencilIcon /> Rename
          </ContextMenuItem>
          <ContextMenuItem onClick={() => actions.files.move([graphic.id], null)}>
            <FolderUpIcon /> Move to Media
          </ContextMenuItem>
          <ContextMenuSeparator />
          {clipboardMenuItems(graphic.id)}
          <ContextMenuSeparator />
          <ContextMenuItem variant="destructive" onClick={() => requestDelete(graphic)}>
            <Trash2Icon />{" "}
            {selectedIds.has(graphic.id) && selectedIds.size > 1
              ? `Delete ${selectedIds.size} items`
              : "Delete"}
          </ContextMenuItem>
        </ContextMenuContent>
      </ContextMenu>
    );
  };

export const SequenceCard = ({ sequenceAsset, ui }: { sequenceAsset: SequenceAsset; ui: BrowserUi }) => {
  const { selectedIds, draggingAssetId, prepareItemInteraction, selectWithModifiers, ensureContextSelection, beginAssetDrag, endAssetDrag, promptRename, requestDelete, clipboardMenuItems, openSequenceAsset } = ui;

    const selected = selectedIds.has(sequenceAsset.id);
    const dragging =
      draggingAssetId !== null &&
      (draggingAssetId === sequenceAsset.id ||
        (selectedIds.has(draggingAssetId) && selected));
    const card = (
      <button
        type="button"
        data-asset-id={sequenceAsset.id}
        draggable
        onPointerDown={(e) => prepareItemInteraction(sequenceAsset.id, e)}
        onClick={(e) => {
          e.stopPropagation();
          selectWithModifiers(sequenceAsset.id, e);
        }}
        onContextMenu={() => ensureContextSelection(sequenceAsset.id)}
        onDragStart={(e) => beginAssetDrag(e, sequenceAsset.id)}
        onDragEnd={endAssetDrag}
        onDoubleClick={() => openSequenceAsset(sequenceAsset)}
        className={`group overflow-hidden rounded border text-left hover:border-primary ${selectionClass(selected, dragging)}`}
      >
        <div className="flex aspect-video items-center justify-center bg-muted/40">
          <ClapperboardIcon
            className="text-muted-foreground group-hover:text-primary"
            size={26}
          />
        </div>
        <div className="flex items-center gap-1 p-2">
          <span className="min-w-0 flex-1 truncate text-[10px]">
            {sequenceAsset.name}
          </span>
          <span className="text-[9px] uppercase text-muted-foreground">seq</span>
        </div>
      </button>
    );
    return (
      <ContextMenu key={sequenceAsset.id}>
        <ContextMenuTrigger render={card} />
        <ContextMenuContent>
          <ContextMenuItem onClick={() => openSequenceAsset(sequenceAsset)}>
            <ClapperboardIcon /> Open sequence
          </ContextMenuItem>
          <ContextMenuItem onClick={() => actions.files.addToTimeline(sequenceAsset.id)}>
            <ClapperboardIcon /> Add to timeline
          </ContextMenuItem>
          <ContextMenuItem
            onClick={() => {
              promptRename(sequenceAsset);
            }}
          >
            <PencilIcon /> Rename
          </ContextMenuItem>
          <ContextMenuItem
            onClick={() =>
              actions.files.move(
                selectedIds.has(sequenceAsset.id) && selectedIds.size > 1
                  ? [...selectedIds]
                  : [sequenceAsset.id],
                null,
              )
            }
          >
            <FolderUpIcon /> Move to Media
          </ContextMenuItem>
          <ContextMenuSeparator />
          {clipboardMenuItems(sequenceAsset.id)}
          <ContextMenuSeparator />
          <ContextMenuItem
            variant="destructive"
            onClick={() => requestDelete(sequenceAsset)}
          >
            <Trash2Icon />{" "}
            {selectedIds.has(sequenceAsset.id) && selectedIds.size > 1
              ? `Delete ${selectedIds.size} items`
              : "Delete"}
          </ContextMenuItem>
        </ContextMenuContent>
      </ContextMenu>
    );
  };

