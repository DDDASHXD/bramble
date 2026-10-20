"use client";

import React from "react";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  ClapperboardIcon,
  FileAudioIcon,
  FileImageIcon,
  FileVideoIcon,
  FlagIcon,
  FolderIcon,
  FolderPlusIcon,
  PenToolIcon,
  PencilIcon,
  RectangleHorizontalIcon,
  SearchIcon,
  ShapesIcon,
  Trash2Icon,
  TypeIcon,
} from "lucide-react";
import { Input } from "@workspace/ui/components/input";
import { actions } from "@/lib/actions";
import { ShortcutLabel } from "./shortcut-label";
import { usePaletteCommands } from "@/hooks/use-global-commands";
import {
  buildPaletteEntries,
  commandOpensItemMenu,
  isPaletteEntrySelectable,
  paletteEntryKey,
  type AppCommand,
  type PaletteChoice,
  type PaletteConfirmIcon,
  type PaletteEntry,
  type PaletteItemPreview,
  type PalettePreviewIcon,
  type PalettePromptIcon,
  type PaletteLocation,
  type PaletteSession,
} from "@/lib/app-commands";
import { BrambleMark } from "./bramble-mark";
import { editorCoreVersion, editorVersion } from "@/lib/versions";
import {
  emptyCommandUsage,
  loadCommandUsage,
  recordCommandUsage,
  saveCommandUsage,
  type CommandUsage,
} from "@/lib/command-usage";
import { applyThemeClass } from "./theme-provider";
import { useTheme } from "next-themes";

const entryDomId = (entry: PaletteEntry) =>
  `command-palette-option-${paletteEntryKey(entry)}`;

const backLabel = (location: PaletteLocation) => {
  if (location.kind === "group") return location.category;
  if (location.kind === "category" || location.kind === "item") return "Commands";
  return "";
};

const parentLocation = (location: PaletteLocation): PaletteLocation | null => {
  if (location.kind === "group") {
    return { kind: "category", category: location.category };
  }
  if (location.kind === "category" || location.kind === "item") return { kind: "root" };
  return null;
};

const CommandRow = ({
  command,
  active,
  showCategory,
  showChevron,
  onHover,
  onSelect,
}: {
  command: AppCommand;
  active: boolean;
  showCategory: boolean;
  showChevron: boolean;
  onHover: () => void;
  onSelect: () => void;
}) => {
  const disabled = command.enabled === false;
  return (
    <button
      type="button"
      id={entryDomId({ kind: "command", command })}
      role="option"
      aria-selected={active}
      aria-disabled={disabled}
      disabled={disabled}
      className={`flex w-full items-center gap-3 px-3 py-2 text-left text-sm outline-none disabled:cursor-default ${
        active
          ? "bg-accent text-accent-foreground"
          : "text-foreground hover:bg-muted/60"
      } ${disabled ? "opacity-45" : ""}`}
      onMouseEnter={onHover}
      onClick={onSelect}
    >
      <span className="min-w-0 flex-1 truncate">{command.label}</span>
      {command.hint ? (
        <span
          className={`shrink-0 text-[10px] uppercase ${
            active ? "text-accent-foreground/70" : "text-muted-foreground"
          }`}
        >
          {command.hint}
        </span>
      ) : null}
      {showCategory ? (
        <span
          className={`shrink-0 text-[10px] uppercase tracking-wide ${
            active ? "text-accent-foreground/70" : "text-muted-foreground"
          }`}
        >
          {command.category}
        </span>
      ) : null}
      {command.bindings?.length ? (
        <span className="text-[10px] leading-none">
          <ShortcutLabel bindings={command.bindings} />
        </span>
      ) : null}
      {showChevron ? (
        <ChevronRightIcon
          className={`size-3.5 shrink-0 ${
            active ? "text-accent-foreground/80" : "text-muted-foreground"
          }`}
        />
      ) : null}
    </button>
  );
};

