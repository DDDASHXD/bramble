import type { PenPath, PenPoint, VectorNode, VectorPathNode, VectorScene } from "../model";
import { solidPaint } from "../paint";
import { combineClosedPaths, type PolygonOp } from "./boolean";
import {
  applyMatrix,
  childNodes,
  createVectorNodeId,
  findNode,
  nextOrder,
  sceneContentBounds,
  selectionRoots,
  vectorTransform,
  worldBounds,
  worldMatrix,
} from "./geometry";

export const emptyVectorScene = (width: number, height: number): VectorScene => ({
  width: Math.max(1, Math.round(width) || 1920),
  height: Math.max(1, Math.round(height) || 1080),
  nodes: [],
});

export const sceneFromDrawing = (
  drawing: PenPath,
  width: number,
  height: number,
): VectorScene => ({
  ...emptyVectorScene(width, height),
  nodes: [
    {
      id: createVectorNodeId(),
      type: "path",
      name: "Drawing",
      parentId: null,
      order: 0,
      visible: true,
      locked: false,
      opacity: 1,
      transform: vectorTransform(width / 2, height / 2),
      fill: null,
      stroke: {
        paint: solidPaint(drawing.color ?? "#ffffff"),
        width: drawing.width ?? 8,
        cap: drawing.brush === "square" ? "square" : "round",
        join: drawing.brush === "square" ? "miter" : "round",
      },
      points: drawing.points.map((point) => ({ ...point })),
      closed: drawing.closed,
    },
  ],
});

export const withNode = (
  scene: VectorScene,
  id: string,
  patch: Record<string, unknown>,
): VectorScene => ({
  ...scene,
  nodes: scene.nodes.map((node) =>
    node.id === id ? ({ ...node, ...patch } as VectorNode) : node,
  ),
});

export const deleteNodes = (scene: VectorScene, ids: readonly string[]): VectorScene => {
  const drop = new Set<string>();
  const collect = (id: string) => {
    drop.add(id);
    for (const node of scene.nodes) {
      if (node.parentId === id) collect(node.id);
    }
  };
  ids.forEach(collect);
  return { ...scene, nodes: scene.nodes.filter((node) => !drop.has(node.id)) };
};

export const insertNodes = (scene: VectorScene, nodes: VectorNode[]): VectorScene => {
  let order = nextOrder(scene, null);
  const placed = nodes.map((node) => {
    if (node.parentId && nodes.some((candidate) => candidate.id === node.parentId)) return node;
    const next = { ...node, parentId: node.parentId, order };
    order += 1;
    return next;
  });
  return { ...scene, nodes: [...scene.nodes, ...placed] };
};

export const cloneNodes = (nodes: VectorNode[]): VectorNode[] => {
  const ids = new Map(nodes.map((node) => [node.id, createVectorNodeId()]));
  return nodes.map((node) => ({
    ...structuredClone(node),
    id: ids.get(node.id) ?? createVectorNodeId(),
    parentId: node.parentId ? (ids.get(node.parentId) ?? null) : null,
  }));
};

const subtree = (scene: VectorScene, ids: readonly string[]) => {
  const keep = new Set<string>();
  const collect = (id: string) => {
    if (keep.has(id)) return;
    keep.add(id);
    for (const node of scene.nodes) {
      if (node.parentId === id) collect(node.id);
    }
  };
  ids.forEach(collect);
  return scene.nodes.filter((node) => keep.has(node.id));
};

export const duplicateNodes = (scene: VectorScene, ids: readonly string[]) => {
  const copies = cloneNodes(subtree(scene, selectionRoots(scene, ids)));
  const copiedRoots = copies.filter(
    (node) => !node.parentId || !copies.some((candidate) => candidate.id === node.parentId),
  );
  const rootIds = new Set(copiedRoots.map((node) => node.id));
  const shifted = copies.map((node) =>
    rootIds.has(node.id)
      ? {
          ...node,
          transform: {
            ...node.transform,
            position: {
              x: node.transform.position.x + 16,
              y: node.transform.position.y + 16,
            },
          },
        }
      : node,
  );
  return {
    scene: insertNodes(scene, shifted),
    ids: copiedRoots.map((node) => node.id),
  };
};

