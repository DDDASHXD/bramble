"use client";
import React from "react";
import {
  ChevronRightIcon,
  ClapperboardIcon,
  ClipboardPasteIcon,
  CopyIcon,
  FileVideoIcon,
  FolderIcon,
  FolderPlusIcon,
  FolderUpIcon,
  LayoutGridIcon,
  ListTreeIcon,
  ScissorsIcon,
  Trash2Icon,
} from "lucide-react";
import { actions } from "@/lib/actions";
import {
  FolderCard,
  GraphicCard,
  MediaCard,
  SequenceCard,
  type BrowserUi,
} from "./cards";
import {
  ASSET_MIME,
  canDropOnto as canDropAssetOnto,
  handleAssetDrop as dropAsset,
  handleFilesDrop as dropFiles,
  idsBeingDragged as draggingIdsFor,
  writeAssetDrag,
} from "./dnd";
import {
  flattenVisibleTree,
  hitTestMarquee as hitTestAssetMarquee,
  MARQUEE_THRESHOLD,
  marqueeBoxStyle,
  type MarqueeState,
} from "./marquee";
import { BrowserTreeRows } from "./tree";
import { requireActionHost } from "@workspace/editor-core";
import { newFolderPreview, previewForAsset } from "@workspace/editor-core";
import { ShortcutLabel } from "../../shortcut-label";
import { Button } from "@workspace/ui/components/button";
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
  type SequenceAsset,
} from "@workspace/editor-core";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@workspace/ui/components/tooltip";
import AppPane from "../../app-pane";
import { useMediaWorkflow } from "../../media-workflow";
import { folderContainsVectorLibrary, isVectorLibraryAsset } from "@workspace/editor-core";

