import {
  paletteEntryKey,
  type PaletteChoice,
  type PaletteConfirmIcon,
  type PaletteEntry,
  type PaletteItemPreview,
  type PaletteLocation,
  type PalettePromptIcon,
} from "@/lib/app-commands";

export const entryDomId = (entry: PaletteEntry) =>
  `command-palette-option-${paletteEntryKey(entry)}`;

export const backLabel = (location: PaletteLocation) => {
  if (location.kind === "group") return location.category;
  if (location.kind === "item" && location.subject === "track-color") {
    return location.trackLabel;
  }
  if (location.kind === "category" || location.kind === "item") return "Commands";
  return "";
};

export const parentLocation = (location: PaletteLocation): PaletteLocation | null => {
  if (location.kind === "group") {
    return { kind: "category", category: location.category };
  }
  if (location.kind === "item" && location.subject === "track-color") {
    return { kind: "item", subject: "track", id: location.id, label: location.trackLabel };
  }
  if (location.kind === "category" || location.kind === "item") return { kind: "root" };
  return null;
};

export type PaletteArgument = {
  title: string;
  placeholder: string;
  value: string;
  select: boolean;
  preview?: PaletteItemPreview;
  icon?: PalettePromptIcon;
  submit: (value: string) => void;
  rememberId?: string;
  /** Opened as a dialog. Backspace on an empty field closes instead of returning to search. */
  standalone?: boolean;
};

export type PalettePanel =
  | { kind: "commands" }
  | {
      kind: "confirm";
      title: string;
      message: string;
      icon: PaletteConfirmIcon;
      choices: PaletteChoice[];
    }
  | { kind: "about" };

export const confirmIcon = (session: {
  icon?: PaletteConfirmIcon;
  choices: readonly PaletteChoice[];
}): PaletteConfirmIcon =>
  session.icon ??
  (session.choices.some((choice) => choice.tone === "destructive") ? "trash" : "search");
