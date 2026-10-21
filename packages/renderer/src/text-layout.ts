import type { TextContent, TimelineItem } from "@workspace/editor-core";
import { applyPaint } from "./paint";

const cssFontFamily = (family: string) =>
  /[^\w-]/.test(family) ? `"${family.replaceAll('"', "")}"` : family;

const canvasFont = (fontWeight: number, fontSize: number, fontFamily: string) =>
  `${fontWeight} ${fontSize}px ${cssFontFamily(fontFamily)}`;

const LINE_HEIGHT = 1.2;

let measureContext: CanvasRenderingContext2D | null = null;

const getMeasureContext = () => {
  if (typeof document === "undefined") return null;
  if (!measureContext) {
    const canvas = document.createElement("canvas");
    measureContext = canvas.getContext("2d");
  }
  return measureContext;
};

export const textLineHeight = (fontSize: number) => fontSize * LINE_HEIGHT;

export const normalizeTextContent = (
  text: TextContent | undefined,
): TextContent | undefined => {
  if (!text) return undefined;
  return {
    content: text.content,
    style: {
      ...text.style,
      verticalAlign: text.style.verticalAlign ?? "top",
    },
    sizing: text.sizing ?? "auto",
    boxWidth: text.boxWidth,
    boxHeight: text.boxHeight,
  };
};

export const applyTextFont = (
  ctx: CanvasRenderingContext2D,
  style: TextContent["style"],
) => {
  ctx.font = canvasFont(style.fontWeight, style.fontSize, style.fontFamily);
  ctx.textAlign = style.align;
  ctx.textBaseline = "middle";
};

export const wrapCanvasText = (
  ctx: CanvasRenderingContext2D,
  content: string,
  maxWidth: number,
): string[] => {
  const paragraphs = content.split("\n");
  const lines: string[] = [];
  for (const paragraph of paragraphs) {
    if (!paragraph) {
      lines.push("");
      continue;
    }
    const words = paragraph.split(/\s+/);
    let current = "";
    for (const word of words) {
      const next = current ? `${current} ${word}` : word;
      if (!current || ctx.measureText(next).width <= maxWidth) {
        current = next;
        continue;
      }
      lines.push(current);
      current = word;
      while (ctx.measureText(current).width > maxWidth && current.length > 1) {
        let split = current.length - 1;
        while (
          split > 1 &&
          ctx.measureText(current.slice(0, split)).width > maxWidth
        )
          split -= 1;
        lines.push(current.slice(0, split));
        current = current.slice(split);
      }
    }
    if (current) lines.push(current);
  }
  return lines.length ? lines : [""];
};

export const measureTextBox = (
  text: TextContent,
): { width: number; height: number; lines: string[] } => {
  const normalized = normalizeTextContent(text)!;
  const ctx = getMeasureContext();
  const fontSize = normalized.style.fontSize;
  const lineHeight = textLineHeight(fontSize);
  if (!ctx) {
    const fallbackWidth =
      normalized.sizing === "fixed"
        ? Math.max(8, normalized.boxWidth ?? 320)
        : Math.max(40, normalized.content.length * fontSize * 0.55);
    const fallbackLines = normalized.content.split("\n");
    return {
      width: fallbackWidth,
      height:
        normalized.sizing === "fixed"
          ? Math.max(8, normalized.boxHeight ?? lineHeight)
          : Math.max(lineHeight, fallbackLines.length * lineHeight),
      lines: fallbackLines,
    };
  }
  applyTextFont(ctx, normalized.style);
  if (normalized.sizing === "fixed") {
    const width = Math.max(8, normalized.boxWidth ?? 320);
    const height = Math.max(8, normalized.boxHeight ?? lineHeight);
    return {
      width,
      height,
      lines: wrapCanvasText(ctx, normalized.content, width),
    };
  }
  const rawLines = normalized.content.split("\n");
  const width = Math.max(
    8,
    ...rawLines.map((line) => ctx.measureText(line || " ").width),
  );
  return {
    width,
    height: Math.max(lineHeight, rawLines.length * lineHeight),
    lines: rawLines.length ? rawLines : [""],
  };
};

export const textItemSize = (item: TimelineItem) => {
  if (!item.text) return { width: 180, height: 80 };
  const measured = measureTextBox(item.text);
  return { width: measured.width, height: measured.height };
};

export const drawTextContent = (
  ctx: CanvasRenderingContext2D,
  text: TextContent,
) => {
  const normalized = normalizeTextContent(text)!;
  const { width, height, lines } = measureTextBox(normalized);
  applyTextFont(ctx, normalized.style);
  applyPaint(ctx, normalized.style.color, {
    x: -width / 2,
    y: -height / 2,
    w: width,
    h: height,
  });
  const lineHeight = textLineHeight(normalized.style.fontSize);
  const blockHeight = lines.length * lineHeight;
  const vertical = normalized.style.verticalAlign ?? "top";
  let startY =
    vertical === "middle"
      ? -blockHeight / 2 + lineHeight / 2
      : vertical === "bottom"
        ? height / 2 - blockHeight + lineHeight / 2
        : -height / 2 + lineHeight / 2;
  if (normalized.sizing === "auto" && vertical === "top") {
    startY = -blockHeight / 2 + lineHeight / 2;
  }
  const x =
    normalized.style.align === "left"
      ? -width / 2
      : normalized.style.align === "right"
        ? width / 2
        : 0;
  for (let index = 0; index < lines.length; index += 1) {
    ctx.fillText(lines[index] ?? "", x, startY + index * lineHeight);
  }
};
