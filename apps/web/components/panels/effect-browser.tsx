"use client";

import React from "react";
import {
  ChevronDownIcon,
  ChevronRightIcon,
  FolderIcon,
  ListCollapseIcon,
  ListTreeIcon,
} from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import { Input } from "@workspace/ui/components/input";
import AppPane from "../app-pane";
import {
  effectCategoryTree,
  getEffectIcon,
  setEffectDragData,
  type EffectDefinition,
} from "@workspace/renderer";

/** Nest effect rows under the folder chevron + icon column. */
const CATEGORY_PAD_PX = 4;
const EFFECT_PAD_PX = 28;

export const EffectBrowser = () => {
  const categories = React.useMemo(() => effectCategoryTree(), []);
  const [expanded, setExpanded] = React.useState<Set<string>>(() => new Set());
  const [query, setQuery] = React.useState("");
  const [selectedId, setSelectedId] = React.useState<string | null>(null);

  const filtered = React.useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return categories;
    return categories
      .map((category) => ({
        ...category,
        effects: category.effects.filter(
          (effect) =>
            effect.name.toLowerCase().includes(needle) ||
            effect.description.toLowerCase().includes(needle) ||
            category.label.toLowerCase().includes(needle),
        ),
      }))
      .filter((category) => category.effects.length > 0);
  }, [categories, query]);

  const allExpanded =
    filtered.length > 0 && filtered.every((category) => expanded.has(category.id));

  const toggleCategory = (id: string) => {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleExpandAll = () => {
    if (allExpanded) {
      setExpanded(new Set());
      return;
    }
    setExpanded(new Set(filtered.map((category) => category.id)));
  };

  const startDrag = (
    event: React.DragEvent<HTMLElement>,
    effect: EffectDefinition,
  ) => {
    setEffectDragData(event.dataTransfer, effect.id);
    setSelectedId(effect.id);
  };

  return (
    <AppPane
      data-editor-pane="effects"
      className="h-full w-full gap-0 overflow-hidden rounded-tl-none border border-transparent bg-card p-0"
    >
      <div className="flex shrink-0 items-center gap-1 border-b border-border px-2 py-1.5">
        <Input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search effects"
          aria-label="Search effects"
          className="h-7 min-w-0 flex-1 text-[11px]"
        />
        <Button
          type="button"
          size="icon-xs"
          variant="ghost"
          className="size-7 shrink-0"
          aria-label={allExpanded ? "Collapse all categories" : "Expand all categories"}
          title={allExpanded ? "Collapse all" : "Expand all"}
          onClick={toggleExpandAll}
        >
          {allExpanded ? (
            <ListCollapseIcon className="size-3.5" />
          ) : (
            <ListTreeIcon className="size-3.5" />
          )}
        </Button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-1">
        {filtered.length === 0 ? (
          <p className="px-2 py-6 text-center text-[11px] text-muted-foreground">
            No effects match “{query.trim()}”.
          </p>
        ) : (
          filtered.map((category) => {
            const open = expanded.has(category.id) || query.trim().length > 0;
            return (
              <React.Fragment key={category.id}>
                <div
                  className="flex w-full items-center gap-1 rounded px-1 py-1 text-left text-[11px] hover:bg-muted/60"
                  style={{ paddingLeft: CATEGORY_PAD_PX }}
                >
                  <button
                    type="button"
                    className="flex size-4 shrink-0 items-center justify-center text-muted-foreground"
                    onClick={() => toggleCategory(category.id)}
                    aria-label={open ? "Collapse category" : "Expand category"}
                  >
                    {open ? (
                      <ChevronDownIcon size={12} />
                    ) : (
                      <ChevronRightIcon size={12} />
                    )}
                  </button>
                  <button
                    type="button"
                    className="flex min-w-0 flex-1 items-center gap-1.5"
                    onClick={() => toggleCategory(category.id)}
                  >
                    <FolderIcon
                      size={14}
                      className="shrink-0 text-muted-foreground"
                    />
                    <span className="truncate">{category.label}</span>
                  </button>
                </div>
                {open
                  ? category.effects.map((effect) => {
                      const selected = selectedId === effect.id;
                      const Icon = getEffectIcon(effect.id);
                      return (
                        <button
                          key={effect.id}
                          type="button"
                          draggable
                          title={effect.description}
                          onClick={() => setSelectedId(effect.id)}
                          onDragStart={(event) => startDrag(event, effect)}
                          className={`flex w-full items-center gap-1.5 rounded px-1 py-1 text-left text-[11px] hover:bg-muted/60 ${
                            selected ? "bg-primary/15 ring-1 ring-primary" : ""
                          }`}
                          style={{ paddingLeft: EFFECT_PAD_PX }}
                        >
                          <Icon
                            size={14}
                            className="shrink-0 text-muted-foreground"
                          />
                          <span className="min-w-0 flex-1 truncate">
                            {effect.name}
                          </span>
                        </button>
                      );
                    })
                  : null}
              </React.Fragment>
            );
          })
        )}
      </div>
    </AppPane>
  );
};

export default EffectBrowser;
