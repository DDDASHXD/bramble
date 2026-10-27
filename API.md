# Bramble implementation guide

This is a verified map of how the repository works today. Despite the historical
filename, it is not an HTTP API reference. Use it to find the right change point and to
avoid confusing implemented core contracts with behavior that is wired into the app.

Verified against the source on 2026-08-30 with `pnpm test`, `pnpm typecheck`, and
`pnpm lint`.

## The key architectural fact

Bramble is split so a canvas change lands in both editors. Dependencies point one way:
the editor uses the vector workspace, the canvas package, the renderer, and editor-core.
The vector workspace uses the canvas package and editor-core. The renderer reads the
document model. Editor-core does not import the renderer, the canvas, or the app.

1. **Editor** (`apps/web`, package `@workspace/editor`) is the UI host: panes, menus,
   command palette, overlays, and `MediaWorkflowProvider`, which holds browser-only
   `File`s, object URLs, and wires the other parts together. The vector shell in
   `vector-workspace/workspace.tsx` only supplies workflow slots to `@workspace/vector`.
2. **Editor core** (`packages/editor-core`, `@workspace/editor-core`) owns the document,
   commands, store, subsequences, the action and shortcut engine, the vector scene
   (`src/vector/`), and the filesystem the app actually uses (IndexedDB media, `.skx`
   zip packages, recent projects). It also still contains repository, OPFS, autosave,
   media-engine, job, and plugin contracts. Most of those contracts are not instantiated
   by the shipping app. The shipping renderer is `@workspace/renderer`, not `MediaEngine`.
3. **Renderer** (`packages/renderer`, `@workspace/renderer`) owns live compositing and
   final export: the WebGL2 compositor, effect catalog, frame sources, playback audio
   bus, and FFmpeg encode. It does not depend on React. Timeline vector items rasterize
   through `renderVectorScene` from editor-core. The Next app still serves
   `/ffmpeg-worker.js`.
4. **Canvas** (`packages/canvas`, `@workspace/canvas`) is the shared artboard. Fit, zoom,
   pan, rulers, guides, snap, align, selection chrome, and the tool dock live here.
   The player stage and the vector artboard both call `useCanvasViewport`, which reads
   and writes `session.canvasZoom`, `canvasPan`, and `canvasFit`. Field widgets
   (`PcField`, `PcNumber`, `PcColor`, `FontPicker`) are exported from
   `@workspace/canvas/fields`.
5. **Vector workspace** (`packages/vector`, `@workspace/vector`) is the vector-only UI:
   layers, pen and node tools, shape creation, the inspector, and drop-to-nodes. It
   does not import the Next app. Document writes stay `vector/set-scene` in editor-core.

Theme and help actions stay in the editor because they talk to the theme provider.
Every other action module lives in editor-core and calls the editor through
`ActionUi` and `ActionWorkflow` ports. View and Help register into the same catalog.

Trace imports before calling an unused core contract part of current app behavior.
There is no server API, route handler, authentication, cloud storage, or
collaboration system. Bramble is a client-side, local-first editor.

## Repository map

```text
branding/                      Bramble mark (ink / orange / white SVG + @4x PNG)
apps/web/app/
  layout.tsx                   CSS, theme and metadata
  favicon.ico / icon.svg       Orange Bramble mark (browser tab icon)
  page.tsx                     Renders AppLayout
  example/page.tsx             Component gallery with the shared app menubar
  canvas/page.tsx              Plain `@workspace/canvas` playground (no project)
apps/web/components/
  app-layout.tsx               Editor panes, resizing, and AppChrome usage
  app-chrome.tsx               Shared providers, menubar, overlays, and command palette
  example-gallery.tsx          Interactive samples of custom UI on `/example`
  canvas-playground.tsx        `/canvas` artboard: viewport, rulers, tool dock, selection box
  app-menu.tsx                 Menus; each item calls an action
  action-host.tsx              Binds the action host and the shortcut listener
  bramble-mark.tsx             Shared Bramble symbol (`currentColor` SVG)
  command-palette.tsx          Raycast-style searchable command runner (⌘P)
  media-workflow.tsx           Projects, media, packages, edit actions and export
  editor-overlays.tsx          New/settings/export/shortcuts/about dialogs
  project-utils.ts             Initial project construction
  panels/browser-pane.tsx      Media / Effects tabs wrapping the left browser column
  panels/browser.tsx           Media bin and import/drop UI
  panels/effect-browser.tsx    Effect library tree (drag onto clips or Controls)
  panels/player.tsx            Player chrome, transport, stage gestures; owns SequenceCompositor
  vector-workspace/workspace.tsx  Host that mounts `@workspace/vector` and `<Browser library="vector" />`
  panels/canvas-rulers.tsx     Re-exports `CanvasRulers` from `@workspace/canvas`
  panels/canvas-selection-overlay.tsx  Re-exports selection chrome from `@workspace/canvas`
  panels/timeline.tsx          Tracks, clips, snapping and timeline gestures
  panels/sequence-tabs.tsx     Main + open subsequence tabs (close / reorder)
  panels/audio-meter.tsx       Stereo peak meter to the right of the timeline
  panels/transition-lines.tsx  Shared SVG line art for transition overlaps
  panels/transition-grid.tsx   Transition library cards for the properties pane
  panels/properties.tsx        Properties / Controls tab shell over the shared property tree
  panels/effects.tsx           Shared Premiere-style property tree (static Properties / animated Controls)
  panels/sequence-properties.tsx  Sequence settings patch helper (+ legacy form)
  zoom-scrollbar.tsx           Premiere-style horizontal zoom/scroll navigator (thumb + end handles)
  font-picker.tsx              Re-exports `FontPicker` from `@workspace/canvas/fields`
  color-picker/index.ts        Re-exports the paint panel from `@workspace/canvas/fields`
  number-field.tsx             Re-exports `PcNumber` from `@workspace/canvas/fields`
  pcui-fields.tsx              Re-exports field widgets from `@workspace/canvas/fields`
apps/web/hooks/
  use-global-commands.tsx      Palette rows derived from the action catalog
apps/web/lib/
  versions.ts                  Editor, Editor Core, and Renderer versions for About
  audio-waveform.ts            Waveform peaks for timeline clips and separate-audio
  canvas-snapping.ts           Re-exports snap and ruler math from `@workspace/canvas`
  canvas-align.ts              Re-exports align, marquee, and spacing math from `@workspace/canvas`
  timecode.ts                  SMPTE `HH:MM:SS:FF` formatter and timeline ruler tick plan
  google-fonts.ts              Google Fonts catalog helpers and on-demand loading
  actions/                     Editor-only actions (view, help) plus the `actions` namespace
  pack-clips.ts                Leftmost-fit placement for packing clips to track start
  wheel.ts                     Re-exports the canvas wheel curve (`normalizeWheelDelta`, zoom factor)
  app-commands.ts              Command palette session types and fuzzy filter
apps/web/public/ffmpeg-worker.js  Worker URL consumed by `@workspace/renderer`
apps/web/data/
  google-fonts.json            Bundled Google Fonts family/weight catalog
apps/web/public/ffmpeg-worker.js  @ffmpeg/ffmpeg module worker

packages/editor-core/src/
  types.ts                     IDs, Result/Error and time helpers
  model.ts                     Persisted editor document, including transition items
  paint.ts                     `Paint` solid/linear/radial types + `normalizePaint` / `solidColor`
  commands.ts                  Commands and immutable transformations
  store.ts                     State, history, transactions and previews
  selectors.ts                 Derived reads
  sequences.ts                 Sequence duration, clear color, background paint helpers
  drawing-path.ts              Pen geometry plus canvas stroke helpers (shared with the renderer)
  item-flip.ts                 Horizontal/vertical flip patches
  transitions.ts               Transition library and removal commands (disabled via TRANSITIONS_ENABLED)
  clipboard-media.ts           Clipboard media paste helpers and focus routing
  asset-preview.ts             Palette preview rows for assets
  shapes.ts                    Shape tool presets and default sizes
  actions/                     Action engine, shortcut matching, and store/workflow actions
  react.tsx                    EditorProvider and hooks
  services.ts                  Service and migration contracts
  memory.ts                    In-memory adapters
  browser/                     IndexedDB metadata stubs, OPFS stubs, plus shipping media files,
                               `.skx` packages, and recent-project storage
  autosave.ts                  Journal/checkpoint coordinator
  media.ts                     Dormant engine/render/worker contracts (not the shipping renderer)
  jobs.ts                      Priority scheduler
  plugins.ts                   Trusted plugin registry
  import-export.ts             Importer and abstract `.skx` contracts
packages/renderer/src/
  compositor/                  GPU SequenceCompositor (WebGL2), scene builder, presenter, effect pipeline
  effects/                     Per-file video effect definitions, registry, drag MIME, legacy canvas filters
  video-frame-source.ts        Mediabunny video decoder/cache (exact/export frames)
  video-element-preview.ts     HTMLVideoElement scrub/play preview seeks
  animated-image-frame-source.ts  Animated-image decoder/cache
  playback-audio-bus.ts        Shared Web Audio mix bus, pan, and stereo peak metering
  ffmpeg-client.ts             Promise client for `/ffmpeg-worker.js`
  paint.ts                     Canvas `applyPaint` / CSS swatch helpers for `Paint` fills
  text-layout.ts               Text measure/wrap/draw helpers (auto vs fixed boxes)
  export/encode.ts             MP4/GIF frame encode and current-frame PNG download
packages/canvas/src/
  shortcut-label.tsx           Key caps for menus, the palette, and the shortcuts overlay
  viewport.ts                  Shared fit, zoom-toward-pointer, pan, and screen/world mapping
  use-canvas-viewport.ts       Session-backed viewport used by the player and the vector artboard
  rulers.tsx                   Rulers, guides, and snap lines
  selection-overlay.tsx        Marquee, group box, oriented box, gap indicators
  tool-dock.tsx                Timeline rail and vector floating tool buttons
  snapping.ts                  Move/resize snap and ruler ticks
  align.ts                     Column, row, distribute, marquee boxes
  fields/                      PcField, PcNumber, PcColor, FontPicker, color picker
packages/vector/src/
  workspace.tsx                Layers, media slot, artboard, inspector
  canvas.tsx                   Pen, node, and shape tools on the shared viewport
  layers.tsx                   Scene layer tree
  properties.tsx               Vector inspector
  place-asset.ts               Drop an asset onto the document as nodes
```