export const groupNodes = (
  scene: VectorScene,
  ids: readonly string[],
): { scene: VectorScene; id: string } | null => {
  const roots = selectionRoots(scene, ids)
    .map((id) => findNode(scene, id))
    .filter((node): node is VectorNode => Boolean(node));
  if (roots.length < 2) return null;
  const parentId = roots[0]?.parentId ?? null;
  const members = roots.filter((node) => node.parentId === parentId);
  if (members.length < 2) return null;
  const boxes = members.map((node) => worldBounds(scene, node));
  const minX = Math.min(...boxes.map((box) => box.x));
  const minY = Math.min(...boxes.map((box) => box.y));
  const id = createVectorNodeId();
  const order = Math.min(...members.map((node) => node.order));
  const memberIds = new Set(members.map((node) => node.id));
  const group: VectorNode = {
    id,
    type: "group",
    name: "Group",
    parentId,
    order,
    visible: true,
    locked: false,
    opacity: 1,
    transform: vectorTransform(minX, minY),
    fill: null,
    stroke: null,
  };
  return {
    id,
    scene: {
      ...scene,
      nodes: [
        group,
        ...scene.nodes.map((node) => {
          if (!memberIds.has(node.id)) return node;
          return {
            ...node,
            parentId: id,
            transform: {
              ...node.transform,
              position: {
                x: node.transform.position.x - minX,
                y: node.transform.position.y - minY,
              },
            },
          };
        }),
      ],
    },
  };
};