const ChoiceRow = ({
  choice,
  active,
  onHover,
  onSelect,
}: {
  choice: PaletteChoice;
  active: boolean;
  onHover: () => void;
  onSelect: () => void;
}) => {
  const destructive = choice.tone === "destructive";
  return (
    <button
      type="button"
      id={entryDomId({ kind: "choice", choice })}
      role="option"
      aria-selected={active}
      className={`flex w-full items-center gap-3 px-3 py-2 text-left text-sm outline-none ${
        destructive
          ? active
            ? "bg-destructive/10 text-destructive"
            : "text-destructive hover:bg-destructive/10"
          : active
            ? "bg-accent text-accent-foreground"
            : "text-foreground hover:bg-muted/60"
      }`}
      onMouseEnter={onHover}
      onClick={onSelect}
    >
      <span className="min-w-0 flex-1 truncate">{choice.label}</span>
    </button>
  );
};

const MenuRow = ({
  entry,
  active,
  onHover,
  onSelect,
}: {
  entry: Extract<PaletteEntry, { kind: "menu" }>;
  active: boolean;
  onHover: () => void;
  onSelect: () => void;
}) => (
  <button
    type="button"
    id={entryDomId(entry)}
    role="option"
    aria-selected={active}
    className={`flex w-full items-center gap-3 px-3 py-2 text-left text-sm outline-none ${
      active ? "bg-accent text-accent-foreground" : "text-foreground hover:bg-muted/60"
    }`}
    onMouseEnter={onHover}
    onClick={onSelect}
  >
    <span className="min-w-0 flex-1 truncate">{entry.label}</span>
    <ChevronRightIcon
      className={`size-3.5 shrink-0 ${
        active ? "text-accent-foreground/80" : "text-muted-foreground"
      }`}
    />
  </button>
);

