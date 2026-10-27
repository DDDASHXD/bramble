"use client";

import React from "react";
import BrowserPane from "./panels/browser-pane";
import Player from "./panels/player";
import Properties from "./panels/properties";
import Timeline from "./panels/timeline";
import { useEditorSelector, useEditorStore } from "@workspace/editor-core/react";
import { AppChrome, AppProviders } from "./app-chrome";
import { useMediaWorkflow } from "./media-workflow";
import { VectorWorkspace } from "./vector-workspace/workspace";

const STORAGE_KEY = "skxedit:panel-layout:v1";
const HANDLE_SIZE = 4;

type PanelLayout = {
  browser: number;
  properties: number;
  upper: number;
};

const defaultLayout: PanelLayout = {
  browser: 0.24,
  properties: 0.23,
  upper: 0.66,
};

const clamp = (value: number, minimum: number, maximum: number) =>
  Math.min(Math.max(value, minimum), maximum);

const ResizeHandle = ({
  direction,
  label,
  onPointerDown,
}: {
  direction: "horizontal" | "vertical";
  label: string;
  onPointerDown: (event: React.PointerEvent<HTMLDivElement>) => void;
}) => (
  <div
    role="separator"
    aria-label={label}
    aria-orientation={direction === "horizontal" ? "vertical" : "horizontal"}
    tabIndex={0}
    onPointerDown={onPointerDown}
    className={
      direction === "horizontal"
        ? "group relative z-30 w-1 shrink-0 cursor-col-resize touch-none"
        : "group relative z-30 h-1 shrink-0 cursor-row-resize touch-none"
    }
  >
    <span
      className={
        direction === "horizontal"
          ? "absolute inset-y-0 -left-0.5 w-2 bg-transparent transition-colors group-hover:bg-primary/35 group-focus-visible:bg-primary/50"
          : "absolute inset-x-0 -top-0.5 h-2 bg-transparent transition-colors group-hover:bg-primary/35 group-focus-visible:bg-primary/50"
      }
    />
  </div>
);

