import type { AppCommand, PaletteItemRef } from "@/lib/app-commands";
import { TRACK_COLORS, trackSwatch } from "@/components/panels/timeline/constants";
import {
  deleteFiles,
  effectiveBindings,
  ephemeralAction,
  getActionHost,
  listActions,
  openRecentProject,
  openSequence,
  previewFile,
  previewForAsset,
  timeToSeconds,
  timeline,
  type Action,
  type AssetId,
  type MediaAsset,
  type SequenceId,
  type Track,
} from "@workspace/editor-core";

type AnyAction = Action<any, any>;

export const commandFromAction = (action: AnyAction): AppCommand => ({
  id: action.id,
  label: action.displayName(),
  category: action.category,
  group: action.group,
  keywords: action.description,
  enabled: action.enabled(),
  bindings: effectiveBindings(action),
  opensCategory: action.opensCategory,
  themePreview: action.themePreview,
  themeScheme: action.themeScheme,
  hint: action.hint(),
  argument: action.prompt
    ? {
        placeholder: action.prompt.placeholder,
        initialValue: (() => {
          const ctx = getActionHost();
          if (!ctx || !action.prompt?.initialValue) return undefined;
          return action.prompt.initialValue(ctx);
        })(),
        preview: (() => {
          const ctx = getActionHost();
          if (!ctx || !action.prompt?.preview) return undefined;
          return action.prompt.preview(ctx);
        })(),
        icon: action.prompt.icon,
        submit: (value) => {
          void action(value);
        },
      }
    : undefined,
  run: () => {
    void action();
  },
});

const addAtPlayhead = (assetId: AssetId) => {
  const ctx = getActionHost();
  if (!ctx) return;
  const start = timeToSeconds(ctx.store.getState().session.playhead);
  ctx.workflow.addAssetToTimeline(assetId, { start });
};

const itemCategory = (subject: PaletteItemRef["subject"]): AppCommand["category"] => {
  if (subject === "file") return "Media";
  if (subject === "sequence") return "Subsequences";
  return "Tracks";
};

const itemAction = (
  ref: PaletteItemRef,
  id: string,
  label: string,
  run: () => void,
  argument?: AppCommand["argument"],
): AppCommand => ({
  id,
  label,
  category: itemCategory(ref.subject),
  itemAction: ref,
  argument,
  run,
});

const fileCommands = (asset: MediaAsset): AppCommand[] => {
  const ref: PaletteItemRef = { subject: "file", id: asset.id };
  const preview = previewForAsset(asset);
  return [
    {
      id: `file.${asset.id}`,
      label: asset.name,
      category: "Media",
      keywords: `file import media ${asset.mediaKind}`,
      itemMenu: ref,
      run: () => previewFile(asset.id),
    },
    itemAction(ref, `file.preview.${asset.id}`, "Preview", () => previewFile(asset.id)),
    itemAction(ref, `file.rename.${asset.id}`, "Rename", () => {}, {
      placeholder: "Name",
      initialValue: asset.name,
      preview,
      submit: (value) => {
        const ctx = getActionHost();
        const next = value.trim();
        if (!ctx || !next) return;
        ctx.workflow.renameAsset(asset.id, next);
      },
    }),
    itemAction(ref, `file.delete.${asset.id}`, "Delete", () => deleteFiles([asset.id])),
    itemAction(ref, `file.add.${asset.id}`, "Add to Timeline", () => addAtPlayhead(asset.id)),
  ];
};

const sequenceCommands = (
  sequence: { id: SequenceId; name: string },
  asset: { id: AssetId; name: string } | undefined,
  preview: NonNullable<AppCommand["argument"]>["preview"],
  activeId: string | null,
): AppCommand[] => {
  const ref: PaletteItemRef = { subject: "sequence", id: sequence.id };
  const rows: AppCommand[] = [
    {
      id: `sequence.open.${sequence.id}`,
      label: sequence.name,
      category: "Subsequences",
      keywords: "subsequence nest bin",
      hint: sequence.id === activeId ? "Current" : undefined,
      itemMenu: ref,
      run: () => openSequence(sequence.id),
    },
    itemAction(ref, `sequence.menu.open.${sequence.id}`, "Open", () =>
      openSequence(sequence.id),
    ),
  ];
  if (!asset) return rows;
  rows.push(
    itemAction(ref, `sequence.menu.rename.${sequence.id}`, "Rename", () => {}, {
      placeholder: "Name",
      initialValue: sequence.name,
      preview,
      submit: (value) => {
        const ctx = getActionHost();
        const next = value.trim();
        if (!ctx || !next) return;
        ctx.workflow.renameAsset(asset.id, next);
      },
    }),
    itemAction(ref, `sequence.menu.delete.${sequence.id}`, "Delete", () =>
      deleteFiles([asset.id]),
    ),
    itemAction(ref, `sequence.menu.add.${sequence.id}`, "Add to Timeline", () =>
      addAtPlayhead(asset.id),
    ),
  );
  return rows;
};