`packages/ui` contains shared UI primitives and the global Tailwind themes. `@source`
paths in `packages/ui/src/styles/globals.css` are relative to that file: canvas and vector
are `../../../canvas/src` and `../../../vector/src`, and the web app is `../../../../apps`.
Pane tabs
use `Tabs`/`TabsTrigger` from that package: compact `text-xs` labels, a full-width
`bg-background` tab bar, and a borderless `bg-card` fill on the active tab only. Shared
`Select` is Base UI: a bare `<SelectValue />` shows the **raw stored value** in the
closed trigger. When value and label differ, pass `items` on `Select` and/or a
`SelectValue` children lookup (same pattern as export format, GIF dithering, playback
resolution, property weight/sizing, and keyframe easing). `Progress`
fills with `--primary` and animates diagonal stripes left to right using a mix of
`--primary` and `--primary-foreground`, so the bar follows the selected theme. Overlay
chrome in `editor-overlays.tsx` uses `bg-card` with `text-card-foreground` for titles
and close-button hover, so the same dialogs stay readable on light and dark class
themes. Dialog text fields such as project name and export file name use the shared
`Input`. Multiline editors such as text-clip content use the shared `Textarea` via
`PcTextArea`, matching the same semantic tokens as `Input`. The web app
also uses `@playcanvas/pcui` controls directly. Shared `PcNumber` fields expose a
left-edge drag handle that scrub-adjusts the value (Shift = 10×, Option/Alt = 0.1×).
`scrubContent` replaces the default arrows with an icon or short label (e.g. color-picker
`Opac` / `H`) while keeping the same drag behavior. `variant="bare"` drops the border
and background so only the scrub handle and value show (used by the Controls panel).
Mouse scrubbing requests Pointer Lock so the cursor disappears and horizontal movement
can continue past the screen edge; releasing the pointer or exiting lock restores the
cursor at the handle. Touch and non-lock fallbacks keep absolute client-X deltas. Shared `PcColor` opens a Premiere-style paint picker (`color-picker.tsx`) in the shared
shadcn `Popover` portal (`z-[300]`, same as Select) so it is not clipped by panel
`overflow-hidden` and can flip on-screen. Edits **apply live** to the bound value while
the popover is open; **OK** keeps the live value, **Cancel** / dismiss restores the
snapshot from when the picker opened. Number fields use the shared scrubbable `PcNumber`
(`number-field.tsx`). Gradient stops: Backspace / Delete (when focus is not in a text
input) removes the active stop (minimum two stops). Modes are Solid, Linear Gradient,
and Radial Gradient (default all three); effect chroma keys, drawing stroke, and
project-settings background pass `modes={["solid"]}`. Value is `Paint | string`
(legacy `#rrggbb` normalized via `normalizePaint`); `onChange` always emits a `Paint`.
The trigger swatch shows a solid color or mini CSS gradient. Sample uses the EyeDropper
API when available, otherwise a crosshair page/canvas sampler (popover stays open while
sampling; updates the active gradient stop when in gradient mode).
`ThemeProvider` persists the selected
class theme under `bramble:theme:v1`. View > Choose Theme… opens the command palette
on Choose theme, which lists the 111 class themes grouped under Dark and Light.
Each `APP_THEMES` entry has a `scheme` of `"dark"` or `"light"`. Built-ins
include Classic / Classic Light, Blue Dark / Blue Light, High Contrast pairs, Catppuccin,
Nord, Dracula, Tokyo Night, Rosé Pine, Gruvbox, Solarized, Everforest, One Dark / One
Light, Kanagawa, and VS Code, plus 84 Monkeytype-inspired palettes. Numeric ids use
`theme-8008` / `theme-9009`; `80s After Dark` is `eighties-after-dark`; `simple-dark`
avoids colliding with Tailwind’s `.dark` class. `--background` is the page canvas and
shows through as the gap between `bg-card` panels. Scrollbars use theme tokens globally
(`scrollbar-color` plus `::-webkit-scrollbar-*`): thumb from `--muted-foreground`, track
from `--muted`, so light themes no longer keep OS-dark scrollbars. Monkeytype-derived
tokens enforce readable contrast: foreground and muted-foreground at least 4.5:1 on
cards (muted also ≥3.5:1 on the page background), and primary at least 3:1. Midtone
colorful palettes are deepened so light text stays legible. Highlighting a theme in
the palette previews it; Enter saves it. See the command palette section.
Classic is the default. Dark schemes are included in the Tailwind `dark` variant.

## Runtime composition

`app/page.tsx` renders `AppLayout`. `/example` renders the same chrome around a
component gallery. `/canvas` does not. It renders `CanvasPlayground` only: the shared
viewport, rulers, tool dock, and selection box, with local rectangles instead of a
project. Provider order for the editor is:

```text
EditorProvider
  MediaWorkflowProvider
    AppChrome (menubar and editor overlays)
      AppLayoutWorkspace | ExampleGallery
    ExportProgressOverlay
```

`EditorProvider` creates one store. `MediaWorkflowProvider` owns browser-only resources
that must not enter the project: `File`s, object URLs, decoders, thumbnails, export
state, the FFmpeg client, the display Canvas, and an exact-frame render callback
(`SequenceCompositor.renderExact`).

`AppChrome` owns overlay state (`new` / `settings` / `export` / `shortcuts`)
and the command palette open flag. On mount, if the store has no project, it opens the
new-project overlay (not closable until a project exists). The menu, command palette,
and workspace children share that overlay stack. About Bramble opens in the command
palette (mark, name, editor version, editor-core version, and renderer version) instead of an overlay.
The menubar leads with a logo-only Bramble menu (`text-primary`
`BrambleMark`) whose sole item is About Bramble; Help still includes the same action.

The workspace renders the menu; browser, player, properties and timeline panes; modal
overlays; and export progress. `/example` reuses that menu and overlay stack to
demonstrate shared buttons, inputs, selects, tabs, progress, popovers, dialogs,
menus, tooltips, collapsible panels, and the transition grid. Pane sizes are saved independently in `localStorage` as
`skxedit:panel-layout:v1`.

## State and data model

### Persisted document

`EditorProject` is the canonical document: identity/schema/timestamps/revision, project
settings, a flat asset list, sequences with tracks/items/markers, and plugin references.
Schema version is `1`.

Tracks persist `height` in pixels for timeline row size. Legacy optional
`keyframesEnabled` / `keyframeLane` fields may still exist on older documents but are
unused by the UI. Timeline items optionally persist property paths mapped to
clip-relative keyframes. Each point stores a `MediaTime`, JSON value, and the easing
used for the following interval. Supported easings are linear, hold, ease, ease-in,
ease-out, ease-in-out, and three damped spring presets. Numeric values and six-digit hex
colors interpolate; other JSON values hold until the next point. A property is animated
when its path has one or more keyframes (`isPathAnimated`); the Controls panel stopwatch
toggles that per path. Effect parameters use paths
`effects:<effectInstanceId>:<parameterId>` and are evaluated the same way as Motion /
Opacity (via `evaluateTimelineItem`). Timeline items also store
`effects: EffectInstance[]` (definition id/version, enabled flag, and parameter map).
The app applies those via the GPU `SequenceCompositor` effect pipeline
(`packages/renderer/src/compositor/effect-pipeline.ts`). Removing an effect strips its parameter keyframe
curves.

`createEmptyProject` creates settings but no sequence. The UI's `makeProject` adds one
"Main sequence" with two mixed-media tracks and a matching `SequenceAsset` in the media
browser. The UI creates media assets, folders, graphic components, and sequence assets
(`AssetFolder` / `MediaAsset` / `GraphicAsset` / `SequenceAsset` via `AssetNode`) with
optional `parentId` nesting, plus clip, text, shape, drawing, and composition items.
Adding text, a shape, or a drawing also creates a `GraphicAsset` in the media browser;
the timeline item stores `assetId` so later browser drops place linked instances.
Content lives on both the graphic and each instance;
`MediaWorkflowProvider.patchItem` / `asset/update-graphic` keep them in sync so editing
one instance updates every instance of that component. Text content is `TextContent`:
`content`, `style` (`fontFamily`, `fontSize`, `fontWeight`, `color`, `align`, optional
`verticalAlign`), `sizing` (`auto` | `fixed`), and optional `boxWidth`/`boxHeight` for
fixed boxes. Missing `sizing` on older documents is treated as `auto`.
`TextStyle.color`, shape `data.fill` / `data.stroke`, and `Sequence.background` are
`Paint | string` values (see Paint below). Drawing stroke, markers, track colors, and
effect color params stay solid `#rrggbb` strings.

### Paint

`packages/editor-core/src/paint.ts` defines JSON-serializable fills:

- `PaintSolid` — `{ type: "solid", color: "#rrggbb" }`
- `PaintLinear` — `{ type: "linear", angle: number, stops: PaintStop[] }` (CSS-like degrees)
- `PaintRadial` — `{ type: "radial", stops: PaintStop[] }` (centered in bounds)
- `PaintStop` — `{ offset: 0–1, color: "#rrggbb", opacity: 0–1 }`

`normalizePaint(input, fallback)` accepts a `Paint`, a legacy `#hex` string, or partial
objects and returns a valid `Paint`. `solidColor(paint)` picks a single RGB for WebGL
clear / DOM chrome that cannot gradient. `sequenceClearColor` uses `solidColor` (or
transparent); `sequenceBackgroundPaint` preserves gradients for the GPU compositor.
Canvas/compositor apply via `apps/web/lib/paint.ts` (`applyPaint`, `paintCssBackground`,
`rasterizePaint`). Text and shape rasterizers call `applyPaint` over the item bounds.
Sequence backgrounds: solid clears with `gl.clearColor`; linear/radial clear transparent
then upload a fullscreen 2D gradient before layers. Animating gradient stops as
keyframes and midpoint easing diamonds are out of scope for v1.

### Sub-sequences

`project.sequences` stays a flat list. Nesting is by reference: a parent timeline places a
`TimelineItem` with `kind: "composition"` and `sequenceId` pointing at another sequence.
Each `Sequence` stores independent output settings: `width`, `height`, `frameRate`,
`sampleRate`, `background` (`Paint | string`), and `transparentBackground`. When
transparent, nested compositions clear to alpha so only their layers cover the parent.
While that sequence is the active edit target (Timeline player and Vector stage), a CSS
`transparency-checkers` grid paints behind the display canvas so the frame is visible;
it is not drawn into compositor pixels, nested composition layers, or export. The Properties tree
shows these fields for the active sequence (nothing selected) and as a Nested sequence
group when a composition clip is focused.
Composition items keep the same transform, opacity, effects, keyframes, and audio fields
as ordinary clips, so nested sequences can be animated and filtered like media. Player
selection handles size composition items from the nested sequence’s `width` × `height`
(not a media runtime asset).

`SequenceAsset` (`kind: "sequence"`, `sequenceId`) appears in the media browser. Creating
**New Sequence** (browser context menu) asks for a name in the command palette, then adds
both a sequence and a `SequenceAsset` in the current folder.
**Add to new sequence** on a timeline selection nests the selected clips
into a new empty sequence (relative timing preserved), removes them from the host,
replaces them with one composition clip, and opens the palette name field for that
sequence. Dragging a sequence asset onto the timeline
places a composition item; placing a sequence inside itself (directly or via nesting) is
rejected by `wouldCreateSequenceCycle`. Deleting a `SequenceAsset` removes the linked
sequence and every composition item that referenced it.

Session navigation uses `sequenceOpenTabs` (ordered open subsequence tabs) plus
`playheadBySequenceId`. `selectRootSequence` is always `project.sequences[0]` (Main).
By default no subsequence tabs are open; editing Main shows only the sequence name in
the timeline header. `openSequence` activates a sequence and, for any non-Main sequence,
appends a tab if it is not already open. `closeSequenceTab` closes a subsequence tab
(Main cannot be closed). `reorderSequenceTabs` rearranges open subsequence tabs; Main
stays fixed as the first tab in the UI. `popSequence` closes the active subsequence tab.
Double-clicking a sequence in the browser or a composition clip on the timeline opens it
as a tab beside Main. The timeline tab strip (same pane-tab styling as Media / Effects)
appears only while at least one subsequence tab is open; tabs are closable and
draggable except Main. Escape (while the timeline pane is focused and a subsequence is
active) closes that tab. The compositor recursively paints nested sequences into
offscreen layers (depth-capped, cycle-guarded) so parent effects apply to the nested
result. While scrubbing, incomplete nested frames (layers still decoding) keep the
last-good composite instead of adopting partial nests, which avoids layer flicker;
playback is unaffected. Playback audio flattens active composition trees and mixes
nested audible clips with parent gain/mute/pan.

