import type {
  PenPoint,
  Transform2D,
  VectorNode,
  VectorPathNode,
  VectorScene,
} from "../model";

export type Vec = { x: number; y: number };
export type Mat = { a: number; b: number; c: number; d: number; e: number; f: number };
export type Bounds = { x: number; y: number; width: number; height: number };

export const vectorTransform = (x = 0, y = 0): Transform2D => ({
  position: { x, y },
  scale: { x: 1, y: 1 },
  rotation: 0,
  anchor: { x: 0, y: 0 },
});

export const createVectorNodeId = () =>
  `node_${globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2)}`;

export const mirrorHandle = (handle: Vec): Vec => ({ x: -handle.x, y: -handle.y });

export const identityMatrix = (): Mat => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 });

export const multiplyMatrix = (left: Mat, right: Mat): Mat => ({
  a: left.a * right.a + left.c * right.b,
  b: left.b * right.a + left.d * right.b,
  c: left.a * right.c + left.c * right.d,
  d: left.b * right.c + left.d * right.d,
  e: left.a * right.e + left.c * right.f + left.e,
  f: left.b * right.e + left.d * right.f + left.f,
});

export const matrixFromTransform = (transform: Transform2D): Mat => {
  const rad = (transform.rotation * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const sx = transform.scale.x;
  const sy = transform.scale.y;
  return {
    a: sx * cos,
    b: sx * sin,
    c: -sy * sin,
    d: sy * cos,
    e: transform.position.x,
    f: transform.position.y,
  };
};

export const applyMatrix = (matrix: Mat, x: number, y: number): Vec => ({
  x: matrix.a * x + matrix.c * y + matrix.e,
  y: matrix.b * x + matrix.d * y + matrix.f,
});

export const invertMatrix = (matrix: Mat): Mat => {
  const det = matrix.a * matrix.d - matrix.b * matrix.c || 1;
  return {
    a: matrix.d / det,
    b: -matrix.b / det,
    c: -matrix.c / det,
    d: matrix.a / det,
    e: (matrix.c * matrix.f - matrix.d * matrix.e) / det,
    f: (matrix.b * matrix.e - matrix.a * matrix.f) / det,
  };
};

export const findNode = (scene: VectorScene, id: string) =>
  scene.nodes.find((node) => node.id === id) ?? null;

export const childNodes = (scene: VectorScene, parentId: string | null) =>
  scene.nodes
    .filter((node) => node.parentId === parentId)
    .sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));

export const nextOrder = (scene: VectorScene, parentId: string | null) =>
  childNodes(scene, parentId).reduce((max, node) => Math.max(max, node.order), -1) + 1;

export const worldMatrix = (scene: VectorScene, id: string): Mat => {
  const node = findNode(scene, id);
  if (!node) return identityMatrix();
  const local = matrixFromTransform(node.transform);
  if (!node.parentId) return local;
  return multiplyMatrix(worldMatrix(scene, node.parentId), local);
};

const include = (bounds: { minX: number; minY: number; maxX: number; maxY: number }, x: number, y: number) => {
  bounds.minX = Math.min(bounds.minX, x);
  bounds.minY = Math.min(bounds.minY, y);
  bounds.maxX = Math.max(bounds.maxX, x);
  bounds.maxY = Math.max(bounds.maxY, y);
};

export const pathBounds = (points: PenPoint[]): Bounds => {
  if (!points.length) return { x: 0, y: 0, width: 0, height: 0 };
  const box = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const point of points) {
    include(box, point.x, point.y);
    if (point.handleIn) include(box, point.x + point.handleIn.x, point.y + point.handleIn.y);
    if (point.handleOut) include(box, point.x + point.handleOut.x, point.y + point.handleOut.y);
  }
  return {
    x: box.minX,
    y: box.minY,
    width: Math.max(0, box.maxX - box.minX),
    height: Math.max(0, box.maxY - box.minY),
  };
};

