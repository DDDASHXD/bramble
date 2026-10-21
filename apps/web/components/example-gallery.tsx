"use client";

import React from "react";
import Link from "next/link";
import { FlagIcon, PlayIcon, RepeatIcon } from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import { Input } from "@workspace/ui/components/input";
import { Progress } from "@workspace/ui/components/progress";
import { CollapsiblePanel } from "@workspace/ui/components/collapsible-panel";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@workspace/ui/components/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@workspace/ui/components/select";
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "@workspace/ui/components/popover";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@workspace/ui/components/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@workspace/ui/components/alert-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@workspace/ui/components/dropdown-menu";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@workspace/ui/components/context-menu";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@workspace/ui/components/tooltip";
import type { Paint } from "@workspace/editor-core";
import AppPane from "./app-pane";
import IconButton from "./icon-button";
import { PcColor, PcField, PcNumber, PcText, PcTextArea } from "./pcui-fields";
import { TransitionGrid } from "./panels/transition-grid";
import type { TransitionDefinitionId } from "@workspace/editor-core";

const TOKEN_SWATCHES = [
  { name: "background", className: "bg-background" },
  { name: "card", className: "bg-card" },
  { name: "muted", className: "bg-muted" },
  { name: "secondary", className: "bg-secondary" },
  { name: "primary", className: "bg-primary" },
  { name: "destructive", className: "bg-destructive" },
  { name: "border", className: "bg-border" },
  { name: "input", className: "bg-input" },
] as const;

const Section = ({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: React.ReactNode;
}) => (
  <AppPane className="gap-3">
    <div>
      <h2 className="text-sm font-semibold text-foreground">{title}</h2>
      <p className="mt-1 text-[11px] text-muted-foreground">{description}</p>
    </div>
    {children}
  </AppPane>
);

