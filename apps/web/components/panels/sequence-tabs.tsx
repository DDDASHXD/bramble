"use client";

import React from "react";
import { XIcon } from "lucide-react";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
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
import {
  selectRootSequence,
  type SequenceId,
} from "@workspace/editor-core";
import { useEditorSelector, useEditorStore } from "@workspace/editor-core/react";

const restrictTabToHorizontalAxis: Modifier = ({ transform }) => ({
  ...transform,
  y: 0,
});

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
  } = useSortable({ id });
  const lockedTransform = transform ? { ...transform, y: 0 } : null;

  return (
    <TabsTrigger
      ref={setNodeRef}
      value={id}
      style={{
        transform: CSS.Transform.toString(lockedTransform),
        transition,
      }}
      className={`group/tab max-w-48 gap-1 pr-1 ${
        isDragging ? "z-10 opacity-90" : ""
      }`}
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

  const onDragEnd = React.useCallback(
    (event: DragEndEvent) => {
      const { active, over } = event;
      if (!over || active.id === over.id) return;
      const from = openTabIds.indexOf(active.id as SequenceId);
      const to = openTabIds.indexOf(over.id as SequenceId);
      if (from < 0 || to < 0) return;
      store.reorderSequenceTabs(arrayMove(openTabIds, from, to));
    },
    [openTabIds, store],
  );

  if (!rootSequence || openTabs.length === 0 || !activeSequenceId) return null;

  const activeValue = openTabIds.includes(activeSequenceId)
    ? activeSequenceId
    : rootSequence.id;

  return (
    <Tabs
      value={activeValue}
      onValueChange={(value) => {
        if (typeof value === "string") store.openSequence(value as SequenceId);
      }}
      className="w-full shrink-0"
    >
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        modifiers={[restrictTabToHorizontalAxis]}
        onDragEnd={onDragEnd}
      >
        <SortableContext
          items={openTabIds}
          strategy={horizontalListSortingStrategy}
        >
          <TabsList className="min-h-7 overflow-x-auto">
            <TabsTrigger value={rootSequence.id} className="max-w-48">
              <span className="min-w-0 truncate">{rootSequence.name}</span>
            </TabsTrigger>
            {openTabs.map((sequence) => (
              <SortableSequenceTab
                key={sequence.id}
                id={sequence.id}
                name={sequence.name}
                onClose={(sequenceId) => store.closeSequenceTab(sequenceId)}
              />
            ))}
          </TabsList>
        </SortableContext>
      </DndContext>
    </Tabs>
  );
};

export default SequenceTabs;
