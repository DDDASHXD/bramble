import { ChevronRightIcon } from "lucide-react";
import { ShortcutLabel } from "../shortcut-label";
import {
  type AppCommand,
  type PaletteChoice,
  type PaletteEntry,
} from "@/lib/app-commands";
import { entryDomId } from "./session";

export const CommandRow = ({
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
      {command.swatch ? (
        <span
          aria-hidden
          className="h-4 w-0.5 shrink-0 rounded-full"
          style={{ backgroundColor: command.swatch }}
        />
      ) : null}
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

export const ChoiceRow = ({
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

export const MenuRow = ({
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
