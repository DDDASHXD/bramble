/** Shared hidden SVG used by effects that need `url(#id)` canvas filters. */

const ROOT_ID = "skx-effect-svg-root";

export const ensureEffectSvgRoot = (): SVGSVGElement | null => {
  if (typeof document === "undefined") return null;
  const existing = document.getElementById(ROOT_ID);
  if (existing instanceof SVGSVGElement) return existing;

  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("id", ROOT_ID);
  svg.setAttribute("width", "0");
  svg.setAttribute("height", "0");
  svg.setAttribute("aria-hidden", "true");
  svg.style.position = "absolute";
  svg.style.width = "0";
  svg.style.height = "0";
  svg.style.overflow = "hidden";
  svg.style.pointerEvents = "none";

  const defs = document.createElementNS("http://www.w3.org/2000/svg", "defs");
  svg.appendChild(defs);
  document.body.appendChild(svg);
  return svg;
};

/**
 * Upsert an SVG filter. When `signature` matches the last build for this id,
 * the DOM is left untouched so playback does not thrash filter graphs every frame.
 */
export const upsertSvgFilter = (
  filterId: string,
  build: (filter: SVGFilterElement) => void,
  signature?: string,
) => {
  const root = ensureEffectSvgRoot();
  if (!root) return;
  const defs = root.querySelector("defs");
  if (!defs) return;

  let filter = defs.querySelector(`#${CSS.escape(filterId)}`) as SVGFilterElement | null;
  if (!filter) {
    filter = document.createElementNS("http://www.w3.org/2000/svg", "filter");
    filter.setAttribute("id", filterId);
    filter.setAttribute("color-interpolation-filters", "sRGB");
    defs.appendChild(filter);
  }
  if (signature !== undefined && filter.dataset.signature === signature) return;
  while (filter.firstChild) filter.removeChild(filter.firstChild);
  build(filter);
  if (signature !== undefined) filter.dataset.signature = signature;
};
