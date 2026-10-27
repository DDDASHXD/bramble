import type { PenPoint, VectorNode, VectorScene, VectorStroke } from "../model";
import { normalizePaint, solidPaint, type Paint } from "../paint";
import {
  createVectorNodeId,
  identityMatrix,
  multiplyMatrix,
  type Mat,
  vectorTransform,
} from "./geometry";

type XmlEl = {
  tag: string;
  attrs: Record<string, string>;
  children: XmlEl[];
  text: string;
};

const SVG_NS = "http://www.w3.org/2000/svg";

const parseAttrs = (source: string) => {
  const attrs: Record<string, string> = {};
  const pattern = /([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let match = pattern.exec(source);
  while (match) {
    const name = match[1]?.split(":").pop();
    if (name) attrs[name] = match[2] ?? match[3] ?? "";
    match = pattern.exec(source);
  }
  return attrs;
};

const parseXml = (source: string): XmlEl | null => {
  const input = source
    .replace(/<\?[\s\S]*?\?>/g, "")
    .replace(/<!DOCTYPE[\s\S]*?>/gi, "")
    .replace(/<!--[\s\S]*?-->/g, "");
  const parseChildren = (from: number, until: string | null): { nodes: XmlEl[]; index: number } => {
    const nodes: XmlEl[] = [];
    let index = from;
    let text = "";
    while (index < input.length) {
      const lt = input.indexOf("<", index);
      if (lt < 0) {
        text += input.slice(index);
        break;
      }
      text += input.slice(index, lt);
      if (input.startsWith("</", lt)) {
        const close = input.indexOf(">", lt);
        const name = input.slice(lt + 2, close).trim().split(":").pop() ?? "";
        if (until && name === until) {
          if (nodes.length === 1 && nodes[0] && text.trim()) nodes[0].text += text;
          else if (text.trim() && nodes.length === 0) {
            /* text only */
          }
          return { nodes, index: close + 1 };
        }
        index = close + 1;
        continue;
      }
      const close = input.indexOf(">", lt);
      if (close < 0) break;
      const raw = input.slice(lt + 1, close).trim();
      const self = raw.endsWith("/");
      const body = self ? raw.slice(0, -1) : raw;
      const tag = body.split(/\s/)[0]?.split(":").pop() ?? "";
      const el: XmlEl = { tag, attrs: parseAttrs(body), children: [], text: "" };
      index = close + 1;
      if (!self && tag) {
        const inner = parseChildren(index, tag);
        el.children = inner.nodes;
        el.text = inner.nodes.length ? el.text : input.slice(index, input.indexOf("</", index));
        const textStart = index;
        const textEnd = input.indexOf("</", textStart);
        if (!el.children.length && textEnd > textStart) el.text = input.slice(textStart, textEnd);
        index = inner.index;
      }
      if (tag) nodes.push(el);
      text = "";
    }
    return { nodes, index };
  };
  const root = parseChildren(0, null).nodes.find((node) => node.tag === "svg");
  return root ?? null;
};

const numberOf = (value: string | undefined, fallback = 0) => {
  if (!value) return fallback;
  const match = /[+-]?(?:\d+\.?\d*|\.\d+)/.exec(value);
  const parsed = match ? Number(match[0]) : NaN;
  return Number.isFinite(parsed) ? parsed : fallback;
};

const styleMap = (attrs: Record<string, string>) => {
  const map: Record<string, string> = { ...attrs };
  for (const part of (attrs.style ?? "").split(";")) {
    const [name, value] = part.split(":");
    if (name && value) map[name.trim()] = value.trim();
  }
  return map;
};

const gradientLibrary = new Map<string, Paint>();

const unitOf = (value: string | undefined, fallback: number) => {
  if (!value) return fallback;
  const amount = numberOf(value, fallback);
  return value.trim().endsWith("%") ? amount / 100 : amount;
};

const collectGradients = (el: XmlEl) => {
  if (el.tag === "linearGradient" || el.tag === "radialGradient") {
    const id = el.attrs.id;
    const stops = el.children
      .filter((child) => child.tag === "stop")
      .map((child) => {
        const style = styleMap(child.attrs);
        const color = paintOf(style["stop-color"]) ?? solidPaint("#000000");
        return {
          offset: unitOf(style.offset, 0),
          color: color.type === "solid" ? color.color : "#000000",
          opacity: numberOf(style["stop-opacity"], 1),
        };
      });
    if (id && stops.length) {
      if (el.tag === "radialGradient") {
        gradientLibrary.set(id, { type: "radial", stops });
      } else {
        const x1 = unitOf(el.attrs.x1, 0);
        const y1 = unitOf(el.attrs.y1, 0);
        const x2 = unitOf(el.attrs.x2, 1);
        const y2 = unitOf(el.attrs.y2, 0);
        const angle = (Math.atan2(x2 - x1, -(y2 - y1)) * 180) / Math.PI;
        gradientLibrary.set(id, { type: "linear", angle, stops });
      }
    }
  }
  for (const child of el.children) collectGradients(child);
};

const paintOf = (value: string | undefined): Paint | null => {
  if (!value || value === "none" || value === "transparent") return null;
  const reference = /^url\(#([^)]+)\)$/.exec(value.trim());
  if (reference) return gradientLibrary.get(reference[1] ?? "") ?? null;
  if (value === "currentColor") return solidPaint("#000000");
  const rgb = /rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)/i.exec(value);
  if (rgb) {
    const hex = [rgb[1], rgb[2], rgb[3]]
      .map((part) => Number(part).toString(16).padStart(2, "0"))
      .join("");
    return solidPaint(`#${hex}`);
  }
  if (value === "black") return solidPaint("#000000");
  if (value === "white") return solidPaint("#ffffff");
  return normalizePaint(value, "#000000");
};

const strokeOf = (style: Record<string, string>): VectorStroke | null => {
  const paint = paintOf(style.stroke);
  if (!paint) return null;
  const dash = (style["stroke-dasharray"] ?? "")
    .split(/[\s,]+/)
    .map((part) => Number(part))
    .filter((part) => Number.isFinite(part) && part > 0);
  const cap = style["stroke-linecap"];
  const join = style["stroke-linejoin"];
  return {
    paint,
    width: numberOf(style["stroke-width"], 1),
    cap: cap === "butt" || cap === "square" ? cap : "round",
    join: join === "miter" || join === "bevel" ? join : "round",
    dash: dash.length ? dash : undefined,
  };
};

const translateMatrix = (x: number, y: number): Mat => ({ a: 1, b: 0, c: 0, d: 1, e: x, f: y });
const scaleMatrix = (x: number, y: number): Mat => ({ a: x, b: 0, c: 0, d: y, e: 0, f: 0 });
const rotateMatrix = (degrees: number): Mat => {
  const rad = (degrees * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return { a: cos, b: sin, c: -sin, d: cos, e: 0, f: 0 };
};

const parseTransform = (value: string | undefined): Mat => {
  if (!value) return identityMatrix();
  let matrix = identityMatrix();
  const pattern = /(matrix|translate|scale|rotate)\s*\(([^)]*)\)/g;
  let match = pattern.exec(value);
  while (match) {
    const kind = match[1];
    const args = (match[2] ?? "")
      .split(/[\s,]+/)
      .map((part) => Number(part))
      .filter((part) => Number.isFinite(part));
    let next = identityMatrix();
    if (kind === "matrix" && args.length >= 6) {
      next = { a: args[0]!, b: args[1]!, c: args[2]!, d: args[3]!, e: args[4]!, f: args[5]! };
    } else if (kind === "translate") {
      next = translateMatrix(args[0] ?? 0, args[1] ?? 0);
    } else if (kind === "scale") {
      next = scaleMatrix(args[0] ?? 1, args[1] ?? args[0] ?? 1);
    } else if (kind === "rotate") {
      next = rotateMatrix(args[0] ?? 0);
      if (args.length >= 3) {
        next = multiplyMatrix(
          multiplyMatrix(translateMatrix(args[1] ?? 0, args[2] ?? 0), next),
          translateMatrix(-(args[1] ?? 0), -(args[2] ?? 0)),
        );
      }
    }
    matrix = multiplyMatrix(matrix, next);
    match = pattern.exec(value);
  }
  return matrix;
};

const decompose = (matrix: Mat) => {
  const scaleX = Math.hypot(matrix.a, matrix.b) || 1;
  const scaleY = Math.hypot(matrix.c, matrix.d) || 1;
  const rotation = (Math.atan2(matrix.b, matrix.a) * 180) / Math.PI;
  const perpendicular = Math.abs(matrix.a * matrix.c + matrix.b * matrix.d);
  const skewed = perpendicular > 0.001 * scaleX * scaleY;
  return {
    x: matrix.e,
    y: matrix.f,
    rotation,
    scaleX,
    scaleY: matrix.a * matrix.d - matrix.b * matrix.c < 0 ? -scaleY : scaleY,
    skewed,
  };
};

const baseNode = (
  name: string,
  parentId: string | null,
  order: number,
  style: Record<string, string>,
  matrix: Mat,
) => {
  const parts = decompose(matrix);
  return {
    id: createVectorNodeId(),
    name,
    parentId,
    order,
    visible: style.display !== "none" && style.visibility !== "hidden",
    locked: false,
    opacity: numberOf(style.opacity, 1) || 1,
    transform: {
      ...vectorTransform(parts.skewed ? 0 : parts.x, parts.skewed ? 0 : parts.y),
      rotation: parts.skewed ? 0 : parts.rotation,
      scale: {
        x: parts.skewed ? 1 : parts.scaleX,
        y: parts.skewed ? 1 : parts.scaleY,
      },
    },
    fill: style.fill === undefined ? solidPaint("#000000") : paintOf(style.fill),
    stroke: strokeOf(style),
  };
};

const pathTokens = (d: string) =>
  d.match(/[a-zA-Z]|[-+]?(?:\d*\.\d+|\d+)(?:e[-+]?\d+)?/gi) ?? [];

const parsePathData = (d: string): { points: PenPoint[]; closed: boolean } => {
  const tokens = pathTokens(d);
  const points: PenPoint[] = [];
  let index = 0;
  let command = "";
  let cx = 0;
  let cy = 0;
  let sx = 0;
  let sy = 0;
  let closed = false;
  let prev: { x: number; y: number } | null = null;
  const read = () => Number(tokens[index++] ?? 0);
  const hasNumber = () => index < tokens.length && !/^[a-zA-Z]$/.test(tokens[index] ?? "");
  while (index < tokens.length) {
    if (/^[a-zA-Z]$/.test(tokens[index] ?? "")) command = tokens[index++] ?? "";
    const relative = command === command.toLowerCase();
    const op = command.toUpperCase();
    if (op === "Z") {
      closed = true;
      const last = points[points.length - 1];
      if (last) last.closeSubpath = true;
      cx = sx;
      cy = sy;
      prev = null;
      continue;
    }
    if (op === "M") {
      const x = read() + (relative ? cx : 0);
      const y = read() + (relative ? cy : 0);
      points.push({ x, y, pressure: points.length ? 0 : 0.5 });
      cx = sx = x;
      cy = sy = y;
      command = relative ? "l" : "L";
      prev = null;
      continue;
    }
    if (op === "L") {
      const x = read() + (relative ? cx : 0);
      const y = read() + (relative ? cy : 0);
      points.push({ x, y, pressure: 0.5 });
      cx = x;
      cy = y;
      prev = null;
      continue;
    }
    if (op === "H") {
      const x = read() + (relative ? cx : 0);
      points.push({ x, y: cy, pressure: 0.5 });
      cx = x;
      prev = null;
      continue;
    }
    if (op === "V") {
      const y = read() + (relative ? cy : 0);
      points.push({ x: cx, y, pressure: 0.5 });
      cy = y;
      prev = null;
      continue;
    }
    if (op === "C" || op === "S" || op === "Q") {
      let c1x = 0;
      let c1y = 0;
      let c2x = 0;
      let c2y = 0;
      let x = 0;
      let y = 0;
      if (op === "C") {
        c1x = read() + (relative ? cx : 0);
        c1y = read() + (relative ? cy : 0);
        c2x = read() + (relative ? cx : 0);
        c2y = read() + (relative ? cy : 0);
        x = read() + (relative ? cx : 0);
        y = read() + (relative ? cy : 0);
      } else if (op === "S") {
        const reflected = prev
          ? { x: cx * 2 - prev.x, y: cy * 2 - prev.y }
          : { x: cx, y: cy };
        c1x = reflected.x;
        c1y = reflected.y;
        c2x = read() + (relative ? cx : 0);
        c2y = read() + (relative ? cy : 0);
        x = read() + (relative ? cx : 0);
        y = read() + (relative ? cy : 0);
      } else {
        const qx = read() + (relative ? cx : 0);
        const qy = read() + (relative ? cy : 0);
        x = read() + (relative ? cx : 0);
        y = read() + (relative ? cy : 0);
        c1x = cx + (2 / 3) * (qx - cx);
        c1y = cy + (2 / 3) * (qy - cy);
        c2x = x + (2 / 3) * (qx - x);
        c2y = y + (2 / 3) * (qy - y);
      }
      const last = points[points.length - 1];
      if (last) last.handleOut = { x: c1x - last.x, y: c1y - last.y };
      points.push({
        x,
        y,
        pressure: 0.5,
        handleIn: { x: c2x - x, y: c2y - y },
      });
      prev = { x: c2x, y: c2y };
      cx = x;
      cy = y;
      if (!hasNumber()) continue;
      continue;
    }
    if (!command) break;
    index += 1;
  }
  return { points, closed };
};

const pointsAttr = (value: string | undefined) => {
  const nums = (value ?? "")
    .trim()
    .split(/[\s,]+/)
    .map((part) => Number(part))
    .filter((part) => Number.isFinite(part));
  const points: PenPoint[] = [];
  for (let index = 0; index + 1 < nums.length; index += 2) {
    points.push({ x: nums[index] ?? 0, y: nums[index + 1] ?? 0, pressure: points.length ? 0.5 : 0.5 });
  }
  return points;
};

const walk = (el: XmlEl, parentId: string | null, orderStart: { value: number }): VectorNode[] => {
  const style = styleMap(el.attrs);
  const matrix = parseTransform(style.transform);
  const tag = el.tag;
  if (tag === "g") {
    const id = createVectorNodeId();
    const group: VectorNode = {
      ...baseNode(style.id || "Group", parentId, orderStart.value, style, matrix),
      id,
      type: "group",
      fill: null,
      stroke: null,
    };
    orderStart.value += 1;
    const children = el.children.flatMap((child) => walk(child, id, orderStart));
    return [group, ...children];
  }
  const nodeBase = baseNode(style.id || tag, parentId, orderStart.value, style, matrix);
  orderStart.value += 1;
  if (tag === "path") {
    const parsed = parsePathData(style.d ?? "");
    if (!parsed.points.length) return [];
    const node: VectorNode = {
      ...nodeBase,
      type: "path",
      points: parsed.points,
      closed: parsed.closed,
    };
    return [node];
  }
  if (tag === "rect") {
    const node: VectorNode = {
      ...nodeBase,
      type: "rectangle",
      transform: {
        ...nodeBase.transform,
        position: {
          x: nodeBase.transform.position.x + (nodeBase.transform.scale.x === 1 ? numberOf(style.x) : 0),
          y: nodeBase.transform.position.y + (nodeBase.transform.scale.y === 1 ? numberOf(style.y) : 0),
        },
      },
      width: numberOf(style.width),
      height: numberOf(style.height),
      cornerRadius: numberOf(style.rx || style.ry),
    };
    if (style.transform) {
      const placed = multiplyMatrix(
        matrix,
        translateMatrix(numberOf(style.x), numberOf(style.y)),
      );
      const parts = decompose(placed);
      node.transform = {
        ...vectorTransform(parts.x, parts.y),
        rotation: parts.rotation,
        scale: { x: parts.scaleX, y: parts.scaleY },
      };
    }
    return [node];
  }
  if (tag === "circle" || tag === "ellipse") {
    const rx = tag === "circle" ? numberOf(style.r) : numberOf(style.rx);
    const ry = tag === "circle" ? numberOf(style.r) : numberOf(style.ry);
    const node: VectorNode = {
      ...nodeBase,
      type: "ellipse",
      transform: {
        ...nodeBase.transform,
        position: {
          x: nodeBase.transform.position.x + numberOf(style.cx) - rx,
          y: nodeBase.transform.position.y + numberOf(style.cy) - ry,
        },
      },
      width: rx * 2,
      height: ry * 2,
    };
    return [node];
  }
  if (tag === "line") {
    const x1 = numberOf(style.x1);
    const y1 = numberOf(style.y1);
    const node: VectorNode = {
      ...nodeBase,
      type: "line",
      fill: null,
      transform: {
        ...nodeBase.transform,
        position: {
          x: nodeBase.transform.position.x + x1,
          y: nodeBase.transform.position.y + y1,
        },
      },
      x2: numberOf(style.x2) - x1,
      y2: numberOf(style.y2) - y1,
    };
    return [node];
  }
  if (tag === "polyline" || tag === "polygon") {
    const points = pointsAttr(style.points);
    if (!points.length) return [];
    const node: VectorNode = {
      ...nodeBase,
      type: "path",
      points,
      closed: tag === "polygon",
      fill: tag === "polyline" ? null : nodeBase.fill,
    };
    return [node];
  }
  if (tag === "text") {
    const size = numberOf(style["font-size"], 16);
    const content = (el.text || el.children.map((child) => child.text).join("") || "Text").trim();
    const node: VectorNode = {
      ...nodeBase,
      type: "text",
      fill: nodeBase.fill,
      stroke: nodeBase.stroke,
      transform: {
        ...nodeBase.transform,
        position: {
          x: nodeBase.transform.position.x + numberOf(style.x),
          y: nodeBase.transform.position.y + numberOf(style.y) - size,
        },
      },
      width: Math.max(40, content.length * size * 0.6),
      height: size * 1.4,
      text: {
        content: content || "Text",
        sizing: "auto",
        style: {
          fontFamily: (style["font-family"] ?? "sans-serif").split(",")[0]?.replace(/['"]/g, "") || "sans-serif",
          fontSize: size,
          fontWeight: numberOf(style["font-weight"], style["font-weight"] === "bold" ? 700 : 400) || 400,
          color: nodeBase.fill ?? solidPaint("#000000"),
          align: style["text-anchor"] === "middle" ? "center" : style["text-anchor"] === "end" ? "right" : "left",
        },
      },
    };
    return [node];
  }
  if (tag === "image") {
    const node: VectorNode = {
      ...nodeBase,
      type: "image",
      fill: null,
      stroke: null,
      assetId: style.href || style["xlink:href"] || "",
      transform: {
        ...nodeBase.transform,
        position: {
          x: nodeBase.transform.position.x + numberOf(style.x),
          y: nodeBase.transform.position.y + numberOf(style.y),
        },
      },
      width: numberOf(style.width, 100),
      height: numberOf(style.height, 100),
    };
    return [node];
  }
  return el.children.flatMap((child) => walk(child, parentId, orderStart));
};

export const parseSvg = (markup: string): VectorScene => {
  const root = parseXml(markup);
  if (!root) return { width: 1920, height: 1080, nodes: [] };
  const viewBox = (root.attrs.viewBox ?? "").split(/[\s,]+/).map((part) => Number(part));
  const minX = viewBox.length === 4 && viewBox.every((part) => Number.isFinite(part)) ? viewBox[0]! : 0;
  const minY = viewBox.length === 4 ? viewBox[1]! : 0;
  const width =
    (viewBox.length === 4 ? viewBox[2] : undefined) || numberOf(root.attrs.width, 1920);
  const height =
    (viewBox.length === 4 ? viewBox[3] : undefined) || numberOf(root.attrs.height, 1080);
  gradientLibrary.clear();
  collectGradients(root);
  const order = { value: 0 };
  let nodes = root.children.flatMap((child) => walk(child, null, order));
  if (minX || minY) {
    nodes = nodes.map((node) =>
      node.parentId
        ? node
        : {
            ...node,
            transform: {
              ...node.transform,
              position: {
                x: node.transform.position.x - minX,
                y: node.transform.position.y - minY,
              },
            },
          },
    );
  }
  return {
    width: Math.max(1, width || 1920),
    height: Math.max(1, height || 1080),
    nodes,
  };
};

const gradientDefs: string[] = [];

const paintToken = (paint: Paint | null) => {
  if (!paint) return "none";
  if (paint.type === "solid") return paint.color;
  const id = `paint${gradientDefs.length}`;
  const stops = paint.stops
    .map(
      (stop) =>
        `<stop offset="${stop.offset}" stop-color="${stop.color}" stop-opacity="${stop.opacity}" />`,
    )
    .join("");
  if (paint.type === "radial") {
    gradientDefs.push(
      `<radialGradient id="${id}" gradientUnits="objectBoundingBox" cx="0.5" cy="0.5" r="0.5">${stops}</radialGradient>`,
    );
  } else {
    const rad = (paint.angle * Math.PI) / 180;
    const dx = Math.sin(rad);
    const dy = -Math.cos(rad);
    gradientDefs.push(
      `<linearGradient id="${id}" gradientUnits="objectBoundingBox" x1="${0.5 - dx / 2}" y1="${0.5 - dy / 2}" x2="${0.5 + dx / 2}" y2="${0.5 + dy / 2}">${stops}</linearGradient>`,
    );
  }
  return `url(#${id})`;
};

const escapeAttr = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

const transformAttr = (node: VectorNode) => {
  const { position, rotation, scale } = node.transform;
  const parts: string[] = [];
  if (position.x || position.y) parts.push(`translate(${position.x} ${position.y})`);
  if (rotation) parts.push(`rotate(${rotation})`);
  if (scale.x !== 1 || scale.y !== 1) parts.push(`scale(${scale.x} ${scale.y})`);
  return parts.length ? ` transform="${parts.join(" ")}"` : "";
};

const paintAttrs = (node: VectorNode) => {
  const fill = ` fill="${paintToken(node.fill)}"`;
  if (!node.stroke || node.stroke.width <= 0) return `${fill} stroke="none"`;
  const dash = node.stroke.dash?.length ? ` stroke-dasharray="${node.stroke.dash.join(" ")}"` : "";
  return `${fill} stroke="${paintToken(node.stroke.paint)}" stroke-width="${node.stroke.width}" stroke-linecap="${node.stroke.cap}" stroke-linejoin="${node.stroke.join}"${dash}`;
};

const pathData = (points: PenPoint[], closed: boolean) => {
  let data = "";
  points.forEach((point, index) => {
    const command = index === 0 || point.pressure === 0 ? "M" : "L";
    if (command === "L" && (point.handleIn || points[index - 1]?.handleOut)) {
      const previous = points[index - 1];
      if (!previous) return;
      const c1x = previous.x + (previous.handleOut?.x ?? 0);
      const c1y = previous.y + (previous.handleOut?.y ?? 0);
      const c2x = point.x + (point.handleIn?.x ?? 0);
      const c2y = point.y + (point.handleIn?.y ?? 0);
      data += ` C ${c1x} ${c1y} ${c2x} ${c2y} ${point.x} ${point.y}`;
    } else {
      data += ` ${command} ${point.x} ${point.y}`;
    }
    if (point.closeSubpath) data += " Z";
  });
  if (closed && !points.some((point) => point.closeSubpath)) data += " Z";
  return data.trim();
};

const emitNode = (
  node: VectorNode,
  nodes: VectorNode[],
  imageHref?: (assetId: string) => string | null,
): string => {
  const common = `${transformAttr(node)} opacity="${node.opacity}"${node.visible ? "" : ' display="none"'}`;
  if (node.type === "group") {
    const children = nodes
      .filter((candidate) => candidate.parentId === node.id)
      .sort((a, b) => a.order - b.order)
      .map((child) => emitNode(child, nodes, imageHref))
      .join("");
    return `<g${common}>${children}</g>`;
  }
  if (node.type === "path") {
    return `<path${common}${paintAttrs(node)} d="${pathData(node.points, node.closed)}" />`;
  }
  if (node.type === "rectangle") {
    return `<rect${common}${paintAttrs(node)} width="${node.width}" height="${node.height}" rx="${node.cornerRadius}" />`;
  }
  if (node.type === "ellipse") {
    return `<ellipse${common}${paintAttrs(node)} cx="${node.width / 2}" cy="${node.height / 2}" rx="${node.width / 2}" ry="${node.height / 2}" />`;
  }
  if (node.type === "polygon") {
    const points: string[] = [];
    const sides = Math.max(3, Math.round(node.sides));
    for (let index = 0; index < sides; index += 1) {
      const angle = -Math.PI / 2 + (index * Math.PI * 2) / sides;
      points.push(
        `${node.width / 2 + (Math.cos(angle) * node.width) / 2},${node.height / 2 + (Math.sin(angle) * node.height) / 2}`,
      );
    }
    return `<polygon${common}${paintAttrs(node)} points="${points.join(" ")}" />`;
  }
  if (node.type === "line") {
    return `<line${common}${paintAttrs(node)} x1="0" y1="0" x2="${node.x2}" y2="${node.y2}" />`;
  }
  if (node.type === "text") {
    const style = node.text.style;
    const color = paintToken(normalizePaint(style.color, "#000000"));
    return `<text${common} fill="${color}" font-family="${escapeAttr(style.fontFamily)}" font-size="${style.fontSize}" font-weight="${style.fontWeight}" y="${style.fontSize}">${escapeAttr(node.text.content)}</text>`;
  }
  const href = imageHref?.(node.assetId) ?? "";
  return `<image${common} href="${escapeAttr(href)}" width="${node.width}" height="${node.height}" />`;
};

export const serializeVectorScene = (
  scene: VectorScene,
  options?: { imageHref?: (assetId: string) => string | null },
) => {
  gradientDefs.length = 0;
  const body = scene.nodes
    .filter((node) => node.parentId === null)
    .sort((a, b) => a.order - b.order)
    .map((node) => emitNode(node, scene.nodes, options?.imageHref))
    .join("");
  const defs = gradientDefs.length ? `<defs>${gradientDefs.join("")}</defs>` : "";
  return `<svg xmlns="${SVG_NS}" width="${scene.width}" height="${scene.height}" viewBox="0 0 ${scene.width} ${scene.height}">${defs}${body}</svg>`;
};
