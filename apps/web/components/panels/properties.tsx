"use client";
import React from "react";
import {
  selectActiveSequence,
  selectFocusedItem,
} from "@workspace/editor-core";
import { useEditorSelector, useEditorStore } from "@workspace/editor-core/react";
import AppPane from "../app-pane";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@workspace/ui/components/tabs";
import { isTransitionItem } from "@workspace/editor-core";
import { EffectsPanel } from "./effects";
import {
  createEffectInstance,
  getEffectDefinition,
  isEffectDrag,
  parseEffectDrag,
} from "@workspace/renderer";

export default function Properties() {
  const store = useEditorStore();
  const item = useEditorSelector(selectFocusedItem);
  const sequence = useEditorSelector(selectActiveSequence);
  const track = sequence?.tracks.find((candidate) =>
    candidate.items.some((entry) => entry.id === item?.id),
  );
  const [panelTab, setPanelTab] = React.useState<"properties" | "controls">(
    "properties",
  );

  const acceptEffectDrop = (event: React.DragEvent) => {
    if (!item || !sequence || !track || isTransitionItem(item)) return false;
    if (!isEffectDrag(event.dataTransfer.types)) return false;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
    return true;
  };

  const dropEffectOnFocusedItem = (event: React.DragEvent) => {
    event.preventDefault();
    if (!item || !sequence || !track || isTransitionItem(item)) return;
    const definitionId = parseEffectDrag(event.dataTransfer);
    if (!definitionId) return;
    const effect = createEffectInstance(definitionId);
    if (!effect) return;
    const definition = getEffectDefinition(definitionId);
    store.dispatch(
      {
        type: "effect/add",
        sequenceId: sequence.id,
        trackId: track.id,
        itemId: item.id,
        effect,
      },
      { label: `Add ${definition?.name ?? "effect"}` },
    );
    setPanelTab("controls");
  };

  return (
    <Tabs
      value={panelTab}
      onValueChange={(value) =>
        setPanelTab(value === "controls" ? "controls" : "properties")
      }
      className="h-full w-full"
      onDragOver={(event) => {
        acceptEffectDrop(event);
      }}
      onDrop={dropEffectOnFocusedItem}
    >
      <TabsList className="shrink-0">
        <TabsTrigger value="properties">Properties</TabsTrigger>
        <TabsTrigger value="controls">Controls</TabsTrigger>
      </TabsList>
      <TabsContent
        value="properties"
        className="min-h-0 overflow-hidden rounded-sm rounded-tl-none"
      >
        <AppPane className="h-full overflow-hidden rounded-tl-none p-0 focus:after:ring-0">
          <EffectsPanel mode="static" />
        </AppPane>
      </TabsContent>
      <TabsContent
        value="controls"
        className="min-h-0 overflow-hidden rounded-sm rounded-tl-none"
      >
        <AppPane className="h-full overflow-hidden rounded-tl-none p-0 focus:after:ring-0">
          <EffectsPanel mode="animated" />
        </AppPane>
      </TabsContent>
    </Tabs>
  );
}