export const ungroupNodes = (scene: VectorScene, ids: readonly string[]): VectorScene => {
  let next = scene;
  for (const id of ids) {
    const group = findNode(next, id);
    if (!group || group.type !== "group") continue;
    const rad = (group.transform.rotation * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    next = {
      ...next,
      nodes: next.nodes
        .filter((node) => node.id !== id)
        .map((node) => {
          if (node.parentId !== id) return node;
          const x = node.transform.position.x * group.transform.scale.x;
          const y = node.transform.position.y * group.transform.scale.y;
          return {
            ...node,
            parentId: group.parentId,
            transform: {
              ...node.transform,
              rotation: node.transform.rotation + group.transform.rotation,
              scale: {
                x: node.transform.scale.x * group.transform.scale.x,
                y: node.transform.scale.y * group.transform.scale.y,
              },
              position: {
                x: group.transform.position.x + x * cos - y * sin,
                y: group.transform.position.y + x * sin + y * cos,
              },
            },
          };
        }),
    };
  }
  return next;
};

const descendantIds = (scene: VectorScene, id: string) => {
  const ids = new Set<string>();
  const collect = (parentId: string) => {
    for (const node of scene.nodes) {
      if (node.parentId === parentId) {
        ids.add(node.id);
        collect(node.id);
      }
    }
  };
  collect(id);
  return ids;
};

export const moveNode = (
  scene: VectorScene,
  id: string,
  parentId: string | null,
  beforeId: string | null,
): VectorScene => {
  const node = findNode(scene, id);
  if (!node) return scene;
  if (parentId && (parentId === id || descendantIds(scene, id).has(parentId))) return scene;
  const siblings = childNodes(scene, parentId).filter((candidate) => candidate.id !== id);
  const insertAt = beforeId
    ? siblings.findIndex((candidate) => candidate.id === beforeId)
    : siblings.length;
  const ordered = [...siblings];
  ordered.splice(insertAt < 0 ? ordered.length : insertAt, 0, node);
  const orderOf = new Map(ordered.map((candidate, index) => [candidate.id, index]));
  return {
    ...scene,
    nodes: scene.nodes.map((candidate) => {
      if (candidate.id === id) return { ...candidate, parentId, order: orderOf.get(id) ?? 0 };
      const order = orderOf.get(candidate.id);
      return order === undefined ? candidate : { ...candidate, order };
    }),
  };
};

const worldPathPoints = (scene: VectorScene, node: VectorPathNode): PenPoint[] => {
  const matrix = worldMatrix(scene, node.id);
  return node.points.map((point) => {
    const anchor = applyMatrix(matrix, point.x, point.y);
    const handleOf = (handle: { x: number; y: number } | undefined) => {
      if (!handle) return undefined;
      const tip = applyMatrix(matrix, point.x + handle.x, point.y + handle.y);
      return { x: tip.x - anchor.x, y: tip.y - anchor.y };
    };
    return {
      ...point,
      x: anchor.x,
      y: anchor.y,
      handleIn: handleOf(point.handleIn),
      handleOut: handleOf(point.handleOut),
    };
  });
};

export const booleanNodes = (
  scene: VectorScene,
  idA: string,
  idB: string,
  op: PolygonOp,
): { scene: VectorScene; id: string } | { error: string } => {
  const a = findNode(scene, idA);
  const b = findNode(scene, idB);
  if (!a || !b || a.type !== "path" || b.type !== "path") {
    return { error: "Boolean operations need two paths." };
  }
  if (!a.closed || !b.closed) {
    return { error: "Open paths cannot be combined. Close both paths first." };
  }
  const combined = combineClosedPaths(worldPathPoints(scene, a), worldPathPoints(scene, b), op);
  if (!combined.ok) return { error: combined.error };
  const id = createVectorNodeId();
  const remaining = deleteNodes(scene, [idA, idB]);
  const result: VectorPathNode = {
    id,
    type: "path",
    name: op === "union" ? "Union" : op === "subtract" ? "Subtract" : "Intersect",
    parentId: a.parentId,
    order: Math.min(a.order, b.order),
    visible: true,
    locked: false,
    opacity: a.opacity,
    transform: vectorTransform(),
    fill: a.fill ?? b.fill,
    stroke: a.stroke ?? b.stroke,
    points: combined.points,
    closed: true,
    fillRule: "evenodd",
  };
  return {
    id,
    scene: { ...remaining, nodes: [result, ...remaining.nodes] },
  };
};

export const offsetRoots = (nodes: VectorNode[], dx: number, dy: number): VectorNode[] => {
  const ids = new Set(nodes.map((node) => node.id));
  return nodes.map((node) => {
    if (node.parentId && ids.has(node.parentId)) return node;
    return {
      ...node,
      transform: {
        ...node.transform,
        position: {
          x: node.transform.position.x + dx,
          y: node.transform.position.y + dy,
        },
      },
    };
  });
};

export const isVectorLibraryAsset = (node: {
  kind: string;
  mediaKind?: string;
  graphicKind?: string;
}) => {
  if (node.kind === "media") return node.mediaKind === "image" || node.mediaKind === "svg";
  if (node.kind === "graphic") {
    return (
      node.graphicKind === "text" ||
      node.graphicKind === "shape" ||
      node.graphicKind === "drawing" ||
      node.graphicKind === "vector"
    );
  }
  return false;
};

export const folderContainsVectorLibrary = (
  nodes: readonly {
    id: string;
    parentId: string | null;
    kind: string;
    mediaKind?: string;
    graphicKind?: string;
  }[],
  folderId: string,
): boolean =>
  nodes.some((node) => {
    if (node.parentId !== folderId) return false;
    if (node.kind === "folder") return folderContainsVectorLibrary(nodes, node.id);
    return isVectorLibraryAsset(node);
  });

export const vectorSceneSize = (scene: VectorScene | undefined) => ({
  width: Math.max(1, scene?.width ?? 1920),
  height: Math.max(1, scene?.height ?? 1080),
});

export const placedBounds = sceneContentBounds;
