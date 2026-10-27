import type { PaletteItemPreview } from "./actions/types";
import type { AssetNode } from "./model";

const mediaType = (kind: string) => {
  if (kind === "gif") return "GIF";
  if (kind === "svg") return "SVG";
  return kind.charAt(0).toUpperCase() + kind.slice(1);
};

export const newFolderPreview = (name = "Untitled Folder"): PaletteItemPreview => ({
  icon: "folder",
  name,
  type: "Folder",
});

export const previewForAsset = (asset: AssetNode): PaletteItemPreview => {
  if (asset.kind === "folder") {
    return { icon: "folder", name: asset.name, type: "Folder" };
  }
  if (asset.kind === "sequence") {
    return { icon: "sequence", name: asset.name, type: "Sequence" };
  }
  if (asset.kind === "graphic") {
    if (asset.graphicKind === "text") {
      return { icon: "text", name: asset.name, type: "Text" };
    }
    if (asset.graphicKind === "drawing") {
      return { icon: "drawing", name: asset.name, type: "Drawing" };
    }
    if (asset.graphicKind === "vector") {
      return { icon: "drawing", name: asset.name, type: "Vector" };
    }
    return { icon: "shape", name: asset.name, type: "Shape" };
  }
  const icon =
    asset.mediaKind === "audio" ? "audio" : asset.mediaKind === "video" ? "video" : "image";
  return { icon, name: asset.name, type: mediaType(asset.mediaKind) };
};
