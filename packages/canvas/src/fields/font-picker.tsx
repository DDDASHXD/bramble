"use client";

import React from "react";
import { CheckIcon, ChevronsUpDownIcon } from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import { Input } from "@workspace/ui/components/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@workspace/ui/components/popover";
import {
  cssFontFamily,
  filterFonts,
  fontEntryFor,
  isSystemFont,
  loadGoogleFont,
  type GoogleFontEntry,
} from "../fonts/google-fonts";

const FontOption = ({
  entry,
  selected,
  onSelect,
}: {
  entry: GoogleFontEntry;
  selected: boolean;
  onSelect(family: string): void;
}) => {
  const ref = React.useRef<HTMLButtonElement>(null);
  const [ready, setReady] = React.useState(() => isSystemFont(entry.family));

  React.useEffect(() => {
    if (isSystemFont(entry.family)) {
      setReady(true);
      return;
    }
    const node = ref.current;
    if (!node) return;
    let cancelled = false;
    const observer = new IntersectionObserver(
      (records) => {
        if (!records.some((record) => record.isIntersecting)) return;
        observer.disconnect();
        void loadGoogleFont(entry.family, [400, 700]).then((ok) => {
          if (!cancelled) setReady(ok);
        });
      },
      { root: node.closest("[data-font-list]"), rootMargin: "80px" },
    );
    observer.observe(node);
    return () => {
      cancelled = true;
      observer.disconnect();
    };
  }, [entry.family]);

  return (
    <button
      ref={ref}
      type="button"
      className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs hover:bg-accent hover:text-accent-foreground ${
        selected ? "bg-accent/70" : ""
      }`}
      style={{
        fontFamily: ready ? `${cssFontFamily(entry.family)}, sans-serif` : undefined,
      }}
      onClick={() => onSelect(entry.family)}
    >
      <CheckIcon
        className={`size-3.5 shrink-0 ${selected ? "opacity-100" : "opacity-0"}`}
      />
      <span className="min-w-0 truncate">{entry.family}</span>
    </button>
  );
};

export const FontPicker = ({
  value,
  onChange,
}: {
  value: string;
  onChange(family: string): void;
}) => {
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const [previewReady, setPreviewReady] = React.useState(false);
  const matches = React.useMemo(() => {
    const filtered = filterFonts(query);
    if (
      filtered.system.some((entry) => entry.family === value) ||
      filtered.google.some((entry) => entry.family === value)
    )
      return filtered;
    const selected = fontEntryFor(value);
    if (!selected || isSystemFont(value)) return filtered;
    return {
      ...filtered,
      google: [selected, ...filtered.google],
    };
  }, [query, value]);

  React.useEffect(() => {
    let cancelled = false;
    void loadGoogleFont(value).then((ok) => {
      if (!cancelled) setPreviewReady(ok);
    });
    return () => {
      cancelled = true;
    };
  }, [value]);

  const select = React.useCallback(
    async (family: string) => {
      await loadGoogleFont(family);
      onChange(family);
      setOpen(false);
      setQuery("");
    },
    [onChange],
  );

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setQuery("");
      }}
    >
      <PopoverTrigger
        render={
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7 w-full justify-between px-2 text-[11px] font-normal"
          />
        }
      >
        <span
          className="min-w-0 truncate"
          style={{
            fontFamily: previewReady
              ? `${cssFontFamily(value)}, sans-serif`
              : undefined,
          }}
        >
          {value}
        </span>
        <ChevronsUpDownIcon className="size-3.5 shrink-0 opacity-50" />
      </PopoverTrigger>
      <PopoverContent
        align="start"
        sideOffset={4}
        className="w-64 gap-1.5 p-1.5"
      >
        <Input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search fonts"
          aria-label="Search fonts"
          autoComplete="off"
          autoFocus
          className="h-7 text-xs"
          onKeyDown={(event) => {
            if (
              event.key === "ArrowDown" ||
              event.key === "ArrowUp" ||
              event.key === "Enter" ||
              event.key === "Escape" ||
              event.key === "Tab"
            )
              return;
            event.stopPropagation();
          }}
        />
        <div
          data-font-list
          className="max-h-64 overflow-y-auto overscroll-contain"
        >
          {!matches.system.length && !matches.google.length ? (
            <p className="px-2 py-1.5 text-xs text-muted-foreground">
              No fonts match
            </p>
          ) : (
            <>
              {matches.system.length > 0 && (
                <div className="px-2 py-1 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                  System
                </div>
              )}
              {matches.system.map((entry) => (
                <FontOption
                  key={`system:${entry.family}`}
                  entry={entry}
                  selected={value === entry.family}
                  onSelect={select}
                />
              ))}
              {matches.google.length > 0 && (
                <div className="px-2 py-1 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                  Google Fonts
                </div>
              )}
              {matches.google.map((entry) => (
                <FontOption
                  key={`google:${entry.family}`}
                  entry={entry}
                  selected={value === entry.family}
                  onSelect={select}
                />
              ))}
              {matches.truncated ? (
                <p className="px-2 py-1.5 text-[10px] text-muted-foreground">
                  {query.trim()
                    ? "Narrow your search to see more matches"
                    : `Showing popular fonts — search all ${matches.totalGoogle}`}
                </p>
              ) : null}
            </>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
};
