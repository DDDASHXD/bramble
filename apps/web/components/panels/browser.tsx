"use client";
import React from "react";
import {
  ChevronDownIcon,
  ChevronRightIcon,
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
  Trash2Icon,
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
  useEditorSelector,
  useEditorStore,
} from "@workspace/editor-core/react";
import {
  selectAssetChildren,
  selectAssetPath,
  selectBrowserView,
  selectProjectTree,
  type AssetFolder,
  type AssetId,
  type AssetNode,
  type MediaAsset,
} from "@workspace/editor-core";
import AppPane from "../app-pane";
import { useMediaWorkflow } from "../media-workflow";

const ASSET_MIME = "application/x-skx-asset";

const mediaIcon = (asset: MediaAsset) =>
  asset.mediaKind === "audio"
    ? FileAudioIcon
    : asset.mediaKind === "video"
      ? FileVideoIcon
      : FileImageIcon;

export default function Browser() {
  const input = React.useRef<HTMLInputElement>(null);
  const store = useEditorStore();
  const [draggingFiles, setDraggingFiles] = React.useState(false);
  const [dropTargetId, setDropTargetId] = React.useState<AssetId | "root" | null>(
    null,
  );
  const [draggingAssetId, setDraggingAssetId] = React.useState<AssetId | null>(
    null,
  );
  const [currentFolderId, setCurrentFolderId] = React.useState<AssetId | null>(
    null,
  );
  const [expandedFolderIds, setExpandedFolderIds] = React.useState<Set<AssetId>>(
    () => new Set(),
  );
  const [renameTarget, setRenameTarget] = React.useState<AssetNode | null>(null);
  const [renameName, setRenameName] = React.useState("");
  const [deleteTarget, setDeleteTarget] = React.useState<AssetNode | null>(null);
  const [newFolderOpen, setNewFolderOpen] = React.useState(false);
  const [newFolderName, setNewFolderName] = React.useState("Untitled Folder");
  const [newFolderParentId, setNewFolderParentId] = React.useState<AssetId | null>(
    null,
  );

  const nodes = useEditorSelector(selectProjectTree);
  const browserView = useEditorSelector(selectBrowserView);
  const {
    importFiles,
    previewAsset,
    renameAsset,
    removeAsset,
    createFolder,
    moveAsset,
    assets,
  } = useMediaWorkflow();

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

  const setBrowserView = (view: "grid" | "tree") => {
    store.updatePreferences({ browserView: view });
  };

  const openNewFolderDialog = (parentId: AssetId | null) => {
    setNewFolderParentId(parentId);
    setNewFolderName("Untitled Folder");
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
    if (browserView === "grid") setCurrentFolderId(newFolderParentId);
  };

  const canDropOnto = (targetId: AssetId | "root") => {
    if (!draggingAssetId) return true;
    if (targetId === "root") return true;
    if (draggingAssetId === targetId) return false;
    const path = selectAssetPath(nodes, targetId);
    return !path.some((node) => node.id === draggingAssetId);
  };

  const handleAssetDrop = (
    event: React.DragEvent,
    targetParentId: AssetId | null,
  ) => {
    const assetId = event.dataTransfer.getData(ASSET_MIME) as AssetId;
    if (!assetId) return false;
    event.preventDefault();
    event.stopPropagation();
    if (targetParentId !== null && !canDropOnto(targetParentId)) return true;
    moveAsset(assetId, targetParentId);
    return true;
  };

  const handleFilesDrop = (
    event: React.DragEvent,
    parentId: AssetId | null,
  ) => {
    if (!event.dataTransfer.files.length) return false;
    event.preventDefault();
    event.stopPropagation();
    void importFiles(event.dataTransfer.files, parentId);
    return true;
  };

  const beginAssetDrag = (event: React.DragEvent, assetId: AssetId) => {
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

  const renderMediaCard = (asset: MediaAsset) => {
    const runtime = assets.get(asset.id);
    const preview =
      runtime?.thumbnail ??
      (asset.mediaKind === "svg" ? runtime?.url : undefined);
    const Icon = mediaIcon(asset);
    const card = (
      <button
        type="button"
        draggable
        onDragStart={(e) => beginAssetDrag(e, asset.id)}
        onDragEnd={endAssetDrag}
        onDoubleClick={() => previewAsset(asset.id)}
        className={`group overflow-hidden rounded border bg-background/50 text-left hover:border-primary ${
          draggingAssetId === asset.id
            ? "border-primary opacity-60"
            : "border-border"
        }`}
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
          <ContextMenuItem onClick={() => moveAsset(asset.id, null)}>
            <FolderUpIcon /> Move to Media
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
  };

  const renderFolderCard = (folder: AssetFolder) => {
    const childCount = selectAssetChildren(nodes, folder.id).length;
    const isDropTarget = dropTargetId === folder.id;
    const card = (
      <button
        type="button"
        draggable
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
            setDropTargetId((current) =>
              current === folder.id ? null : current,
            );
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
            ? "border-primary bg-primary/10"
            : draggingAssetId === folder.id
              ? "border-primary opacity-60"
              : "border-border bg-background/50"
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
          <ContextMenuItem
            onClick={() => {
              setRenameTarget(folder);
              setRenameName(folder.name);
            }}
          >
            <PencilIcon /> Rename
          </ContextMenuItem>
          <ContextMenuItem onClick={() => moveAsset(folder.id, null)}>
            <FolderUpIcon /> Move to Media
          </ContextMenuItem>
          <ContextMenuSeparator />
          <ContextMenuItem
            variant="destructive"
            onClick={() => setDeleteTarget(folder)}
          >
            <Trash2Icon /> Delete
          </ContextMenuItem>
        </ContextMenuContent>
      </ContextMenu>
    );
  };

  const renderTreeRows = (
    parentId: AssetId | null,
    depth: number,
  ): React.ReactNode => {
    const children = selectAssetChildren(nodes, parentId);
    return children.map((node) => {
      if (node.kind === "folder") {
        const expanded = expandedFolderIds.has(node.id);
        const isDropTarget = dropTargetId === node.id;
        const row = (
          <div
            draggable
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
                e.dataTransfer.dropEffect = e.dataTransfer.types.includes(
                  ASSET_MIME,
                )
                  ? "move"
                  : "copy";
                if (canDropOnto(node.id)) setDropTargetId(node.id);
              }
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                setDropTargetId((current) =>
                  current === node.id ? null : current,
                );
              }
            }}
            onDrop={(e) => {
              setDropTargetId(null);
              if (handleAssetDrop(e, node.id)) return;
              handleFilesDrop(e, node.id);
            }}
            className={`flex w-full items-center gap-1 rounded px-1 py-1 text-left text-[11px] hover:bg-muted/60 ${
              isDropTarget ? "bg-primary/15 ring-1 ring-primary" : ""
            } ${draggingAssetId === node.id ? "opacity-50" : ""}`}
            style={{ paddingLeft: 4 + depth * 12 }}
          >
            <button
              type="button"
              className="flex size-4 shrink-0 items-center justify-center text-muted-foreground"
              onClick={() => toggleExpanded(node.id)}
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
              onClick={() => toggleExpanded(node.id)}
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
                <ContextMenuItem
                  onClick={() => {
                    setRenameTarget(node);
                    setRenameName(node.name);
                  }}
                >
                  <PencilIcon /> Rename
                </ContextMenuItem>
                <ContextMenuItem onClick={() => moveAsset(node.id, null)}>
                  <FolderUpIcon /> Move to Media
                </ContextMenuItem>
                <ContextMenuSeparator />
                <ContextMenuItem
                  variant="destructive"
                  onClick={() => setDeleteTarget(node)}
                >
                  <Trash2Icon /> Delete
                </ContextMenuItem>
              </ContextMenuContent>
            </ContextMenu>
            {expanded ? renderTreeRows(node.id, depth + 1) : null}
          </React.Fragment>
        );
      }

      const Icon = mediaIcon(node);
      const runtime = assets.get(node.id);
      const row = (
        <button
          type="button"
          draggable
          onDragStart={(e) => beginAssetDrag(e, node.id)}
          onDragEnd={endAssetDrag}
          onDoubleClick={() => previewAsset(node.id)}
          className={`flex w-full items-center gap-1.5 rounded px-1 py-1 text-left text-[11px] hover:bg-muted/60 ${
            draggingAssetId === node.id ? "opacity-50" : ""
          }`}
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
            <ContextMenuItem onClick={() => previewAsset(node.id)}>
              <EyeIcon /> Preview
            </ContextMenuItem>
            <ContextMenuItem
              onClick={() => {
                setRenameTarget(node);
                setRenameName(node.name);
              }}
            >
              <PencilIcon /> Rename
            </ContextMenuItem>
            <ContextMenuItem onClick={() => moveAsset(node.id, null)}>
              <FolderUpIcon /> Move to Media
            </ContextMenuItem>
            <ContextMenuSeparator />
            <ContextMenuItem
              variant="destructive"
              onClick={() => setDeleteTarget(node)}
            >
              <Trash2Icon /> Delete
            </ContextMenuItem>
          </ContextMenuContent>
        </ContextMenu>
      );
    });
  };

  const emptyMessage =
    browserView === "tree"
      ? nodes.length === 0
      : visibleNodes.length === 0;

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
            Local project files and folders
          </p>
        </div>
        <div className="flex shrink-0 gap-1">
          <Button
            size="icon-sm"
            variant={browserView === "grid" ? "secondary" : "ghost"}
            title="Grid view"
            onClick={() => setBrowserView("grid")}
          >
            <LayoutGridIcon />
          </Button>
          <Button
            size="icon-sm"
            variant={browserView === "tree" ? "secondary" : "ghost"}
            title="Tree view"
            onClick={() => setBrowserView("tree")}
          >
            <ListTreeIcon />
          </Button>
          <Button
            size="icon-sm"
            variant="secondary"
            title="New folder"
            onClick={() => openNewFolderDialog(activeFolderId)}
          >
            <FolderPlusIcon />
          </Button>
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
              activeFolderId === null ? "font-semibold text-foreground" : "text-muted-foreground"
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
      <div className="min-h-0 flex-1 overflow-y-auto">
        {emptyMessage ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 text-center text-muted-foreground">
            <FileVideoIcon size={25} />
            <p className="text-xs">
              {nodes.length === 0 ? "No media yet" : "This folder is empty"}
            </p>
            <p className="max-w-44 text-[10px]">
              Import video, audio, GIF, SVG, or images. Right-click to create
              folders.
            </p>
          </div>
        ) : browserView === "tree" ? (
          <div className="flex flex-col gap-0.5 pr-1">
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
                  setDropTargetId((current) =>
                    current === "root" ? null : current,
                  );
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
          <div className="grid grid-cols-2 gap-2">
            {visibleNodes.map((node) =>
              node.kind === "folder"
                ? renderFolderCard(node)
                : renderMediaCard(node),
            )}
          </div>
        )}
      </div>
    </div>
  );

  return (
    <AppPane
      data-editor-pane="browser"
      className={`relative h-full w-full gap-0 overflow-hidden border bg-background p-0 ${
        draggingFiles ? "border-primary" : "border-transparent"
      }`}
    >
      {draggingFiles && (
        <div className="pointer-events-none absolute inset-0 z-50 flex items-center justify-center bg-primary/10 text-sm font-semibold text-foreground">
          <span className="rounded border border-primary bg-background/90 px-5 py-3">
            Drop files to import
            {activeFolderId
              ? ` into ${breadcrumbPath.at(-1)?.name ?? "folder"}`
              : ""}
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
          <ContextMenuItem onClick={() => input.current?.click()}>
            <FolderUpIcon /> Import media
          </ContextMenuItem>
          {activeFolderId ? (
            <>
              <ContextMenuSeparator />
              <ContextMenuItem
                onClick={() => {
                  const parent =
                    nodes.find((node) => node.id === activeFolderId)?.parentId ??
                    null;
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
                Rename {renameTarget?.kind === "folder" ? "folder" : "media"}
              </DialogTitle>
              <DialogDescription>
                Choose a new name for this{" "}
                {renameTarget?.kind === "folder" ? "folder" : "media clip"}.
              </DialogDescription>
            </DialogHeader>
            <Input
              className="my-4"
              autoFocus
              aria-label={
                renameTarget?.kind === "folder" ? "Folder name" : "Media name"
              }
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
              {deleteTarget?.kind === "folder"
                ? "This folder and everything inside it will be deleted. Clips using nested media will also be deleted. This can be undone."
                : "Clips using this media will also be deleted. This can be undone."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                if (!deleteTarget) return;
                if (
                  activeFolderId &&
                  (deleteTarget.id === activeFolderId ||
                    selectAssetPath(nodes, activeFolderId).some(
                      (node) => node.id === deleteTarget.id,
                    ))
                ) {
                  const parent =
                    nodes.find((node) => node.id === deleteTarget.id)
                      ?.parentId ?? null;
                  setCurrentFolderId(parent);
                }
                removeAsset(deleteTarget.id);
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