Persisted times are integer `MediaTime { ticks, timebase }`; UI/decoder boundaries use
`secondsToTime` and `timeToSeconds`. Frame rates are rational values.

`validateProject` is shallow. It verifies the top-level object, exact schema version,
ID/name/revision, arrays, and settings, but not nested tracks/items/references or
numeric invariants. Archive input is therefore only partially validated.

### Store-only state

`EditorState` contains the project plus:

- `session`: active sequence, `sequenceOpenTabs` / `playheadBySequenceId` for nested-sequence
  tab navigation, selection/focus (including `focusedTrackId`), tool, playhead, timeline zoom/scroll,
  snapping, optional canvas rulers (`showRulers`, mirrored from `project.settings.showRulers`), canvas
  guide lines (`canvasGuides`), canvas view (`canvasZoom` / `canvasFit` / `canvasPan`), gesture preview,
  selected keyframe IDs, playback state and resolution;
- `runtime`: hydration/dirty/capabilities/storage/engine/jobs/errors/notifications;
- `preferences`: shortcuts, layout, `browserView` (`grid` | `tree`, default `tree`), and
  recents; and
- `canUndo`/`canRedo`.

Only project commands are undoable. `updateSession`, `updateRuntime`, and
`updatePreferences` are immediate shallow patches. The app does not persist the store's
runtime/preferences objects; panel layout has its own storage path.

Applying Project Settings updates project defaults only. Each sequence keeps its own
width, height, frame rate, sample rate, background color, and `transparentBackground`
flag (edited in the Properties panel). New sequences copy those fields from the active
sequence (and default to a transparent background so nested use does not plate over the
parent). A project frame-rate change still stops playback and quantizes the playhead;
player timecodes and the transport FPS label read the active sequence rate rather than
assuming 25 FPS; frame stepping, playback quantization, and export use that same value.

### Runtime media

`MediaWorkflowProvider` keeps `Map<assetId, RuntimeAsset>`. A runtime asset contains the
browser `File`, object URL, duration/dimensions, optional video/GIF frame source, and an
optional JPEG data-URL thumbnail. The project stores only serializable media metadata
and a logical `StorageRef`.

## Commands and history

Read with `useEditorSelector`; mutate with `useEditorStore`. Never mutate a project in
place.

| Area      | Commands                                                  |
| --------- | --------------------------------------------------------- |
| Project   | `project/rename`, `project/settings`                      |
| Assets    | `asset/add`, `asset/remove` (recursive for folders), `asset/rename`, `asset/move` (parent must be a folder or root; cycles rejected), `asset/update-graphic` |
| Sequences | `sequence/add`, `sequence/remove`, `sequence/update`      |
| Tracks    | `track/add`, `track/remove`, `track/update`               |
| Items     | `item/add`, `item/remove`, `item/update`, `item/move`     |
| Editing   | `item/trim`, `item/split`, `item/slip`, `item/roll`       |
| Effects   | `effect/add`, `effect/remove`                             |
| Markers   | `marker/add`, `marker/update`, `marker/remove`            |

`dispatch` applies one command. `transaction` validates against a working copy and
commits all or none as one history entry. Adjacent `dispatch` and `transaction` entries
sharing `mergeKey` preserve the first before-snapshot and newest after-snapshot.
`transaction` also consumes an open `preview` as its before-snapshot, matching `dispatch`.
Pointer gestures use a unique merge key per gesture, so continuous updates form one undo
step without merging later moves or resizes into it. A durable command increments revision, updates `updatedAt`, marks
dirty, clears redo, and optionally emits `project-changed`.

`preview`/`cancelPreview` can temporarily replace/restore the project, but current
timeline/player gestures mostly dispatch merged commands or keep local gesture state.
Locked tracks and missing entities are checked, but validation is not exhaustive. App
callers often ignore `Result`; new UI should surface meaningful failures.

Selectors cover project, active sequence, ordered tracks, visible items, selection,
focused item, focused track, destination track (the focused unlocked track, else the
first unlocked track), asset tree, browser view preference (`selectBrowserView`),
asset children/path helpers (`selectAssetChildren`, `selectAssetPath`), descendant
collection (`collectDescendantAssetIds`), sequence range, and coarse job status.
`useEditorSelector` subscribes through the store's selector equality (default
`Object.is`). `getSnapshot` is memoized on the current store state object so selectors
that allocate (such as a sorted copy) do not trip React's cached-snapshot check. When
the store changes, the previous selection is reused if the equality function says it is
unchanged. An optional second equality function can ignore fields such as playhead. The
menubar selects project, undo flags, and individual session fields instead of the whole
store. `selectProjectTree` reuses a sorted list for the same assets array (folders
before media, then `order`, then `name`).

## Shipping persistence and project lifecycle

### Startup

On mount, `MediaWorkflowProvider` parses project JSON from `bramble:recent-project:v1`
in `localStorage` and loads it without `validateProject`. Every later project update
rewrites that key. It also keeps up to ten validated project snapshots in
`bramble:recent-projects:v1`. File > Recent Projects lists those snapshots and can
reopen one while rebuilding its available runtime media from IndexedDB.

Original `File` objects live in IndexedDB database `bramble-media-v1`, object store
`files`, keyed by asset ID. On recovery the app rebuilds object URLs, decoders,
metadata, and thumbnails. Missing files are skipped; their project assets are not marked
missing.

This is not the core `BrowserProjectRepository`, OPFS, autosave, or object-URL registry
flow. Those are available but unwired.

### New project and import

The New dialog edits name, dimensions, frame rate, sample rate and background.
`makeProject` adds the first sequence/tracks. Creating loads it, disposes current
runtime media, imports chosen files, and places them 0.25 seconds apart.

Media enters through menu/browser inputs, browser drop, timeline drop, system-clipboard
paste (browser or timeline focus), or New Project.
For each file the workflow:

1. creates a video/GIF frame source or probes with image/audio DOM elements;
2. may use an application alert dialog to offer matching an empty project's
   dimensions/frame rate to the first visual file;
3. creates an asset ID and saves the `File` in app-specific IndexedDB;
4. creates an object URL and thumbnail;
5. dispatches a ready `asset/add` with metadata and optional `parentId` (folder or
   root; browser import/drop pass the current folder); and
6. decodes any audio track into 100 peak-amplitude samples per second; and
7. updates the runtime map.

`MediaWorkflowProvider` also exposes `createFolder`, `moveAsset` / `moveAssets`,
folder-aware `removeAsset` / `removeAssets` (recursive descendant cleanup, batched
undo), and `patchItem` (syncs linked graphic content across instances) for the browser
and properties/player editors.

Video metadata width/height come from Mediabunny display size (pixel aspect and
container rotation applied). Matching project settings to a phone portrait clip
therefore sets a portrait sequence. Decoded preview/export frames bake that same
rotation into pixels so the timeline compositor stays upright; raw `VideoFrame`
bitmaps alone ignore rotation and used to appear sideways or stretched.

There is no OPFS write, hashing/deduplication, durable artifact generation, or complete
codec probe. Double-click appends to the focused unlocked track, or the first unlocked
track if none is focused; timeline drop places at the pointer. System-clipboard paste of
importable media (images, video, audio, SVG) while the timeline is focused places clips at
the playhead: onto the focused track row when that row has DOM focus; otherwise onto the
first empty unlocked track, creating a new track when none is empty. Browser-focused paste
imports without placing clips. Every track accepts audio, video, and still media. Clips get the asset
duration (or five seconds), source range, centered default transform, unity playback
rate, and default audio controls.

### Save/open package

Save creates an uncompressed `.bramble` ZIP:

```text
project.json
media/<assetId>/<sanitized original filename>
```

`project.json` contains a private manifest with `format: "bramble"`, version `1`, the
project, and media entries. Every media asset must have a recoverable file or save
fails.

Open supports a Bramble ZIP or raw JSON. ZIP validation checks manifest marker/version,
shallow project shape, media membership/path, and that every project media asset is
packaged. Files are restored to app IndexedDB. Raw JSON has no media; it can recover
media only if matching IDs already exist locally.

The picker accepts `.skx`, but the shipping reader does not implement the core `.skx`
manifest. Such a file works only if its bytes are a supported Bramble ZIP or compatible
raw JSON. Do not equate `.skx` and `.bramble` without implementing conversion.

## Editor surfaces

### Browser

Hierarchical media bin with folders, imported media, and graphic components. Grid view
shows the current folder’s children (folders first) with a breadcrumb trail from Media
root; double-click a folder to open it, or drop assets/OS files onto a folder card,
breadcrumb segment, or the current folder surface to move/import there. Tree view lists
the full hierarchy with expand / collapse; drop onto a folder row or the Media root row
to move. View mode is `preferences.browserView` (`grid` | `tree`, default `tree`),
toggled from the pane header alongside New folder and Import; those icon buttons use the
same shadcn tooltips as the timeline tool rail (`side="bottom"`). New folders use `asset/add` with
`kind: "folder"` via `MediaWorkflowProvider.createFolder`; moves use `asset/move` via
`moveAsset` / `moveAssets`. Import/drop and the import button place media into the
current folder (grid) or root when the target is Media.

Graphic components (`GraphicAsset`, `kind: "graphic"`) appear automatically when the
user adds text, shapes, or drawings with the existing tools. Each creation is its own
browser file. Dragging a graphic (payload `application/x-skx-asset`) onto the timeline
places another linked instance that shares the same `assetId`; editing text/shape/
drawing content (or renaming the component) updates every instance through
`patchItem` / `asset/update-graphic`. Transform, timing, and opacity stay per instance.
Double-clicking a text or shape graphic adds an instance at the playhead destination.
Double-clicking a drawing, a vector graphic, or an SVG opens that file in the Vector
workspace (right-click also offers Edit vectors, plus Add to timeline). Opening a drawing
migrates it to a vector graphic (`graphicKind: "vector"`) and retargets timeline items
that used the drawing. Opening an SVG parses it into `MediaAsset.vectorScene` and, on
edit, writes the markup back to the media blob so timeline playback and export keep the
existing SVG raster path. Deleting a graphic removes it and
every timeline item that references it. Media cards still use `application/x-skx-asset`
for clips; folders are not placed on the timeline. Dragging a multi-selection of browser
items moves them between folders in one undoable transaction.

Selection matches desktop file browsers: click replaces the selection, Cmd/Ctrl-click
toggles, Shift-click selects a contiguous range from the anchor through the clicked
item (grid order or visible tree order), and dragging on empty list space draws a
marquee (Shift/Cmd/Ctrl keeps the previous selection and adds hits). Clicking empty
space clears the selection. The subtitle shows how many items are selected.

Pasting an image (or other importable media) from the system clipboard while the
browser pane is focused imports it into the bin root only. Double-clicking a media card
selects that source in the player’s Preview tab; double-clicking a sequence card opens
that sequence in the timeline; timeline placement remains available by
dragging the card onto a track or onto the empty area below the last track, which
creates a new bottom track. Right-click on empty space, a media/graphic/sequence card, or a folder opens a context menu for
new folder, **New Sequence**, import, open, rename, move to Media, preview (media), add to timeline
(graphics/sequences), cut/copy/paste/duplicate, or delete (including bulk delete of the current
selection). Cut/copy/paste/duplicate also use the shared Edit shortcuts (`⌘X` / `⌘C` /
`⌘V` / `⌘D`) when the browser pane is focused: copy stores the selection, cut stores it
for a move on paste, paste duplicates into the current folder (or moves on cut), and
duplicate immediately clones selected roots (folders include their contents; media files
are re-stored under new IDs; graphics become independent components). New folder opens
the command palette with “Untitled Folder” selected so typing replaces it.
Renaming opens that same field (sequence rename also updates the linked
`Sequence` and composition clip names). Deletion opens a palette confirm (Cancel, then
a red Delete) before `removeAssets`
deletes roots in one transaction (folder delete is recursive) and removes every timeline
item that references any removed asset id, plus linked sequences / composition clips for
`SequenceAsset`s. Graphic assets need no packaged binary files.
Model media without recovered runtime files are absent.

