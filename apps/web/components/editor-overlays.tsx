"use client";

import React from "react";
import { XIcon, UploadCloudIcon } from "lucide-react";
import { solidColor, type ProjectSettings } from "@workspace/editor-core";
import { PcButton, PcColor, PcField, PcNumber, PcText } from "./pcui-fields";
import { defaultProjectDraft, type ProjectDraft } from "./project-utils";
import {
  keyboardShortcuts,
  shortcutCategories,
} from "@/lib/keyboard-shortcuts";
import { ShortcutLabel } from "./shortcut-label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@workspace/ui/components/select";
import { BrambleMark } from "./bramble-mark";

export type OverlayKind = "new" | "settings" | "export" | "shortcuts" | "about" | null;

const Shell = ({
  title,
  onClose,
  children,
  wide = false,
}: {
  title: string;
  onClose?: () => void;
  children: React.ReactNode;
  wide?: boolean;
}) => (
  <div
    className="fixed inset-0 z-[200] flex items-center justify-center bg-black/65 p-6"
    role="dialog"
    aria-modal="true"
    aria-label={title}
  >
    <div
      className={`max-h-full overflow-auto rounded border border-border bg-card shadow-2xl ${wide ? "w-[620px]" : "w-[460px]"}`}
    >
      <div className="flex h-11 items-center border-b border-border px-4">
        <h2 className="flex-1 text-sm font-semibold text-card-foreground">{title}</h2>
        {onClose && (
          <button
            className="rounded p-1 text-muted-foreground hover:bg-secondary hover:text-card-foreground"
            onClick={onClose}
          >
            <XIcon size={16} />
          </button>
        )}
      </div>
      {children}
    </div>
  </div>
);

const SettingsFields = ({
  draft,
  setDraft,
  includeName = false,
}: {
  draft: ProjectDraft;
  setDraft(next: ProjectDraft): void;
  includeName?: boolean;
}) => (
  <div className="space-y-1 p-4">
    {includeName && (
      <PcField label="Project name">
        <PcText value={draft.name} onChange={(name) => setDraft({ ...draft, name })} />
      </PcField>
    )}
    <div className="grid grid-cols-2">
      <PcField label="Width">
        <PcNumber
          min={16}
          max={16384}
          value={draft.width}
          onChange={(width) => setDraft({ ...draft, width: Math.round(width) })}
        />
      </PcField>
      <PcField label="Height">
        <PcNumber
          min={16}
          max={16384}
          value={draft.height}
          onChange={(height) => setDraft({ ...draft, height: Math.round(height) })}
        />
      </PcField>
    </div>
    <PcField label="Frame rate">
      <PcNumber
        min={1}
        max={240}
        step={0.001}
        value={draft.frameRate.numerator / draft.frameRate.denominator}
        onChange={(fps) =>
          setDraft({
            ...draft,
            frameRate: { numerator: Math.round(fps * 1000), denominator: 1000 },
          })
        }
      />
    </PcField>
    <PcField label="Audio rate">
      <PcNumber
        min={8000}
        max={192000}
        value={draft.sampleRate}
        onChange={(sampleRate) =>
          setDraft({ ...draft, sampleRate: Math.round(sampleRate) })
        }
      />
    </PcField>
    <PcField label="Background">
      <PcColor
        value={draft.background}
        modes={["solid"]}
        onChange={(paint) =>
          setDraft({ ...draft, background: solidColor(paint) })
        }
      />
    </PcField>
  </div>
);

export function NewProjectOverlay({
  onCreate,
  onClose,
  initial = defaultProjectDraft(),
}: {
  onCreate(draft: ProjectDraft, files: File[]): void;
  onClose?: () => void;
  initial?: ProjectDraft;
}) {
  const [draft, setDraft] = React.useState(initial);
  const [files, setFiles] = React.useState<File[]>([]);
  const input = React.useRef<HTMLInputElement>(null);
  const addFiles = (incoming: FileList | File[]) => setFiles(Array.from(incoming));
  return (
    <Shell title="Create a new Bramble project" onClose={onClose} wide>
      <SettingsFields draft={draft} setDraft={setDraft} includeName />
      <div className="px-6 pb-4">
        <input
          ref={input}
          hidden
          multiple
          type="file"
          accept="video/*,audio/*,image/*"
          onChange={(e) => e.target.files && addFiles(e.target.files)}
        />
        <button
          onClick={() => input.current?.click()}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            addFiles(e.dataTransfer.files);
          }}
          className="flex h-24 w-full flex-col items-center justify-center rounded border border-dashed border-border bg-background/50 text-xs text-muted-foreground hover:border-primary"
        >
          <UploadCloudIcon size={22} className="mb-2" />
          {files.length
            ? `${files.length} file${files.length === 1 ? "" : "s"} ready to import`
            : "Drop a clip to start, or click to choose media"}
        </button>
      </div>
      <div className="flex justify-end gap-2 border-t border-border p-3 [&_.pcui-button]:m-0">
        <PcButton text="Create project" onClick={() => onCreate(draft, files)} />
      </div>
    </Shell>
  );
}

