"use client";

import React from "react";
import { selectAssetPath, type AssetId, type AssetNode } from "@workspace/editor-core";

export const ASSET_MIME = "application/x-skx-asset";

export const idsBeingDragged = (primaryId: AssetId, selectedIds: Set<AssetId>) => {
  if (selectedIds.has(primaryId) && selectedIds.size > 1) {
    return [...selectedIds];
  }
  return [primaryId];
};

export const canDropOnto = (
  targetId: AssetId | "root",
  draggingIds: readonly AssetId[],
  nodes: AssetNode[],
) => {
  if (!draggingIds.length) return true;
  if (targetId === "root") return true;
  if (draggingIds.includes(targetId)) return false;
  const path = selectAssetPath(nodes, targetId);
  return !path.some((node) => draggingIds.includes(node.id));
};

export const writeAssetDrag = (dataTransfer: DataTransfer, assetId: AssetId) => {
  dataTransfer.setData(ASSET_MIME, assetId);
  dataTransfer.effectAllowed = "copyMove";
};

export const readAssetDragId = (dataTransfer: DataTransfer) =>
  dataTransfer.getData(ASSET_MIME) as AssetId;

export const handleAssetDrop = (
  event: React.DragEvent,
  targetParentId: AssetId | null,
  options: {
    canDropOnto: (targetId: AssetId | "root") => boolean;
    draggingIds: (assetId: AssetId) => AssetId[];
    move: (ids: AssetId[], parentId: AssetId | null) => void;
  },
) => {
  const assetId = readAssetDragId(event.dataTransfer);
  if (!assetId) return false;
  event.preventDefault();
  event.stopPropagation();
  if (targetParentId !== null && !options.canDropOnto(targetParentId)) return true;
  options.move(options.draggingIds(assetId), targetParentId);
  return true;
};

export const handleFilesDrop = (
  event: React.DragEvent,
  parentId: AssetId | null,
  importFiles: (files: FileList, parentId: AssetId | null) => void,
) => {
  if (!event.dataTransfer.files.length) return false;
  event.preventDefault();
  event.stopPropagation();
  importFiles(event.dataTransfer.files, parentId);
  return true;
};
