"use client";
import React from "react";
import {
  ChevronDownIcon,
  ChevronRightIcon,
  ClapperboardIcon,
  ClipboardPasteIcon,
  CopyIcon,
  FileAudioIcon,
  FileImageIcon,
  FileVideoIcon,
  FolderIcon,
  FolderPlusIcon,
  FolderUpIcon,
  EyeIcon,
  LayoutGridIcon,
  ListTreeIcon,
  PencilIcon,
  ScissorsIcon,
  ShapesIcon,
  Trash2Icon,
  TypeIcon,
} from "lucide-react";
import { ShortcutLabel } from "../shortcut-label";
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
  ContextMenuShortcut,
  ContextMenuTrigger,
} from "@workspace/ui/components/context-menu";
import { useEditorSelector, useEditorStore } from "@workspace/editor-core/react";
import {
  selectAssetChildren,
  selectAssetPath,
  selectBrowserView,
  selectProjectTree,
  type AssetFolder,
  type AssetId,
  type AssetNode,
  type GraphicAsset,
  type MediaAsset,
  type SequenceAsset,
} from "@workspace/editor-core";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@workspace/ui/components/tooltip";
import AppPane from "../app-pane";
import { useMediaWorkflow } from "../media-workflow";

const ASSET_MIME = "application/x-skx-asset";
const MARQUEE_THRESHOLD = 3;

const graphicIcon = (graphic: GraphicAsset) =>
  graphic.graphicKind === "text"
    ? TypeIcon
    : graphic.graphicKind === "drawing"
      ? PencilIcon
      : ShapesIcon;

type MarqueeState = {
  originX: number;
  originY: number;
  x: number;
  y: number;
  additive: boolean;
  baseline: Set<AssetId>;
};

const mediaIcon = (asset: MediaAsset) =>
  asset.mediaKind === "audio"
    ? FileAudioIcon
    : asset.mediaKind === "video"
      ? FileVideoIcon
      : FileImageIcon;

const rectsIntersect = (
  a: { left: number; top: number; right: number; bottom: number },
  b: { left: number; top: number; right: number; bottom: number },
) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

const flattenVisibleTree = (
  assets: AssetNode[],
  parentId: AssetId | null,
  expanded: Set<AssetId>,
): AssetId[] => {
  const ids: AssetId[] = [];
  for (const node of selectAssetChildren(assets, parentId)) {
    ids.push(node.id);
    if (node.kind === "folder" && expanded.has(node.id)) {
      ids.push(...flattenVisibleTree(assets, node.id, expanded));
    }
  }
  return ids;
};

const selectionClass = (selected: boolean, dragging: boolean) =>
  selected
    ? dragging
      ? "border-primary bg-primary/20 opacity-70 ring-1 ring-primary"
      : "border-primary bg-primary/15 ring-1 ring-primary"
    : dragging
      ? "border-primary opacity-60"
      : "border-border bg-background/50";

