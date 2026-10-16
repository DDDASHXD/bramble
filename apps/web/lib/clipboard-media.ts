import type { TrackId } from "@workspace/editor-core";

export const isEditableEventTarget = (target: EventTarget | null) =>
  target instanceof HTMLInputElement ||
  target instanceof HTMLTextAreaElement ||
  target instanceof HTMLSelectElement ||
  (target instanceof HTMLElement && target.isContentEditable);

export const isImportableMediaFile = (file: File) =>
  file.type.startsWith("image/") ||
  file.type.startsWith("video/") ||
  file.type.startsWith("audio/") ||
  /\.svg$/i.test(file.name);

const namedClipboardFile = (file: File, index: number) => {
  if (file.name && file.name !== "blob") return file;
  const subtype = file.type.split("/")[1]?.split("+")[0] || "png";
  return new File([file], `pasted-image-${Date.now()}-${index}.${subtype}`, {
    type: file.type || "image/png",
    lastModified: file.lastModified,
  });
};

export const filesFromDataTransfer = (data: DataTransfer | null): File[] => {
  if (!data) return [];
  const collected: File[] = [];
  for (const file of Array.from(data.files ?? [])) {
    if (isImportableMediaFile(file)) collected.push(file);
  }
  if (collected.length) return collected.map(namedClipboardFile);
  for (const item of Array.from(data.items ?? [])) {
    if (item.kind !== "file") continue;
    const file = item.getAsFile();
    if (file && isImportableMediaFile(file)) collected.push(file);
  }
  return collected.map(namedClipboardFile);
};

export const filesFromClipboardItems = async (
  items: ClipboardItem[],
): Promise<File[]> => {
  const collected: File[] = [];
  for (const [index, item] of items.entries()) {
    const imageType = item.types.find((type) => type.startsWith("image/"));
    if (!imageType) continue;
    const blob = await item.getType(imageType);
    const subtype = imageType.split("/")[1]?.split("+")[0] || "png";
    collected.push(
      new File([blob], `pasted-image-${Date.now()}-${index}.${subtype}`, {
        type: imageType,
      }),
    );
  }
  return collected;
};

export type MediaPasteFocus =
  | { pane: "browser" }
  | { pane: "timeline"; trackId?: TrackId }
  | { pane: "other" };

let lastMediaPasteFocus: Exclude<MediaPasteFocus, { pane: "other" }> = {
  pane: "timeline",
};

export const resolveMediaPasteFocus = (
  active: Element | null,
): MediaPasteFocus => {
  if (!active) return { pane: "other" };
  if (active.closest('[data-editor-pane="browser"]')) return { pane: "browser" };
  const track = active.closest("[data-timeline-track]");
  if (track instanceof HTMLElement && track.dataset.timelineTrack) {
    return {
      pane: "timeline",
      trackId: track.dataset.timelineTrack as TrackId,
    };
  }
  if (active.closest('[data-editor-pane="timeline"]')) return { pane: "timeline" };
  return { pane: "other" };
};

/** Keep the last browser/timeline target so Edit > Paste still works after the menubar steals focus. */
export const rememberMediaPasteFocus = (active: Element | null) => {
  const focus = resolveMediaPasteFocus(active);
  if (focus.pane === "browser") {
    lastMediaPasteFocus = { pane: "browser" };
    return;
  }
  if (focus.pane === "timeline") {
    lastMediaPasteFocus = {
      pane: "timeline",
      trackId: focus.trackId,
    };
  }
};

export const mediaPasteFocusForAction = (
  active?: Element | null,
): Exclude<MediaPasteFocus, { pane: "other" }> => {
  const resolved =
    active !== undefined
      ? active
      : typeof document !== "undefined"
        ? document.activeElement
        : null;
  const focus = resolveMediaPasteFocus(resolved);
  if (focus.pane !== "other") return focus;
  return lastMediaPasteFocus;
};