export const nodeLocalBounds = (scene: VectorScene, node: VectorNode): Bounds => {
  if (node.type === "path") return pathBounds(node.points);
  if (node.type === "line") {
    const x = Math.min(0, node.x2);
    const y = Math.min(0, node.y2);
    return { x, y, width: Math.abs(node.x2), height: Math.abs(node.y2) };
  }
  if (node.type === "group") {
    const children = childNodes(scene, node.id);
    if (!children.length) return { x: 0, y: 0, width: 0, height: 0 };
    const box = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
    for (const child of children) {
      const bounds = nodeLocalBounds(scene, child);
      const matrix = matrixFromTransform(child.transform);
      for (const corner of boundsCorners(bounds)) {
        const point = applyMatrix(matrix, corner.x, corner.y);
        include(box, point.x, point.y);
      }
    }
    if (!Number.isFinite(box.minX)) return { x: 0, y: 0, width: 0, height: 0 };
    return {
      x: box.minX,
      y: box.minY,
      width: Math.max(0, box.maxX - box.minX),
      height: Math.max(0, box.maxY - box.minY),
    };
  }
  return { x: 0, y: 0, width: node.width, height: node.height };
};

export const boundsCorners = (bounds: Bounds): Vec[] => [
  { x: bounds.x, y: bounds.y },
  { x: bounds.x + bounds.width, y: bounds.y },
  { x: bounds.x + bounds.width, y: bounds.y + bounds.height },
  { x: bounds.x, y: bounds.y + bounds.height },
];

export const worldBounds = (scene: VectorScene, node: VectorNode): Bounds => {
  const local = nodeLocalBounds(scene, node);
  const matrix = worldMatrix(scene, node.id);
  const box = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const corner of boundsCorners(local)) {
    const point = applyMatrix(matrix, corner.x, corner.y);
    include(box, point.x, point.y);
  }
  if (!Number.isFinite(box.minX)) return { x: 0, y: 0, width: 0, height: 0 };
  return {
    x: box.minX,
    y: box.minY,
    width: Math.max(0, box.maxX - box.minX),
    height: Math.max(0, box.maxY - box.minY),
  };
};

export const sceneContentBounds = (scene: VectorScene): Bounds => {
  const roots = childNodes(scene, null);
  if (!roots.length) return { x: 0, y: 0, width: 0, height: 0 };
  const box = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const node of roots) {
    const bounds = worldBounds(scene, node);
    include(box, bounds.x, bounds.y);
    include(box, bounds.x + bounds.width, bounds.y + bounds.height);
  }
  return {
    x: box.minX,
    y: box.minY,
    width: Math.max(0, box.maxX - box.minX),
    height: Math.max(0, box.maxY - box.minY),
  };
};

const nextIndex = (points: PenPoint[], index: number, closed: boolean) => {
  if (index < points.length - 1) {
    const next = points[index + 1];
    if (next && next.pressure !== 0) return index + 1;
  }
  return closed ? 0 : -1;
};

const cubicAt = (p0: Vec, p1: Vec, p2: Vec, p3: Vec, t: number): Vec => {
  const u = 1 - t;
  return {
    x: u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x,
    y: u * u * u * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y,
  };
};

const segmentControls = (start: PenPoint, end: PenPoint) => ({
  p0: { x: start.x, y: start.y },
  p1: { x: start.x + (start.handleOut?.x ?? 0), y: start.y + (start.handleOut?.y ?? 0) },
  p2: { x: end.x + (end.handleIn?.x ?? 0), y: end.y + (end.handleIn?.y ?? 0) },
  p3: { x: end.x, y: end.y },
});

