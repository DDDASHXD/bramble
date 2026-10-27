import type { PenPoint } from "../model";
import { samplePath } from "./geometry";

export type PolygonOp = "union" | "subtract" | "intersect";
type Pt = { x: number; y: number };
type Frag = { a: Pt; b: Pt; used: boolean };

const EPS = 1e-6;

const keyOf = (point: Pt) =>
  `${Math.round(point.x * 1e5) / 1e5},${Math.round(point.y * 1e5) / 1e5}`;

const orient = (a: Pt, b: Pt, c: Pt) =>
  (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);

const segmentIntersection = (a: Pt, b: Pt, c: Pt, d: Pt): Pt | null => {
  const d1 = orient(c, d, a);
  const d2 = orient(c, d, b);
  const d3 = orient(a, b, c);
  const d4 = orient(a, b, d);
  if (
    ((d1 > EPS && d2 < -EPS) || (d1 < -EPS && d2 > EPS)) &&
    ((d3 > EPS && d4 < -EPS) || (d3 < -EPS && d4 > EPS))
  ) {
    const t = d3 / (d3 - d4 || 1);
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
  }
  return null;
};

const pointInPolygon = (point: Pt, polygon: Pt[]) => {
  let inside = false;
  for (let index = 0, previous = polygon.length - 1; index < polygon.length; previous = index, index += 1) {
    const current = polygon[index];
    const prior = polygon[previous];
    if (!current || !prior) continue;
    if (
      current.y > point.y !== prior.y > point.y &&
      point.x <
        ((prior.x - current.x) * (point.y - current.y)) / (prior.y - current.y || 1e-9) +
          current.x
    ) {
      inside = !inside;
    }
  }
  return inside;
};

const fragmentsOf = (polygon: Pt[], other: Pt[]): Frag[] => {
  const fragments: Frag[] = [];
  for (let index = 0; index < polygon.length; index += 1) {
    const start = polygon[index];
    const end = polygon[(index + 1) % polygon.length];
    if (!start || !end) continue;
    const cuts: Array<{ t: number; point: Pt }> = [
      { t: 0, point: start },
      { t: 1, point: end },
    ];
    for (let otherIndex = 0; otherIndex < other.length; otherIndex += 1) {
      const a = other[otherIndex];
      const b = other[(otherIndex + 1) % other.length];
      if (!a || !b) continue;
      const hit = segmentIntersection(start, end, a, b);
      if (!hit) continue;
      const length = Math.hypot(end.x - start.x, end.y - start.y) || 1;
      const t = Math.hypot(hit.x - start.x, hit.y - start.y) / length;
      if (t > 0.0001 && t < 0.9999) cuts.push({ t, point: hit });
    }
    cuts.sort((left, right) => left.t - right.t);
    for (let cut = 0; cut < cuts.length - 1; cut += 1) {
      const a = cuts[cut]?.point;
      const b = cuts[cut + 1]?.point;
      if (!a || !b) continue;
      if (Math.hypot(a.x - b.x, a.y - b.y) < 0.0001) continue;
      fragments.push({ a, b, used: false });
    }
  }
  return fragments;
};

const probeInside = (fragment: Frag, polygon: Pt[]) => {
  const dx = fragment.b.x - fragment.a.x;
  const dy = fragment.b.y - fragment.a.y;
  const length = Math.hypot(dx, dy) || 1;
  const mid = {
    x: (fragment.a.x + fragment.b.x) / 2 + (-dy / length) * 0.01,
    y: (fragment.a.y + fragment.b.y) / 2 + (dx / length) * 0.01,
  };
  return pointInPolygon(mid, polygon);
};

const stitch = (fragments: Frag[]): Pt[][] => {
  const loops: Pt[][] = [];
  for (const start of fragments) {
    if (start.used) continue;
    const loop: Pt[] = [start.a];
    let current = start;
    current.used = true;
    for (let guard = 0; guard < fragments.length + 2; guard += 1) {
      loop.push(current.b);
      if (keyOf(current.b) === keyOf(start.a)) break;
      const next = fragments.find(
        (fragment) => !fragment.used && keyOf(fragment.a) === keyOf(current.b),
      );
      if (!next) break;
      next.used = true;
      current = next;
    }
    if (loop.length >= 4) loops.push(loop.slice(0, -1));
  }
  return loops;
};

const hasIntersection = (subject: Pt[], clip: Pt[]) => {
  for (let i = 0; i < subject.length; i += 1) {
    const a = subject[i];
    const b = subject[(i + 1) % subject.length];
    if (!a || !b) continue;
    for (let j = 0; j < clip.length; j += 1) {
      const c = clip[j];
      const d = clip[(j + 1) % clip.length];
      if (!c || !d) continue;
      if (segmentIntersection(a, b, c, d)) return true;
    }
  }
  return false;
};

/** Polygon boolean. Each result ring is a closed loop without a repeated endpoint. */
export const combinePolygons = (subject: Pt[], clip: Pt[], op: PolygonOp): Pt[][] => {
  if (subject.length < 3 || clip.length < 3) return [];
  if (!hasIntersection(subject, clip)) {
    const subjectInside = subject[0] ? pointInPolygon(subject[0], clip) : false;
    const clipInside = clip[0] ? pointInPolygon(clip[0], subject) : false;
    if (op === "union") {
      if (subjectInside) return [clip];
      if (clipInside) return [subject];
      return [subject, clip];
    }
    if (op === "intersect") {
      if (subjectInside) return [subject];
      if (clipInside) return [clip];
      return [];
    }
    if (subjectInside) return [];
    if (clipInside) return [subject, [...clip].reverse()];
    return [subject];
  }
  const subjectFragments = fragmentsOf(subject, clip).filter((fragment) => {
    const inside = probeInside(fragment, clip);
    if (op === "intersect") return inside;
    return !inside;
  });
  const clipFragments = fragmentsOf(clip, subject)
    .filter((fragment) => {
      const inside = probeInside(fragment, subject);
      if (op === "union") return !inside;
      if (op === "intersect") return inside;
      return inside;
    })
    .map((fragment) =>
      op === "subtract" ? { a: fragment.b, b: fragment.a, used: false } : fragment,
    );
  return stitch([...subjectFragments, ...clipFragments]);
};

const toPoints = (loops: Pt[][]): PenPoint[] => {
  const points: PenPoint[] = [];
  loops.forEach((loop, loopIndex) => {
    loop.forEach((point, index) => {
      points.push({
        x: point.x,
        y: point.y,
        pressure: loopIndex > 0 && index === 0 ? 0 : 0.5,
        closeSubpath: index === loop.length - 1 ? true : undefined,
      });
    });
  });
  return points;
};

export const combineClosedPaths = (
  subject: PenPoint[],
  clip: PenPoint[],
  op: PolygonOp,
): { ok: true; points: PenPoint[] } | { ok: false; error: string } => {
  if (subject.length < 3 || clip.length < 3) {
    return { ok: false, error: "Open paths cannot be combined. Close both paths first." };
  }
  const subjectPoly = samplePath(subject, true, 10);
  const clipPoly = samplePath(clip, true, 10);
  const loops = combinePolygons(subjectPoly, clipPoly, op);
  if (!loops.length) {
    return { ok: false, error: "The paths do not overlap." };
  }
  return { ok: true, points: toPoints(loops) };
};
