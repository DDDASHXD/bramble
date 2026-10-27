import { APP_THEMES } from "@/components/theme-provider";
import { defineAction, selectBrowserView, type ActionContext } from "@workspace/editor-core";

const zoomTimeline = (ctx: ActionContext, delta: number) => {
  const zoom = ctx.store.getState().session.timelineZoom;
  ctx.store.updateSession({
    timelineZoom: Math.min(4, Math.max(0.5, zoom + delta)),
  });
};

const zoomCanvas = (ctx: ActionContext, factor: number) => {
  const zoom = ctx.store.getState().session.canvasZoom;
  ctx.store.updateSession({
    canvasFit: false,
    canvasZoom: Math.min(16, Math.max(0.05, zoom * factor)),
  });
};

export const commandPalette = defineAction({
  id: "view.commandPalette",
  name: "Command Palette…",
  description: "search commands",
  category: "View",
  shortcut: [
    { key: "p", primary: true },
    { key: "p", primary: true, shift: true },
  ],
  run: (ctx) => ctx.ui.toggleCommandPalette(),
});

export const chooseTheme = defineAction({
  id: "view.chooseTheme",
  name: "Choose theme",
  description: "theme appearance",
  category: "Theme",
  opensCategory: "Theme",
  run: (ctx) => ctx.ui.openCommandPalette({ kind: "category", category: "Theme" }),
});

export const snapping = defineAction({
  id: "view.snapping",
  name: "Snapping",
  description: "snap",
  category: "View",
  label: (ctx) =>
    ctx.store.getState().session.snapping ? "Disable Snapping" : "Enable Snapping",
  run: (ctx, next?: boolean) => {
    ctx.store.updateSession({
      snapping: next ?? !ctx.store.getState().session.snapping,
    });
  },
});

export const rulers = defineAction({
  id: "view.rulers",
  name: "Rulers",
  category: "View",
  shortcut: [{ key: "r", primary: true, alt: true }],
  label: (ctx) =>
    ctx.store.getState().session.showRulers ? "Hide Rulers" : "Show Rulers",
  run: (ctx, next?: boolean) => {
    const value = next ?? !ctx.store.getState().session.showRulers;
    ctx.store.dispatch({ type: "project/settings", patch: { showRulers: value } });
    ctx.store.updateSession({ showRulers: value });
  },
});

export const sequenceZoomIn = defineAction({
  id: "view.zoomIn",
  name: "Sequence Zoom In",
  category: "View",
  shortcut: [
    { key: "+", primary: true, shift: true },
    { key: "=", primary: true },
    { code: "Equal", primary: true },
    { code: "NumpadAdd", primary: true },
  ],
  run: (ctx) => zoomTimeline(ctx, 0.25),
});

export const sequenceZoomOut = defineAction({
  id: "view.zoomOut",
  name: "Sequence Zoom Out",
  category: "View",
  shortcut: [
    { key: "-", primary: true },
    { code: "Minus", primary: true },
    { code: "NumpadSubtract", primary: true },
  ],
  run: (ctx) => zoomTimeline(ctx, -0.25),
});

export const fitSequence = defineAction({
  id: "view.fitSequence",
  name: "Fit Sequence to View",
  category: "View",
  run: (ctx) =>
    ctx.store.updateSession({ timelineZoom: 1, timelineScroll: { x: 0, y: 0 } }),
});

export const browserGrid = defineAction({
  id: "view.browserGrid",
  name: "Media Browser Grid",
  description: "folder bin thumbnails",
  category: "View",
  enabled: (ctx) => selectBrowserView(ctx.store.getState()) !== "grid",
  run: (ctx) => ctx.store.updatePreferences({ browserView: "grid" }),
});

export const browserTree = defineAction({
  id: "view.browserTree",
  name: "Media Browser Tree",
  description: "folder bin list",
  category: "View",
  enabled: (ctx) => selectBrowserView(ctx.store.getState()) !== "tree",
  run: (ctx) => ctx.store.updatePreferences({ browserView: "tree" }),
});

export const canvasZoomIn = defineAction({
  id: "view.canvasZoomIn",
  name: "Canvas Zoom In",
  category: "View",
  shortcut: [{ key: "=", primary: true, alt: true }],
  run: (ctx) => zoomCanvas(ctx, 1.25),
});

export const canvasZoomOut = defineAction({
  id: "view.canvasZoomOut",
  name: "Canvas Zoom Out",
  category: "View",
  shortcut: [{ key: "-", primary: true, alt: true }],
  run: (ctx) => zoomCanvas(ctx, 1 / 1.25),
});

export const canvasZoom100 = defineAction({
  id: "view.canvasZoom100",
  name: "Canvas Zoom to 100%",
  category: "View",
  shortcut: [{ key: "0", primary: true, alt: true }],
  run: (ctx) =>
    ctx.store.updateSession({
      canvasFit: false,
      canvasZoom: 1,
      canvasPan: { x: 0, y: 0 },
    }),
});

export const editorWorkspace = defineAction({
  id: "view.editorWorkspace",
  name: "Editor Workspace",
  description: "timeline editor canvas playback",
  category: "View",
  shortcut: [{ key: "e", primary: true, alt: true }],
  enabled: (ctx) => ctx.workflow.workspace !== "edit",
  hint: (ctx) => (ctx.workflow.workspace === "edit" ? "Current" : undefined),
  run: (ctx) => ctx.workflow.setWorkspace("edit"),
});

export const vectorWorkspace = defineAction({
  id: "view.vectorWorkspace",
  name: "Vector Workspace",
  description: "vector svg artboard pen",
  category: "View",
  shortcut: [{ key: "v", primary: true, alt: true }],
  enabled: (ctx) => ctx.workflow.workspace !== "vector",
  hint: (ctx) => (ctx.workflow.workspace === "vector" ? "Current" : undefined),
  run: (ctx) => ctx.workflow.setWorkspace("vector"),
});

export const canvasFit = defineAction({
  id: "view.canvasFit",
  name: "Fit Canvas to View",
  category: "View",
  shortcut: [{ key: "1", primary: true, alt: true }],
  run: (ctx) =>
    ctx.store.updateSession({ canvasFit: true, canvasPan: { x: 0, y: 0 } }),
});

export const themes = APP_THEMES.map((option) =>
  defineAction({
    id: `view.theme.${option.value}`,
    name: option.label,
    description: `theme ${option.label} ${option.value.replaceAll("-", " ")} appearance`,
    category: "Theme",
    themePreview: option.value,
    themeScheme: option.scheme,
    hint: (ctx) => (ctx.ui.getTheme() === option.value ? "Current" : undefined),
    run: (ctx) => ctx.ui.setTheme(option.value),
  }),
);