const Browser = ({ library = "project" }: { library?: "project" | "vector" }) => {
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
  const nodes = useEditorSelector(selectProjectTree);
  const browserView = useEditorSelector(selectBrowserView);
  const {
    importFiles,
    previewAsset,
    openVectorEditor,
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
    setSelectedIds(new Set([asset.id]));
    setSelectionAnchorId(asset.id);
    clearPendingRenameAsset();
    const kind = asset.kind === "folder" ? "folder" : asset.kind === "sequence" ? "sequence" : "media";
    requireActionHost().ui.prompt({
      title: `Rename ${kind}`,
      placeholder:
        kind === "folder" ? "Folder name" : kind === "sequence" ? "Sequence name" : "Media name",
      value: asset.name,
      select: true,
      preview: previewForAsset(asset),
      submit: (name) => {
        actions.files.rename(name, asset.id);
      },
    });
  }, [clearPendingRenameAsset, nodes, pendingRenameAssetId]);

  const openGraphic = React.useCallback(
    (node: GraphicAsset) => {
      if (node.graphicKind === "drawing" || node.graphicKind === "vector") {
        actions.files.editDrawing(node.id);
      } else actions.files.addToTimeline(node.id);
    },
    [],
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
  const inLibrary = (node: AssetNode) => {
    if (library !== "vector") return true;
    if (node.kind === "folder") return folderContainsVectorLibrary(nodes, node.id);
    return isVectorLibraryAsset(node);
  };
  const visibleNodes = selectAssetChildren(nodes, activeFolderId).filter(inLibrary);
  const rootChildren = selectAssetChildren(nodes, null).filter(inLibrary);
  const selectableOrder =
    browserView === "grid"
      ? visibleNodes.map((node) => node.id)
      : flattenVisibleTree(nodes, null, expandedFolderIds).filter((id) => {
          const node = nodes.find((candidate) => candidate.id === id);
          return node ? inLibrary(node) : false;
        });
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
            : flattenVisibleTree(nodes, null, expandedFolderIds).filter((id) => {
                const node = nodes.find((candidate) => candidate.id === id);
                return node ? inLibrary(node) : false;
              });
        setSelectedIds(new Set(ids));
        setSelectionAnchorId(ids[0] ?? null);
      },
      prepareDelete: (ids) => {
        if (
          activeFolderId &&
          ids.some(
            (id) =>
              id === activeFolderId ||
              selectAssetPath(nodes, activeFolderId).some((node) => node.id === id),
          )
        ) {
          const first = ids[0];
          const parent = nodes.find((node) => node.id === first)?.parentId ?? null;
          setCurrentFolderId(parent);
        }
        setSelectedIds(new Set());
        setSelectionAnchorId(null);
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
    library,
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
    if (view === "grid") actions.view.browserGrid();
    else actions.view.browserTree();
  };

  const promptRename = (asset: AssetNode) => {
    const kind =
      asset.kind === "folder" ? "folder" : asset.kind === "sequence" ? "sequence" : "media";
    requireActionHost().ui.prompt({
      title: `Rename ${kind}`,
      placeholder:
        kind === "folder"
          ? "Folder name"
          : kind === "sequence"
            ? "Sequence name"
            : "Media name",
      value: asset.name,
      select: true,
      preview: previewForAsset(asset),
      submit: (name) => {
        actions.files.rename(name, asset.id);
      },
    });
  };

  const openNewFolderDialog = (parentId: AssetId | null) => {
    requireActionHost().ui.prompt({
      title: "New folder",
      placeholder: "Folder name",
      value: "Untitled Folder",
      select: true,
      icon: "folder-plus",
      preview: newFolderPreview(),
      submit: (name) => {
        const id = actions.files.createFolder(name, parentId);
        if (!id) return;
        setExpandedFolderIds((current) => {
          const next = new Set(current);
          if (parentId) next.add(parentId);
          next.add(id);
          return next;
        });
        setSelectedIds(new Set([id]));
        setSelectionAnchorId(id);
        if (browserView === "grid") setCurrentFolderId(parentId);
      },
    });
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

  const idsBeingDragged = (primaryId: AssetId) =>
    draggingIdsFor(primaryId, selectedIds);

  const canDropOnto = (targetId: AssetId | "root") =>
    canDropAssetOnto(
      targetId,
      draggingAssetId ? idsBeingDragged(draggingAssetId) : [],
      nodes,
    );

  const handleAssetDrop = (event: React.DragEvent, targetParentId: AssetId | null) =>
    dropAsset(event, targetParentId, {
      canDropOnto,
      draggingIds: (assetId) => idsBeingDragged(assetId),
      move: (ids, parentId) => {
        actions.files.move(ids, parentId);
      },
    });

  const handleFilesDrop = (event: React.DragEvent, parentId: AssetId | null) =>
    dropFiles(event, parentId, (files, folderId) => {
      void actions.files.import(files, folderId);
    });

  const beginAssetDrag = (event: React.DragEvent, assetId: AssetId) => {
    if (!selectedIds.has(assetId)) {
      setSelectedIds(new Set([assetId]));
      setSelectionAnchorId(assetId);
    }
    writeAssetDrag(event.dataTransfer, assetId);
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
      actions.files.delete([...selectedIds]);
      return;
    }
    actions.files.delete([node.id]);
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
          onClick={() => {
            actions.edit.cut(selectionForAction(assetId));
          }}
        >
          <ScissorsIcon /> Cut
          <ContextMenuShortcut>
            <ShortcutLabel action={actions.edit.cut} />
          </ContextMenuShortcut>
        </ContextMenuItem>
        <ContextMenuItem
          disabled={!hasSelection}
          onClick={() => {
            actions.edit.copy(selectionForAction(assetId));
          }}
        >
          <CopyIcon /> Copy
          <ContextMenuShortcut>
            <ShortcutLabel action={actions.edit.copy} />
          </ContextMenuShortcut>
        </ContextMenuItem>
        <ContextMenuItem
          disabled={!canPasteBrowser}
          onClick={() => {
            void actions.edit.paste({ parentId: activeFolderId });
          }}
        >
          <ClipboardPasteIcon /> Paste
          <ContextMenuShortcut>
            <ShortcutLabel action={actions.edit.paste} />
          </ContextMenuShortcut>
        </ContextMenuItem>
        <ContextMenuItem
          disabled={!hasSelection}
          onClick={() => {
            void actions.files.duplicate(selectionForAction(assetId));
          }}
        >
          <CopyIcon /> Duplicate
          <ContextMenuShortcut>
            <ShortcutLabel action={actions.edit.duplicate} />
          </ContextMenuShortcut>
        </ContextMenuItem>
      </>
    );
  };

  const hitTestMarquee = React.useCallback((state: MarqueeState) => {
    const list = listRef.current;
    if (!list) return new Set<AssetId>();
    return hitTestAssetMarquee(list, state);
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

  const marqueeStyle = marqueeBoxStyle(marquee);

  
  
  
  const emptyMessage =
    browserView === "tree" ? nodes.length === 0 : visibleNodes.length === 0;

  
  
  
    const ui: BrowserUi = {
    assets,
    selectedIds,
    draggingAssetId,
    dropTargetId,
    nodes,
    expandedFolderIds,
    prepareItemInteraction,
    selectWithModifiers,
    ensureContextSelection,
    beginAssetDrag,
    endAssetDrag,
    canDropOnto,
    setDropTargetId,
    handleAssetDrop,
    handleFilesDrop,
    promptRename,
    requestDelete,
    clipboardMenuItems,
    openGraphic,
    openSequenceAsset,
    setCurrentFolderId,
    setExpandedFolderIds,
    setBrowserView,
    openNewFolderDialog,
    toggleExpanded,
    library: library === "vector" ? "vector" : undefined,
  };

  const renderNodeCard = (node: AssetNode) => {
    if (node.kind === "folder") return <FolderCard key={node.id} folder={node} ui={ui} />;
    if (node.kind === "graphic") return <GraphicCard key={node.id} graphic={node} ui={ui} />;
    if (node.kind === "sequence")
      return <SequenceCard key={node.id} sequenceAsset={node} ui={ui} />;
    return <MediaCard key={node.id} asset={node} ui={ui} />;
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
          if (e.target.files) void actions.files.import(e.target.files, activeFolderId);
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
            <BrowserTreeRows parentId={null} depth={0} ui={ui} />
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
          {library === "project" ? (
            <ContextMenuItem
              onClick={() => {
                actions.sequence.new(undefined, activeFolderId);
              }}
            >
              <ClapperboardIcon /> New Sequence
            </ContextMenuItem>
          ) : null}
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
                onClick={() => actions.files.delete([...selectedIds])}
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
    </AppPane>
  );
};

export default Browser;