type PaletteArgument = {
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

const PREVIEW_ICONS: Record<PalettePreviewIcon, typeof FolderIcon> = {
  folder: FolderIcon,
  sequence: ClapperboardIcon,
  video: FileVideoIcon,
  audio: FileAudioIcon,
  image: FileImageIcon,
  text: TypeIcon,
  drawing: PenToolIcon,
  shape: ShapesIcon,
  track: RectangleHorizontalIcon,
  marker: FlagIcon,
};

const PROMPT_ICONS: Record<PalettePromptIcon, typeof FolderIcon> = {
  ...PREVIEW_ICONS,
  pencil: PencilIcon,
  "folder-plus": FolderPlusIcon,
};

const PromptFieldIcon = ({ name }: { name: PalettePromptIcon }) => {
  const Icon = PROMPT_ICONS[name];
  return <Icon className="size-full" />;
};

const PromptPreview = ({
  preview,
  name,
}: {
  preview: PaletteItemPreview;
  name: string;
}) => {
  const Icon = PREVIEW_ICONS[preview.icon];
  return (
    <div className="flex items-center gap-3 px-3 py-3">
      <Icon className="size-8 shrink-0 text-muted-foreground" aria-hidden />
      <div className="min-w-0">
        <div className="truncate text-sm text-foreground">{name}</div>
        <div className="text-[10px] uppercase tracking-wide text-muted-foreground">
          {preview.type}
        </div>
      </div>
    </div>
  );
};

type PalettePanel =
  | { kind: "commands" }
  | {
      kind: "confirm";
      title: string;
      message: string;
      icon: PaletteConfirmIcon;
      choices: PaletteChoice[];
    }
  | { kind: "about" };

const confirmIcon = (session: {
  icon?: PaletteConfirmIcon;
  choices: readonly PaletteChoice[];
}): PaletteConfirmIcon =>
  session.icon ??
  (session.choices.some((choice) => choice.tone === "destructive") ? "trash" : "search");

export const CommandPalette = ({
  open,
  onOpenChange,
  openRequest = 0,
  session = { kind: "search" },
}: {
  open: boolean;
  onOpenChange(open: boolean): void;
  /** Bumps when something asks the palette to open at `session`. */
  openRequest?: number;
  session?: PaletteSession;
}) => {
  const commands = usePaletteCommands();
  const { theme = "classic" } = useTheme();
  const [query, setQuery] = React.useState("");
  const [location, setLocation] = React.useState<PaletteLocation>({ kind: "root" });
  const [argument, setArgument] = React.useState<PaletteArgument | null>(null);
  const [panel, setPanel] = React.useState<PalettePanel>({ kind: "commands" });
  const [usage, setUsage] = React.useState<CommandUsage>(emptyCommandUsage);
  const [activeIndex, setActiveIndex] = React.useState(0);
  const [opened, setOpened] = React.useState(open);
  const [appliedRequest, setAppliedRequest] = React.useState(openRequest);
  const [openTick, setOpenTick] = React.useState(0);
  const [heldIcon, setHeldIcon] = React.useState<
    "search" | "trash" | PalettePromptIcon
  >("search");
  const listRef = React.useRef<HTMLDivElement>(null);
  const shellRef = React.useRef<HTMLDivElement>(null);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const openRef = React.useRef(open);
  openRef.current = open;
  const baselineTheme = React.useRef(theme);
  const skipThemeRestore = React.useRef(false);
  const themeMenuWasOpen = React.useRef(false);

  if (open !== opened || openRequest !== appliedRequest) {
    const requested = openRequest !== appliedRequest;
    if (requested) setAppliedRequest(openRequest);
    if (open !== opened) setOpened(open);
    if (open) {
      const next = requested ? session : { kind: "search" as const };
      setQuery("");
      setUsage(loadCommandUsage());
      setOpenTick((tick) => tick + 1);
      if (next.kind === "prompt") {
        setPanel({ kind: "commands" });
        setLocation({ kind: "root" });
        setArgument({
          title: next.title,
          placeholder: next.placeholder,
          value: next.value ?? "",
          select: next.select !== false,
          preview: next.preview,
          icon: next.icon,
          submit: next.submit,
          standalone: true,
        });
      } else if (next.kind === "confirm") {
        setArgument(null);
        setLocation({ kind: "root" });
        setPanel({
          kind: "confirm",
          title: next.title,
          message: next.message,
          icon: confirmIcon(next),
          choices: next.choices,
        });
      } else if (next.kind === "about") {
        setArgument(null);
        setLocation({ kind: "root" });
        setPanel({ kind: "about" });
      } else {
        setArgument(null);
        setPanel({ kind: "commands" });
        setLocation(next.location ?? { kind: "root" });
      }
    } else {
      setQuery("");
      setLocation({ kind: "root" });
      setArgument(null);
      setPanel({ kind: "commands" });
    }
  }

  const searchQuery = argument || panel.kind !== "commands" ? "" : query;
  const entries = React.useMemo((): PaletteEntry[] => {
    if (panel.kind === "confirm") {
      const notice: PaletteEntry[] = panel.message
        ? [{ kind: "notice", id: "notice", title: "", message: panel.message }]
        : [];
      return [
        ...notice,
        ...panel.choices.map((choice) => ({ kind: "choice" as const, choice })),
      ];
    }
    if (panel.kind === "about" || argument) return [];
    return buildPaletteEntries(commands, searchQuery, usage, location);
  }, [argument, commands, location, panel, searchQuery, usage]);
  const listKey = `${openTick}\0${entries.map(paletteEntryKey).join("\0")}`;
  const [indexEpoch, setIndexEpoch] = React.useState(listKey);
  if (listKey !== indexEpoch) {
    setIndexEpoch(listKey);
    const index = entries.findIndex(isPaletteEntrySelectable);
    setActiveIndex(index === -1 ? 0 : index);
  }

  React.useEffect(() => {
    const active = entries[activeIndex];
    if (!active || !isPaletteEntrySelectable(active) || !listRef.current) return;
    const node = listRef.current.querySelector<HTMLElement>(
      `#${CSS.escape(entryDomId(active))}`,
    );
    node?.scrollIntoView({ block: "nearest" });
  }, [activeIndex, entries]);

  const activeEntryForTheme = entries[activeIndex];
  const themePreviewActive =
    open &&
    !argument &&
    activeEntryForTheme?.kind === "command" &&
    Boolean(activeEntryForTheme.command.themePreview);

  React.useEffect(() => {
    if (themePreviewActive) {
      if (!themeMenuWasOpen.current) baselineTheme.current = theme;
      themeMenuWasOpen.current = true;
      return;
    }
    if (!themeMenuWasOpen.current) {
      skipThemeRestore.current = false;
      return;
    }
    themeMenuWasOpen.current = false;
    if (skipThemeRestore.current) {
      skipThemeRestore.current = false;
      return;
    }
    applyThemeClass(baselineTheme.current);
  }, [theme, themePreviewActive]);

  React.useEffect(() => {
    if (!themePreviewActive) return;
    const active = entries[activeIndex];
    if (active?.kind !== "command" || !active.command.themePreview) return;
    applyThemeClass(active.command.themePreview);
  }, [activeIndex, entries, themePreviewActive]);

  const remember = React.useCallback((id: string) => {
    setUsage((current) => {
      const next = recordCommandUsage(current, id);
      saveCommandUsage(next);
      return next;
    });
  }, []);

  const runCommand = React.useCallback(
    (command: AppCommand) => {
      if (command.enabled === false) return;
      // About replaces the list in this same palette. Closing first blurs the
      // field, and that blur would close the palette again after it reopens.
      if (command.id === "help.about") {
        remember(command.id);
        command.run();
        return;
      }
      onOpenChange(false);
      window.setTimeout(() => {
        command.run();
        remember(command.id);
      }, 0);
    },
    [onOpenChange, remember],
  );

  const openMenu = React.useCallback((entry: Extract<PaletteEntry, { kind: "menu" }>) => {
    setQuery("");
    setLocation(entry.location);
  }, []);

  const chooseEntry = React.useCallback(
    (entry: PaletteEntry) => {
      if (
        entry.kind === "heading" ||
        entry.kind === "notice" ||
        !isPaletteEntrySelectable(entry)
      ) {
        return;
      }
      if (entry.kind === "choice") {
        const run = entry.choice.run;
        onOpenChange(false);
        window.setTimeout(run, 0);
        return;
      }
      if (entry.kind === "menu") {
        openMenu(entry);
        return;
      }
      if (entry.command.opensCategory) {
        setQuery("");
        setLocation({ kind: "category", category: entry.command.opensCategory });
        remember(entry.command.id);
        return;
      }
      if (entry.command.itemMenu && commandOpensItemMenu(entry.command, location)) {
        setQuery("");
        setLocation({
          kind: "item",
          subject: entry.command.itemMenu.subject,
          id: entry.command.itemMenu.id,
          label: entry.command.label,
        });
        remember(entry.command.id);
        return;
      }
      if (entry.command.argument) {
        setQuery("");
        setArgument({
          title: entry.command.label,
          placeholder: entry.command.argument.placeholder,
          value: entry.command.argument.initialValue ?? "",
          select: Boolean(entry.command.argument.initialValue),
          preview: entry.command.argument.preview,
          icon: entry.command.argument.icon,
          submit: entry.command.argument.submit,
          rememberId: entry.command.id,
        });
        return;
      }
      if (entry.command.themePreview) {
        skipThemeRestore.current = true;
      }
      runCommand(entry.command);
    },
    [location, onOpenChange, openMenu, remember, runCommand],
  );

  const goBack = React.useCallback(() => {
    if (argument) {
      setArgument(null);
      return;
    }
    const parent = parentLocation(location);
    if (parent) {
      setQuery("");
      setLocation(parent);
    }
  }, [argument, location]);

  const submitArgument = React.useCallback(() => {
    if (!argument) return;
    const name = argument.value.trim();
    if (!name) return;
    const submit = argument.submit;
    const rememberId = argument.rememberId;
    onOpenChange(false);
    window.setTimeout(() => {
      submit(name);
      if (rememberId) remember(rememberId);
    }, 0);
  }, [argument, onOpenChange, remember]);

  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!open) return;
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        onOpenChange(false);
        return;
      }
      if (argument) {
        if (event.key === "Enter") {
          event.preventDefault();
          event.stopPropagation();
          submitArgument();
        } else if (event.key === "Backspace" && argument.value.length === 0) {
          event.preventDefault();
          event.stopPropagation();
          if (argument.standalone) onOpenChange(false);
          else setArgument(null);
        }
        return;
      }
      if (
        (event.key === "Backspace" || event.key === "ArrowLeft") &&
        query.length === 0 &&
        location.kind !== "root"
      ) {
        event.preventDefault();
        event.stopPropagation();
        goBack();
        return;
      }
      if (event.key === "ArrowRight") {
        const entry = entries[activeIndex];
        if (entry?.kind === "menu" && query.length === 0) {
          event.preventDefault();
          event.stopPropagation();
          openMenu(entry);
          return;
        }
        if (
          entry?.kind === "command" &&
          (entry.command.opensCategory || commandOpensItemMenu(entry.command, location))
        ) {
          event.preventDefault();
          event.stopPropagation();
          chooseEntry(entry);
          return;
        }
        if (query.length === 0) return;
      }
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        event.stopPropagation();
        if (!entries.length) return;
        const step = event.key === "ArrowDown" ? 1 : -1;
        setActiveIndex((index) => {
          for (let offset = 1; offset <= entries.length; offset += 1) {
            const next =
              (index + step * offset + entries.length * offset) % entries.length;
            const candidate = entries[next];
            if (candidate && isPaletteEntrySelectable(candidate)) return next;
          }
          return index;
        });
        return;
      }
      if (event.key === "Enter") {
        const entry = entries[activeIndex];
        if (!entry || !isPaletteEntrySelectable(entry)) return;
        event.preventDefault();
        event.stopPropagation();
        chooseEntry(entry);
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [
    activeIndex,
    argument,
    chooseEntry,
    entries,
    goBack,
    location,
    onOpenChange,
    open,
    openMenu,
    query.length,
    submitArgument,
  ]);

  React.useEffect(() => {
    if (!open) {
      inputRef.current?.blur();
      return;
    }
    inputRef.current?.focus();
  }, [open, openTick]);

  React.useEffect(() => {
    if (!open || !argument?.select) return;
    inputRef.current?.select();
    setArgument((current) =>
      current?.select ? { ...current, select: false } : current,
    );
  }, [argument?.select, open, openTick]);

  React.useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (shellRef.current?.contains(target)) return;
      onOpenChange(false);
    };
    window.addEventListener("pointerdown", onPointerDown, true);
    return () => window.removeEventListener("pointerdown", onPointerDown, true);
  }, [onOpenChange, open]);

  const showCategory = location.kind === "root";
  const fieldLocked = panel.kind !== "commands";
  const canGoBack = !argument && !fieldLocked && location.kind !== "root";
  const activeEntry = entries[activeIndex];
  const inputValue = argument
    ? argument.value
    : panel.kind === "confirm"
      ? panel.title
      : query;
  const headerIcon =
    panel.kind === "confirm" && panel.icon === "trash"
      ? "trash"
      : argument?.icon
        ? argument.icon
        : argument?.preview
          ? argument.preview.icon
          : "search";
  if (headerIcon !== "search" && heldIcon !== headerIcon) {
    setHeldIcon(headerIcon);
  }
  const placeholder = argument
    ? argument.placeholder
    : fieldLocked
      ? ""
      : location.kind === "item"
        ? "Search actions…"
        : location.kind === "group"
          ? `Search ${location.group}…`
          : location.kind === "category"
            ? location.category === "Theme"
              ? "Search themes…"
              : location.category === "Subsequences"
                ? "Search subsequences…"
                : location.category === "Media"
                  ? "Search files…"
                  : `Search ${location.category}…`
            : "Search commands…";

  return (
    <>
      <div
        ref={shellRef}
        role={open ? "dialog" : "search"}
        aria-modal={open ? true : undefined}
        aria-label={
          open
            ? panel.kind === "about"
              ? "About Bramble"
              : panel.kind === "confirm"
                ? panel.title
                : argument
                  ? argument.title
                  : "Command palette"
            : "Search commands"
        }
        className={`absolute top-1.5 left-1/2 z-[120] -translate-x-1/2 transition-[width,box-shadow] duration-200 ease-out ${
          open ? "w-[32rem] shadow-2xl" : "w-[30rem] shadow-none"
        }`}
      >
        <div
          className={`flex flex-col overflow-hidden border transition-[border-radius,background-color] duration-200 ease-out ${
            open
              ? "rounded-xl border-border bg-popover text-popover-foreground"
              : "rounded-md border-transparent bg-muted/50 text-foreground"
          }`}
        >
        <div
          className={`relative flex items-center gap-2 px-2.5 transition-[height] duration-200 ease-out ${
            open
              ? `h-9 border-b border-border text-foreground ${
                  panel.kind === "confirm" ? "cursor-default" : "cursor-text"
                }`
              : "h-5 cursor-text text-muted-foreground"
          }`}
          onMouseDown={(event) => {
            const target = event.target;
            if (target instanceof Element && target.closest("button")) return;
            if (!(target instanceof HTMLInputElement)) event.preventDefault();
            inputRef.current?.focus();
            if (!open) onOpenChange(true);
          }}
        >
          <span
            className={`relative inline-flex shrink-0 items-center justify-center transition-[width,height] duration-200 ease-out ${
              open ? "size-4" : "size-3"
            }`}
          >
            <SearchIcon
              className={`absolute inset-0 size-full text-muted-foreground transition-[opacity,filter,scale] duration-200 ease-out ${
                headerIcon === "search"
                  ? "scale-100 opacity-100 blur-none"
                  : "scale-75 opacity-0 blur-[3px]"
              }`}
            />
            {heldIcon !== "search" ? (
              <span
                className={`absolute inset-0 transition-[opacity,filter,scale] duration-200 ease-out starting:scale-125 starting:opacity-0 starting:blur-[3px] ${
                  heldIcon === "trash" ? "text-destructive" : "text-muted-foreground"
                } ${
                  headerIcon === heldIcon
                    ? "scale-100 opacity-100 blur-none"
                    : "scale-125 opacity-0 blur-[3px]"
                }`}
              >
                {heldIcon === "trash" ? (
                  <Trash2Icon className="size-full" />
                ) : (
                  <PromptFieldIcon name={heldIcon} />
                )}
              </span>
            ) : null}
          </span>
          {open && canGoBack ? (
            <button
              type="button"
              aria-label={`Back to ${backLabel(location)}`}
              className="flex h-6 shrink-0 items-center gap-1 rounded px-1.5 text-xs text-muted-foreground hover:bg-muted/60 hover:text-foreground"
              onClick={goBack}
            >
              <ChevronLeftIcon className="size-3.5" />
              {backLabel(location)}
            </button>
          ) : null}
          <Input
            ref={inputRef}
            value={inputValue}
            readOnly={fieldLocked}
            onChange={(event) => {
              if (fieldLocked) return;
              if (argument) {
                setArgument({ ...argument, value: event.target.value, select: false });
                return;
              }
              setQuery(event.target.value);
            }}
            onFocus={() => {
              if (!open) onOpenChange(true);
            }}
            onBlur={() => {
              if (!openRef.current) return;
              window.setTimeout(() => {
                if (!openRef.current) return;
                const shell = shellRef.current;
                if (!shell) return;
                if (shell.contains(document.activeElement)) return;
                onOpenChange(false);
              }, 0);
            }}
            placeholder={placeholder}
            aria-label={
              panel.kind === "confirm"
                ? panel.title
                : argument
                  ? placeholder
                  : fieldLocked
                    ? "Command palette"
                    : "Search commands"
            }
            aria-controls={
              open && !argument && !fieldLocked ? "command-palette-list" : undefined
            }
            aria-activedescendant={
              open &&
              !argument &&
              panel.kind !== "about" &&
              activeEntry &&
              isPaletteEntrySelectable(activeEntry)
                ? entryDomId(activeEntry)
                : undefined
            }
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            className={`h-full min-h-0 w-auto min-w-0 flex-1 border-0 bg-transparent px-0 shadow-none transition-[font-size,color,padding] duration-200 ease-out placeholder:text-muted-foreground focus-visible:border-transparent focus-visible:ring-0 dark:bg-transparent ${
              open
                ? `pr-0 text-sm text-foreground md:text-sm ${
                    panel.kind === "confirm" ? "font-medium" : ""
                  }`
                : "pr-16 text-xs text-inherit md:text-xs"
            }`}
          />
          <span
            className={`pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-[10px] leading-none transition-[opacity,filter,scale] duration-200 ease-out ${
              open ? "scale-75 opacity-0 blur-[3px]" : "scale-100 opacity-100 blur-none"
            }`}
            aria-hidden={open}
          >
            <ShortcutLabel action={actions.view.commandPalette} />
          </span>
        </div>
        {open ? (
          <>
            {panel.kind === "about" ? (
              <div className="px-6 py-8 text-center">
                <BrambleMark className="mx-auto mb-1.5 h-24 w-auto text-muted-foreground" />
                <div className="text-2xl font-semibold text-foreground">Bramble</div>
                <p className="mt-6 text-xs text-muted-foreground">
                  A focused, local-first video editor.
                </p>
                <div className="mt-6 space-y-1 font-mono text-[10px] text-muted-foreground">
                  <p>Editor {editorVersion}</p>
                  <p>Editor Core {editorCoreVersion}</p>
                </div>
              </div>
            ) : argument?.preview ? (
              <PromptPreview
                preview={argument.preview}
                name={argument.value.length > 0 ? argument.value : argument.preview.name}
              />
            ) : argument ? (
              <p className="px-3 py-8 text-center text-sm text-muted-foreground">
                {argument.title}
              </p>
            ) : (
              <div
                id="command-palette-list"
                ref={listRef}
                role="listbox"
                className="max-h-[min(420px,50vh)] overflow-y-auto py-1"
              >
                {entries.some((entry) => entry.kind !== "heading") ? (
                  entries.map((entry, index) => {
                    if (entry.kind === "notice") {
                      return (
                        <div key={`${entry.id}:${index}`} className="px-3 pt-2 pb-1">
                          {entry.title ? (
                            <div className="text-sm font-medium text-foreground">
                              {entry.title}
                            </div>
                          ) : null}
                          <p
                            className={`text-xs leading-5 text-muted-foreground ${
                              entry.title ? "mt-1" : ""
                            }`}
                          >
                            {entry.message}
                          </p>
                        </div>
                      );
                    }
                    if (entry.kind === "choice") {
                      return (
                        <ChoiceRow
                          key={`${entry.choice.id}:${index}`}
                          choice={entry.choice}
                          active={index === activeIndex}
                          onHover={() => setActiveIndex(index)}
                          onSelect={() => chooseEntry(entry)}
                        />
                      );
                    }
                    if (entry.kind === "heading") {
                      const splitThemes =
                        entry.id === "heading:theme-light" &&
                        entries.some((candidate) => candidate.kind === "heading" && candidate.id === "heading:theme-dark");
                      return (
                        <div
                          key={`${entry.id}:${index}`}
                          className={`px-3 pt-2 pb-1 text-[10px] font-medium uppercase text-muted-foreground ${
                            splitThemes ? "mt-1 border-t border-border" : ""
                          }`}
                        >
                          {entry.label}
                        </div>
                      );
                    }
                    if (entry.kind === "menu") {
                      return (
                        <MenuRow
                          key={`${entry.id}:${index}`}
                          entry={entry}
                          active={index === activeIndex}
                          onHover={() => setActiveIndex(index)}
                          onSelect={() => chooseEntry(entry)}
                        />
                      );
                    }
                    return (
                      <CommandRow
                        key={`${entry.command.id}:${index}`}
                        command={entry.command}
                        active={index === activeIndex}
                        showCategory={showCategory && !entry.command.opensCategory}
                        showChevron={
                          Boolean(entry.command.opensCategory) ||
                          commandOpensItemMenu(entry.command, location)
                        }
                        onHover={() => {
                          if (entry.command.enabled !== false) setActiveIndex(index);
                        }}
                        onSelect={() => chooseEntry(entry)}
                      />
                    );
                  })
                ) : (
                  <p className="px-3 py-8 text-center text-sm text-muted-foreground">
                    No commands match
                  </p>
                )}
              </div>
            )}
            <div className="flex items-center justify-between border-t border-border px-3 py-2 text-[11px] text-muted-foreground">
              <span>
                {argument
                  ? "Enter confirm · Esc close"
                  : panel.kind === "confirm"
                    ? "↑↓ choose · Enter run · Esc close"
                    : panel.kind === "about"
                      ? "Esc close"
                      : query.trim()
                        ? "↑↓ navigate · Enter run · Esc close"
                        : "↑↓ navigate · → open · ← back · Enter run · Esc close"}
              </span>
              <span className="text-[10px] leading-none">
                <ShortcutLabel action={actions.view.commandPalette} />
              </span>
            </div>
          </>
        ) : null}
        </div>
      </div>
    </>
  );
};