The player pane still uses tab chrome:
compact `text-xs` labels, a `bg-background` tab bar, and a
borderless `bg-card` fill on the active tab so it joins the panel below. The browser
pane itself is `bg-background` with a `bg-card` fill for the media list. Clip transitions
are fully disabled (`TRANSITIONS_ENABLED = false` in `packages/editor-core/src/transitions.ts`):
they are not listed in the browser, cannot be placed on the timeline, and the Properties
Transitions grid is hidden. Existing transition items and legacy `transitionIn` /
`transitionOut` metadata are stripped from the active sequence when the timeline mounts.

### Timeline

Renders ordered mixed-media tracks/items and sequence markers on a Premiere-style
timecode ruler and handles playhead scrubbing, selection, multi-move, source-bounded
trimming, Shift-stretching, snapping, track drops, zoom, track creation, split/delete,
text/shape insertion, and pointer/pen tool activation. The sticky ruler (`h-8`) shows
SMPTE labels (`00:00:00:00` via `formatTimecode` / sequence fps) centered on major ticks
along the top, zoom-adaptive sparse major / minor / micro ticks along the bottom
(`buildTimelineRulerTicks` in `lib/timecode.ts`; roomy min pixel gaps so ticks do not
comb), and a muted baseline under the ticks. The sticky ruler header also
shows the active sequence name, or a clickable breadcrumb when nested sequences are
open. Composition clips use a dashed border; double-click opens the nested sequence.
Clip context menus include **Add to new sequence** (nests the selection) and **Open
sequence** for composition clips. Escape while the timeline pane is focused pops one
sequence level after clearing any selection. Layout is a left tool rail, the scrollable
track pane, and a full-height stereo audio meter on the right. The current-time
indicator is a primary-colored downward triangle seated on the ruler baseline (below
the timecode labels) with a 1px vertical line through the tracks. It stays above clips
and ignores pointer hits so ruler and clip gestures stay reliable.
Playhead seeks quantize to the active sequence frame rate; with snapping enabled they
also magnet to markers and clip edges. Markers are small colored flags on the ruler
only. Clicking a flag without dragging seeks to it; dragging past a few pixels moves
the marker. Markers expose rename, color, and delete actions in their app-owned context
menu, which explicitly suppresses the native browser menu on the ruler's native
capture-phase event when the pointer is within 12 pixels of a marker. Clip moves and
trims snap to markers. While a clip move, trim, or media/transition drop preview is
actively snapped, a magenta vertical guide line draws through the timeline at the snap
target (clip edge, marker, playhead, or sequence start), matching the player canvas snap
style. Hold Alt/Option during trim and media/transition drop previews to temporarily
ignore snapping (and hide the guide) without turning View > Snapping off. Holding
Alt/Option while dragging a clip (or a multi-selection) duplicates instead of moving:
originals stay put, a copy ghost follows the pointer (copy cursor), and drop commits
`item/add` clones at the preview time and track — including onto a held `New track`
gap. Snapping still applies to that duplicate drag. The pointer returns the editor to
selection mode and is bound to `V`. The text tool uses `T`, square creation uses `R`, circle creation uses `O`, and
the drawing tool uses `D`. The text tool button/`T` and the shape menu (and `O`/`R` for
circle/square) arm placement tools; click or drag on the player canvas to place them
(see Player). Snapping considers
playhead and clip boundaries. Commits use
commands/merge keys; selection/playhead use session state. Each track row is keyboard-
focusable (`tabIndex={0}`) and stores `session.focusedTrackId` on pointer-down or focus.
The focused track keeps an inset primary ring after DOM focus moves away (for example
into the menubar) so paste still has a destination. The full track header is the
drag target for ordering and does not display a separate drag-handle icon. Headers expose
hide / mute / lock toggles (persisted `Track.visible`, `Track.muted`, `Track.locked`) and
deletion; the last track cannot be deleted. Hide removes the track from the player
composite (lanes dim in the timeline). Mute silences the track in playback and export
audio. Lock blocks dragging clips onto or off the track (and trims / media drops on it);
`item/add`, `item/remove`, and `item/move` already reject locked tracks in the core.
Deleting a track that still has clips opens a command-palette confirm
(“Are you sure…?”, Cancel, then a red Delete); empty tracks delete immediately, and holding Shift skips the confirm
from either the header trash button or the context-menu item. Right-clicking a track
header opens a context menu for renaming in the palette name field, choosing a
persisted track color, moving it up or down, or deleting it (same confirmation rules).
The command palette’s Tracks list (Sequence > Manage Tracks…) repeats rename, color,
hide, mute, lock, and delete for a chosen track. `Track.color` is stored on the track.
Tracks that were saved without one receive the palette color for their current order
when the project loads (and again if the timeline still finds any missing), so the
accent moves with the track instead of staying on the top row. New tracks store the
next unused palette color. That value tints the track's clips and appears as a short
rounded vertical accent bar on the left of the track header (content-height only,
not a left border), beside a slightly larger track title and the hide / mute / lock /
delete controls. Track rows keep their persisted `Track.height` (default 72px,
clamped between 40px and 160px) instead of shrinking to fill the pane. When the rows
exceed the timeline viewport, the pane scrolls vertically; the time ruler stays sticky
at the top. Track headers use a sticky left `w-36` column. The playhead line is positioned against the full-height track
stack (`HEADER` + time × pps) so it continues through every track while scrolled, with
the triangle sticky at the bottom of the ruler (under the labels). Both use the theme
`primary` color (same token as the
Controls playhead). Timeline content width is locked to `HEADER + duration × pps` with
`overflow-x-clip` so centered ruler labels / abspos chrome cannot widen scrollable
overflow past the zoom scrollbar’s `contentSize` (which tracks duration only). A
Premiere-style zoom scrollbar (`zoom-scrollbar.tsx`) sits under the
track pane (not under the audio meter): drag the thumb to scroll horizontally; drag
either end circle to resize the visible time window (updates `session.timelineZoom` and
scroll, clamped 0.5–4×). Clicking the track jumps the window. Native scrollbar chrome is
hidden via `.skx-zoom-scroll` (wheel and programmatic scroll still work). Wheel /
trackpad: horizontal deltas pan time, vertical deltas scroll tracks. Cmd/Ctrl+scroll or
trackpad pinch zooms toward the pointer (`lib/wheel.ts`) and `preventDefault`s so the
browser does not page-zoom. Dragging the top or bottom edge of a track header (the left
controls column only, not the clip lane) updates that track's height through merged
`track/update` commands. Double-clicking either handle restores the default 72px height.
Resizing from the top also shifts vertical scroll so the track's bottom edge stays put.
The scrollable timeline pane uses a focus border at its viewport boundary so sticky and
positioned timeline content cannot obscure its focused state. Dropping at the top creates
a new first track. Dropping a browser media card or OS files onto the empty area below
the last track immediately creates a new bottom track (highest `order`, composited behind
existing tracks) and places the clip at the horizontal drop time. Holding a drag for
250 ms near a track boundary reveals a compact primary-colored `New track` insertion
target (inactive insertion slots collapse to zero height so track rows share borders);
dropping on that gap creates the track at that order (including sequence/composition
assets from the media browser — same path as media/graphics). Browser and file drags decide that gap from pointer Y against track boundaries, and
once the strip is open they stay on it while the pointer is inside the slot. That
avoids HTML5 `dragLeave` on the collapsed hit target, which was cancelling the reveal
and flickering the place ghost. Drop no longer requires the reveal latch to still be
set. New tracks are inserted by their visible index, and browser drops preserve the
horizontal drop time rather than placing clips at zero (sequence assets use nested
`sequenceDuration` for snap length). The same between-track 250 ms hold applies when
clips (including composition items) are already being pointer-dragged in the timeline:
the `New track` target appears after the delay; releasing over a `data-new-track-index`
gap still inserts even if the hover latch was cleared.
Insertion index comes from one `data-timeline-track` row per track (lanes use
`data-timeline-lane` for time X so the ghost does not jump by the sticky header width).
While the insertion target is shown, source clips hide and compact name ghosts preview
placement on the new-track strip. After the target appears, releasing creates a track at
that order and moves the dragged selection into it while preserving relative timeline
offsets. New tracks become the
focused paste destination. Top-of-list and empty bottom drop zones still reveal
immediately.
Track reordering uses `dnd-kit`'s sortable pointer and keyboard sensors, closest-center
collision detection, and vertical sorting transforms. A modifier locks the active row to
the vertical axis. The dragged full row follows the pointer vertically while neighboring
rows animate out of its way before the normalized order is committed; there are no
separate reorder buttons or displayed track-order numbers. Clip
cards keep a height-locked 16:9 thumbnail at the left of the name and duration. The
thumbnail sits in an overflow-hidden frame so it cannot paint outside the clip.
Clip fills mix
the track color into `--background` using `--timeline-clip-fill` (and
`--timeline-clip-transition-fill` for transition items). Dark themes keep a light tint
with white name, duration, and waveform ink; light themes use a stronger mix and
`--foreground` ink so labels and waveforms stay readable on pastel cards. The still is
stacked behind the waveform; clip name and duration stay above both. Moving a clip to
another track keeps that same face on the destination ghost (thumbnail, name, duration,
and waveform) instead of a "Moving clip" placeholder. Clip moves start only after the
pointer travels a few pixels, so a click selects without nudging the clip.
Right-clicking a specific clip selects it and opens a context menu for splitting at the
playhead, duplicating after itself (then focusing the copy and seeking to its start), enabling/disabling, muting/unmuting when it has
audio controls, separating embedded audio, merging a selected video/audio pair,
or deleting it. When the right-clicked clip is part of a multi-selection, the menu
also offers **Split all clips at playhead** (splits every selected clip whose range
contains the playhead; same as Clip > Split / `⌘K`) and **Stagger clips…** (opens a
dialog for a seconds offset and forwards/backwards direction). The offset field steps
by 0.01 seconds (minimum 0.01) so values such as 0.01 and 1.00 are valid native
number-input steps. Stagger orders the
selection top-to-bottom by track, then left-to-right by start time; the first clip
stays put and each following clip moves by `index × offset` (clamped at time 0).
Stagger is also on the Clip menubar and `⌘⇧G` / Ctrl+Shift+G. **Move to Start of
Track** (`⌘⇧←` / Ctrl+Shift+Left) packs each selected clip left on its own track: it
lands at time 0 when that span is free (jumping over later clips that do not block the
start); if another clip already occupies the start, it abuts the end of that clip, or
the next gap that still fits, and never overlaps. Several selected clips on one track
are packed left-to-right so they stay in order. Locked tracks and transition items are
skipped. The action is on the Clip menubar and in the command palette, not the clip
context menu. Right-clicking an
already-selected clip preserves the current multi-selection so pair operations and
multi-clip actions remain available. Shift-drag on empty track space draws a marquee
selection over clips (same intersection pattern as the media browser); Cmd/Ctrl+Shift
keeps the prior selection and adds hits. Plain empty-track drag still clears
selection and seeks. Audio and video assets with a
decodable audio track show a waveform made from the actual decoded channel peaks at 100
samples per second. The waveform maps through the clip source range and playback rate,
and redraws immediately when clip volume or mute changes. Each waveform column evaluates
the clip's volume curve at that local timeline time, including the selected easing, so
keyed fades and spring changes are visible directly in the waveform amplitude. Normal
trims cannot expose source time before zero or after the asset duration. Holding Shift
while trimming fixes the source range and derives a playback rate from the new timeline
duration. Text, shapes, drawings, still images, and SVGs free-stretch on ordinary edge
drags (same retiming as Shift-stretch) because they are not bound to a timed media
window; video, audio, and GIF clips still require Shift to stretch past source bounds.