export const ExampleGallery = () => {
  const [name, setName] = React.useState("Untitled project");
  const [fileName, setFileName] = React.useState("export");
  const [caption, setCaption] = React.useState("Sample text clip");
  const [width, setWidth] = React.useState(1920);
  const [background, setBackground] = React.useState<Paint | string>(
    "#20292b",
  );
  const [format, setFormat] = React.useState("mp4");
  const [progress, setProgress] = React.useState(23);
  const [tab, setTab] = React.useState("timeline");
  const [transitionId, setTransitionId] =
    React.useState<TransitionDefinitionId>("cross-dissolve");
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [alertOpen, setAlertOpen] = React.useState(false);

  return (
    <main className="min-h-0 flex-1 overflow-y-auto bg-background">
      <div className="mx-auto flex max-w-5xl flex-col gap-0.5 p-3 pb-10">
        <AppPane className="gap-2">
          <p className="text-[10px] tracking-wide text-muted-foreground uppercase">
            Component gallery
          </p>
          <h1 className="text-lg font-semibold text-foreground">
            Custom UI used in Bramble
          </h1>
          <p className="max-w-2xl text-xs leading-5 text-muted-foreground">
            Interactive samples of the shared primitives and editor-specific
            controls. Switch palettes from View, Choose Theme. The menubar above is
            the same one used in the editor.
          </p>
          <Link
            href="/"
            className="w-fit text-xs text-primary underline-offset-4 hover:underline"
          >
            Back to editor
          </Link>
        </AppPane>

        <Section
          title="Button"
          description="Primary, secondary, outline, ghost, destructive, and compact sizes used in toolbars and dialogs."
        >
          <div className="flex flex-wrap items-center gap-2">
            <Button>Export MP4</Button>
            <Button variant="secondary">Cancel</Button>
            <Button variant="outline">Outline</Button>
            <Button variant="ghost">Ghost</Button>
            <Button variant="destructive">Delete</Button>
            <Button variant="link">Link</Button>
            <Button size="sm">Small</Button>
            <Button size="icon-sm" aria-label="Play">
              <PlayIcon />
            </Button>
            <IconButton>
              <FlagIcon />
            </IconButton>
          </div>
        </Section>

        <Section
          title="Input"
          description="Shared text field used for project name, export file name, and media rename. Multiline text uses Textarea."
        >
          <div className="max-w-md space-y-1">
            <PcField label="Project name">
              <PcText value={name} onChange={setName} />
            </PcField>
            <PcField label="File name">
              <Input
                value={fileName}
                onChange={(event) => setFileName(event.currentTarget.value)}
                className="h-7 rounded-sm text-xs md:text-xs"
              />
            </PcField>
            <div className="space-y-1 px-2 py-1">
              <span className="text-[11px] text-muted-foreground">Text content</span>
              <PcTextArea value={caption} onChange={setCaption} />
            </div>
          </div>
        </Section>

        <Section
          title="Number and color"
          description="Scrubbable number field and color picker used in project settings and properties."
        >
          <div className="max-w-md space-y-1">
            <PcField label="Width">
              <PcNumber
                min={16}
                max={16384}
                value={width}
                onChange={(next) => setWidth(Math.round(next))}
              />
            </PcField>
            <PcField label="Background">
              <PcColor value={background} onChange={setBackground} />
            </PcField>
            <p className="px-2 text-[10px] text-muted-foreground">
              Edits apply live; OK keeps them, Cancel restores the pre-open paint.
            </p>
          </div>
        </Section>

        <Section
          title="Select"
          description="Used for export format, GIF dithering, playback resolution, and easing."
        >
          <PcField label="File type">
            <Select
              value={format}
              onValueChange={(value) => value && setFormat(value)}
            >
              <SelectTrigger size="sm" className="w-full max-w-md">
                <SelectValue>
                  {(value) => (value === "gif" ? "Animated GIF" : "MP4 video")}
                </SelectValue>
              </SelectTrigger>
              <SelectContent alignItemWithTrigger={false} align="start">
                <SelectItem value="mp4">MP4 video</SelectItem>
                <SelectItem value="gif">Animated GIF</SelectItem>
              </SelectContent>
            </Select>
          </PcField>
        </Section>

        <Section
          title="Progress"
          description="Theme-colored striped bar used by export and FFmpeg jobs. Drag the value to preview fill."
        >
          <div className="max-w-md space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-foreground">Exporting project</span>
              <span className="font-mono">{Math.round(progress)}%</span>
            </div>
            <Progress value={progress} />
            <PcField label="Value">
              <PcNumber min={0} max={100} value={progress} onChange={setProgress} />
            </PcField>
          </div>
        </Section>

        <Section
          title="Tabs"
          description="Pane tabs with a full-width bar and card fill on the active tab only."
        >
          <Tabs
            value={tab}
            onValueChange={(value) => setTab(String(value))}
            className="overflow-hidden rounded-sm border border-border"
          >
            <TabsList>
              <TabsTrigger value="timeline">Timeline</TabsTrigger>
              <TabsTrigger value="preview">Preview</TabsTrigger>
            </TabsList>
            <TabsContent value="timeline" className="bg-card p-4 text-xs">
              Timeline panel content uses a card surface under the active tab.
            </TabsContent>
            <TabsContent value="preview" className="bg-card p-4 text-xs">
              Preview panel content sits in the same tab strip pattern.
            </TabsContent>
          </Tabs>
        </Section>

        <Section
          title="Collapsible panel"
          description="Section headers in the properties pane."
        >
          <div className="max-w-md overflow-hidden rounded-sm border border-border">
            <CollapsiblePanel title="Transform">
              <p className="px-2 text-[11px] text-muted-foreground">
                Position, scale, and rotation fields live in this section.
              </p>
            </CollapsiblePanel>
            <CollapsiblePanel title="Audio" defaultOpen={false}>
              <p className="px-2 text-[11px] text-muted-foreground">
                Volume and mute controls collapse with the header.
              </p>
            </CollapsiblePanel>
          </div>
        </Section>

        <Section
          title="Popover, dialog, and alert"
          description="Popovers host color pickers and extra options. Dialogs rename media. Alerts confirm destructive actions."
        >
          <div className="flex flex-wrap gap-2">
            <Popover>
              <PopoverTrigger render={<Button variant="secondary" />}>
                Open popover
              </PopoverTrigger>
              <PopoverContent>
                <PopoverHeader>
                  <PopoverTitle>Playback looping</PopoverTitle>
                  <PopoverDescription>
                    Looping can also be toggled with L from the Playback menu.
                  </PopoverDescription>
                </PopoverHeader>
              </PopoverContent>
            </Popover>
            <Button variant="secondary" onClick={() => setDialogOpen(true)}>
              Open dialog
            </Button>
            <Button variant="destructive" onClick={() => setAlertOpen(true)}>
              Open alert
            </Button>
          </div>
          <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Rename media</DialogTitle>
                <DialogDescription>
                  Choose a new name for this media clip.
                </DialogDescription>
              </DialogHeader>
              <Input className="my-4" defaultValue="clip-01" aria-label="Media name" />
              <DialogFooter>
                <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
                <Button onClick={() => setDialogOpen(false)}>Rename</Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
          <AlertDialog open={alertOpen} onOpenChange={setAlertOpen}>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Delete media?</AlertDialogTitle>
                <AlertDialogDescription>
                  This removes the clip from the project. The original file is
                  not deleted from disk.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction onClick={() => setAlertOpen(false)}>
                  Delete
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </Section>

        <Section
          title="Dropdown and context menu"
          description="Dropdowns appear from buttons. Context menus are used on media and timeline clips."
        >
          <div className="flex flex-wrap items-start gap-4">
            <DropdownMenu>
              <DropdownMenuTrigger render={<Button variant="secondary" />}>
                Clip actions
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                <DropdownMenuItem>Split</DropdownMenuItem>
                <DropdownMenuItem>Duplicate</DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem variant="destructive">Delete</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <ContextMenu>
              <ContextMenuTrigger className="flex h-20 w-56 items-center justify-center rounded-sm border border-dashed border-border bg-muted text-[11px] text-muted-foreground">
                Right-click this area
              </ContextMenuTrigger>
              <ContextMenuContent>
                <ContextMenuItem>Separate audio</ContextMenuItem>
                <ContextMenuItem>Group</ContextMenuItem>
                <ContextMenuSeparator />
                <ContextMenuItem variant="destructive">Remove</ContextMenuItem>
              </ContextMenuContent>
            </ContextMenu>
          </div>
        </Section>

        <Section
          title="Tooltip"
          description="Tool-rack buttons show the action name and registered shortcut."
        >
          <TooltipProvider>
            <div className="flex gap-1">
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      size="icon-sm"
                      variant="secondary"
                      aria-label="Place marker"
                    >
                      <FlagIcon />
                    </Button>
                  }
                />
                <TooltipContent side="bottom" className="flex items-center gap-2">
                  <span>Place marker</span>
                  <kbd className="font-mono text-[10px] opacity-70">M</kbd>
                </TooltipContent>
              </Tooltip>
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      aria-label="Toggle looping"
                    >
                      <RepeatIcon />
                    </Button>
                  }
                />
                <TooltipContent side="bottom" className="flex items-center gap-2">
                  <span>Loop playback</span>
                  <kbd className="font-mono text-[10px] opacity-70">L</kbd>
                </TooltipContent>
              </Tooltip>
            </div>
          </TooltipProvider>
        </Section>

        <Section
          title="Transition grid"
          description="Library cards drawn in the properties pane when a transition item is selected."
        >
          <div className="max-w-md">
            <TransitionGrid selectedId={transitionId} onSelect={setTransitionId} />
          </div>
        </Section>

        <Section
          title="Theme tokens"
          description="Semantic surfaces from the selected class theme. Change View, Choose Theme to see these update."
        >
          <div className="grid grid-cols-4 gap-2 sm:grid-cols-8">
            {TOKEN_SWATCHES.map((token) => (
              <div key={token.name} className="flex flex-col gap-1">
                <div
                  className={`h-10 rounded-sm border border-border ${token.className}`}
                />
                <span className="truncate font-mono text-[10px] text-muted-foreground">
                  {token.name}
                </span>
              </div>
            ))}
          </div>
        </Section>
      </div>
    </main>
  );
};
