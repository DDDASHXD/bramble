"use client";

import React from "react";
import {
  ChevronDownIcon,
  ChevronRightIcon,
  ClapperboardIcon,
  EyeIcon,
  FolderIcon,
  FolderPlusIcon,
  FolderUpIcon,
  PencilIcon,
  Trash2Icon,
} from "lucide-react";
import { actions } from "@/lib/actions";
import {
  folderContainsVectorLibrary,
  isVectorLibraryAsset,
  selectAssetChildren,
  type AssetId,
} from "@workspace/editor-core";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@workspace/ui/components/context-menu";
import { graphicIcon, mediaIcon, type BrowserUi } from "./cards";
import { ASSET_MIME } from "./dnd";

export const BrowserTreeRows = ({
  parentId,
  depth,
  ui,
}: {
  parentId: AssetId | null;
  depth: number;
  ui: BrowserUi;
}) => {
  const { assets, selectedIds, draggingAssetId, dropTargetId, nodes, expandedFolderIds, prepareItemInteraction, selectWithModifiers, ensureContextSelection, beginAssetDrag, endAssetDrag, canDropOnto, setDropTargetId, handleAssetDrop, handleFilesDrop, promptRename, requestDelete, clipboardMenuItems, openGraphic, openSequenceAsset, setCurrentFolderId, setBrowserView, openNewFolderDialog, toggleExpanded } = ui;

    const children = selectAssetChildren(nodes, parentId).filter((node) => {
      if (ui.library !== "vector") return true;
      if (node.kind === "folder") return folderContainsVectorLibrary(nodes, node.id);
      return isVectorLibraryAsset(node);
    });
    return children.map((node) => {
      if (node.kind === "folder") {
        const expanded = expandedFolderIds.has(node.id);
        const isDropTarget = dropTargetId === node.id;
        const selected = selectedIds.has(node.id);
        const dragging =
          draggingAssetId !== null &&
          (draggingAssetId === node.id ||
            (selectedIds.has(draggingAssetId) && selected));
        const row = (
          <div
            data-asset-id={node.id}
            draggable
            onPointerDown={(e) => prepareItemInteraction(node.id, e)}
            onClick={(e) => {
              e.stopPropagation();
              selectWithModifiers(node.id, e);
            }}
            onContextMenu={() => ensureContextSelection(node.id)}
            onDragStart={(e) => beginAssetDrag(e, node.id)}
            onDragEnd={endAssetDrag}
            onDragEnter={(e) => {
              if (
                e.dataTransfer.types.includes(ASSET_MIME) ||
                e.dataTransfer.types.includes("Files")
              ) {
                e.preventDefault();
                if (canDropOnto(node.id)) setDropTargetId(node.id);
              }
            }}
            onDragOver={(e) => {
              if (
                e.dataTransfer.types.includes(ASSET_MIME) ||
                e.dataTransfer.types.includes("Files")
              ) {
                e.preventDefault();
                e.dataTransfer.dropEffect = e.dataTransfer.types.includes(ASSET_MIME)
                  ? "move"
                  : "copy";
                if (canDropOnto(node.id)) setDropTargetId(node.id);
              }
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                setDropTargetId((current) => (current === node.id ? null : current));
              }
            }}
            onDrop={(e) => {
              setDropTargetId(null);
              if (handleAssetDrop(e, node.id)) return;
              handleFilesDrop(e, node.id);
            }}
            className={`flex w-full items-center gap-1 rounded px-1 py-1 text-left text-[11px] hover:bg-muted/60 ${
              isDropTarget
                ? "bg-primary/15 ring-1 ring-primary"
                : selected
                  ? "bg-primary/15 ring-1 ring-primary"
                  : ""
            } ${dragging ? "opacity-50" : ""}`}
            style={{ paddingLeft: 4 + depth * 12 }}
          >
            <button
              type="button"
              className="flex size-4 shrink-0 items-center justify-center text-muted-foreground"
              onClick={(e) => {
                e.stopPropagation();
                toggleExpanded(node.id);
              }}
              aria-label={expanded ? "Collapse folder" : "Expand folder"}
            >
              {expanded ? (
                <ChevronDownIcon size={12} />
              ) : (
                <ChevronRightIcon size={12} />
              )}
            </button>
            <button
              type="button"
              className="flex min-w-0 flex-1 items-center gap-1.5"
              onClick={(e) => {
                e.stopPropagation();
                selectWithModifiers(node.id, e);
              }}
              onDoubleClick={() => {
                setCurrentFolderId(node.id);
                setBrowserView("grid");
              }}
            >
              <FolderIcon size={14} className="shrink-0 text-muted-foreground" />
              <span className="truncate">{node.name}</span>
            </button>
          </div>
        );
        return (
          <React.Fragment key={node.id}>
            <ContextMenu>
              <ContextMenuTrigger render={row} />
              <ContextMenuContent>
                <ContextMenuItem
                  onClick={() => {
                    setCurrentFolderId(node.id);
                    setBrowserView("grid");
                  }}
                >
                  <FolderIcon /> Open in grid
                </ContextMenuItem>
                <ContextMenuItem onClick={() => openNewFolderDialog(node.id)}>
                  <FolderPlusIcon /> New folder inside
                </ContextMenuItem>
                <ContextMenuItem onClick={() => actions.sequence.new(undefined, node.id)}>
                  <ClapperboardIcon /> New Sequence
                </ContextMenuItem>
                <ContextMenuItem
                  onClick={() => {
                    promptRename(node);
                  }}
                >
                  <PencilIcon /> Rename
                </ContextMenuItem>
                <ContextMenuItem
                  onClick={() =>
                    actions.files.move(
                      selectedIds.has(node.id) && selectedIds.size > 1
                        ? [...selectedIds]
                        : [node.id],
                      null,
                    )
                  }
                >
                  <FolderUpIcon /> Move to Media
                </ContextMenuItem>
                <ContextMenuSeparator />
                {clipboardMenuItems(node.id)}
                <ContextMenuSeparator />
                <ContextMenuItem
                  variant="destructive"
                  onClick={() => requestDelete(node)}
                >
                  <Trash2Icon />{" "}
                  {selectedIds.has(node.id) && selectedIds.size > 1
                    ? `Delete ${selectedIds.size} items`
                    : "Delete"}
                </ContextMenuItem>
              </ContextMenuContent>
            </ContextMenu>
            {expanded ? <BrowserTreeRows parentId={node.id} depth={depth + 1} ui={ui} /> : null}
          </React.Fragment>
        );
      }

      const isGraphic = node.kind === "graphic";
      const isSequence = node.kind === "sequence";
      const Icon = isGraphic
        ? graphicIcon(node)
        : isSequence
          ? ClapperboardIcon
          : mediaIcon(node);
      const runtime = isGraphic || isSequence ? undefined : assets.get(node.id);
      const selected = selectedIds.has(node.id);
      const dragging =
        draggingAssetId !== null &&
        (draggingAssetId === node.id || (selectedIds.has(draggingAssetId) && selected));
      const row = (
        <button
          type="button"
          data-asset-id={node.id}
          draggable
          onPointerDown={(e) => prepareItemInteraction(node.id, e)}
          onClick={(e) => {
            e.stopPropagation();
            selectWithModifiers(node.id, e);
          }}
          onContextMenu={() => ensureContextSelection(node.id)}
          onDragStart={(e) => beginAssetDrag(e, node.id)}
          onDragEnd={endAssetDrag}
          onDoubleClick={() => {
            if (isGraphic) openGraphic(node);
            else if (isSequence) openSequenceAsset(node);
            else if (node.kind === "media" && node.mediaKind === "svg") {
              actions.files.editDrawing(node.id);
            } else if (ui.openMedia && node.kind === "media") ui.openMedia(node);
            else actions.files.preview(node.id);
          }}
          className={`flex w-full items-center gap-1.5 rounded px-1 py-1 text-left text-[11px] hover:bg-muted/60 ${
            selected ? "bg-primary/15 ring-1 ring-primary" : ""
          } ${dragging ? "opacity-50" : ""}`}
          style={{ paddingLeft: 20 + depth * 12 }}
        >
          <Icon size={14} className="shrink-0 text-muted-foreground" />
          <span className="min-w-0 flex-1 truncate">{node.name}</span>
          {runtime?.thumbnail ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={runtime.thumbnail}
              alt=""
              className="size-5 rounded object-cover"
              draggable={false}
            />
          ) : null}
        </button>
      );
      return (
        <ContextMenu key={node.id}>
          <ContextMenuTrigger render={row} />
          <ContextMenuContent>
            {isGraphic ? (
              <>
                {node.graphicKind === "drawing" || node.graphicKind === "vector" ? (
                  <ContextMenuItem onClick={() => actions.files.editDrawing(node.id)}>
                    <PencilIcon /> Edit vectors
                  </ContextMenuItem>
                ) : null}
                <ContextMenuItem onClick={() => actions.files.addToTimeline(node.id)}>
                  <Icon /> Add to timeline
                </ContextMenuItem>
              </>
            ) : isSequence ? (
              <>
                <ContextMenuItem onClick={() => openSequenceAsset(node)}>
                  <ClapperboardIcon /> Open sequence
                </ContextMenuItem>
                <ContextMenuItem onClick={() => actions.files.addToTimeline(node.id)}>
                  <ClapperboardIcon /> Add to timeline
                </ContextMenuItem>
              </>
            ) : (
              <>
                {node.kind === "media" && node.mediaKind === "svg" ? (
                  <ContextMenuItem onClick={() => actions.files.editDrawing(node.id)}>
                    <PencilIcon /> Edit vectors
                  </ContextMenuItem>
                ) : null}
                <ContextMenuItem onClick={() => actions.files.preview(node.id)}>
                  <EyeIcon /> Preview
                </ContextMenuItem>
              </>
            )}
            <ContextMenuItem
              onClick={() => {
                promptRename(node);
              }}
            >
              <PencilIcon /> Rename
            </ContextMenuItem>
            <ContextMenuItem
              onClick={() =>
                actions.files.move(
                  selectedIds.has(node.id) && selectedIds.size > 1
                    ? [...selectedIds]
                    : [node.id],
                  null,
                )
              }
            >
              <FolderUpIcon /> Move to Media
            </ContextMenuItem>
            <ContextMenuSeparator />
            {clipboardMenuItems(node.id)}
            <ContextMenuSeparator />
            <ContextMenuItem variant="destructive" onClick={() => requestDelete(node)}>
              <Trash2Icon />{" "}
              {selectedIds.has(node.id) && selectedIds.size > 1
                ? `Delete ${selectedIds.size} items`
                : "Delete"}
            </ContextMenuItem>
          </ContextMenuContent>
        </ContextMenu>
      );
    });
  };
