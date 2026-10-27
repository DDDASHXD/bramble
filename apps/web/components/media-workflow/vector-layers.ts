"use client";

import React from "react";
import type { VectorLayerApi } from "@workspace/editor-core";

export type VectorLayerHandlers = Omit<VectorLayerApi, "deletePoint" | "cancelDraft">;

export const useVectorLayerBridge = () => {
  const handlersRef = React.useRef<VectorLayerHandlers | null>(null);
  const pointRef = React.useRef<(() => boolean) | null>(null);
  const draftRef = React.useRef<(() => boolean) | null>(null);

  const registerVectorLayers = React.useCallback((handlers: VectorLayerHandlers | null) => {
    handlersRef.current = handlers;
  }, []);

  const registerVectorPointDelete = React.useCallback((fn: (() => boolean) | null) => {
    pointRef.current = fn;
  }, []);

  const registerVectorDraftCancel = React.useCallback((fn: (() => boolean) | null) => {
    draftRef.current = fn;
  }, []);

  const vectorLayers = React.useMemo<VectorLayerApi>(
    () => ({
      selection: () => handlersRef.current?.selection() ?? [],
      layerName: () => handlersRef.current?.layerName() ?? "",
      deleteSelection: () => handlersRef.current?.deleteSelection() ?? false,
      deletePoint: () => pointRef.current?.() ?? false,
      cancelDraft: () => draftRef.current?.() ?? false,
      duplicate: () => handlersRef.current?.duplicate() ?? false,
      selectAll: () => handlersRef.current?.selectAll() ?? false,
      clearSelection: () => handlersRef.current?.clearSelection() ?? false,
      rename: (name, id) => handlersRef.current?.rename(name, id),
      group: () => handlersRef.current?.group(),
      ungroup: () => handlersRef.current?.ungroup(),
      combine: (op) => handlersRef.current?.combine(op),
      setTool: (tool) => handlersRef.current?.setTool(tool),
      toggleVisible: (ids) => handlersRef.current?.toggleVisible(ids),
      toggleLocked: (ids) => handlersRef.current?.toggleLocked(ids),
      canGroup: () => handlersRef.current?.canGroup() ?? false,
      canUngroup: () => handlersRef.current?.canUngroup() ?? false,
      canCombine: () => handlersRef.current?.canCombine() ?? false,
    }),
    [],
  );

  return {
    vectorLayers,
    registerVectorLayers,
    registerVectorPointDelete,
    registerVectorDraftCancel,
  };
};