export function ProjectSettingsOverlay({
  settings,
  name,
  onApply,
  onClose,
}: {
  settings: ProjectSettings;
  name: string;
  onApply(draft: ProjectDraft): void;
  onClose(): void;
}) {
  const [draft, setDraft] = React.useState<ProjectDraft>({ ...settings, name });
  return (
    <Shell title="Project settings" onClose={onClose}>
      <SettingsFields draft={draft} setDraft={setDraft} />
      <div className="flex justify-end border-t border-border p-3 [&_.pcui-button]:m-0">
        <PcButton text="Apply settings" onClick={() => onApply(draft)} />
      </div>
    </Shell>
  );
}

export type ExportSettings = {
  format: "mp4" | "gif";
  width: number;
  height: number;
  fps: number;
  quality: number;
  fileName: string;
  gifColors?: number;
  gifDither?: "none" | "bayer" | "sierra2_4a";
};
export function ExportSettingsOverlay({
  settings,
  name,
  onExport,
  onClose,
}: {
  settings: ProjectSettings;
  name: string;
  onExport(value: ExportSettings): void;
  onClose(): void;
}) {
  const projectFps = settings.frameRate.numerator / settings.frameRate.denominator;
  const gifScale = Math.min(1, 640 / settings.width);
  const mp4Settings = React.useRef({
    width: settings.width,
    height: settings.height,
    fps: projectFps,
  });
  const gifSettings = React.useRef({
    width: Math.round(settings.width * gifScale),
    height: Math.round(settings.height * gifScale),
    fps: Math.min(15, projectFps),
  });
  const [value, setValue] = React.useState<ExportSettings>({
    format: "mp4",
    width: settings.width,
    height: settings.height,
    fps: projectFps,
    quality: 18,
    fileName: name,
    gifColors: 128,
    gifDither: "sierra2_4a",
  });
  const changeFormat = (format: ExportSettings["format"]) => {
    const current = { width: value.width, height: value.height, fps: value.fps };
    if (value.format === "gif") gifSettings.current = current;
    else mp4Settings.current = current;
    setValue({
      ...value,
      format,
      ...(format === "gif" ? gifSettings.current : mp4Settings.current),
    });
  };
  return (
    <Shell title="Export" onClose={onClose}>
      <div className="space-y-1 p-4">
        <PcField label="File type">
          <Select
            value={value.format}
            onValueChange={(format) =>
              format && changeFormat(format as ExportSettings["format"])
            }
          >
            <SelectTrigger size="sm" className="w-full">
              <SelectValue>
                {(format) => (format === "gif" ? "Animated GIF" : "MP4 video")}
              </SelectValue>
            </SelectTrigger>
            <SelectContent alignItemWithTrigger={false} align="start">
              <SelectItem value="mp4">MP4 video</SelectItem>
              <SelectItem value="gif">Animated GIF</SelectItem>
            </SelectContent>
          </Select>
        </PcField>
        <PcField label="File name">
          <PcText
            value={value.fileName}
            onChange={(fileName) => setValue({ ...value, fileName })}
          />
        </PcField>
        <div className="grid grid-cols-2">
          <PcField label="Width">
            <PcNumber
              min={16}
              max={16384}
              value={value.width}
              onChange={(width) => setValue({ ...value, width: Math.round(width) })}
            />
          </PcField>
          <PcField label="Height">
            <PcNumber
              min={16}
              max={16384}
              value={value.height}
              onChange={(height) => setValue({ ...value, height: Math.round(height) })}
            />
          </PcField>
        </div>
        <PcField label="Frame rate">
          <PcNumber
            min={1}
            max={value.format === "gif" ? 60 : 240}
            value={value.fps}
            onChange={(fps) => setValue({ ...value, fps })}
          />
        </PcField>
        {value.format === "mp4" && (
          <PcField label="Quality (CRF)">
            <PcNumber
              min={0}
              max={51}
              value={value.quality}
              onChange={(quality) => setValue({ ...value, quality })}
            />
          </PcField>
        )}
        {value.format === "gif" && (
          <>
            <PcField label="Colors">
              <PcNumber
                min={2}
                max={256}
                value={value.gifColors ?? 128}
                onChange={(gifColors) =>
                  setValue({ ...value, gifColors: Math.round(gifColors) })
                }
              />
            </PcField>
            <PcField label="Dithering">
              <Select
                value={value.gifDither ?? "sierra2_4a"}
                onValueChange={(gifDither) =>
                  gifDither &&
                  setValue({
                    ...value,
                    gifDither: gifDither as ExportSettings["gifDither"],
                  })
                }
              >
                <SelectTrigger size="sm" className="w-full">
                  <SelectValue>
                    {(dithering) =>
                      ({
                        sierra2_4a: "Smooth",
                        bayer: "Compact",
                        none: "None (smallest)",
                      })[dithering as string] ?? String(dithering)
                    }
                  </SelectValue>
                </SelectTrigger>
                <SelectContent alignItemWithTrigger={false} align="start">
                  <SelectItem value="sierra2_4a">Smooth</SelectItem>
                  <SelectItem value="bayer">Compact</SelectItem>
                  <SelectItem value="none">None (smallest)</SelectItem>
                </SelectContent>
              </Select>
            </PcField>
            <p className="px-2 pt-2 text-[11px] leading-4 text-muted-foreground">
              Lower resolution, frame rate, and color count produce substantially
              smaller GIFs. The defaults are optimized for sharing in a browser.
            </p>
          </>
        )}
      </div>
      <div className="flex justify-end border-t border-border p-3 [&_.pcui-button]:m-0">
        <PcButton
          text={value.format === "gif" ? "Export GIF" : "Export MP4"}
          onClick={() => onExport(value)}
        />
      </div>
    </Shell>
  );
}

