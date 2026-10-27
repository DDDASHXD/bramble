"use client";

import React from "react";
import {
  ChevronDownIcon,
  ChevronRightIcon,
  CircleIcon,
  EyeIcon,
  EyeOffIcon,
  FolderIcon,
  HexagonIcon,
  ImageIcon,
  LockIcon,
  LockOpenIcon,
  MinusIcon,
  PenToolIcon,
  SquareIcon,
  TypeIcon,
} from "lucide-react";
import type { VectorNode, VectorScene } from "@workspace/editor-core";
import { childNodes, edit, requireActionHost, vector as vectorActions } from "@workspace/editor-core";
import { ShortcutLabel } from "@workspace/canvas";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuShortcut,
  ContextMenuTrigger,
} from "@workspace/ui/components/context-menu";

const iconFor = (node: VectorNode) => {
  if (node.type === "group") return FolderIcon;
  if (node.type === "text") return TypeIcon;
  if (node.type === "image") return ImageIcon;
  if (node.type === "ellipse") return CircleIcon;
  if (node.type === "polygon") return HexagonIcon;
  if (node.type === "line") return MinusIcon;
  if (node.type === "rectangle") return SquareIcon;
  return PenToolIcon;
};

const LayerRows = ({
  scene,
  parentId,
  depth,
  selection,
  onSelect,
  onMove,
}: {
  scene: VectorScene;
  parentId: string | null;
  depth: number;
  selection: string[];
  onSelect: (id: string, additive: boolean) => void;
  onMove: (id: string, parentId: string | null, beforeId: string | null) => void;
}) => {
  const [renaming, setRenaming] = React.useState<string | null>(null);
  const [collapsed, setCollapsed] = React.useState<Set<string>>(new Set());
  const rows = [...childNodes(scene, parentId)].reverse();
  return (
    <>
      {rows.map((node) => {
        const Icon = iconFor(node);
        const selected = selection.includes(node.id);
        const hasChildren = node.type === "group" && childNodes(scene, node.id).length > 0;
        const open = !collapsed.has(node.id);
        return (
          <React.Fragment key={node.id}>
            <ContextMenu>
            <ContextMenuTrigger
              render={
            <div
              draggable
              onContextMenu={() => {
                if (!selection.includes(node.id)) onSelect(node.id, false);
              }}
              onDragStart={(event) => {
                event.dataTransfer.setData("application/x-skx-vector-node", node.id);
                event.dataTransfer.effectAllowed = "move";
              }}
              onDragOver={(event) => {
                if (event.dataTransfer.types.includes("application/x-skx-vector-node")) {
                  event.preventDefault();
                }
              }}
              onDrop={(event) => {
                const id = event.dataTransfer.getData("application/x-skx-vector-node");
                if (!id || id === node.id) return;
                event.preventDefault();
                event.stopPropagation();
                if (node.type === "group") onMove(id, node.id, null);
                else onMove(id, node.parentId, node.id);
              }}
              className={`flex w-full items-center gap-1 rounded px-1 py-1 text-left text-[11px] hover:bg-muted/60 ${
                selected ? "bg-primary/15 ring-1 ring-primary" : ""
              }`}
              style={{ paddingLeft: 8 + depth * 12 }}
            >
              <button
                type="button"
                className="flex size-4 shrink-0 items-center justify-center text-muted-foreground"
                aria-label={open ? "Collapse" : "Expand"}
                onClick={(event) => {
                  event.stopPropagation();
                  if (!hasChildren) return;
                  setCollapsed((current) => {
                    const next = new Set(current);
                    if (next.has(node.id)) next.delete(node.id);
                    else next.add(node.id);
                    return next;
                  });
                }}
              >
                {hasChildren ? (
                  open ? <ChevronDownIcon size={12} /> : <ChevronRightIcon size={12} />
                ) : null}
              </button>
              <button
                type="button"
                className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                onClick={(event) => onSelect(node.id, event.shiftKey || event.metaKey || event.ctrlKey)}
                onDoubleClick={() => setRenaming(node.id)}
              >
                <Icon size={14} className="shrink-0 text-muted-foreground" />
                {renaming === node.id ? (
                  <input
                    autoFocus
                    defaultValue={node.name}
                    className="min-w-0 flex-1 rounded bg-background px-1"
                    onClick={(event) => event.stopPropagation()}
                    onBlur={(event) => {
                      vectorActions.renameLayer(event.currentTarget.value, node.id);
                      setRenaming(null);
                    }}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") event.currentTarget.blur();
                      if (event.key === "Escape") setRenaming(null);
                    }}
                  />
                ) : (
                  <span className="min-w-0 flex-1 truncate">{node.name}</span>
                )}
              </button>
              <button
                type="button"
                aria-label={node.visible ? "Hide" : "Show"}
                className="text-muted-foreground hover:text-foreground"
                onClick={() => vectorActions.toggleVisible([node.id])}
              >
                {node.visible ? <EyeIcon size={12} /> : <EyeOffIcon size={12} />}
              </button>
              <button
                type="button"
                aria-label={node.locked ? "Unlock" : "Lock"}
                className="text-muted-foreground hover:text-foreground"
                onClick={() => vectorActions.toggleLocked([node.id])}
              >
                {node.locked ? <LockIcon size={12} /> : <LockOpenIcon size={12} />}
              </button>
            </div>
              }
            />
            <ContextMenuContent className="w-52">
              <ContextMenuItem
                onClick={() => {
                  requireActionHost().ui.prompt({
                    title: "Rename",
                    placeholder: "Layer name",
                    value: node.name,
                    select: true,
                    submit: (name) => vectorActions.renameLayer(name, node.id),
                  });
                }}
              >
                Rename
              </ContextMenuItem>
              <ContextMenuItem onClick={() => edit.duplicate()}>
                Duplicate
                <ContextMenuShortcut>
                  <ShortcutLabel action={edit.duplicate} />
                </ContextMenuShortcut>
              </ContextMenuItem>
              <ContextMenuItem onClick={() => edit.deleteSelection()}>
                Delete
                <ContextMenuShortcut>
                  <ShortcutLabel action={edit.deleteSelection} />
                </ContextMenuShortcut>
              </ContextMenuItem>
              <ContextMenuSeparator />
              <ContextMenuItem
                disabled={!vectorActions.groupLayers.enabled()}
                onClick={() => vectorActions.groupLayers()}
              >
                Group
                <ContextMenuShortcut>
                  <ShortcutLabel action={vectorActions.groupLayers} />
                </ContextMenuShortcut>
              </ContextMenuItem>
              <ContextMenuItem
                disabled={!vectorActions.ungroupLayers.enabled()}
                onClick={() => vectorActions.ungroupLayers()}
              >
                Ungroup
                <ContextMenuShortcut>
                  <ShortcutLabel action={vectorActions.ungroupLayers} />
                </ContextMenuShortcut>
              </ContextMenuItem>
            </ContextMenuContent>
            </ContextMenu>
            {hasChildren && open ? (
              <LayerRows
                scene={scene}
                parentId={node.id}
                depth={depth + 1}
                selection={selection}
                onSelect={onSelect}
                onMove={onMove}
              />
            ) : null}
          </React.Fragment>
        );
      })}
    </>
  );
};

export const VectorLayers = (props: Omit<React.ComponentProps<typeof LayerRows>, "parentId" | "depth">) => (
  <div className="min-h-0 flex-1 overflow-auto p-1">
    {props.scene.nodes.length ? (
      <LayerRows {...props} parentId={null} depth={0} />
    ) : (
      <p className="px-2 py-3 text-[11px] text-muted-foreground">No layers yet.</p>
    )}
  </div>
);
