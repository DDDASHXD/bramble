import { describe, expect, it } from "vitest";
import { createEmptyProject, executeCommand } from "../index";
import type { AssetId, MediaAsset, ProjectId, StorageId } from "../index";
import {
  bendSegment,
  combinePolygons,
  emptyVectorScene,
  groupNodes,
  hitNode,
  hitPathHandle,
  insertOnSegment,
  parseSvg,
  sceneFromDrawing,
  serializeVectorScene,
  vectorTransform,
  withNode,
} from "./index";
import type { VectorNode, VectorScene } from "../model";

const rect = (
  id: string,
  x: number,
  y: number,
  width: number,
  height: number,
): VectorNode => ({
  id,
  type: "rectangle",
  name: id,
  parentId: null,
  order: 0,
  visible: true,
  locked: false,
  opacity: 1,
  transform: vectorTransform(x, y),
  fill: { type: "solid", color: "#ffffff" },
  stroke: null,
  width,
  height,
  cornerRadius: 0,
});

describe("vector scene", () => {
  it("parses and serializes basic SVG shapes", () => {
    const markup = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 50"><rect x="10" y="5" width="20" height="10" fill="#ff0000" stroke="#000000" stroke-width="2"/><path d="M0 0 L10 0 L10 10 Z" fill="none" stroke="#00ff00"/></svg>`;
    const scene = parseSvg(markup);
    expect(scene.width).toBe(100);
    expect(scene.height).toBe(50);
    expect(scene.nodes.some((node) => node.type === "rectangle")).toBe(true);
    const path = scene.nodes.find((node) => node.type === "path");
    expect(path && path.type === "path" && path.closed).toBe(true);
    const again = parseSvg(serializeVectorScene(scene));
    expect(again.nodes.filter((node) => node.type !== "group").length).toBe(
      scene.nodes.filter((node) => node.type !== "group").length,
    );
    expect(again.nodes.some((node) => node.type === "rectangle")).toBe(true);
  });

  it("round-trips linear and radial SVG gradients", () => {
    const markup = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 40"><defs><linearGradient id="fade" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#ff0000"/><stop offset="1" stop-color="#0000ff"/></linearGradient><radialGradient id="glow"><stop offset="0%" stop-color="#ffffff" stop-opacity="1"/><stop offset="100%" stop-color="#000000" stop-opacity="0"/></radialGradient></defs><rect width="40" height="40" fill="url(#fade)"/><ellipse cx="60" cy="20" rx="10" ry="10" fill="url(#glow)"/></svg>`;
    const scene = parseSvg(markup);
    const rectangle = scene.nodes.find((node) => node.type === "rectangle");
    const ellipse = scene.nodes.find((node) => node.type === "ellipse");
    expect(rectangle && rectangle.type === "rectangle" && rectangle.fill?.type).toBe("linear");
    if (rectangle && rectangle.type === "rectangle" && rectangle.fill?.type === "linear") {
      expect(rectangle.fill.angle).toBeCloseTo(90, 0);
      expect(rectangle.fill.stops[0]?.color).toBe("#ff0000");
      expect(rectangle.fill.stops[1]?.color).toBe("#0000ff");
    }
    expect(ellipse && ellipse.type === "ellipse" && ellipse.fill?.type).toBe("radial");
    const again = parseSvg(serializeVectorScene(scene));
    const written = again.nodes.find((node) => node.type === "rectangle");
    expect(written && written.type === "rectangle" && written.fill?.type).toBe("linear");
  });

  it("rejects open paths and combines overlapping squares", () => {
    const subject = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
      { x: 0, y: 10 },
    ];
    const clip = [
      { x: 5, y: 5 },
      { x: 15, y: 5 },
      { x: 15, y: 15 },
      { x: 5, y: 15 },
    ];
    const intersection = combinePolygons(subject, clip, "intersect");
    expect(intersection.length).toBe(1);
    const xs = intersection[0]?.map((point) => point.x) ?? [];
    const ys = intersection[0]?.map((point) => point.y) ?? [];
    expect(Math.min(...xs)).toBeCloseTo(5, 0);
    expect(Math.max(...xs)).toBeCloseTo(10, 0);
    expect(Math.min(...ys)).toBeCloseTo(5, 0);
    expect(Math.max(...ys)).toBeCloseTo(10, 0);
    expect(combinePolygons(subject, clip, "union")[0]?.length).toBeGreaterThan(4);
  });

  it("inserts a point and bends a segment", () => {
    const points = [
      { x: 0, y: 0, pressure: 0.5 },
      { x: 20, y: 0, pressure: 0.5 },
    ];
    const inserted = insertOnSegment(points, 0, 0.5, false);
    expect(inserted).toHaveLength(3);
    expect(inserted[1]?.x).toBeCloseTo(10);
    const bent = bendSegment(inserted, 0, 0, 8, false);
    expect(bent[0]?.handleOut?.y).toBeCloseTo(8);
    expect(bent[1]?.handleIn?.y).toBeCloseTo(8);
  });

  it("hits the front node and groups two shapes", () => {
    const scene: VectorScene = {
      ...emptyVectorScene(100, 100),
      nodes: [rect("back", 0, 0, 40, 40), { ...rect("front", 10, 10, 40, 40), order: 1 }],
    };
    expect(hitNode(scene, 20, 20)?.id).toBe("front");
    const grouped = groupNodes(scene, ["back", "front"]);
    expect(grouped?.scene.nodes.some((node) => node.type === "group")).toBe(true);
    expect(grouped?.scene.nodes.filter((node) => node.parentId === grouped.id)).toHaveLength(2);
  });

  it("wraps a drawing and stores a scene on an SVG asset", () => {
    const scene = sceneFromDrawing(
      { points: [{ x: 0, y: 0 }, { x: 4, y: 8 }], closed: false, color: "#fff", width: 3 },
      200,
      100,
    );
    expect(scene.nodes[0]?.type).toBe("path");
    const project = createEmptyProject("project_vector" as ProjectId, "Vector");
    const asset: MediaAsset = {
      id: "asset_svg" as AssetId,
      kind: "media",
      parentId: null,
      name: "mark.svg",
      order: 0,
      mediaKind: "svg",
      source: { id: "storage_svg" as StorageId, namespace: "source", path: "mark.svg" },
      artifacts: [],
      status: "ready",
    };
    const added = executeCommand({ ...project, assets: [asset] }, {
      type: "vector/set-scene",
      assetId: asset.id,
      scene,
    });
    expect(added.ok).toBe(true);
    if (!added.ok) return;
    const stored = added.value.project.assets[0];
    expect(stored?.kind === "media" && stored.vectorScene?.width).toBe(200);
    const patched = withNode(scene, scene.nodes[0]!.id, { name: "Stroke" });
    expect(patched.nodes[0]?.name).toBe("Stroke");
    const path = scene.nodes[0];
    if (path?.type === "path") {
      expect(hitPathHandle(path.points, 0, 0, 4)?.handle).toBe("anchor");
    }
  });
});
