"use client";

import React from "react";
import { Input } from "@workspace/ui/components/input";
import type { OverlayKind } from "./editor-overlays";
import { ShortcutLabel } from "./shortcut-label";
import { useGlobalCommands } from "@/hooks/use-global-commands";
import { filterAppCommands, type AppCommand } from "@/lib/app-commands";
import { matchesShortcut } from "@/lib/keyboard-shortcuts";

const CommandRow = ({
  command,
  active,
  onHover,
  onSelect,
}: {
  command: AppCommand;
  active: boolean;
  onHover: () => void;
  onSelect: () => void;
}) => {
  const disabled = command.enabled === false;
  return (
    <button
      type="button"
      id={`command-palette-option-${command.id}`}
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
      <span
        className={`shrink-0 text-[10px] uppercase tracking-wide ${
          active ? "text-accent-foreground/70" : "text-muted-foreground"
        }`}
      >
        {command.category}
      </span>
      {command.shortcutId ? (
        <kbd
          className={`shrink-0 rounded border px-1.5 py-0.5 font-mono text-[10px] ${
            active
              ? "border-accent-foreground/25 text-accent-foreground/80"
              : "border-border text-muted-foreground"
          }`}
        >
          <ShortcutLabel id={command.shortcutId} />
        </kbd>
      ) : null}
    </button>
  );
};

export const CommandPalette = ({
  open,
  onOpenChange,
  openOverlay,
}: {
  open: boolean;
  onOpenChange(open: boolean): void;
  openOverlay(kind: Exclude<OverlayKind, null>): void;
}) => {
  const { commands, fileInputs } = useGlobalCommands({ openOverlay });
  const [query, setQuery] = React.useState("");
  const [activeIndex, setActiveIndex] = React.useState(0);
  const listRef = React.useRef<HTMLDivElement>(null);

  const matches = React.useMemo(
    () => filterAppCommands(commands, query),
    [commands, query],
  );

  React.useEffect(() => {
    if (!open) return;
    setQuery("");
    setActiveIndex(0);
  }, [open]);

  const matchIds = matches.map((command) => command.id).join("\0");

  React.useEffect(() => {
    setActiveIndex(0);
  }, [query, matchIds]);

  React.useEffect(() => {
    const active = matches[activeIndex];
    if (!active || !listRef.current) return;
    const node = listRef.current.querySelector<HTMLElement>(
      `#command-palette-option-${CSS.escape(active.id)}`,
    );
    node?.scrollIntoView({ block: "nearest" });
  }, [activeIndex, matches]);

  const runCommand = React.useCallback(
    (command: AppCommand) => {
      if (command.enabled === false) return;
      onOpenChange(false);
      // Defer so the palette unmounts before file pickers / overlays open.
      window.setTimeout(() => command.run(), 0);
    },
    [onOpenChange],
  );

  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (matchesShortcut(event, "command.palette")) {
        event.preventDefault();
        event.stopPropagation();
        onOpenChange(!open);
        return;
      }
      if (!open) return;
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        onOpenChange(false);
        return;
      }
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        event.stopPropagation();
        if (!matches.length) return;
        const step = event.key === "ArrowDown" ? 1 : -1;
        setActiveIndex((index) => {
          for (let offset = 1; offset <= matches.length; offset += 1) {
            const next =
              (index + step * offset + matches.length * offset) % matches.length;
            if (matches[next]?.enabled !== false) return next;
          }
          return index;
        });
        return;
      }
      if (event.key === "Enter") {
        const command = matches[activeIndex];
        if (!command || command.enabled === false) return;
        event.preventDefault();
        event.stopPropagation();
        runCommand(command);
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [activeIndex, matches, onOpenChange, open, runCommand]);

  return (
    <>
      {fileInputs}
      {open ? (
        <div
          className="fixed inset-0 z-[300] flex items-start justify-center bg-black/55 p-4 pt-[12vh] supports-backdrop-filter:backdrop-blur-[2px]"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) onOpenChange(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Command palette"
            className="flex w-full max-w-xl flex-col overflow-hidden rounded-xl border border-border bg-card text-card-foreground shadow-2xl ring-1 ring-foreground/10"
          >
            <div className="border-b border-border px-3 py-2.5">
              <Input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search commands…"
                aria-label="Search commands"
                aria-controls="command-palette-list"
                aria-activedescendant={
                  matches[activeIndex]
                    ? `command-palette-option-${matches[activeIndex].id}`
                    : undefined
                }
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                autoFocus
                className="h-10 border-0 bg-transparent px-1 text-base shadow-none focus-visible:ring-0"
              />
            </div>
            <div
              id="command-palette-list"
              ref={listRef}
              role="listbox"
              className="max-h-[min(420px,50vh)] overflow-y-auto py-1"
            >
              {matches.length ? (
                matches.map((command, index) => (
                  <CommandRow
                    key={command.id}
                    command={command}
                    active={index === activeIndex}
                    onHover={() => setActiveIndex(index)}
                    onSelect={() => runCommand(command)}
                  />
                ))
              ) : (
                <p className="px-3 py-8 text-center text-sm text-muted-foreground">
                  No commands match
                </p>
              )}
            </div>
            <div className="flex items-center justify-between border-t border-border px-3 py-2 text-[11px] text-muted-foreground">
              <span>↑↓ navigate · Enter run · Esc close</span>
              <kbd className="rounded border border-border px-1.5 py-0.5 font-mono text-[10px]">
                <ShortcutLabel id="command.palette" />
              </kbd>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
};