const AppLayoutWorkspace = () => {
  const store = useEditorStore();
  const layout = useEditorSelector((state) => state.preferences.panelLayout);
  const setLayout = React.useCallback(
    (next: PanelLayout | ((current: PanelLayout) => PanelLayout)) => {
      const current = store.getState().preferences.panelLayout;
      store.updatePreferences({
        panelLayout: typeof next === "function" ? next(current) : next,
      });
    },
    [store],
  );
  const [hasLoadedLayout, setHasLoadedLayout] = React.useState(false);
  const upperPanelsRef = React.useRef<HTMLDivElement>(null);
  const workspaceRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    let restoredLayout: PanelLayout | undefined;

    try {
      const savedLayout = window.localStorage.getItem(STORAGE_KEY);

      if (savedLayout) {
        const parsed = JSON.parse(savedLayout) as Partial<PanelLayout>;
        const browser = clamp(parsed.browser ?? defaultLayout.browser, 0.12, 0.55);
        const properties = clamp(
          parsed.properties ?? defaultLayout.properties,
          0.12,
          0.45,
        );

        restoredLayout = {
          browser,
          properties: Math.min(properties, 0.82 - browser),
          upper: clamp(parsed.upper ?? defaultLayout.upper, 0.35, 0.82),
        };
      }
    } catch {
      window.localStorage.removeItem(STORAGE_KEY);
    }

    const restoreSavedLayout = window.setTimeout(() => {
      if (restoredLayout) {
        setLayout(restoredLayout);
      }
      setHasLoadedLayout(true);
    }, 0);

    return () => window.clearTimeout(restoreSavedLayout);
  }, [setLayout]);

  React.useEffect(() => {
    if (hasLoadedLayout) {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(layout));
    }
  }, [hasLoadedLayout, layout]);

  const startResize = React.useCallback(
    (cursor: "col-resize" | "row-resize", resize: (event: PointerEvent) => void) => {
      const previousCursor = document.body.style.cursor;
      const previousUserSelect = document.body.style.userSelect;

      document.body.style.cursor = cursor;
      document.body.style.userSelect = "none";

      const stopResize = () => {
        window.removeEventListener("pointermove", resize);
        window.removeEventListener("pointerup", stopResize);
        window.removeEventListener("pointercancel", stopResize);
        document.body.style.cursor = previousCursor;
        document.body.style.userSelect = previousUserSelect;
      };

      window.addEventListener("pointermove", resize);
      window.addEventListener("pointerup", stopResize);
      window.addEventListener("pointercancel", stopResize);
    },
    [],
  );

  const resizeBrowser = (event: React.PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    const container = upperPanelsRef.current;
    if (!container) return;

    const resize = (pointerEvent: PointerEvent) => {
      const bounds = container.getBoundingClientRect();
      const availableWidth = bounds.width - HANDLE_SIZE * 2;
      const nextBrowser = clamp(
        (pointerEvent.clientX - bounds.left) / availableWidth,
        160 / availableWidth,
        1 - layout.properties - 300 / availableWidth,
      );

      setLayout((current) => ({ ...current, browser: nextBrowser }));
    };

    startResize("col-resize", resize);
  };

  const resizeProperties = (event: React.PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    const container = upperPanelsRef.current;
    if (!container) return;

    const resize = (pointerEvent: PointerEvent) => {
      const bounds = container.getBoundingClientRect();
      const availableWidth = bounds.width - HANDLE_SIZE * 2;
      const nextProperties = clamp(
        (bounds.right - pointerEvent.clientX) / availableWidth,
        160 / availableWidth,
        1 - layout.browser - 300 / availableWidth,
      );

      setLayout((current) => ({ ...current, properties: nextProperties }));
    };

    startResize("col-resize", resize);
  };

  const resizeTimeline = (event: React.PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    const container = workspaceRef.current;
    if (!container) return;

    const resize = (pointerEvent: PointerEvent) => {
      const bounds = container.getBoundingClientRect();
      const availableHeight = bounds.height - HANDLE_SIZE;
      const nextUpper = clamp(
        (pointerEvent.clientY - bounds.top) / availableHeight,
        220 / availableHeight,
        1 - 180 / availableHeight,
      );

      setLayout((current) => ({ ...current, upper: nextUpper }));
    };

    startResize("row-resize", resize);
  };

  const playerSize = Math.max(0, 1 - layout.browser - layout.properties);
  const { workspace } = useMediaWorkflow();
  if (workspace === "vector") return <VectorWorkspace />;

  return (
    <div ref={workspaceRef} className="flex min-h-0 flex-1 flex-col">
        <div
          ref={upperPanelsRef}
          className="flex min-h-0 w-full"
          style={{ flexBasis: `${layout.upper * 100}%` }}
        >
          <div className="min-w-0" style={{ flexBasis: `${layout.browser * 100}%` }}>
            <BrowserPane />
          </div>
          <ResizeHandle
            direction="horizontal"
            label="Resize file browser"
            onPointerDown={resizeBrowser}
          />
          <div className="min-w-0" style={{ flexBasis: `${playerSize * 100}%` }}>
            <Player />
          </div>
          <ResizeHandle
            direction="horizontal"
            label="Resize properties panel"
            onPointerDown={resizeProperties}
          />
          <div className="min-w-0" style={{ flexBasis: `${layout.properties * 100}%` }}>
            <Properties />
          </div>
        </div>

        <ResizeHandle
          direction="vertical"
          label="Resize timeline"
          onPointerDown={resizeTimeline}
        />

        <div className="min-h-0 flex-1">
          <Timeline />
        </div>
    </div>
  );
};

const AppLayout = () => (
  <AppProviders>
    <AppChrome>
      <AppLayoutWorkspace />
    </AppChrome>
  </AppProviders>
);

export default AppLayout;
