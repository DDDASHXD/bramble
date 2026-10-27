"use client";

import React from "react";
import {
  booleanNodes,
  deleteNodes,
  duplicateNodes,
  findNode,
  groupNodes,
  insertNodes,
  moveNode,
  selectionRoots,
  ungroupNodes,
  withNode,
  type AssetNode,
  type VectorLayerApi,
  type VectorNode,
  type VectorScene,
  type VectorToolName,
  type Action,
} from "@workspace/editor-core";
import { FolderIcon, LayersIcon } from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@workspace/ui/components/tabs";
import { AppPane } from "@workspace/canvas";
import { VectorCanvas } from "./canvas";
import { VectorLayers } from "./layers";
import { nodesForAssetDrop } from "./place-asset";
import { VectorProperties } from "./properties";
import { VectorTools } from "./tools";

export type VectorRuntimeAsset = {
  file: File;
  url: string;
  width: number;
  height: number;
};

export type VectorWorkspaceProps = {
  assetId: string | null;
  scene: VectorScene | null;
  assets: AssetNode[];
  initialTool: VectorToolName;
  media: React.ReactNode;
  runtimeFor: (assetId: string) => VectorRuntimeAsset | undefined;
  patchScene: (scene: VectorScene, label: string, mergeKey?: string) => void;
  onImport: () => void;
  onCreate: () => void;
  rulers: Action;
  registerLayers: (handlers: Omit<VectorLayerApi, "deletePoint" | "cancelDraft"> | null) => void;
  onSelectionChange: () => void;
  registerPointDelete: (fn: (() => boolean) | null) => void;
  registerDraftCancel: (fn: (() => boolean) | null) => void;
};