Clip transition functionality is disabled. `TRANSITIONS_ENABLED` gates creation, drag
placement, auto-transition, compositor/export fades, and the Sequence > Auto Transition
menu item (removed while disabled). Opening a sequence strips any leftover
`kind: "transition"` items and clears clip `transitionIn` / `transitionOut` metadata
via transient commands. Playback and export treat every clip at full opacity/volume with
no transition pairing. The model and library code remain so the feature can be re-enabled
later by flipping the flag.

Clip automation envelopes are no longer drawn on the main timeline. Keyframe editing
lives in the Controls panel (`panels/effects.tsx`). Delete/Backspace and the timeline
trash action still delete selected keyframes before falling back to selected clip
deletion. Empty property curves are removed automatically.

Keyframe ids are stable `item|path|seconds` tokens rounded to microseconds. Keyframe
selection is session state shared with the Controls panel: while a property has a
selected point, edits to that property update the selected point even if another
playhead-based target would otherwise be inferred. The Controls add/remove diamond
reflects whether a keyframe exists at the playhead only (selection does not move that
indicator). Clicking empty space on the Controls clip timeline or its ruler seeks and
clears keyframe selection. Dragging across empty Controls timeline space draws a marquee
(same pattern as the media browser): every keyframe diamond intersecting the rectangle
joins the selection; Shift/Cmd/Ctrl keeps the prior selection and adds hits. Clicking
empty track space on the main timeline clears clip and keyframe selection (Shift-drag
there marquees clips instead; see Timeline above).

### Browser pane

The left column uses **Media** and **Effects** tabs (`panels/browser-pane.tsx`), matching
the player / properties tab chrome.

**Media** is the existing media bin (`panels/browser.tsx`).

**Effects** (`panels/effect-browser.tsx`) is a searchable category tree of video effect
definitions from `@workspace/renderer` effects, styled like the media browser tree (folder chevrons,
compact rows, selection ring). Categories start collapsed; effect rows are indented
under their folder with a per-effect Lucide icon from `packages/renderer/src/effects/effect-icons.ts`. A
header icon toggles expand/collapse all (search still auto-expands matching categories).
Each definition lives in its own file and registers in `packages/renderer/src/effects/registry.ts`. Built-in effects: Gaussian Blur, Sharpen, Brightness /
Contrast, Exposure, Saturation / Vibrance, Hue Shift, Levels, Temperature / Tint,
Invert, Chromatic Aberration, Wave Warp, Twirl, Vignette, Grain, Pixelate, Glow, and
Chroma Key. Rows are draggable (`application/x-skx-effect`).
Drop onto a timeline clip or anywhere on the properties pane (with a focused non-transition
item) runs `effect/add`, adds the effect as a tree group, and focuses Controls.
While dragging an effect over the timeline, empty-track / new-track drop zones do not show a
media place ghost; the hovered clip gets a primary ring highlight (`effectDropTargetId`)
instead. Effects only apply when dropped on a clip (or the properties pane).

### Properties

The properties pane mirrors the player tab pattern with **Properties** and **Controls**
tabs (shared `Tabs` / `TabsTrigger` chrome: compact labels, `bg-background` bar,
borderless `bg-card` active fill). Both tabs mount the same Premiere-style tree from
`panels/effects.tsx` (`EffectsPanel`), driven by one property schema.

**Shared tree.** Collapsible groups and leaf rows (label + value control). Applied video
effects appear first as groups (auto-expanded) with enable/disable and delete, then
kind-specific groups: Text, Shape, Drawing, Audio, Alignment, Motion, Opacity, Crop,
Transitions (when `TRANSITIONS_ENABLED`), and Sequence / Nested sequence settings.
Animatable leaves use scrubbable numbers/colors/booleans. Non-animatable leaves cover
the former Properties-only UI: text content (`PcTextArea`), font family (`FontPicker`),
weight/sizing selects, text align / vertical align / canvas Alignment / Flip button
groups, mute, separate audio, and sequence name/size/rate/background fields. Font family
uses a searchable popover listing system fonts plus the bundled Google Fonts catalog
(~1950 families in `data/google-fonts.json`); weight options filter to cuts available for
the selected family. Weight/sizing and easing Selects follow the shared Select label
rule (`items` + `SelectValue` lookup) so the closed trigger shows names (Bold,
Automatic) rather than stored values (`700`, `auto`). Opacity is presented 0–100
(stored 0–1); volume 0–200% (stored 0–2).
Audio-only clips omit transform/crop/alignment. Alignment uses each item's scaled,
rotated bounds against the active sequence canvas. Flip Horizontal / Vertical (`⇧H` /
`⇧V`) negate `transform.scale.x` / `.y` (and matching scale keyframes). Changes use
`item/update` (or `sequence/update` + rename side effects for sequence fields) with a
per-item merge key.

**Properties** (`mode="static"`): tree-only layout — full-width rows (borders and values
reach the right with `pr-4` inset), compact value fields, no stopwatches, keyframe
diamonds, ruler spacer, or right-hand clip timeline. Header shows item name + kind, or
sequence settings when nothing is selected. If a path is already animated, editing still
upserts a keyframe at the playhead; unanimated paths stay static.

**Controls** (`mode="animated"`): same tree plus stopwatch / diamonds on animatable
leaves and a clip-scoped keyframe timeline on the right. The clip timeline ruler matches
the sequence timeline (`h-8` / 32px): SMPTE `00:00:00:00` via `formatTimecode`, sparse
major/minor/micro ticks from `buildTimelineRulerTicks`, labels centered on majors, and
the playhead triangle on the baseline under the labels. The ruler is `sticky top-0`
inside the keyframe scroller (content no longer uses `overflow-hidden`, which blocked
sticky); the property-tree spacer is sticky too, and vertical scroll is synced between
tree and lanes so rows stay aligned while the ruler stays visible. At 1× zoom the clip
duration fills the panel width; the same Premiere-style zoom scrollbar under that
timeline pans and zooms the keyframe lanes (local zoom 1–32×, reset when the focused
clip changes). The keyframe column uses `w-0 min-w-0 flex-1` plus content width locking
so the lane/ruler width cannot expand the panel past the scrollbar. Native scrollbars
are hidden (`.skx-zoom-scroll`). Wheel matches the sequence timeline: horizontal deltas
pan time, vertical deltas scroll lanes (and the property tree), and Cmd/Ctrl+scroll or
pinch zooms toward the pointer.
Empty selection shows “Select a clip…”. Toggling the stopwatch on seeds a keyframe at the
playhead (`enablePathAnimation`); toggling off bakes the playhead value and clears that
path (`disablePathAnimation`). Only stopwatch-on properties record further edits.
Diamonds select/drag to retime; double-click seeks. When keyframes are selected, an
Easing select in the header applies the same interval rules as before (`Mixed` when
values differ). The timeline uses `user-select: none`. Dropping an effect onto the pane
(or properties chrome) runs `effect/add` and focuses Controls. Playback, canvas
compositing, exact-frame rendering/export, and live audio volume evaluate the same
property curves (including effect parameters).

### Video effects (`packages/renderer/src/effects`)

Effect definitions are one file each under `packages/renderer/src/effects/` and export an
`EffectDefinition` (`id`, `name`, `category`, `version`, `parameters`, optional
`toCanvasFilter` / `applyPixels`). Parameter types are `number`, `color`, or
`boolean` (checkbox in Properties and Controls). Register new effects in
`registry.ts`. The live Timeline compositor applies all built-in effects as
**WebGL2 shader passes** via `packages/renderer/src/compositor/effect-pipeline.ts`: Gaussian Blur,
Sharpen, Brightness/Contrast, Exposure, Saturation/Vibrance, Hue Shift, Levels,
Temperature/Tint, Invert, Chromatic Aberration, Wave Warp, Twirl, Vignette, Grain,
Pixelate, Glow, and Chroma Key. Legacy `toCanvasFilter` / `applyPixels` /
`chroma-key-gpu.ts` helpers remain for tooling and fallbacks but are not on the hot
preview path. Chroma Key exposes key color, tolerance, softness, and spill
suppression. Grain is animated with a time uniform; Glow thresholds bright areas,
separable-blurs them, and composites back.

Effect color parameters use `PcColor` with `modes={["solid"]}` so chroma keys and
similar stay single hex values. Content fills (text, shape, sequence background) allow
gradients; see Paint above.

### Player/compositor

Painting is owned by `SequenceCompositor` (`packages/renderer/src/compositor/`), not by React.
The player mounts a display `<canvas>`, constructs the compositor, and calls
`setConfig` / `setPlayhead(time, mode)` when the sequence, assets, resolution, or
playhead change. Modes are `scrub` | `play` | `exact`. Config `background` /
`sequenceBackgrounds` accept `Paint | string` (transparent CSS for clear sequences).
The compositor:

1. Builds an ordered draw list (`scene-builder.ts`) from visible tracks/items.
2. Clears with the sequence paint (solid `gl.clearColor`, or transparent + fullscreen
   gradient raster for linear/radial).
3. Paints video via `VideoElementPreview` on scrub/play; exact/export uses
   `VideoFrameSource` / `AnimatedImageFrameSource`. Still images are sampled from
   their decoded bitmap. SVG stills are rasterized again at the layer's current
   pixel size (`svg-raster.ts`), including transform scale and playback resolution,
   so scaling one up stays sharp instead of stretching the intrinsic bitmap.
   Export waits for that raster before `renderExact` reads the frame.
4. Rasterizes text/shape/drawing layers to textures (`layer-raster.ts`) with
   `applyPaint` for fills/strokes.
5. Runs GPU effect passes, composites layers into a presentation FBO, and blits to
   an offscreen WebGL2 canvas then to the display 2d canvas. Transparent sequences keep
   alpha in that blit; the player canvas CSS checkerboard is display-only.
6. Keeps a **last-good presentation buffer** (`presenter.ts`) only for empty cold
   paints; any painted media (including drifted video-element frames) is adopted.

Text is laid out by `text-layout.ts`: `auto` sizing measures the content box from font
metrics; `fixed` wraps to `boxWidth`/`boxHeight` with horizontal and vertical alignment.
With the shape or text tool armed, the canvas accepts click/drag placement (rubber-band
preview) instead of selection gestures. Resizing a text item on the canvas converts it to
`fixed` sizing and updates the box dimensions without changing font size via scale.
Audio-only clips can be focused from the timeline but do not render canvas transform
controls or participate in canvas transform gestures.

