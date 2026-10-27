"use client";

import React from "react";
import { useEditorSelector } from "@workspace/editor-core/react";
import type { VectorScene, VectorToolName } from "@workspace/editor-core";
import { VectorWorkspace as VectorWorkspaceView } from "@workspace/vector";
import { actions } from "@/lib/actions";
import { useMediaWorkflow } from "../media-workflow";
import Browser from "../panels/browser";

const readScene = (
  assets: {
    id: string;
    kind: string;
    graphicKind?: string;
    mediaKind?: string;
    vector?: VectorScene;
    vectorScene?: VectorScene;
  }[],
  assetId: string | null,
): VectorScene | null => {
  const asset = assets.find((candidate) => candidate.id === assetId);
  if (!asset) return null;
  if (asset.kind === "graphic" && asset.graphicKind === "vector") return asset.vector ?? null;
  if (asset.kind === "media" && asset.mediaKind === "svg") return asset.vectorScene ?? null;
  return null;
};

export const VectorWorkspace = () => {
  const assets = useEditorSelector((state) => state.project?.assets ?? []);
  const {
    vectorAssetId,
    assets: runtime,
    patchVectorScene,
    peekVectorBootTool,
    takeVectorBootTool,
    createVectorDocument,
    registerVectorLayers,
    bumpVectorSelection,
    registerVectorPointDelete,
    registerVectorDraftCancel,
  } = useMediaWorkflow();
  const scene = readScene(assets, vectorAssetId);
  const boot = React.useRef<{ id: string | null; tool: VectorToolName } | null>(null);
  if (!boot.current || boot.current.id !== vectorAssetId) {
    boot.current = { id: vectorAssetId, tool: peekVectorBootTool() ?? "select" };
  }
  React.useEffect(() => {
    takeVectorBootTool();
  }, [takeVectorBootTool, vectorAssetId]);

  return (
    <VectorWorkspaceView
      key={vectorAssetId ?? "empty"}
      assetId={vectorAssetId}
      scene={scene}
      assets={assets}
      initialTool={boot.current.tool}
      media={<Browser library="vector" />}
      runtimeFor={(assetId) => {
        const asset = runtime.get(assetId);
        if (!asset) return undefined;
        return {
          file: asset.file,
          url: asset.url,
          width: asset.width,
          height: asset.height,
        };
      }}
      patchScene={(next, label, mergeKey) => {
        if (!vectorAssetId) return;
        patchVectorScene(vectorAssetId, next, { label, mergeKey });
      }}
      onImport={() => {
        actions.files.import();
      }}
      onCreate={() => {
        createVectorDocument();
      }}
      rulers={actions.view.rulers}
      registerLayers={registerVectorLayers}
      onSelectionChange={bumpVectorSelection}
      registerPointDelete={registerVectorPointDelete}
      registerDraftCancel={registerVectorDraftCancel}
    />
  );
};