export const VectorWorkspace = ({
  assetId,
  scene,
  assets,
  initialTool,
  media,
  runtimeFor,
  patchScene,
  onImport,
  onCreate,
  rulers,
  registerLayers,
  onSelectionChange,
  registerPointDelete,
  registerDraftCancel,
}: VectorWorkspaceProps) => {
  const [tool, setTool] = React.useState<VectorToolName>(initialTool);
  const [rail, setRail] = React.useState<"layers" | "media">("layers");
  const [selection, setSelection] = React.useState<string[]>([]);
  const sceneRef = React.useRef(scene);
  const selectionRef = React.useRef(selection);
  const patchRef = React.useRef<(next: VectorScene, label: string, mergeKey?: string) => void>(() => {});
  const selectRef = React.useRef<(ids: string[]) => void>(() => {});
  const setToolRef = React.useRef(setTool);
  const select = React.useCallback((ids: string[]) => {
    selectionRef.current = ids;
    setSelection(ids);
    onSelectionChange();
  }, [onSelectionChange]);
  const onScene = React.useCallback((next: VectorScene, label: string, mergeKey?: string) => {
    if (!assetId) return;
    patchScene(next, label, mergeKey);
  }, [assetId, patchScene]);
  React.useEffect(() => {
    sceneRef.current = scene;
    selectionRef.current = selection;
    setToolRef.current = setTool;
    selectRef.current = select;
    patchRef.current = onScene;
  }, [onScene, scene, select, selection, setTool]);

  React.useEffect(() => {
    const selectedNodes = () => {
      const current = sceneRef.current;
      if (!current) return [];
      return selectionRef.current
        .map((id) => findNode(current, id))
        .filter((node): node is VectorNode => Boolean(node));
    };
    const sameParentRoots = () => {
      const current = sceneRef.current;
      if (!current) return [];
      const roots = selectionRoots(current, selectionRef.current)
        .map((id) => findNode(current, id))
        .filter((node): node is VectorNode => Boolean(node));
      const parentId = roots[0]?.parentId ?? null;
      return roots.filter((node) => node.parentId === parentId);
    };
    registerLayers({
      selection: () => selectionRef.current,
      layerName: () => selectedNodes()[0]?.name ?? "",
      deleteSelection: () => {
        const current = sceneRef.current;
        const ids = selectedNodes()
          .filter((node) => !node.locked)
          .map((node) => node.id);
        if (!current || !ids.length) return false;
        patchRef.current(deleteNodes(current, ids), "Delete");
        selectRef.current([]);
        return true;
      },
      duplicate: () => {
        const current = sceneRef.current;
        if (!current || !selectionRef.current.length) return false;
        const next = duplicateNodes(current, selectionRef.current);
        patchRef.current(next.scene, "Duplicate");
        selectRef.current(next.ids);
        return true;
      },
      selectAll: () => {
        const current = sceneRef.current;
        if (!current?.nodes.length) return false;
        selectRef.current(current.nodes.map((node) => node.id));
        return true;
      },
      clearSelection: () => {
        if (!selectionRef.current.length) return false;
        selectRef.current([]);
        return true;
      },
      rename: (name, id) => {
        const current = sceneRef.current;
        const target = id ?? (selectionRef.current.length === 1 ? selectionRef.current[0] : null);
        const trimmed = name.trim();
        if (!current || !target || !trimmed) return;
        patchRef.current(withNode(current, target, { name: trimmed }), "Rename layer");
      },
      group: () => {
        const current = sceneRef.current;
        if (!current) return;
        const grouped = groupNodes(current, selectionRef.current);
        if (!grouped) return;
        patchRef.current(grouped.scene, "Group");
        selectRef.current([grouped.id]);
      },
      ungroup: () => {
        const current = sceneRef.current;
        if (!current) return;
        const ids = selectionRef.current;
        const children = current.nodes
          .filter((node) => node.parentId && ids.includes(node.parentId))
          .map((node) => node.id);
        patchRef.current(ungroupNodes(current, ids), "Ungroup");
        if (children.length) selectRef.current(children);
      },
      combine: (op) => {
        const current = sceneRef.current;
        const paths = selectedNodes().filter((node) => node.type === "path" && node.closed);
        const first = paths[0];
        const second = paths[1];
        if (!current || !first || !second) return;
        const result = booleanNodes(current, first.id, second.id, op);
        if ("error" in result) {
          window.alert(result.error);
          return;
        }
        const label = op === "union" ? "Union" : op === "subtract" ? "Subtract" : "Intersect";
        patchRef.current(result.scene, label);
        selectRef.current([result.id]);
      },
      setTool: (tool) => setToolRef.current(tool),
      toggleVisible: (ids) => {
        const current = sceneRef.current;
        const targets = new Set(ids ?? selectionRef.current);
        if (!current || !targets.size) return;
        const nodes = current.nodes.filter((node) => targets.has(node.id));
        const hide = nodes.some((node) => node.visible);
        patchRef.current(
          {
            ...current,
            nodes: current.nodes.map((node) =>
              targets.has(node.id) ? { ...node, visible: hide ? false : !node.visible } : node,
            ),
          },
          hide ? "Hide layer" : "Show layer",
        );
      },
      toggleLocked: (ids) => {
        const current = sceneRef.current;
        const targets = new Set(ids ?? selectionRef.current);
        if (!current || !targets.size) return;
        const nodes = current.nodes.filter((node) => targets.has(node.id));
        const lock = nodes.some((node) => !node.locked);
        patchRef.current(
          {
            ...current,
            nodes: current.nodes.map((node) =>
              targets.has(node.id) ? { ...node, locked: lock } : node,
            ),
          },
          lock ? "Lock layer" : "Unlock layer",
        );
      },
      canGroup: () => sameParentRoots().length >= 2,
      canUngroup: () => selectedNodes().some((node) => node.type === "group"),
      canCombine: () =>
        selectedNodes().filter((node) => node.type === "path" && node.closed).length === 2,
    });
    return () => registerLayers(null);
  }, [registerLayers]);

  const imageCache = React.useRef(new Map<string, HTMLImageElement>());
  const images = React.useCallback(
    (assetId: string) => {
      const runtimeAsset = runtimeFor(assetId);
      if (!runtimeAsset) return null;
      let image = imageCache.current.get(runtimeAsset.url);
      if (!image) {
        image = new Image();
        image.src = runtimeAsset.url;
        imageCache.current.set(runtimeAsset.url, image);
      }
      return image;
    },
    [runtimeFor],
  );

  return (
    <div className="flex min-h-0 flex-1 gap-0.5">
      <Tabs
        value={rail}
        onValueChange={(value) => setRail(value === "media" ? "media" : "layers")}
        className="h-full w-72 shrink-0"
      >
        <TabsList className="shrink-0">
          <TabsTrigger value="layers">
            <LayersIcon />
            Layers
          </TabsTrigger>
          <TabsTrigger value="media">
            <FolderIcon />
            Media
          </TabsTrigger>
        </TabsList>
        <TabsContent value="layers" className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-sm rounded-tl-none bg-card">
          {scene ? (
            <VectorLayers
              scene={scene}
              selection={selection}
              onSelect={(id, additive) => {
                const current = selectionRef.current;
                select(
                  additive
                    ? current.includes(id)
                      ? current.filter((item) => item !== id)
                      : [...current, id]
                    : [id],
                );
              }}
              onMove={(id, parentId, beforeId) => {
                onScene(moveNode(scene, id, parentId, beforeId), "Reorder layer");
              }}
            />
          ) : (
            <p className="p-3 text-[11px] text-muted-foreground">No vector file is open.</p>
          )}
        </TabsContent>
        <TabsContent value="media" className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-sm rounded-tl-none bg-card">
          {media}
        </TabsContent>
      </Tabs>
      <AppPane className="relative min-w-0 flex-1 overflow-hidden p-0">
        {scene && assetId ? (
          <>
            <VectorCanvas
              scene={scene}
              tool={tool}
              selection={selection}
              images={images}
              onTool={setTool}
              onSelection={select}
              onScene={onScene}
              registerPointDelete={registerPointDelete}
              registerDraftCancel={registerDraftCancel}
              rulers={rulers}
              onDropAsset={(droppedId, point) => {
                const asset = assets.find((candidate) => candidate.id === droppedId);
                if (!asset) return;
                void nodesForAssetDrop(asset, runtimeFor(droppedId), point).then((nodes) => {
                  if (!nodes?.length) return;
                  onScene(insertNodes(scene, nodes), "Place");
                  select(
                    nodes
                      .filter((node) => !node.parentId || !nodes.some((candidate) => candidate.id === node.parentId))
                      .map((node) => node.id),
                  );
                });
              }}
            />
            <VectorTools tool={tool} />
          </>
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-3 text-sm text-muted-foreground">
            <p>Open an SVG or drawing, or start a blank vector file.</p>
            <div className="flex gap-2">
              <Button type="button" onClick={() => onCreate()}>
                New vector
              </Button>
              <Button type="button" variant="outline" onClick={() => setRail("media")}>
                Browse media
              </Button>
            </div>
            <button type="button" className="text-xs underline" onClick={() => onImport()}>
              Import an SVG
            </button>
          </div>
        )}
      </AppPane>
      <AppPane className="w-80 shrink-0 p-0">
        <div className="border-b px-3 py-2 text-xs font-medium">Properties</div>
        {scene ? (
          <VectorProperties
            scene={scene}
            selection={selection}
            onScene={(next, label) => onScene(next, label)}
          />
        ) : (
          <p className="p-3 text-[11px] text-muted-foreground">No vector file is open.</p>
        )}
      </AppPane>
    </div>
  );
};