const TRACK_COLOR_NAMES = [
  "Sky",
  "Indigo",
  "Violet",
  "Fuchsia",
  "Rose",
  "Orange",
  "Yellow",
  "Green",
] as const;

const trackStatus = (track: Track, focused: boolean) => {
  const parts = [
    focused ? "Focused" : null,
    track.visible ? null : "Hidden",
    track.muted ? "Muted" : null,
    track.locked ? "Locked" : null,
  ].filter((part): part is string => part !== null);
  return parts.length ? parts.join(" · ") : undefined;
};

const trackCommands = (
  track: Track,
  index: number,
  focused: boolean,
  canDelete: boolean,
): AppCommand[] => {
  const ref: PaletteItemRef = { subject: "track", id: track.id };
  const colorRef: PaletteItemRef = { subject: "track-color", id: track.id };
  const swatch = trackSwatch(track.color, index);
  const preview = { icon: "track" as const, name: track.name, type: "Track" };
  const colors = TRACK_COLORS.map((color, colorIndex) => ({
    ...itemAction(
      colorRef,
      `track.color.${track.id}.${colorIndex}`,
      TRACK_COLOR_NAMES[colorIndex] ?? color,
      () => {
        timeline.setTrackColor(color, track.id);
      },
    ),
    swatch: color,
    hint: color === swatch ? "Current" : undefined,
  }));
  return [
    {
      id: `track.${track.id}`,
      label: track.name,
      category: "Tracks",
      keywords: "track",
      hint: trackStatus(track, focused),
      swatch,
      itemMenu: ref,
      run: () => {},
    },
    itemAction(ref, `track.rename.${track.id}`, "Rename", () => {}, {
      placeholder: "Track name",
      initialValue: track.name,
      preview,
      submit: (value) => {
        const next = value.trim();
        if (!next) return;
        timeline.renameTrack(next, track.id);
      },
    }),
    itemAction(
      ref,
      `track.visible.${track.id}`,
      track.visible ? "Hide" : "Show",
      () => {
        timeline.toggleTrackVisible(track.id);
      },
    ),
    itemAction(ref, `track.mute.${track.id}`, track.muted ? "Unmute" : "Mute", () => {
      timeline.toggleTrackMute(track.id);
    }),
    itemAction(ref, `track.lock.${track.id}`, track.locked ? "Unlock" : "Lock", () => {
      timeline.toggleTrackLock(track.id);
    }),
    {
      ...itemAction(ref, `track.color.${track.id}`, "Color", () => {}),
      swatch,
      opensItem: {
        kind: "item",
        subject: "track-color",
        id: track.id,
        label: "Color",
        trackLabel: track.name,
      },
    },
    {
      ...itemAction(ref, `track.delete.${track.id}`, "Delete", () => {
        timeline.deleteTrack(track.id);
      }),
      enabled: canDelete,
    },
    ...colors,
  ];
};

const dynamicActions = (): AnyAction[] => {
  const ctx = getActionHost();
  if (!ctx) return [];
  const rows: AnyAction[] = [];
  for (const recent of ctx.workflow.recentProjects) {
    rows.push(
      ephemeralAction({
        id: `project.recent.${recent.id}`,
        name: `Open Recent Project: ${recent.name}`,
        description: "recent open",
        category: "File",
        group: "Open Recent Project",
        run: () => {
          void openRecentProject(recent.id);
        },
      }),
    );
  }
  return rows;
};

const libraryCommands = (): AppCommand[] => {
  const ctx = getActionHost();
  if (!ctx) return [];
  const state = ctx.store.getState();
  const activeId = state.session.activeSequenceId;
  const assets = state.project?.assets ?? [];
  const sequences = state.project?.sequences ?? [];
  const rows: AppCommand[] = [];
  for (const asset of assets) {
    if (asset.kind !== "media") continue;
    rows.push(...fileCommands(asset));
  }
  for (const sequence of sequences.slice(1)) {
    const asset = assets.find(
      (candidate) => candidate.kind === "sequence" && candidate.sequenceId === sequence.id,
    );
    rows.push(
      ...sequenceCommands(
        sequence,
        asset,
        asset ? previewForAsset(asset) : undefined,
        activeId,
      ),
    );
  }
  const active =
    sequences.find((sequence) => sequence.id === activeId) ?? sequences[0];
  if (active) {
    const ordered = [...active.tracks].sort((a, b) => a.order - b.order);
    const canDelete = ordered.length > 1;
    ordered.forEach((track, index) => {
      rows.push(
        ...trackCommands(track, index, track.id === state.session.focusedTrackId, canDelete),
      );
    });
  }
  return rows;
};

export const paletteCommands = (): AppCommand[] => [
  ...listActions()
    .filter((action) => action.palette)
    .map(commandFromAction),
  ...dynamicActions().map(commandFromAction),
  ...libraryCommands(),
];