Multi-select on the canvas uses the same `selectedItemIds` as the timeline. Click
replaces the selection; Shift/Cmd/Ctrl-click toggles. Clicking a clip that is already
part of a multi-selection keeps the group. Dragging empty canvas space marquees
axis-aligned bounds of clips visible at the playhead (Shift/Cmd/Ctrl adds to the
current selection); a click without a drag clears the canvas/timeline selection.
Two or more selected clips that are on-screen at the playhead share one
axis-aligned transform box (`lib/canvas-align.ts`): drag moves them together, handles
scale them from the opposite edge (Shift for free aspect, Alt from center). Right-click
the canvas for **Align**: **Align in column** shares the average X, **Align in row**
shares the average Y, and **Equalize spacing** (three or more) sets consecutive edge
gaps to their average along the dominant axis without changing that alignment. Hovering the space between consecutive selected clips shows that pair’s edge
distance in sequence pixels (along the longer axis of the selection). Clicking the
number edits the gap; the typed value is applied to every consecutive pair.

The player has Timeline and Preview tabs. Timeline contains the sequence compositor and
its transport controls. Preview is black until browser media is double-clicked, then
shows the source asset at its intrinsic resolution and aspect ratio. Video and animated
media playback uses the source element's native timing, independent of sequence settings.
Active tabs use the shared borderless `bg-card` fill on a `bg-background` bar, with no
underline; the Timeline panel aligns directly with its active tab and uses a square
top-left corner while the remaining panel corners are rounded.

The menu bar’s far right holds a small icon-only segmented control (`SegmentedControl` in
`packages/ui`): Editor (`ClapperboardIcon`) and Vector (`PenToolIcon`). The track uses
`bg-muted` and the active tile uses `bg-card`, both `rounded-sm` like the rest of the
app. Icons are 12px inside 20px tiles. Labels are tooltips.
`workspace` (`"edit" | "vector"`) lives on `MediaWorkflowProvider` next to `vectorAssetId`.
Switching is `view.editorWorkspace` and `view.vectorWorkspace` (`⌘⌥E` and `⌘⌥V`). Both
are in the View menu, the command palette, and the keyboard-shortcuts overlay. The
segmented control calls those actions. The action for the workspace you are already in
is disabled and shows the hint Current.
Editor mode is the browser / player / properties / timeline layout. Vector mode replaces
that shell with `@workspace/vector`: a left rail whose Layers and Media tabs use the same
`Tabs` chrome as Media and Effects (icon plus label, `bg-card` active tab, square
top-left on the panel), the artboard, a right inspector, and a floating `ToolDock`. The
Media tab mounts the same `Browser` as the editor, with `library="vector"`, so video,
audio, gif, sequences, and project items stay hidden. There is no timeline in Vector mode.
The app file `vector-workspace/workspace.tsx` only passes scene patching, runtime asset
bytes, and that browser into the package.

A vector document is a `GraphicAsset` with `graphicKind: "vector"` and `vector: VectorScene`
(`width`, `height`, `nodes`), or an SVG `MediaAsset` with optional `vectorScene`. Nodes are
`group`, `path`, `rectangle`, `ellipse`, `polygon`, `line`, `text`, and `image`. Each has
`id`, `name`, `parentId`, `order`, `visible`, `locked`, `opacity`, `transform`, optional
fill `Paint`, and optional stroke (paint, width, cap, join, dash). Paths reuse `PenPoint`
(`handleIn`, `handleOut`, `corner`, optional `closeSubpath`). File > New Vector
(`files.createVector`) creates a blank scene at the sequence size, places a vector timeline
item, and opens it. The pen tool on the timeline does the same and starts the workspace in
the pen tool. `vector/set-scene` is the undoable scene write. Graphic edits sync every
timeline item with that `assetId`. SVG edits also serialize markup (images embedded as data
URLs) back through `storeMediaFile`, and the compositor reloads still and SVG caches when
the blob URL changes.

Canvas tools, bottom-center, icon buttons with tooltips: Select (move, scale and rotate
on the same eight handles and rotate handle as the player, marquee, multi-select; locked and hidden nodes are skipped),
Node (drag anchors and handles, Alt for a corner, drag a curve to bend it, double-click a
segment to insert a point, Delete removes the active point), Pen (click anchors, drag
handles, click the first point or Enter to close, double-click to finish, Escape cancels),
Rectangle (corner radius), Ellipse, Line, Polygon, and Text. Each tool is an action
(`vector.tool.select` and the rest) with the shortcuts V, A, P, R, O, L, Y, and T. Those
shortcuts are active only while the Vector workspace is open. The timeline pointer, text,
square, circle, and draw shortcuts, plus loop playback on L and stagger on ⌘⇧G, are
disabled in that workspace so the vector tool wins. Both artboards share
`useCanvasViewport` in `@workspace/canvas`: the artboard is fitted until you zoom, two-finger
scroll pans, and Ctrl/Cmd or a trackpad pinch zooms toward the pointer. Space or middle-mouse
still pans the vector artboard by writing the same `canvasPan`. Menu zoom
(`view.canvasZoomIn` and the rest) therefore reaches both editors. The stage is the same
dark card as the player, with the checkerboard only on the artboard itself. Rulers, guides,
and snap lines are `CanvasRulers` (`session.showRulers`, `session.canvasGuides`,
`session.snapping`). Move and scale snap through `@workspace/canvas` (frame edges, centers,
other nodes or clips, and guides; threshold 8 screen pixels). Marquee and the multi-select
box are `CanvasMarqueeOverlay` and `CanvasGroupBox`. A single selection on either artboard
is `CanvasOrientedBox`: eight resize handles and a rotate handle. Drawing a rectangle,
ellipse, polygon, or line on the vector artboard, or a shape or text box on the player,
creates the real object on pointer down and resizes it with the pointer. A click with
almost no movement uses the default shape size, or auto-sized text. The player does not
draw a dashed placement ghost. The timeline tool rail
and the vector tool dock are both `ToolDock`. Right-click aligns in a column, in a row, or
equalizes spacing via the shared align helpers, writing a position delta rather than
replacing `transform.position` with the box center. Dropping from the media browser copies the
payload onto the document (image node, SVG parsed into a group, text/shape/drawing/vector
snapshotted). It does not live-link the source. Video, audio, gif, sequences, and project
items are omitted from the Vector media browser and rejected on drop.

The inspector uses the same fields as the timeline properties pane: `PcField`, `PcNumber`,
`PcColor` (solid, linear, and radial through `ColorPickerPanel`), `FontPicker`, and the
text weight list filtered by `fontEntryFor`. Align and vertical align are the text button
groups. Fixed sizing edits box width, height, and vertical align. Multiple selection edits
shared opacity, fill, and stroke. Layer commands are actions, so the inspector buttons,
the layer and canvas context menus, the Vector menu, and the command palette call the
same functions. Delete and Duplicate are `edit.delete` and `edit.duplicate` (Delete,
Backspace, and ⌘D). In the Vector workspace they remove or copy the selected layers and
do not touch timeline clips. With the node tool active, Delete removes the active point
on a path that still has more than one point. Locked layers are left in place. Select All
(⌘A) and Escape (`edit.clearSelection`) select or clear layers, and Escape also cancels
an in-progress pen path. Rename is `vector.rename` (palette prompt, or the inline layer
name). Group and Ungroup are `vector.group` (⌘G) and `vector.ungroup` (⌘⇧G). Hide, lock,
Union, Subtract, and Intersect are `vector.toggleVisible`, `vector.toggleLocked`,
`vector.union`, `vector.subtract`, and `vector.intersect`. Union, Subtract, and Intersect
run when exactly two closed paths are selected; open paths fail with a command error.
Align in column, Align in row, and Equalize spacing are the same clip actions as the
player (`timeline.clips.alignColumn` and the rest); the vector canvas registers the
shared align bridge while it is mounted.

Playback rasterizes `TimelineItem.kind === "vector"` through `renderVectorScene` in
`layer-raster.ts`. Path gradients use the path’s bounds. Edited SVG media still goes
through `svg-raster.ts` after the blob is rewritten. SVG import/export covers `svg`, `g`,
`path`, `rect`, `circle`, `ellipse`, `line`, `polyline`, `polygon`, and `text`, plus basic
transforms, opacity, fill, and stroke. `linearGradient` and `radialGradient` round-trip as
`Paint` (angle from `x1/y1/x2/y2`, stops, and stop opacity) and are written back as
`<defs>` with `fill="url(#…)"` / `stroke="url(#…)"`. Filters, masks, symbols, and mesh
gradients are dropped on import.

Timeline playback creates synchronized audio elements for active audio and video clips,
respecting per-clip volume (0–2), mute, playback rate, pan, and legacy track mute.
Those elements route through a shared Web Audio bus (`playback-audio-bus.ts`) with per-clip
gain and stereo panner into the destination; the bus also feeds left/right analysers for
peak metering. A stereo audio meter sits to the right of the timeline
(`panels/audio-meter.tsx`): 0 to −36 dB scale, green/yellow/red gradient, and peak-hold
ticks. While audio is active the bars follow live peaks with no smoothing; when playback
stops they ease down to silence instead of snapping. The meter column keeps extra
bottom padding below the scale. Interactive
scrub/play paints video through a per-asset `HTMLVideoElement`
(`VideoElementPreview`). Exact/export frames still use Mediabunny `VideoFrameSource`.
Animated images use `AnimatedImageFrameSource`; ordinary images use compositor-managed
`HTMLImageElement`s.

**Decode / scrub policies:** Scrub pauses and coalesces `currentTime` seeks on the
video element; playback calls `play()` and only hard-seeks on large drift (~0.35s) so
frames stay smooth. Shared-asset overlaps fall back to WebCodecs. Exact/export still
uses `VideoFrameSource`. Painted media is always adopted; last-good is only for empty
cold paints.

The Properties tab does not re-render on every playhead tick while playback is running;
it refreshes when playback stops. The Controls tab subscribes to the live playhead so its
clip keyframe timeline and evaluated values stay in sync during playback.

Transition rendering is currently disabled (`TRANSITIONS_ENABLED = false`). Playback and
exact-frame export draw and mix audio without transition opacity, filters, clips, or
FFmpeg fades. The transition library and draw helpers remain in `transitions.ts` for a
future re-enable.

Playback uses `requestAnimationFrame`, quantized to sequence frame rate, with loop and
resolution in session state. If the playhead is moved while playback is running (ruler
scrub, empty-track seek, or a marker click), the clock rebases to that time and
continues playing from there instead of snapping back to the pre-drag position. The stage
also selects, moves, resizes, and rotates with the shared eight-handle box. Shape and text
tools create the real item on pointer down and resize it with the pointer, as one undo
step. A click places the default shape size, or auto-sized text. Interactive
preview and export both go through `SequenceCompositor`; the core `RenderPlan` pipeline
is not used. Export calls `compositor.renderExact(time)` (headless, no React playhead /
double-`rAF` bridge) so missing interactive frames cannot bake into the MP4. The Play
button and Space shortcut share the same toggle: starting playback at the sequence end
first returns the playhead to zero. The transport includes a marker button before its
navigation controls and a loop toggle after them. Looping can also be toggled with `L`.
The Playback menu exposes play/pause, go to start/end, previous/next frame, seek ±10s /
±5s, and loop — matching the transport and registered shortcuts (`Space`, `,` / `.`,
arrows / Shift+arrows, `L`).

Canvas transform bounds, resize handles, hit testing, gesture origins, and snapping use
the same playhead-evaluated transform as the compositor. Overlay box size and handle
hit-testing use absolute scale so a negative flip (`scale.x` / `scale.y` < 0) keeps a
full rectangle instead of collapsing to a line; resize gestures preserve the flip sign.
Animated items therefore keep their controls attached to the rendered position, scale,
and rotation instead of using the stored endpoint transform. Moving or resizing through
those controls creates or updates transform keyframes at the playhead only for paths
that already have animation enabled (stopwatch on / existing keyframes).

