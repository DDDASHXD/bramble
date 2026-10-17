"use client";

import React from "react";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@workspace/ui/components/tabs";
import Browser from "./browser";
import { EffectBrowser } from "./effect-browser";

const BrowserPane = () => {
  const [panelTab, setPanelTab] = React.useState<"media" | "effects">("media");

  return (
    <Tabs
      value={panelTab}
      onValueChange={(value) =>
        setPanelTab(value === "effects" ? "effects" : "media")
      }
      className="h-full w-full"
    >
      <TabsList className="shrink-0">
        <TabsTrigger value="media">Media</TabsTrigger>
        <TabsTrigger value="effects">Effects</TabsTrigger>
      </TabsList>
      <TabsContent
        value="media"
        keepMounted
        className="min-h-0 rounded-sm rounded-tl-none bg-card"
      >
        <Browser />
      </TabsContent>
      <TabsContent
        value="effects"
        className="min-h-0 rounded-sm rounded-tl-none bg-card"
      >
        <EffectBrowser />
      </TabsContent>
    </Tabs>
  );
};

export default BrowserPane;