export default function Browser() {
  const input = React.useRef<HTMLInputElement>(null);
  const listRef = React.useRef<HTMLDivElement>(null);
  const store = useEditorStore();
  const [draggingFiles, setDraggingFiles] = React.useState(false);
  const [dropTargetId, setDropTargetId] = React.useState<AssetId | "root" | null>(null);
  const [draggingAssetId, setDraggingAssetId] = React.useState<AssetId | null>(null);
  const [currentFolderId, setCurrentFolderId] = React.useState<AssetId | null>(null);
  const [expandedFolderIds, setExpandedFolderIds] = React.useState<Set<AssetId>>(
    () => new Set(),
  );
  const [selectedIds, setSelectedIds] = React.useState<Set<AssetId>>(() => new Set());
  const [selectionAnchorId, setSelectionAnchorId] = React.useState<AssetId | null>(
    null,
  );
  const [marquee, setMarquee] = React.useState<MarqueeState | null>(null);
  const marqueeRef = React.useRef<MarqueeState | null>(null);
  const [renameTarget, setRenameTarget] = React.useState<AssetNode | null>(null);
  const [renameName, setRenameName] = React.useState("");
  const [deleteIds, setDeleteIds] = React.useState<AssetId[] | null>(null);
  const [newFolderOpen, setNewFolderOpen] = React.useState(false);
  const [newFolderName, setNewFolderName] = React.useState("Untitled Folder");
  const [newFolderParentId, setNewFolderParentId] = React.useState<AssetId | null>(
    null,
  );
  const selectNewFolderNameOnFocus = React.useRef(false);
  const selectRenameNameOnFocus = React.useRef(false);

  const nodes = useEditorSelector(selectProjectTree);
  const browserView = useEditorSelector(selectBrowserView);
  const {
    importFiles,
    previewAsset,
    openVectorEditor,
    renameAsset,
    removeAssets,
    createFolder,
    createSequence,
    moveAssets,
    addAssetToTimeline,
    registerBrowserSelection,
    copyBrowserAssets,
    cutBrowserAssets,
    pasteBrowserAssets,
    duplicateBrowserAssets,
    browserClipboard,
    assets,
    pendingRenameAssetId,
    clearPendingRenameAsset,
  } = useMediaWorkflow();

  React.useEffect(() => {
    if (!pendingRenameAssetId) return;
    const asset = nodes.find((node) => node.id === pendingRenameAssetId);
    if (!asset) return;
    setRenameTarget(asset);
    setRenameName(asset.name);
    selectRenameNameOnFocus.current = true;
    setSelectedIds(new Set([asset.id]));
    setSelectionAnchorId(asset.id);
    clearPendingRenameAsset();
  }, [clearPendingRenameAsset, nodes, pendingRenameAssetId]);

  const openGraphic = React.useCallback(
    (node: GraphicAsset) => {
      if (node.graphicKind === "drawing") openVectorEditor(node.id);
      else addAssetToTimeline(node.id);
    },
    [addAssetToTimeline, openVectorEditor],
  );

  const openSequenceAsset = React.useCallback(
    (node: SequenceAsset) => {
      store.openSequence(node.sequenceId);
    },
    [store],
  );

  const folderExists =
    currentFolderId === null ||
    nodes.some((node) => node.id === currentFolderId && node.kind === "folder");

  React.useEffect(() => {
    if (!folderExists) setCurrentFolderId(null);
  }, [folderExists]);

  const activeFolderId = folderExists ? currentFolderId : null;
  const breadcrumbPath = selectAssetPath(nodes, activeFolderId).filter(
    (node): node is AssetFolder => node.kind === "folder",
  );
  const visibleNodes = selectAssetChildren(nodes, activeFolderId);
  const rootChildren = selectAssetChildren(nodes, null);
  const selectableOrder =
    browserView === "grid"
      ? visibleNodes.map((node) => node.id)
      : flattenVisibleTree(nodes, null, expandedFolderIds);
  const canPasteBrowser = Boolean(browserClipboard?.assetIds.length);

  React.useEffect(() => {
    registerBrowserSelection({
      getSelection: () => [...selectedIds],
      getPasteParent: () => activeFolderId,
      setSelection: (ids) => {
        setSelectedIds(new Set(ids));
        setSelectionAnchorId(ids[0] ?? null);
      },
      selectAll: () => {
        const ids =
          browserView === "grid"
            ? visibleNodes.map((node) => node.id)
            : flattenVisibleTree(nodes, null, expandedFolderIds);
        setSelectedIds(new Set(ids));
        setSelectionAnchorId(ids[0] ?? null);
      },
    });
    return () => registerBrowserSelection(null);
  }, [
    activeFolderId,
    browserView,
    expandedFolderIds,
    nodes,
    registerBrowserSelection,
    selectedIds,
    visibleNodes,
  ]);

  React.useEffect(() => {
    setSelectedIds(new Set());
    setSelectionAnchorId(null);
  }, [activeFolderId, browserView]);

  React.useEffect(() => {
    const living = new Set(nodes.map((node) => node.id));
    setSelectedIds((current) => {
      let changed = false;
      const next = new Set<AssetId>();
      for (const id of current) {
        if (living.has(id)) next.add(id);
        else changed = true;
      }
      return changed ? next : current;
    });
    setSelectionAnchorId((current) =>
      current && living.has(current) ? current : null,
    );
  }, [nodes]);

  const setBrowserView = (view: "grid" | "tree") => {
    store.updatePreferences({ browserView: view });
  };

  const openNewFolderDialog = (parentId: AssetId | null) => {
    setNewFolderParentId(parentId);
    setNewFolderName("Untitled Folder");
    selectNewFolderNameOnFocus.current = true;
    setNewFolderOpen(true);
  };

  const submitNewFolder = () => {
    const id = createFolder(newFolderName, newFolderParentId);
    setNewFolderOpen(false);
    if (!id) return;
    setExpandedFolderIds((current) => {
      const next = new Set(current);
      if (newFolderParentId) next.add(newFolderParentId);
      next.add(id);
      return next;
    });
    setSelectedIds(new Set([id]));
    setSelectionAnchorId(id);
    if (browserView === "grid") setCurrentFolderId(newFolderParentId);
  };

  const selectWithModifiers = (
    assetId: AssetId,
    event: { shiftKey: boolean; metaKey: boolean; ctrlKey: boolean },
  ) => {
    const additive = event.metaKey || event.ctrlKey;
    if (additive) {
      setSelectedIds((current) => {
        const next = new Set(current);
        if (next.has(assetId)) next.delete(assetId);
        else next.add(assetId);
        return next;
      });
      setSelectionAnchorId(assetId);
      return;
    }
    if (event.shiftKey && selectionAnchorId) {
      const from = selectableOrder.indexOf(selectionAnchorId);
      const to = selectableOrder.indexOf(assetId);
      if (from >= 0 && to >= 0) {
        const [lo, hi] = from < to ? [from, to] : [to, from];
        setSelectedIds(new Set(selectableOrder.slice(lo, hi + 1)));
        return;
      }
    }
    setSelectedIds(new Set([assetId]));
    setSelectionAnchorId(assetId);
  };

  const prepareItemInteraction = (
    assetId: AssetId,
    event: { shiftKey: boolean; metaKey: boolean; ctrlKey: boolean },
  ) => {
    // Leave Shift/Cmd/Ctrl selection to click so modifiers are not applied twice.
    if (event.shiftKey || event.metaKey || event.ctrlKey) return;
    if (!selectedIds.has(assetId)) {
      setSelectedIds(new Set([assetId]));
      setSelectionAnchorId(assetId);
    }
  };

  const idsBeingDragged = (primaryId: AssetId) => {
    if (selectedIds.has(primaryId) && selectedIds.size > 1) {
      return [...selectedIds];
    }
    return [primaryId];
  };

  const canDropOnto = (targetId: AssetId | "root") => {
    const dragging = draggingAssetId ? idsBeingDragged(draggingAssetId) : [];
    if (!dragging.length) return true;
    if (targetId === "root") return true;
    if (dragging.includes(targetId)) return false;
    const path = selectAssetPath(nodes, targetId);
    return !path.some((node) => dragging.includes(node.id));
  };

  const handleAssetDrop = (event: React.DragEvent, targetParentId: AssetId | null) => {
    const assetId = event.dataTransfer.getData(ASSET_MIME) as AssetId;
    if (!assetId) return false;
    event.preventDefault();
    event.stopPropagation();
    if (targetParentId !== null && !canDropOnto(targetParentId)) return true;
    moveAssets(idsBeingDragged(assetId), targetParentId);
    return true;
  };

  const handleFilesDrop = (event: React.DragEvent, parentId: AssetId | null) => {
    if (!event.dataTransfer.files.length) return false;
    event.preventDefault();
    event.stopPropagation();
    void importFiles(event.dataTransfer.files, parentId);
    return true;
  };

  const beginAssetDrag = (event: React.DragEvent, assetId: AssetId) => {
    if (!selectedIds.has(assetId)) {
      setSelectedIds(new Set([assetId]));
      setSelectionAnchorId(assetId);
    }
    event.dataTransfer.setData(ASSET_MIME, assetId);
    event.dataTransfer.effectAllowed = "copyMove";
    setDraggingAssetId(assetId);
  };

  const endAssetDrag = () => {
    setDraggingAssetId(null);
    setDropTargetId(null);
  };

  const toggleExpanded = (folderId: AssetId) => {
    setExpandedFolderIds((current) => {
      const next = new Set(current);
      if (next.has(folderId)) next.delete(folderId);
      else next.add(folderId);
      return next;
    });
  };

  const requestDelete = (node: AssetNode) => {
    if (selectedIds.has(node.id) && selectedIds.size > 1) {
      setDeleteIds([...selectedIds]);
      return;
    }
    setDeleteIds([node.id]);
  };

  const ensureContextSelection = (assetId: AssetId) => {
    if (!selectedIds.has(assetId)) {
      setSelectedIds(new Set([assetId]));
      setSelectionAnchorId(assetId);
    }
  };

  const selectionForAction = (assetId?: AssetId) => {
    if (assetId && selectedIds.has(assetId) && selectedIds.size > 1) {
      return [...selectedIds];
    }
    if (assetId) return [assetId];
    return [...selectedIds];
  };

  const clipboardMenuItems = (assetId?: AssetId) => {
    const hasSelection = assetId ? true : selectedIds.size > 0;
    return (
      <>
        <ContextMenuItem
          disabled={!hasSelection}
          onClick={() => cutBrowserAssets(selectionForAction(assetId))}
        >
          <ScissorsIcon /> Cut
          <ContextMenuShortcut>
            <ShortcutLabel id="edit.cut" />
          </ContextMenuShortcut>
        </ContextMenuItem>
        <ContextMenuItem
          disabled={!hasSelection}
          onClick={() => copyBrowserAssets(selectionForAction(assetId))}
        >
          <CopyIcon /> Copy
          <ContextMenuShortcut>
            <ShortcutLabel id="edit.copy" />
          </ContextMenuShortcut>
        </ContextMenuItem>
        <ContextMenuItem
          disabled={!canPasteBrowser}
          onClick={() => void pasteBrowserAssets(activeFolderId)}
        >
          <ClipboardPasteIcon /> Paste
          <ContextMenuShortcut>
            <ShortcutLabel id="edit.paste" />
          </ContextMenuShortcut>
        </ContextMenuItem>
        <ContextMenuItem
          disabled={!hasSelection}
          onClick={() => void duplicateBrowserAssets(selectionForAction(assetId))}
        >
          <CopyIcon /> Duplicate
          <ContextMenuShortcut>
            <ShortcutLabel id="edit.duplicate" />
          </ContextMenuShortcut>
        </ContextMenuItem>
      </>
    );
  };

  const hitTestMarquee = React.useCallback((state: MarqueeState) => {
    const list = listRef.current;
    if (!list) return new Set<AssetId>();
    const listRect = list.getBoundingClientRect();
    const left = Math.min(state.originX, state.x);
    const right = Math.max(state.originX, state.x);
    const top = Math.min(state.originY, state.y);
    const bottom = Math.max(state.originY, state.y);
    const marqueeBox = {
      left: listRect.left + left - list.scrollLeft,
      right: listRect.left + right - list.scrollLeft,
      top: listRect.top + top - list.scrollTop,
      bottom: listRect.top + bottom - list.scrollTop,
    };
    const hits = new Set<AssetId>();
    list.querySelectorAll<HTMLElement>("[data-asset-id]").forEach((el) => {
      const id = el.dataset.assetId as AssetId | undefined;
      if (!id) return;
      const box = el.getBoundingClientRect();
      if (
        rectsIntersect(marqueeBox, {
          left: box.left,
          right: box.right,
          top: box.top,
          bottom: box.bottom,
        })
      ) {
        hits.add(id);
      }
    });
    if (!state.additive) return hits;
    const next = new Set(state.baseline);
    for (const id of hits) next.add(id);
    return next;
  }, []);

  React.useEffect(() => {
    if (!marquee) return;
    const onMove = (event: PointerEvent) => {
      const list = listRef.current;
      const current = marqueeRef.current;
      if (!list || !current) return;
      const listRect = list.getBoundingClientRect();
      const next: MarqueeState = {
        ...current,
        x: event.clientX - listRect.left + list.scrollLeft,
        y: event.clientY - listRect.top + list.scrollTop,
      };
      marqueeRef.current = next;
      setMarquee(next);
      setSelectedIds(hitTestMarquee(next));
    };
    const onUp = () => {
      const current = marqueeRef.current;
      marqueeRef.current = null;
      setMarquee(null);
      if (!current) return;
      const dx = Math.abs(current.x - current.originX);
      const dy = Math.abs(current.y - current.originY);
      if (dx < MARQUEE_THRESHOLD && dy < MARQUEE_THRESHOLD) {
        if (!current.additive) {
          setSelectedIds(new Set());
          setSelectionAnchorId(null);
        }
        return;
      }
      const hits = hitTestMarquee(current);
      setSelectedIds(hits);
      const last = [...hits].at(-1) ?? null;
      if (last) setSelectionAnchorId(last);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
  }, [hitTestMarquee, marquee !== null]);

  const beginMarquee = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    if ((event.target as HTMLElement).closest("[data-asset-id]")) return;
    if ((event.target as HTMLElement).closest("button, a, input")) return;
    const list = listRef.current;
    if (!list) return;
    event.preventDefault();
    const listRect = list.getBoundingClientRect();
    const x = event.clientX - listRect.left + list.scrollLeft;
    const y = event.clientY - listRect.top + list.scrollTop;
    const additive = event.shiftKey || event.metaKey || event.ctrlKey;
    const next: MarqueeState = {
      originX: x,
      originY: y,
      x,
      y,
      additive,
      baseline: additive ? new Set(selectedIds) : new Set(),
    };
    marqueeRef.current = next;
    setMarquee(next);
    if (!additive) {
      setSelectedIds(new Set());
      setSelectionAnchorId(null);
    }
  };

  const marqueeStyle = (() => {
    if (!marquee) return null;
    const left = Math.min(marquee.originX, marquee.x);
    const top = Math.min(marquee.originY, marquee.y);
    const width = Math.abs(marquee.x - marquee.originX);
    const height = Math.abs(marquee.y - marquee.originY);
    if (width < MARQUEE_THRESHOLD && height < MARQUEE_THRESHOLD) return null;
    return { left, top, width, height };
  })();

  const deleteTargets =
    deleteIds
      ?.map((id) => nodes.find((node) => node.id === id))
      .filter((node): node is AssetNode => Boolean(node)) ?? [];

  const renderMediaCard = (asset: MediaAsset) => {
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
        onDoubleClick={() => previewAsset(asset.id)}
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
          <ContextMenuItem
            onClick={() =>
              moveAssets(
                selectedIds.has(asset.id) && selectedIds.size > 1
                  ? [...selectedIds]
                  : [asset.id],
                null,
              )
            }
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

  const renderFolderCard = (folder: AssetFolder) => {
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
          <ContextMenuItem onClick={() => createSequence(folder.id)}>
            <ClapperboardIcon /> New Sequence
          </ContextMenuItem>
          <ContextMenuItem
            onClick={() => {
              setRenameTarget(folder);
              setRenameName(folder.name);
            }}
          >
            <PencilIcon /> Rename
          </ContextMenuItem>
          <ContextMenuItem
            onClick={() =>
              moveAssets(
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

  const renderTreeRows = (parentId: AssetId | null, depth: number): React.ReactNode => {
    const children = selectAssetChildren(nodes, parentId);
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
                <ContextMenuItem onClick={() => createSequence(node.id)}>
                  <ClapperboardIcon /> New Sequence
                </ContextMenuItem>
                <ContextMenuItem
                  onClick={() => {
                    setRenameTarget(node);
                    setRenameName(node.name);
                  }}
                >
                  <PencilIcon /> Rename
                </ContextMenuItem>
                <ContextMenuItem
                  onClick={() =>
                    moveAssets(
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
            {expanded ? renderTreeRows(node.id, depth + 1) : null}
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
            else previewAsset(node.id);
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
                {node.graphicKind === "drawing" ? (
                  <ContextMenuItem onClick={() => openVectorEditor(node.id)}>
                    <PencilIcon /> Edit drawing
                  </ContextMenuItem>
                ) : null}
                <ContextMenuItem onClick={() => addAssetToTimeline(node.id)}>
                  <Icon /> Add to timeline
                </ContextMenuItem>
              </>
            ) : isSequence ? (
              <>
                <ContextMenuItem onClick={() => openSequenceAsset(node)}>
                  <ClapperboardIcon /> Open sequence
                </ContextMenuItem>
                <ContextMenuItem onClick={() => addAssetToTimeline(node.id)}>
                  <ClapperboardIcon /> Add to timeline
                </ContextMenuItem>
              </>
            ) : (
              <ContextMenuItem onClick={() => previewAsset(node.id)}>
                <EyeIcon /> Preview
              </ContextMenuItem>
            )}
            <ContextMenuItem
              onClick={() => {
                setRenameTarget(node);
                setRenameName(node.name);
              }}
            >
              <PencilIcon /> Rename
            </ContextMenuItem>
            <ContextMenuItem
              onClick={() =>
                moveAssets(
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

  const emptyMessage =
    browserView === "tree" ? nodes.length === 0 : visibleNodes.length === 0;

  const renderGraphicCard = (graphic: GraphicAsset) => {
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
          {graphic.graphicKind === "drawing" ? (
            <ContextMenuItem onClick={() => openVectorEditor(graphic.id)}>
              <PencilIcon /> Edit drawing
            </ContextMenuItem>
          ) : null}
          <ContextMenuItem onClick={() => addAssetToTimeline(graphic.id)}>
            <Icon /> Add to timeline
          </ContextMenuItem>
          <ContextMenuItem
            onClick={() => {
              setRenameTarget(graphic);
              setRenameName(graphic.name);
            }}
          >
            <PencilIcon /> Rename
          </ContextMenuItem>
          <ContextMenuItem onClick={() => moveAssets([graphic.id], null)}>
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

  const renderSequenceCard = (sequenceAsset: SequenceAsset) => {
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
          <ContextMenuItem onClick={() => addAssetToTimeline(sequenceAsset.id)}>
            <ClapperboardIcon /> Add to timeline
          </ContextMenuItem>
          <ContextMenuItem
            onClick={() => {
              setRenameTarget(sequenceAsset);
              setRenameName(sequenceAsset.name);
            }}
          >
            <PencilIcon /> Rename
          </ContextMenuItem>
          <ContextMenuItem
            onClick={() =>
              moveAssets(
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

  const renderNodeCard = (node: AssetNode) => {
    if (node.kind === "folder") return renderFolderCard(node);
    if (node.kind === "graphic") return renderGraphicCard(node);
    if (node.kind === "sequence") return renderSequenceCard(node);
    return renderMediaCard(node);
  };

  const paneBody = (
    <div
      className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden bg-card p-3"
      onDragEnter={(e) => {
        if (e.dataTransfer.types.includes("Files") && !draggingAssetId) {
          setDraggingFiles(true);
        }
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) {
          setDraggingFiles(false);
          setDropTargetId(null);
        }
      }}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes(ASSET_MIME)) {
          e.preventDefault();
          e.dataTransfer.dropEffect = "move";
          if (browserView === "grid" && canDropOnto(activeFolderId ?? "root")) {
            setDropTargetId(activeFolderId ?? "root");
          }
          return;
        }
        if (e.dataTransfer.types.includes("Files")) {
          e.preventDefault();
          e.dataTransfer.dropEffect = "copy";
        }
      }}
      onDrop={(e) => {
        setDraggingFiles(false);
        setDropTargetId(null);
        if (handleAssetDrop(e, activeFolderId)) return;
        handleFilesDrop(e, activeFolderId);
      }}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-foreground">Media</p>
          <p className="text-[10px] text-muted-foreground">
            {selectedIds.size > 0
              ? `${selectedIds.size} selected`
              : "Local project files and folders"}
          </p>
        </div>
        <TooltipProvider>
          <div className="flex shrink-0 gap-1">
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    size="icon-sm"
                    variant={browserView === "grid" ? "secondary" : "ghost"}
                    aria-label="Grid view"
                    onClick={() => setBrowserView("grid")}
                  >
                    <LayoutGridIcon />
                  </Button>
                }
              />
              <TooltipContent side="bottom">Grid view</TooltipContent>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    size="icon-sm"
                    variant={browserView === "tree" ? "secondary" : "ghost"}
                    aria-label="Tree view"
                    onClick={() => setBrowserView("tree")}
                  >
                    <ListTreeIcon />
                  </Button>
                }
              />
              <TooltipContent side="bottom">Tree view</TooltipContent>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    size="icon-sm"
                    variant="secondary"
                    aria-label="New folder"
                    onClick={() => openNewFolderDialog(activeFolderId)}
                  >
                    <FolderPlusIcon />
                  </Button>
                }
              />
              <TooltipContent side="bottom">New folder</TooltipContent>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    size="icon-sm"
                    variant="secondary"
                    aria-label="Import media"
                    onClick={() => input.current?.click()}
                  >
                    <FolderUpIcon />
                  </Button>
                }
              />
              <TooltipContent side="bottom">Import media</TooltipContent>
            </Tooltip>
          </div>
        </TooltipProvider>
      </div>
      <input
        ref={input}
        hidden
        multiple
        type="file"
        accept="video/*,audio/*,image/*,.svg"
        onChange={(e) => {
          if (e.target.files) void importFiles(e.target.files, activeFolderId);
          e.target.value = "";
        }}
      />
      {browserView === "grid" ? (
        <nav
          aria-label="Folder path"
          className={`flex min-h-7 flex-wrap items-center gap-0.5 rounded border px-1.5 py-1 text-[10px] ${
            dropTargetId === "root" || dropTargetId === activeFolderId
              ? "border-primary bg-primary/10"
              : "border-border bg-background/40"
          }`}
        >
          <button
            type="button"
            className={`rounded px-1.5 py-0.5 hover:bg-muted ${
              activeFolderId === null
                ? "font-semibold text-foreground"
                : "text-muted-foreground"
            }`}
            onClick={() => setCurrentFolderId(null)}
            onDragEnter={(e) => {
              if (e.dataTransfer.types.includes(ASSET_MIME) && canDropOnto("root")) {
                e.preventDefault();
                setDropTargetId("root");
              }
            }}
            onDragOver={(e) => {
              if (e.dataTransfer.types.includes(ASSET_MIME) && canDropOnto("root")) {
                e.preventDefault();
                e.dataTransfer.dropEffect = "move";
                setDropTargetId("root");
              }
            }}
            onDrop={(e) => {
              setDropTargetId(null);
              handleAssetDrop(e, null);
            }}
          >
            Media
          </button>
          {breadcrumbPath.map((folder) => (
            <React.Fragment key={folder.id}>
              <ChevronRightIcon size={10} className="text-muted-foreground" />
              <button
                type="button"
                className={`max-w-28 truncate rounded px-1.5 py-0.5 hover:bg-muted ${
                  folder.id === activeFolderId
                    ? "font-semibold text-foreground"
                    : "text-muted-foreground"
                }`}
                onClick={() => setCurrentFolderId(folder.id)}
                onDragEnter={(e) => {
                  if (
                    e.dataTransfer.types.includes(ASSET_MIME) &&
                    canDropOnto(folder.id)
                  ) {
                    e.preventDefault();
                    setDropTargetId(folder.id);
                  }
                }}
                onDragOver={(e) => {
                  if (
                    e.dataTransfer.types.includes(ASSET_MIME) &&
                    canDropOnto(folder.id)
                  ) {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = "move";
                    setDropTargetId(folder.id);
                  }
                }}
                onDrop={(e) => {
                  setDropTargetId(null);
                  handleAssetDrop(e, folder.id);
                }}
              >
                {folder.name}
              </button>
            </React.Fragment>
          ))}
        </nav>
      ) : null}
      <div
        ref={listRef}
        className={`relative min-h-0 flex-1 overflow-y-auto ${marquee ? "select-none" : ""}`}
        onPointerDown={beginMarquee}
      >
        {marqueeStyle ? (
          <div
            className="pointer-events-none absolute z-20 border border-primary bg-primary/15"
            style={{
              left: marqueeStyle.left,
              top: marqueeStyle.top,
              width: marqueeStyle.width,
              height: marqueeStyle.height,
            }}
          />
        ) : null}
        {emptyMessage ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 text-center text-muted-foreground">
            <FileVideoIcon size={25} />
            <p className="text-xs">
              {nodes.length === 0 ? "No media yet" : "This folder is empty"}
            </p>
            <p className="max-w-44 text-[10px]">
              Import media, or add text and shapes from the timeline tools — they appear
              here as reusable components.
            </p>
          </div>
        ) : browserView === "tree" ? (
          <div className="flex min-h-full flex-col gap-0.5 pr-1">
            <button
              type="button"
              className={`mb-1 flex w-full items-center gap-1.5 rounded px-1.5 py-1 text-left text-[11px] font-medium hover:bg-muted/60 ${
                dropTargetId === "root" ? "bg-primary/15 ring-1 ring-primary" : ""
              }`}
              onDragEnter={(e) => {
                if (e.dataTransfer.types.includes(ASSET_MIME) && canDropOnto("root")) {
                  e.preventDefault();
                  setDropTargetId("root");
                }
              }}
              onDragOver={(e) => {
                if (e.dataTransfer.types.includes(ASSET_MIME) && canDropOnto("root")) {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = "move";
                  setDropTargetId("root");
                }
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                  setDropTargetId((current) => (current === "root" ? null : current));
                }
              }}
              onDrop={(e) => {
                setDropTargetId(null);
                handleAssetDrop(e, null);
              }}
              onClick={() =>
                setExpandedFolderIds(
                  new Set(
                    nodes
                      .filter((node) => node.kind === "folder")
                      .map((node) => node.id),
                  ),
                )
              }
            >
              <FolderIcon size={14} className="text-muted-foreground" />
              Media
              <span className="ml-auto text-[9px] font-normal text-muted-foreground">
                {rootChildren.length}
              </span>
            </button>
            {renderTreeRows(null, 0)}
          </div>
        ) : (
          <div className="grid min-h-full grid-cols-2 content-start gap-2">
            {visibleNodes.map((node) => renderNodeCard(node))}
          </div>
        )}
      </div>
    </div>
  );

  return (
    <AppPane
      data-editor-pane="browser"
      className={`relative h-full w-full gap-0 overflow-hidden rounded-tl-none border bg-card p-0 ${
        draggingFiles ? "border-primary" : "border-transparent"
      }`}
    >
      {draggingFiles && (
        <div className="pointer-events-none absolute inset-0 z-50 flex items-center justify-center bg-primary/10 text-sm font-semibold text-foreground">
          <span className="rounded border border-primary bg-background/90 px-5 py-3">
            Drop files to import
            {activeFolderId ? ` into ${breadcrumbPath.at(-1)?.name ?? "folder"}` : ""}
          </span>
        </div>
      )}
      <ContextMenu>
        <ContextMenuTrigger
          className="flex min-h-0 flex-1 flex-col"
          render={paneBody}
        />
        <ContextMenuContent>
          <ContextMenuItem onClick={() => openNewFolderDialog(activeFolderId)}>
            <FolderPlusIcon /> New folder
          </ContextMenuItem>
          <ContextMenuItem
            onClick={() => {
              createSequence(activeFolderId);
            }}
          >
            <ClapperboardIcon /> New Sequence
          </ContextMenuItem>
          <ContextMenuItem onClick={() => input.current?.click()}>
            <FolderUpIcon /> Import media
          </ContextMenuItem>
          <ContextMenuSeparator />
          {clipboardMenuItems()}
          {selectedIds.size > 0 ? (
            <>
              <ContextMenuSeparator />
              <ContextMenuItem
                variant="destructive"
                onClick={() => setDeleteIds([...selectedIds])}
              >
                <Trash2Icon /> Delete {selectedIds.size} selected
              </ContextMenuItem>
            </>
          ) : null}
          {activeFolderId ? (
            <>
              <ContextMenuSeparator />
              <ContextMenuItem
                onClick={() => {
                  const parent =
                    nodes.find((node) => node.id === activeFolderId)?.parentId ?? null;
                  setCurrentFolderId(parent);
                }}
              >
                <FolderUpIcon /> Go up
              </ContextMenuItem>
            </>
          ) : null}
        </ContextMenuContent>
      </ContextMenu>
      <Dialog
        open={newFolderOpen}
        onOpenChange={(open) => {
          if (!open) setNewFolderOpen(false);
        }}
      >
        <DialogContent>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              submitNewFolder();
            }}
          >
            <DialogHeader>
              <DialogTitle>New folder</DialogTitle>
              <DialogDescription>
                Create a folder in the media browser.
              </DialogDescription>
            </DialogHeader>
            <Input
              className="my-4"
              autoFocus
              aria-label="Folder name"
              value={newFolderName}
              onChange={(event) => setNewFolderName(event.target.value)}
              onFocus={(event) => {
                if (!selectNewFolderNameOnFocus.current) return;
                selectNewFolderNameOnFocus.current = false;
                event.currentTarget.select();
              }}
            />
            <DialogFooter>
              <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
              <Button type="submit" disabled={!newFolderName.trim()}>
                Create
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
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
              <DialogTitle>
                Rename{" "}
                {renameTarget?.kind === "folder"
                  ? "folder"
                  : renameTarget?.kind === "sequence"
                    ? "sequence"
                    : "media"}
              </DialogTitle>
              <DialogDescription>
                Choose a new name for this{" "}
                {renameTarget?.kind === "folder"
                  ? "folder"
                  : renameTarget?.kind === "sequence"
                    ? "sequence"
                    : "media clip"}
                .
              </DialogDescription>
            </DialogHeader>
            <Input
              className="my-4"
              autoFocus
              aria-label={
                renameTarget?.kind === "folder"
                  ? "Folder name"
                  : renameTarget?.kind === "sequence"
                    ? "Sequence name"
                    : "Media name"
              }
              value={renameName}
              onChange={(event) => setRenameName(event.target.value)}
              onFocus={(event) => {
                if (!selectRenameNameOnFocus.current) return;
                selectRenameNameOnFocus.current = false;
                event.currentTarget.select();
              }}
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
        open={deleteIds !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteIds(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {deleteTargets.length > 1
                ? `Delete ${deleteTargets.length} items?`
                : `Delete “${deleteTargets[0]?.name ?? "item"}”?`}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {deleteTargets.some((target) => target.kind === "folder")
                ? "Folders and everything inside them will be deleted. Timeline items that use nested media, graphics, or sequences will also be deleted. This can be undone."
                : deleteTargets.some((target) => target.kind === "sequence")
                  ? "The sequence and every composition clip that references it will also be deleted. This can be undone."
                  : deleteTargets.some((target) => target.kind === "graphic")
                    ? "Every timeline instance of this graphic component will also be deleted. This can be undone."
                    : "Clips using this media will also be deleted. This can be undone."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                if (!deleteIds?.length) return;
                if (
                  activeFolderId &&
                  deleteIds.some(
                    (id) =>
                      id === activeFolderId ||
                      selectAssetPath(nodes, activeFolderId).some(
                        (node) => node.id === id,
                      ),
                  )
                ) {
                  const first = deleteIds[0];
                  const parent =
                    nodes.find((node) => node.id === first)?.parentId ?? null;
                  setCurrentFolderId(parent);
                }
                removeAssets(deleteIds);
                setSelectedIds(new Set());
                setSelectionAnchorId(null);
                setDeleteIds(null);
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