export const AboutOverlay = ({ onClose }: { onClose(): void }) => (
  <Shell title="About Bramble" onClose={onClose}>
    <div className="p-8 text-center">
      <BrambleMark className="mx-auto mb-1.5 h-24 w-auto text-muted-foreground" />
      <div className="text-3xl font-semibold text-card-foreground">Bramble</div>
      <p className="mt-8 text-xs text-muted-foreground">
        A focused, local-first video editor.
      </p>
      <p className="mt-6 font-mono text-[10px] text-muted-foreground">
        Bramble 0.1.0 · Editor Core 1
      </p>
    </div>
  </Shell>
);

const ShortcutCategoryList = ({
  category,
}: {
  category: (typeof shortcutCategories)[number];
}) => (
  <section>
    <h3 className="mb-2 text-xs font-semibold text-foreground">{category}</h3>
    <div className="divide-y divide-border/60 border-y border-border/60">
      {keyboardShortcuts
        .filter((shortcut) => shortcut.category === category)
        .map((shortcut) => (
          <div
            key={shortcut.id}
            className="flex min-h-8 items-center justify-between gap-4 py-1.5 text-[11px]"
          >
            <span className="text-muted-foreground">{shortcut.label}</span>
            <kbd className="shrink-0 rounded border border-border bg-background px-2 py-0.5 font-mono text-[10px] text-foreground shadow-sm">
              <ShortcutLabel id={shortcut.id} />
            </kbd>
          </div>
        ))}
    </div>
  </section>
);

const shortcutColumns: readonly (readonly (typeof shortcutCategories)[number][])[] =
  [
    ["File", "Edit", "View"],
    ["Tools", "Playback", "Sequence"],
  ];

export const KeyboardShortcutsOverlay = ({ onClose }: { onClose(): void }) => (
  <Shell title="Keyboard shortcuts" onClose={onClose} wide>
    <div className="grid grid-cols-2 items-start gap-x-8 p-5">
      {shortcutColumns.map((column) => (
        <div key={column.join("-")} className="flex flex-col gap-6">
          {column.map((category) => (
            <ShortcutCategoryList key={category} category={category} />
          ))}
        </div>
      ))}
    </div>
  </Shell>
);
