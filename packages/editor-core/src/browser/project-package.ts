import { strFromU8, strToU8, unzip, zip } from "fflate";
import type { AssetId } from "../types";
import type { EditorProject } from "../model";
import { validateProject } from "../model";

export type BrambleMediaEntry = {
  assetId: AssetId;
  path: string;
  name: string;
  type: string;
  lastModified: number;
};

export type BrambleManifest = {
  format: "bramble";
  version: 1;
  project: EditorProject;
  media: BrambleMediaEntry[];
};

export const safeArchiveName = (name: string) =>
  name.replace(/[\\/\0]/g, "-").replace(/^\.+$/, "file") || "file";

const zipFiles = (files: Record<string, Uint8Array>) =>
  new Promise<Uint8Array>((resolve, reject) => {
    zip(files, { level: 0 }, (error, data) => (error ? reject(error) : resolve(data)));
  });

const unzipFiles = (data: Uint8Array) =>
  new Promise<Record<string, Uint8Array>>((resolve, reject) => {
    unzip(data, (error, files) => (error ? reject(error) : resolve(files)));
  });

export const writeProjectPackage = async (
  project: EditorProject,
  resolveFile: (assetId: AssetId) => File | undefined | Promise<File | undefined>,
) => {
  const entries: Record<string, Uint8Array> = {};
  const media: BrambleMediaEntry[] = [];
  for (const asset of project.assets) {
    if (asset.kind !== "media") continue;
    const file = await resolveFile(asset.id);
    if (!file)
      throw new Error(
        `The media file “${asset.name}” is missing and the project cannot be packaged.`,
      );
    const path = `media/${asset.id}/${safeArchiveName(file.name || asset.name)}`;
    entries[path] = new Uint8Array(await file.arrayBuffer());
    media.push({
      assetId: asset.id,
      path,
      name: file.name || asset.name,
      type: file.type || asset.metadata?.mimeType || "application/octet-stream",
      lastModified: file.lastModified,
    });
  }
  const manifest: BrambleManifest = { format: "bramble", version: 1, project, media };
  entries["project.json"] = strToU8(JSON.stringify(manifest, null, 2));
  const archive = await zipFiles(entries);
  return new Blob([archive as BlobPart], { type: "application/zip" });
};

export const readProjectPackage = async (
  file: File,
): Promise<{ project: EditorProject; media: Array<{ assetId: AssetId; file: File }> }> => {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b;
  if (!isZip) {
    const value: unknown = JSON.parse(strFromU8(bytes));
    if (!validateProject(value)) throw new Error("This is not a valid Bramble project.");
    return { project: value, media: [] };
  }
  const entries = await unzipFiles(bytes);
  const manifestBytes = entries["project.json"];
  if (!manifestBytes) throw new Error("This Bramble archive does not contain project.json.");
  const manifest = JSON.parse(strFromU8(manifestBytes)) as Partial<BrambleManifest>;
  if (
    manifest.format !== "bramble" ||
    manifest.version !== 1 ||
    !validateProject(manifest.project)
  ) {
    throw new Error("This is not a valid Bramble project archive.");
  }
  const project = manifest.project;
  const projectAssetIds = new Set(
    project.assets.filter((asset) => asset.kind === "media").map((asset) => asset.id),
  );
  const media = (manifest.media ?? []).map((entry) => {
    if (!projectAssetIds.has(entry.assetId) || !entry.path.startsWith("media/")) {
      throw new Error("The Bramble archive contains an invalid media entry.");
    }
    const data = entries[entry.path];
    if (!data) throw new Error(`The packaged media file “${entry.name}” is missing.`);
    return {
      assetId: entry.assetId,
      file: new File([data as BlobPart], entry.name, {
        type: entry.type,
        lastModified: entry.lastModified,
      }),
    };
  });
  if (media.length !== projectAssetIds.size) {
    throw new Error("The Bramble archive is missing one or more media files.");
  }
  return { project, media };
};
