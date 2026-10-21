/** Browser cap for a single SVG raster edge. Larger scales still use the GPU. */
export const MAX_SVG_RASTER_EDGE = 8192;

export const isSvgMedia = (file: { type: string; name: string }) =>
  file.type === "image/svg+xml" || /\.svg$/i.test(file.name);

export const svgRasterEdge = (
  logical: number,
  scale: number,
  resolution: number,
) =>
  Math.max(
    1,
    Math.min(
      MAX_SVG_RASTER_EDGE,
      Math.round(logical * Math.abs(scale || 1) * (resolution || 1)),
    ),
  );

const parseSvgLength = (value: string | null) => {
  if (!value) return null;
  const match = /^([+-]?(?:\d+\.?\d*|\.\d+))(?:px)?$/.exec(value.trim());
  if (!match) return null;
  const parsed = Number(match[1]);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
};

/**
 * Rewrite an SVG document so the browser rasterizes it at `width` x `height`
 * pixels instead of its intrinsic size. The viewBox is preserved so paths stay
 * vectors inside that pixel box.
 */
export const svgMarkupAtPixelSize = (
  markup: string,
  width: number,
  height: number,
  fallbackViewBox: { width: number; height: number },
) => {
  const doc = new DOMParser().parseFromString(markup, "image/svg+xml");
  const root = doc.documentElement;
  if (root.nodeName.toLowerCase() !== "svg") return null;
  if (doc.querySelector("parsererror")) return null;
  if (!root.getAttribute("viewBox")) {
    const viewWidth =
      parseSvgLength(root.getAttribute("width")) ?? fallbackViewBox.width;
    const viewHeight =
      parseSvgLength(root.getAttribute("height")) ?? fallbackViewBox.height;
    root.setAttribute("viewBox", `0 0 ${viewWidth} ${viewHeight}`);
  }
  root.setAttribute("width", String(Math.max(1, Math.round(width))));
  root.setAttribute("height", String(Math.max(1, Math.round(height))));
  if (!root.getAttribute("xmlns")) {
    root.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  }
  return new XMLSerializer().serializeToString(root);
};

export const loadSvgImage = (markup: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const url = URL.createObjectURL(
      new Blob([markup], { type: "image/svg+xml;charset=utf-8" }),
    );
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Could not rasterize SVG"));
    };
    image.src = url;
  });