export const distanceToPath = (
  points: PenPoint[],
  closed: boolean,
  x: number,
  y: number,
) => {
  let best = Infinity;
  for (let index = 0; index < points.length; index += 1) {
    const start = points[index];
    if (!start || start.pressure === 0 && index > 0) {
      /* still measure the segment that starts here when it continues */
    }
    const endIndex = nextIndex(points, index, closed && points.every((point) => point.pressure !== 0));
    if (endIndex < 0) continue;
    const end = points[endIndex];
    if (!end || !start) continue;
    if (end.pressure === 0) continue;
    const { p0, p1, p2, p3 } = segmentControls(start, end);
    const steps = 16;
    let previous = p0;
    for (let step = 1; step <= steps; step += 1) {
      const point = cubicAt(p0, p1, p2, p3, step / steps);
      const length = Math.hypot(point.x - previous.x, point.y - previous.y) || 1;
      const t = Math.max(
        0,
        Math.min(
          1,
          ((x - previous.x) * (point.x - previous.x) +
            (y - previous.y) * (point.y - previous.y)) /
            (length * length),
        ),
      );
      const px = previous.x + (point.x - previous.x) * t;
      const py = previous.y + (point.y - previous.y) * t;
      best = Math.min(best, Math.hypot(x - px, y - py));
      previous = point;
    }
  }
  return best;
};

const pointInPolygon = (points: Vec[], x: number, y: number) => {
  let inside = false;
  for (let index = 0, previous = points.length - 1; index < points.length; previous = index, index += 1) {
    const a = points[index];
    const b = points[previous];
    if (!a || !b) continue;
    if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y || 1e-9) + a.x) {
      inside = !inside;
    }
  }
  return inside;
};

export const samplePath = (points: PenPoint[], closed: boolean, steps = 12): Vec[] => {
  const sampled: Vec[] = [];
  for (let index = 0; index < points.length; index += 1) {
    const start = points[index];
    if (!start) continue;
    if (!sampled.length || start.pressure === 0) sampled.push({ x: start.x, y: start.y });
    const endIndex = nextIndex(points, index, closed);
    if (endIndex < 0) continue;
    const end = points[endIndex];
    if (!end || end.pressure === 0) continue;
    const { p0, p1, p2, p3 } = segmentControls(start, end);
    for (let step = 1; step <= steps; step += 1) {
      sampled.push(cubicAt(p0, p1, p2, p3, step / steps));
    }
  }
  return sampled;
};

const hitLocal = (bounds: Bounds, x: number, y: number, pad: number) =>
  x >= bounds.x - pad &&
  y >= bounds.y - pad &&
  x <= bounds.x + bounds.width + pad &&
  y <= bounds.y + bounds.height + pad;

export const pointInNode = (scene: VectorScene, node: VectorNode, x: number, y: number) => {
  if (node.type === "group") return false;
  const local = applyMatrix(invertMatrix(worldMatrix(scene, node.id)), x, y);
  const pad = Math.max(4, (node.stroke?.width ?? 0) / 2);
  if (node.type === "path") {
    if (distanceToPath(node.points, node.closed, local.x, local.y) <= pad) return true;
    if (node.closed && node.fill && node.points.length >= 3) {
      return pointInPolygon(samplePath(node.points, true, 8), local.x, local.y);
    }
    return false;
  }
  return hitLocal(nodeLocalBounds(scene, node), local.x, local.y, pad);
};

export const hitNode = (scene: VectorScene, x: number, y: number): VectorNode | null => {
  const visit = (parentId: string | null): VectorNode | null => {
    const children = childNodes(scene, parentId);
    for (let index = children.length - 1; index >= 0; index -= 1) {
      const node = children[index];
      if (!node || !node.visible || node.locked) continue;
      const child = visit(node.id);
      if (child) return child;
      if (pointInNode(scene, node, x, y)) return node;
    }
    return null;
  };
  return visit(null);
};

export type HandleHit = { index: number; handle: "anchor" | "in" | "out" };

export const hitPathHandle = (
  points: PenPoint[],
  x: number,
  y: number,
  radius: number,
): HandleHit | null => {
  for (let index = points.length - 1; index >= 0; index -= 1) {
    const point = points[index];
    if (!point) continue;
    if (point.handleOut) {
      const hx = point.x + point.handleOut.x;
      const hy = point.y + point.handleOut.y;
      if (Math.hypot(hx - x, hy - y) <= radius) return { index, handle: "out" };
    }
    if (point.handleIn) {
      const hx = point.x + point.handleIn.x;
      const hy = point.y + point.handleIn.y;
      if (Math.hypot(hx - x, hy - y) <= radius) return { index, handle: "in" };
    }
  }
  for (let index = points.length - 1; index >= 0; index -= 1) {
    const point = points[index];
    if (!point) continue;
    if (Math.hypot(point.x - x, point.y - y) <= radius) return { index, handle: "anchor" };
  }
  return null;
};

