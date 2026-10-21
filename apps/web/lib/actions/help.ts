import { defineAction } from "@workspace/editor-core";

export const shortcuts = defineAction({
  id: "help.shortcuts",
  name: "Keyboard Shortcuts…",
  category: "Help",
  run: (ctx) => ctx.ui.openOverlay("shortcuts"),
});

export const about = defineAction({
  id: "help.about",
  name: "About Bramble",
  category: "Help",
  run: (ctx) => ctx.ui.openAbout(),
});
