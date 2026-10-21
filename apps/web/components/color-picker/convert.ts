"use client";

export type Rgb = { r: number; g: number; b: number };
export type Hsv = { h: number; s: number; v: number };
export type Hsl = { h: number; s: number; l: number };

export const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

export const normalizeHex = (input: string) => {
  const value = input.trim().replace(/^#/, "");
  if (/^[0-9a-f]{3}$/i.test(value))
    return `#${[...value]
      .map((digit) => digit + digit)
      .join("")
      .toLowerCase()}`;
  if (/^[0-9a-f]{6}$/i.test(value)) return `#${value.toLowerCase()}`;
  return null;
};

export const hexToRgb = (hex: string): Rgb => {
  const normalized = normalizeHex(hex) ?? "#000000";
  return {
    r: parseInt(normalized.slice(1, 3), 16),
    g: parseInt(normalized.slice(3, 5), 16),
    b: parseInt(normalized.slice(5, 7), 16),
  };
};

export const rgbToHex = ({ r, g, b }: Rgb) =>
  `#${[r, g, b]
    .map((channel) =>
      Math.round(clamp(channel, 0, 255))
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;

export const rgbToHsv = ({ r, g, b }: Rgb): Hsv => {
  const red = r / 255;
  const green = g / 255;
  const blue = b / 255;
  const maximum = Math.max(red, green, blue);
  const minimum = Math.min(red, green, blue);
  const delta = maximum - minimum;
  let hue = 0;
  if (delta) {
    if (maximum === red) hue = ((green - blue) / delta) % 6;
    else if (maximum === green) hue = (blue - red) / delta + 2;
    else hue = (red - green) / delta + 4;
    hue = (hue * 60 + 360) % 360;
  }
  return { h: hue, s: maximum ? delta / maximum : 0, v: maximum };
};

export const hsvToRgb = ({ h, s, v }: Hsv): Rgb => {
  const chroma = v * s;
  const section = h / 60;
  const x = chroma * (1 - Math.abs((section % 2) - 1));
  const [red, green, blue] =
    section < 1
      ? [chroma, x, 0]
      : section < 2
        ? [x, chroma, 0]
        : section < 3
          ? [0, chroma, x]
          : section < 4
            ? [0, x, chroma]
            : section < 5
              ? [x, 0, chroma]
              : [chroma, 0, x];
  const match = v - chroma;
  return {
    r: (red + match) * 255,
    g: (green + match) * 255,
    b: (blue + match) * 255,
  };
};

export const rgbToHsl = ({ r, g, b }: Rgb): Hsl => {
  const red = r / 255;
  const green = g / 255;
  const blue = b / 255;
  const maximum = Math.max(red, green, blue);
  const minimum = Math.min(red, green, blue);
  const lightness = (maximum + minimum) / 2;
  if (maximum === minimum) return { h: 0, s: 0, l: lightness };
  const delta = maximum - minimum;
  const saturation =
    lightness > 0.5 ? delta / (2 - maximum - minimum) : delta / (maximum + minimum);
  let hue = 0;
  if (maximum === red) hue = ((green - blue) / delta) % 6;
  else if (maximum === green) hue = (blue - red) / delta + 2;
  else hue = (red - green) / delta + 4;
  return { h: (hue * 60 + 360) % 360, s: saturation, l: lightness };
};

export const hslToRgb = ({ h, s, l }: Hsl): Rgb => {
  if (s === 0) {
    const gray = l * 255;
    return { r: gray, g: gray, b: gray };
  }
  const hueToRgb = (p: number, q: number, t: number) => {
    let next = t;
    if (next < 0) next += 1;
    if (next > 1) next -= 1;
    if (next < 1 / 6) return p + (q - p) * 6 * next;
    if (next < 1 / 2) return q;
    if (next < 2 / 3) return p + (q - p) * (2 / 3 - next) * 6;
    return p;
  };
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const hk = h / 360;
  return {
    r: hueToRgb(p, q, hk + 1 / 3) * 255,
    g: hueToRgb(p, q, hk) * 255,
    b: hueToRgb(p, q, hk - 1 / 3) * 255,
  };
};

const sampleCanvasAt = (
  canvas: HTMLCanvasElement,
  clientX: number,
  clientY: number,
) => {
  const bounds = canvas.getBoundingClientRect();
  if (
    clientX < bounds.left ||
    clientX >= bounds.right ||
    clientY < bounds.top ||
    clientY >= bounds.bottom
  )
    return null;
  const scaleX = canvas.width / Math.max(1, bounds.width);
  const scaleY = canvas.height / Math.max(1, bounds.height);
  const x = Math.min(
    canvas.width - 1,
    Math.max(0, Math.floor((clientX - bounds.left) * scaleX)),
  );
  const y = Math.min(
    canvas.height - 1,
    Math.max(0, Math.floor((clientY - bounds.top) * scaleY)),
  );
  try {
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) return null;
    const [r, g, b] = context.getImageData(x, y, 1, 1).data;
    return rgbToHex({ r: r ?? 0, g: g ?? 0, b: b ?? 0 });
  } catch {
    return null;
  }
};

export const samplePageColor = (clientX: number, clientY: number) => {
  const stack = document.elementsFromPoint(clientX, clientY);
  for (const node of stack) {
    if (node instanceof HTMLCanvasElement) {
      const sampled = sampleCanvasAt(node, clientX, clientY);
      if (sampled) return sampled;
    }
  }
  for (const node of stack) {
    if (!(node instanceof Element)) continue;
    const style = getComputedStyle(node);
    const fill =
      style.backgroundColor && style.backgroundColor !== "rgba(0, 0, 0, 0)"
        ? style.backgroundColor
        : style.color;
    const match = fill.match(
      /rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i,
    );
    if (match)
      return rgbToHex({
        r: Number(match[1]),
        g: Number(match[2]),
        b: Number(match[3]),
      });
  }
  return null;
};
