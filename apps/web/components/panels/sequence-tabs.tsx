"use client";

import React from "react";
import { XIcon } from "lucide-react";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
  type Modifier,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  horizontalListSortingStrategy,
  sortableKeyboardCoordinates,
  useSortable,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Tabs, TabsList, TabsTrigger } from "@workspace/ui/components/tabs";
import { actions } from "@/lib/actions";
import {
  selectRootSequence,
  type SequenceId,
} from "@workspace/editor-core";
import { useEditorSelector, useEditorStore } from "@workspace/editor-core/react";

const restrictTabToHorizontalAxis: Modifier = ({ transform }) => ({
  ...transform,
  y: 0,
});

const SequenceTabChrome = ({
  name,
  dragging = false,
}: {
  name: string;
  dragging?: boolean;
}) => (
  <span
    className={`inline-flex h-7 max-w-48 items-center gap-1 px-3 text-xs font-medium whitespace-nowrap ${
      dragging
        ? "rounded-sm rounded-b-none bg-card text-foreground shadow-sm"
        : ""
    }`}
  >
    <span className="min-w-0 truncate">{name}</span>
    <XIcon className="size-3 shrink-0 opacity-70" />
  </span>
);

const SortableSequenceTab = ({
  id,
  name,
  onClose,
}: {
  id: SequenceId;
  name: string;
  onClose: (sequenceId: SequenceId) => void;
}) => {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id,
    // Layout animations after reorder are what leave a permanent vertical gap
    // when the pointer finishes well below the tab strip.
    animateLayoutChanges: () => false,
  });
  const lockedTransform = transform ? { ...transform, y: 0 } : null;

  return (
    <TabsTrigger
      ref={setNodeRef}
      value={id}
      style={{
        // Keep the source slot in-flow; the overlay is the moving ghost.
        transform: isDragging
          ? undefined
          : CSS.Transform.toString(lockedTransform),
        transition: isDragging ? undefined : transition,
        opacity: isDragging ? 0.35 : undefined,
      }}
      className="group/tab max-w-48 gap-1 pr-1"
      {...attributes}
      {...listeners}
    >
      <span className="min-w-0 truncate">{name}</span>
      <span
        role="button"
        tabIndex={-1}
        aria-label={`Close ${name}`}
        className="inline-flex size-4 shrink-0 items-center justify-center rounded-sm text-muted-foreground opacity-70 hover:bg-foreground/10 hover:text-foreground hover:opacity-100"
        onPointerDown={(event) => {
          event.stopPropagation();
        }}
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          onClose(id);
        }}
      >
        <XIcon className="size-3" />
      </span>
    </TabsTrigger>
  );
};

const SequenceTabs = () => {
  const store = useEditorStore();
  const rootSequence = useEditorSelector(selectRootSequence);
  const activeSequenceId = useEditorSelector(
    (state) => state.session.activeSequenceId,
  );
  const openTabIds = useEditorSelector(
    (state) => state.session.sequenceOpenTabs,
  );
  const project = useEditorSelector((state) => state.project);
  const [activeDragId, setActiveDragId] = React.useState<SequenceId | null>(
    null,
  );

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  const openTabs = React.useMemo(() => {
    if (!project) return [];
    return openTabIds
      .map((id) => project.sequences.find((sequence) => sequence.id === id))
      .filter((sequence): sequence is NonNullable<typeof sequence> =>
        Boolean(sequence),
      );
  }, [openTabIds, project]);

  const activeDragName = React.useMemo(() => {
    if (!activeDragId || !project) return null;
    return (
      project.sequences.find((sequence) => sequence.id === activeDragId)
        ?.name ?? null
    );
  }, [activeDragId, project]);

  const clearDrag = React.useCallback(() => {
    setActiveDragId(null);
  }, []);

  const onDragStart = React.useCallback((event: DragStartEvent) => {
    setActiveDragId(event.active.id as SequenceId);
  }, []);

  const onDragEnd = React.useCallback(
    (event: DragEndEvent) => {
      const { active, over } = event;
      clearDrag();
      if (!over || active.id === over.id) return;
      const from = openTabIds.indexOf(active.id as SequenceId);
      const to = openTabIds.indexOf(over.id as SequenceId);
      if (from < 0 || to < 0) return;
      actions.sequence.reorder(arrayMove(openTabIds, from, to));
    },
    [clearDrag, openTabIds, store],
  );

  if (!rootSequence || openTabs.length === 0 || !activeSequenceId) return null;

  const activeValue = openTabIds.includes(activeSequenceId)
    ? activeSequenceId
    : rootSequence.id;

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      modifiers={[restrictTabToHorizontalAxis]}
      autoScroll={false}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onDragCancel={clearDrag}
    >
      <Tabs
        value={activeValue}
        onValueChange={(value) => {
          if (typeof value === "string") actions.sequence.open(value as SequenceId);
        }}
        className="h-7 w-full shrink-0 overflow-hidden"
      >
        <SortableContext
          items={openTabIds}
          strategy={horizontalListSortingStrategy}
        >
          <TabsList className="h-7 min-h-7 max-h-7 overflow-x-auto overflow-y-hidden">
            <TabsTrigger value={rootSequence.id} className="max-w-48">
              <span className="min-w-0 truncate">{rootSequence.name}</span>
            </TabsTrigger>
            {openTabs.map((sequence) => (
              <SortableSequenceTab
                key={sequence.id}
                id={sequence.id}
                name={sequence.name}
                onClose={(sequenceId) => {
                  actions.sequence.close(sequenceId);
                }}
              />
            ))}
          </TabsList>
        </SortableContext>
      </Tabs>
      <DragOverlay dropAnimation={null} modifiers={[restrictTabToHorizontalAxis]}>
        {activeDragName ? (
          <SequenceTabChrome name={activeDragName} dragging />
        ) : null}
      </DragOverlay>
    </DndContext>
  );
};

export default SequenceTabs;