Canvas snapping (`apps/web/lib/canvas-snapping.ts`) magnets move and resize gestures to
the sequence frame edges and center, other visible items' axis-aligned bounds
(left/center/right and top/center/bottom), and user guide lines. Resize snaps the
moving edge(s) for axis-aligned items (and the active handle for rotated items), not
only the four frame corners. While a snap is active, magenta guide lines draw on the
stage. View > Rulers toggles optional top and left rulers on the Timeline player stage
(`CanvasRulers`). `AppPane` focus uses an inset `::after` ring at `z-index: 100` so the
focus ring stays above rulers and other staged overlays (CSS `outline` with negative
offset painted under those layers). Ruler `0` is the clip/frame origin (canvas top-left);
the letterbox padding outside the canvas reads as negative. Drag down from the top ruler to create a
horizontal guide, or right from the left ruler for a vertical guide; drag a guide back
into its ruler (or off the stage) to remove it. While creating or moving a guide (and
when session snapping is on), the line magnets to the frame edges/center, other item
bounds, and other guides; hold Shift to suppress that snap for the gesture. Guides live
in `session.canvasGuides` and still snap when rulers are hidden. View > Rulers and
`⌘⌥R` / `Ctrl+Alt+R` (`view.toggleRulers`) toggle the rulers. Rulers default on; the
toggle is stored in `project.settings.showRulers` and restored when the project loads
(missing values on older projects default to on).

Canvas view zoom is independent of timeline (sequence) zoom. Session fields:
`canvasFit` (default true) letterboxes the sequence in the stage; `canvasZoom` is CSS
pixels per sequence pixel (1 = 100%) when not fitting; `canvasPan` offsets from center.
On the Timeline stage, two-finger trackpad scroll pans freely on both axes (like a map);
Shift+wheel still maps vertical mouse-wheel motion to horizontal pan; Cmd/Ctrl+scroll (or
trackpad pinch) zooms toward the pointer and clears fit mode. Wheel deltas are normalized
for line/page modes, then scaled (~0.35× pan, gentler exponential zoom with a per-event
cap) so mouse-wheel notches and trackpad swipes move/zoom in smaller steps. Stage wheel
handling uses `preventDefault`/`stopPropagation` in the capture phase plus
`overscroll-behavior: none` on the stage and app shell so horizontal trackpad pans do not
trigger browser back/forward navigation. Rulers remeasure from live
canvas bounds so ticks and guides stay aligned. View menu splits Sequence Zoom In/Out /
Fit Sequence to View from Canvas Zoom In/Out / Canvas Zoom to 100% (centered 1:1) / Fit
Canvas to View (centered fit). Right-clicking the Timeline player canvas stage opens a
context menu with the same Rulers checkbox and Canvas Zoom In/Out / 100% / Fit Canvas to
View actions (including their shortcut labels). Shortcuts: sequence uses the existing
`⌘+` / `⌘-` bindings; canvas uses `⌘⌥=` / `⌘⌥-` / `⌘⌥0` (100%) / `⌘⌥1` (fit).

Playback resolution uses the shared shadcn Select and semantic theme tokens instead of
PCUI's `SelectInput`; its trigger maps stored scale values to the visible labels Full,
1/2, 1/4, 1/8, and 1/16. Interactive preview (not export) sizes the canvas backing store
and compositor transform to that scale, and decodes into matching bitmaps, so lower
settings reduce fill rate instead of only looking softer when stretched onto a full-size
canvas. The stage scales the canvas uniformly (no independent max-width/max-height shear).
Export forces compositor scale 1.

## Export

UI outputs are MP4, animated GIF, and current-frame PNG. Frame encode and the PNG
download live in `packages/renderer/src/export/encode.ts` (`encodeCanvas`, `exportStill`).
`MediaWorkflowProvider` still chooses the sequence, collects audio clips, and reports
progress. MP4/GIF export always targets
the main sequence (`selectRootSequence` = `project.sequences[0]`), not whichever nested
sequence is open for editing. The export dialog defaults width, height, and frame rate
from that main sequence’s settings. Before the frame loop, `registerExportSetup` locks
the player compositor to Main (full resolution) so React/`exporting` races and store
playhead updates cannot leave a nested sequence configured; `registerExportTeardown`
clears the lock when encode finishes. `renderExact` / `awaitExactFrames` walk nested
composition clips so nested media is decoded for the main timeline. MP4 audio collection
walks composition items recursively.

The export dialog uses shared shadcn Select controls for output format and GIF
dithering, with human-readable trigger labels separate from their stored values. File
name (and the new-project name field) use the shared shadcn `Input`. Shared Select
portals render above application overlays so their options remain interactive in
modal surfaces. The export/FFmpeg progress overlay uses the themed `Progress` bar
instead of PCUI's hardcoded orange stripes.

1. stops playback and remembers the playhead;
2. locks the compositor to Main, then asks the registered player callback
   (`SequenceCompositor.renderExact`) to paint every output frame at full resolution
   onto the display canvas;
3. encodes Canvas frames as JPEG into FFmpeg's virtual filesystem;
4. for MP4, writes every audible source file into FFmpeg and mixes timeline-aligned
   audio using clip source ranges, playback rates, volume/mute, and track mute;
5. loads FFmpeg core/wasm from jsDelivr through blob URLs;
6. runs H.264/yuv420p plus AAC for MP4, or palette GIF commands;
7. downloads the encoded bytes; and
8. restores state and cleans up worker/URLs.

`FfmpegClient` talks to `/ffmpeg-worker.js` with request IDs and `LOAD`, `EXEC`,
`WRITE_FILE`, `READ_FILE` messages. Cancellation aborts and terminates the worker. First
load requires network unless assets are browser-cached. PNG uses Canvas `toBlob`
directly.

MP4 exports include a mixed AAC audio track when audible audio/video clips are present.
GIF exports remain visual-only. Core engine contracts that mention more formats are not
the app implementation.

## Actions

Discrete commands live in `packages/editor-core/src/actions/`, except View and Help,
which stay in `apps/web/lib/actions/` because they depend on the theme list and About.
`apps/web/lib/actions/index.ts` assembles the `actions` namespace the UI calls.
`defineAction` registers an action
with an id, name, optional description (palette search only), optional shortcut list, and
`run`. The callable is also on the `actions` namespace, so UI code calls
`actions.files.import()`, `actions.player.toggle()`, or
`actions.timeline.clips.delete(clipId)`. Omitting an id uses the current selection or
focused track. `ActionHost` (inside `AppChrome`) installs the editor store, the media
workflow, and UI services (overlays, file pickers, theme, command palette). The action
calls those; it does not replace editor-core commands.

The command palette lists every action with `palette !== false`, plus one row per
imported media file, one row per subsequence, one row per track in the active sequence,
and one row per recent project. Menus, tool buttons, and context menus call the same
functions. `usePaletteCommands` rebuilds palette rows from that catalog.
`command-usage.ts` remaps the previous palette ids when it loads.

One capture-phase listener matches keydowns to actions. The effective chord is a
user override from `localStorage` key `bramble:shortcut-overrides:v1`
(`setShortcutOverride(id, bindings | null)`) or the action default. `null` unbinds it.
There is no shortcut settings screen yet. Paste stays on the clipboard event and calls
`actions.edit.paste`; its chord is shown but the key listener does not also run it.
The listener skips editable fields, open overlays, an open command palette (except the
palette chord itself), and an open marker menu. New project stays ⌥⌘N / Ctrl+Alt+N
because the browser never delivers plain ⌘N / Ctrl+N.

Pointer drags, trim handles, clip moves, property sliders, and vector strokes stay
gestures. The vector editor keeps Escape and Enter for an in-progress pen curve.

## Menus and shortcuts

Primary bindings use a command mark on
Apple platforms and Ctrl on Windows/Linux for both matching and labels. `ShortcutLabel`
draws each key in its own cap. Command and shift are inline SVGs at the same size as
the key text. Arrow keys use Lucide arrow icons (the icon set in this app; Lucide has
Command and Option and no Shift, Hugeicons has command and option and no shift). Matching treats Cmd or Ctrl as primary; the Windows key alone is
ignored. Bindings may also require Alt/Option. The shortcut listener calls
`preventDefault` so overridable browser chords
(Save, Open, Select All, …) hit the editor first. The Keyboard shortcuts overlay uses two independent stacks (File/Edit/View |
Tools/Playback/Sequence) so Sequence packs under Playback without a gap from the taller
Edit column. `AppMenu`
handles project/media actions,
the recent-project submenu, undo/redo, clipboard, duplicate/select all, split,
stagger clips, move to start of track, horizontal/vertical flip, tracks (including
Manage Tracks…), and zoom. **Select All** (`⌘A` /
Ctrl+A) is focus-aware: with the media browser focused it selects every visible
browser item; otherwise (timeline focused, or last paste-focus on the timeline) it
selects every clip in the active sequence. Delete removes selected keyframes first,
then browser items when the media browser was last focused, otherwise selected clips.
Edit clipboard for timeline clips is
`MediaWorkflowProvider.timelineClipboard` (in-memory, not the system clipboard), shared by
the menubar and the command palette. Paste prefers system-clipboard media when present
(see Browser / import above), otherwise pastes copied clips with new IDs onto the focused
unlocked track, falling back to the first unlocked track. Duplicate (menu, shortcut,
and clip context menu) stays on the source clip's track and starts at that clip's end.
Alt/Option-drag on the timeline also duplicates, placing copies where the pointer drops
instead of after the source.
It then selects the copy, focuses it, and seeks the playhead to the copy's start so
repeating Duplicate places the next copy after the previous one.
Vector creation uses the focused-track / overlay destination as paste. Arming the
pen tool (`D` / tool rack via `armPenTool`) switches to the Timeline tab with a crosshair;
a click creates a vector graphic at sequence size, centers a vector timeline item, and
opens the Vector workspace with the pen tool armed.
Choosing a shape or arming the text tool (`T` / tool rack) sets a crosshair on the
Timeline player canvas: for shapes, click places the preset at that point with its
default size and click-drag sets width and height freely from the drag rectangle (no
locked aspect ratio); for text, click places an auto-sized title at that point and
click-drag creates a fixed text box from the drag rectangle. Escape cancels either tool.
Text, shape, and drawing placement share overlay-track resolution: when the playhead is
on empty space they use the destination track; if the playhead falls inside an existing
non-audio item, they use the nearest unlocked non-audio track above that is free at the
playhead, and only insert a new mixed track above the occupied clip when none is free, so
overlays composite on top without spawning extra empty rows.

Tool-rack tooltips show their registered shortcuts and use arrows to identify the
corresponding controls. The pointer tool's `V` binding is handled by the timeline panel.

### Separate audio

Video clips with a decodable embedded audio stream expose `Separate audio` in the
properties Audio section, the Clip menubar, and the clip context menu. The action inserts
an audio track immediately below the source track and adds an aligned clip that reuses
the same video media asset, preserving the source range, timing, playback rate, and
audio controls. The source video clip is muted so playback is not doubled; its embedded
audio is not stripped or remuxed. Timeline changes commit as one undoable transaction.
There is no merge-audio action.

When changing a shortcut, change it on the action. `shortcut` is a list: every
chord matches, and the first is the primary label in menus, the search field, and
the shortcuts overlay. Later chords stay hidden. Menus, the palette, and the
shortcuts overlay read that primary chord.

### Command palette

