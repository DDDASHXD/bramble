import {
  cloneNodes,
  createVectorNodeId,
  isVectorLibraryAsset,
  normalizePaint,
  offsetRoots,
  parseSvg,
  sceneContentBounds,
  sceneFromDrawing,
  vectorTransform,
  type AssetNode,
  type VectorNode,
} from "@workspace/editor-core";
import type { VectorRuntimeAsset } from "./workspace";

const stroke = (color: string, width: number) =>
  width > 0
    ? {
        paint: normalizePaint(color, "#111111"),
        width,
        cap: "round" as const,
        join: "round" as const,
      }
    : null;

export const nodesForAssetDrop = async (
  asset: AssetNode,
  runtime: VectorRuntimeAsset | undefined,
  point: { x: number; y: number },
): Promise<VectorNode[] | null> => {
  if (!isVectorLibraryAsset(asset)) return null;
  if (asset.kind === "media" && asset.mediaKind === "image") {
    const node: VectorNode = {
      id: createVectorNodeId(),
      type: "image",
      name: asset.name,
      parentId: null,
      order: 0,
      visible: true,
      locked: false,
      opacity: 1,
      transform: vectorTransform(point.x, point.y),
      fill: null,
      stroke: null,
      assetId: asset.id,
      width: runtime?.width || 320,
      height: runtime?.height || 180,
    };
    return [node];
  }
  if (asset.kind === "media" && asset.mediaKind === "svg") {
    const text = runtime ? await runtime.file.text() : "";
    const parsed = parseSvg(text);
    const bounds = sceneContentBounds(parsed);
    return offsetRoots(
      cloneNodes(parsed.nodes),
      point.x - (Number.isFinite(bounds.x) ? bounds.x : 0),
      point.y - (Number.isFinite(bounds.y) ? bounds.y : 0),
    );
  }
  if (asset.kind !== "graphic") return null;
  if (asset.graphicKind === "vector" && asset.vector) {
    const bounds = sceneContentBounds(asset.vector);
    return offsetRoots(
      cloneNodes(asset.vector.nodes),
      point.x - (Number.isFinite(bounds.x) ? bounds.x : 0),
      point.y - (Number.isFinite(bounds.y) ? bounds.y : 0),
    );
  }
  if (asset.graphicKind === "drawing" && asset.drawing) {
    const scene = sceneFromDrawing(asset.drawing, 1, 1);
    return offsetRoots(scene.nodes, point.x, point.y);
  }
  if (asset.graphicKind === "text" && asset.text) {
    const node: VectorNode = {
      id: createVectorNodeId(),
      type: "text",
      name: asset.name,
      parentId: null,
      order: 0,
      visible: true,
      locked: false,
      opacity: 1,
      transform: vectorTransform(point.x, point.y),
      fill: null,
      stroke: null,
      width: asset.text.boxWidth ?? 320,
      height: asset.text.boxHeight ?? 80,
      text: structuredClone(asset.text),
    };
    return [node];
  }
  if (asset.graphicKind === "shape" && asset.shape) {
    const data = asset.shape.data as {
      width?: number;
      height?: number;
      fill?: string;
      stroke?: string;
      strokeWidth?: number;
      sides?: number;
    };
    const width = data.width ?? 200;
    const height = data.height ?? 200;
    const common = {
      id: createVectorNodeId(),
      name: asset.name,
      parentId: null,
      order: 0,
      visible: true,
      locked: false,
      opacity: 1,
      transform: vectorTransform(point.x, point.y),
      fill: data.fill ? normalizePaint(data.fill, "#ffffff") : null,
      stroke: stroke(data.stroke ?? "#111111", data.strokeWidth ?? 0),
    };
    if (asset.shape.kind === "ellipse") {
      return [{ ...common, type: "ellipse", width, height }];
    }
    if (asset.shape.kind === "polygon") {
      return [{ ...common, type: "polygon", width, height, sides: data.sides ?? 5 }];
    }
    if (asset.shape.kind === "line") {
      return [{ ...common, type: "line", fill: null, x2: width, y2: 0 }];
    }
    return [{ ...common, type: "rectangle", width, height, cornerRadius: 0 }];
  }
  return null;
};
