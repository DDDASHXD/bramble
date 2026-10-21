import {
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
  ShapesIcon,
  TypeIcon,
} from "lucide-react";
import {
  type PaletteItemPreview,
  type PalettePreviewIcon,
  type PalettePromptIcon,
} from "@/lib/app-commands";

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

export const PromptFieldIcon = ({ name }: { name: PalettePromptIcon }) => {
  const Icon = PROMPT_ICONS[name];
  return <Icon className="size-full" />;
};

export const PromptPreview = ({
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