`view.commandPalette` opens the command palette from the search field
centered in the menubar (`command-palette.tsx`, rendered inside `AppMenu`). The primary
chord is ⌘P / Ctrl+P, shown in that field and on Help > Command Palette…. ⌘⇧P /
Ctrl+Shift+P also opens it. Closed, that
field stays in the bar, 20px tall so it sits inside the 32px menubar. The icon,
placeholder, and shortcut share one color, and the shortcut has no separate
badge. The whole field uses the text cursor, and clicking any part of it focuses
the search and opens the palette. There is no shadow while it is closed. Focusing it, clicking it, or pressing the
shortcut expands the same field into the palette: the type and search icon ease to their
open size, the shortcut scales down, blurs, and fades out, the field grows taller,
widens, picks up a shadow, and the command list drops down from it. Closing plays that
in reverse. Escape, the shortcut again, or a click outside closes
it and the field shrinks back. The page behind it stays undimmed and unblurred. Help >
Command Palette… and View > Choose Theme… open the same field. It sits in the menubar
pane at `z-[300]`, above editor overlays (`z-[200]`).

The palette list is the action catalog. It mirrors the menubar (File, Edit,
Clip, Sequence, Tools, View, Playback, Help) and adds actions that otherwise live on the
media browser or timeline:

- New Folder asks for a name in the palette, then calls `createFolder`. New Sequence
  asks for a name in the palette, then calls `createSequence`. Nesting still creates
  the sequence first and opens that same name field.
- Nest Selection into New Sequence, Open Main Sequence, and Open Subsequence…
  (`sequence.openList`). Open Subsequence… stays in the palette and lists every
  sequence except Main, sorted by name. The field placeholder is “Search subsequences…”,
  and typing filters that list. The active subsequence stays in the list and is marked
  Current. Enter there calls `openSequence` (`sequence.open.{id}`). With only Main, the
  command is disabled. Typing a subsequence name from the root search finds that row and
  opens an action menu: Open, Rename, Delete, and Add to Timeline. Add to Timeline
  places the sequence asset at the playhead.
- Media lists every imported file (`kind: "media"`), sorted by name. Root search finds
  them too (`file.{id}`). Activating a file stays in the palette and opens Preview,
  Rename, Delete, and Add to Timeline. Add to Timeline places that file at the playhead
  on the destination track. Rename keeps the palette open as a name field. Delete asks
  for confirmation. Preview calls `previewAsset`.
- Tracks lists every track on the active sequence in timeline order (`track.{id}`).
  Sequence > Manage Tracks… opens that list. Root search finds a track by name and
  opens the same action menu: Rename, Show or Hide, Mute or Unmute, Lock or Unlock,
  Color, and Delete. The row shows the track color as a short vertical line, plus a status hint (Focused, Hidden,
  Muted, Locked). Rename keeps the palette open as a name field with a track preview.
  Color stays in the palette and lists the same swatches as the timeline context menu;
  the swatch already on the track is marked Current. Show, Mute, and Lock apply to that
  track, not only the focused one. Delete follows the timeline rules: the last track
  stays disabled, a track with clips asks for confirmation, and an empty track deletes
  immediately. These per-track rows are separate from Show / Hide Track, Mute / Unmute
  Track, Lock / Unlock Track, Rename Track, and Delete Track, which still act on the
  focused track.
- Add Text, Add Square, Add Circle, Add Rectangle, Add Triangle, Add Polygon, Add Arrow,
  and Add Drawing place the item at the playhead. Text Tool, Square Tool, Circle Tool,
  and Draw Tool still arm click-to-place.
- Stagger Clips, Mute / Unmute Clip, Remove Transition, and Open Nested Sequence.
- Media Browser Grid and Media Browser Tree.
- One `Open Recent Project: {name}` per recent project (`project.recent.{id}`).
- Choose theme (`theme.choose`) is a command. Searching “choose” or “theme” finds
  that command and not the individual themes. Opening it (from search, the root
  row, or View > Choose Theme…) shows the theme list. Themes are grouped Dark,
  then Light, each alphabetical, with a label and a separator between the groups.
  The current theme stays in the list and is marked Current. Highlighting or
  focusing a theme previews it on the page (`applyThemeClass`) without saving.
  Searching inside Choose theme filters that list and keeps the preview on the
  highlighted theme. Going back or closing restores the saved theme. Enter on a
  theme saves it.

`app-commands.ts` ranks matches by label, category, group, keywords, and id. A direct
match stays in bands (exact, prefix, then weaker contains). Otherwise a command matches
when the query letters appear in order, so “plback” finds Playback and “exprt” finds
Export. Tighter matches rank higher: fewer skipped letters, a match at the start of the
name, and a run of consecutive letters. Equal matches then sort by use count, then
last used, then label. Disabled commands stay grayed, are not counted, and sort below
enabled ones. An empty query hides them; a search can still show them.

With an empty query the palette browses instead of listing every command. Recent shows
the last 8 commands that actually ran, newest first. Individual themes and Choose
theme are omitted from Recent, since Choose theme already has its own root row.
Theme names are omitted from the root search; they are listed, and searchable,
only after Choose theme is opened. Category
rows (File, Media, Edit, Clip, Sequence, Tracks, Tools, View, Playback, Help) open a submenu, and
Choose theme opens the theme list grouped into Dark and Light. Media and Open
Subsequence list names alphabetically. Tracks keeps timeline order. Inside a category,
commands are frequency-sorted, and a group with two or more commands becomes another
submenu: Export, Add, and Open Recent Project. Open Subsequence… opens its own name
list instead of a Sequence group. Right arrow or Enter
opens a submenu. Left arrow or Backspace, when the field is empty, goes back. Typing
while a submenu is open filters that submenu only, including commands nested in a
group of the open category. The root field still searches every command except
individual themes and the per-item actions (those appear only after a file,
subsequence, or track row is opened). Choosing New
Folder keeps the palette open and turns the field into “Folder name”; Enter creates
the folder. Rename, Rename Track, Rename Marker, and New Sequence do the same, with
the current or suggested name selected. Renaming a file, folder, sequence, graphic,
track, or marker also shows a preview row: the item icon, the name being typed, and
the type on the right. The field icon matches that item (a pencil if none is set).
New Folder uses a folder-plus icon and the same folder preview row, and New Sequence uses a sequence icon. The browser’s New Folder, Rename, and New
Sequence buttons open that field directly (so a new folder or sequence can be created
in the open folder). Deleting browser items, or a track that still has clips, opens
the palette as a confirm. The search field becomes the title, with an icon for the
action (a trash can for delete). A notice row under it holds the explanation; hover
and arrow keys skip that row. Then Cancel and a red Delete choice. Cancel starts focused. Empty tracks
and Shift-delete skip the confirm. About Bramble, including when chosen from the open
palette, keeps the palette open and replaces the list with the mark,
the name, and three version lines (Editor from `apps/web`, Editor Core from
`packages/editor-core`, Renderer from `packages/renderer`) sourced by `lib/versions.ts`.
Escape closes every palette mode. Project settings, export,
new project, stagger, keyboard shortcuts, and “Match project settings?” stay overlays.

Usage is stored in `localStorage` under `bramble:command-palette:v1` (`command-usage.ts`):
`counts`, `recent`, and `lastUsed`. Counts increment only when a command runs. Running a
command closes the palette first, then executes on the next tick so file pickers and
overlays open cleanly. About Bramble is the exception: it stays open and switches the
panel in place. Shortcut badges reuse `ShortcutLabel`.

When adding a command, add one `defineAction` and call it from the button or menu.
Set `group` when several related commands should share a palette submenu. Set `prompt`
when the command needs a typed value before it runs. Set `shortcut` to one or more
chords. The first is the primary label; the rest also run the action.
A future settings UI writes overrides through `setShortcutOverride`.

## Core facilities not wired into the app

These are real implementations or contracts and possible migration targets:

- `BrowserProjectRepository` supports create/list/open/checkpoint/recover/duplicate/
  rename/delete and reports missing source references.
- `IndexedDbMetadataDatabase` has basic operations. Its `transaction` only invokes the
  callback; it does not retain a native IndexedDB transaction across the callback.
- `OpfsBinaryStore` handles binary streams. `list` only scans files directly inside each
  namespace, not nested paths.
- `DebouncedAutosaveService` stores the latest journal record and checkpoints after a
  debounce. Repository recovery reports a newer journal but does not replay commands.
- `MigrationRegistry` runs sequential in-memory registered migrations.
- Browser file, quota and reference-counted object-URL adapters exist.
- `MediaEngine`, `RenderPlan`, worker contracts and `UnavailableMediaEngine` define an
  engine boundary, but the app does not use it. Live preview and export go through
  `@workspace/renderer`.
- `JobScheduler` handles priority/cancellation/progress; app export uses React state.
- `PluginRegistry` supports trusted definitions/parameters; no plugin UI path exists.
- `ProjectPackageReader/Writer` define abstract `.skx`. The shipping archive is
  `browser/project-package.ts` (`writeProjectPackage` / `readProjectPackage`), which
  the media workflow calls directly. Media bytes use `browser/media-files.ts`
  (`bramble-media-v1`). Recent projects use `browser/recent-projects.ts`.

Default `createEditorStore()` uses in-memory metadata/binaries, an unavailable media
engine and no-op browser services. The app does not get persistence/media from
`store.getServices()`.

## Change playbooks

### Persisted item property

Extend `model.ts`; decide optional default versus schema migration; extend command
invariants; add Properties UI; apply it in Player/Canvas export; test commands and
package round-trip.

### New item kind

Update model union, creator, timeline presentation, player compositing/hit testing,
Properties, clipboard, and duration/activity logic. Correct Canvas rendering normally
carries into export.

### Media format

Update file accepts, media-kind classification, probe/decoder, thumbnail, player draw,
browser display, package behavior and export compatibility. Picker acceptance does not
prove decodability.

### Persistence migration

Treat JSON, original files, runtime decoders/URLs, layout and packages separately. A
core repository/OPFS migration must replace or bridge both `bramble:recent-project:v1`
and `bramble-media-v1`. Preserve asset IDs.

### Export format

Update overlay/menu option types, naming/MIME, frame/FFmpeg path, progress/cancellation,
and download. Export state stores normalized progress from `0` to `1`; the PCUI progress
bar receives the corresponding integer percentage from `0` to `100`. Decide explicitly
how audio is handled.

### New command

Extend `ProjectCommand`, implement immutable validation/transformation, use dispatch or
transaction, and test success/failure/revision/undo/redo. Commands must not decode media
or perform async browser side effects.

## Agent invariants and traps

- Read `AGENTS.md`. Consult `node_modules/next/dist/docs/` before Next.js code changes.
- Never add letter spacing in frontend code.
- Keep files, blobs, URLs, DOM nodes, decoders, workers, maps and abort controllers out
  of `EditorProject`.
- Revoke URLs and dispose decoders when ownership changes.
- Keep project mutations command-based for revision, dirty state and history.
- A current `StorageRef` does not mean a file exists in OPFS.
- Journal recovery does not currently replay edits.
- `.skx` is not currently the `.bramble` package format; validation is shallow.
- Keep active sequence, selected IDs and focus coherent after removals.
- Convert display seconds back to `MediaTime` for persisted ranges.
- Test gestures at non-default zoom/resolution and exports differing from project
  size/fps.
- Export cleanup must work on success, failure and cancellation and restore user state.

## Verification

From the workspace root:

```sh
pnpm test
pnpm typecheck
pnpm lint
pnpm build
```

There are currently 28 editor-core tests covering commands/history/transactions,
previews, migrations, storage, repository missing-media reporting, plugins, jobs,
autosave and time. There are no automated component, browser, persistence-integration,
package round-trip, decoder, or export tests. Static checks are necessary but do not
replace manually exercising an affected editor workflow.
