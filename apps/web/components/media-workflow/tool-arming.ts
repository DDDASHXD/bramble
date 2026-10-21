"use client";

import React from "react";
import { useEditorSelector } from "@workspace/editor-core/react";
import type { EditorStore, ShapePreset } from "@workspace/editor-core";
import type { PlayerTab } from "./types";

export const useToolArming = ({
  store,
  setPlayerTab,
}: {
  store: EditorStore;
  setPlayerTab: React.Dispatch<React.SetStateAction<PlayerTab>>;
}) => {
  const [shapeToolPreset, setShapeToolPreset] = React.useState<ShapePreset | null>(
    null,
  );
  const activeTool = useEditorSelector((state) => state.session.activeTool);
  React.useEffect(() => {
    if (activeTool !== "shape" && shapeToolPreset) setShapeToolPreset(null);
  }, [activeTool, shapeToolPreset]);

  const armShapeTool = React.useCallback(
    (preset: ShapePreset) => {
      setShapeToolPreset(preset);
      store.updateSession({ activeTool: "shape" });
      setPlayerTab("timeline");
    },
    [setPlayerTab, store],
  );

  const armTextTool = React.useCallback(() => {
    store.updateSession({ activeTool: "text" });
    setPlayerTab("timeline");
  }, [setPlayerTab, store]);

  const armPenTool = React.useCallback(() => {
    store.updateSession({ activeTool: "pen" });
    setPlayerTab("timeline");
  }, [setPlayerTab, store]);

  return {
    shapeToolPreset,
    setShapeToolPreset,
    armTextTool,
    armPenTool,
    armShapeTool,
  };
};