export const hitPathSegment = (
  points: PenPoint[],
  closed: boolean,
  x: number,
  y: number,
  radius: number,
) => {
  let best = -1;
  let bestDistance = radius;
  for (let index = 0; index < points.length; index += 1) {
    const endIndex = nextIndex(points, index, closed);
    if (endIndex < 0) continue;
    const start = points[index];
    const end = points[endIndex];
    if (!start || !end) continue;
    const { p0, p1, p2, p3 } = segmentControls(start, end);
    for (let step = 1; step <= 20; step += 1) {
      const point = cubicAt(p0, p1, p2, p3, step / 20);
      const distance = Math.hypot(point.x - x, point.y - y);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = index;
      }
    }
  }
  return best;
};

export const bendSegment = (
  points: PenPoint[],
  index: number,
  dx: number,
  dy: number,
  closed: boolean,
): PenPoint[] => {
  const endIndex = nextIndex(points, index, closed);
  if (endIndex < 0) return points;
  return points.map((point, pointIndex) => {
    if (pointIndex === index) {
      const handle = point.handleOut ?? { x: 0, y: 0 };
      return { ...point, handleOut: { x: handle.x + dx, y: handle.y + dy } };
    }
    if (pointIndex === endIndex) {
      const handle = point.handleIn ?? { x: 0, y: 0 };
      return { ...point, handleIn: { x: handle.x + dx, y: handle.y + dy } };
    }
    return point;
  });
};

export const insertOnSegment = (
  points: PenPoint[],
  index: number,
  t: number,
  closed: boolean,
): PenPoint[] => {
  const endIndex = nextIndex(points, index, closed);
  const start = points[index];
  const end = endIndex >= 0 ? points[endIndex] : undefined;
  if (!start || !end) return points;
  const { p0, p1, p2, p3 } = segmentControls(start, end);
  const lerp = (a: Vec, b: Vec, amount: number): Vec => ({
    x: a.x + (b.x - a.x) * amount,
    y: a.y + (b.y - a.y) * amount,
  });
  const a = lerp(p0, p1, t);
  const b = lerp(p1, p2, t);
  const c = lerp(p2, p3, t);
  const d = lerp(a, b, t);
  const e = lerp(b, c, t);
  const f = lerp(d, e, t);
  const next = points.map((point, pointIndex) => {
    if (pointIndex === index) {
      return { ...point, handleOut: { x: a.x - p0.x, y: a.y - p0.y } };
    }
    if (pointIndex === endIndex) {
      return { ...point, handleIn: { x: c.x - p3.x, y: c.y - p3.y } };
    }
    return point;
  });
  const inserted: PenPoint = {
    x: f.x,
    y: f.y,
    pressure: 0.5,
    handleIn: { x: d.x - f.x, y: d.y - f.y },
    handleOut: { x: e.x - f.x, y: e.y - f.y },
  };
  const at = endIndex === 0 ? next.length : endIndex;
  next.splice(at, 0, inserted);
  return next;
};

export const isSimpleClosedPath = (node: VectorPathNode) =>
  node.closed &&
  node.points.length >= 3 &&
  node.points.every((point, index) => index === 0 || point.pressure !== 0);

export const localPointOf = (scene: VectorScene, node: VectorNode, x: number, y: number) =>
  applyMatrix(invertMatrix(worldMatrix(scene, node.id)), x, y);

export const selectionRoots = (scene: VectorScene, ids: readonly string[]) => {
  const selected = new Set(ids);
  return ids.filter((id) => {
    let parent = findNode(scene, id)?.parentId ?? null;
    while (parent) {
      if (selected.has(parent)) return false;
      parent = findNode(scene, parent)?.parentId ?? null;
    }
    return true;
  });
};
