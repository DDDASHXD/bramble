import catalog from "../data/google-fonts.json";

export type GoogleFontEntry = {
  family: string;
  popularity: number;
  weights: number[];
};

export const SYSTEM_FONTS: GoogleFontEntry[] = [
  { family: "Arial", popularity: 0, weights: [100, 200, 300, 400, 500, 600, 700, 800, 900] },
  {
    family: "Helvetica",
    popularity: 0,
    weights: [100, 200, 300, 400, 500, 600, 700, 800, 900],
  },
  {
    family: "Georgia",
    popularity: 0,
    weights: [100, 200, 300, 400, 500, 600, 700, 800, 900],
  },
  {
    family: "Times New Roman",
    popularity: 0,
    weights: [100, 200, 300, 400, 500, 600, 700, 800, 900],
  },
  {
    family: "Courier New",
    popularity: 0,
    weights: [100, 200, 300, 400, 500, 600, 700, 800, 900],
  },
  {
    family: "Verdana",
    popularity: 0,
    weights: [100, 200, 300, 400, 500, 600, 700, 800, 900],
  },
  {
    family: "Trebuchet MS",
    popularity: 0,
    weights: [100, 200, 300, 400, 500, 600, 700, 800, 900],
  },
  {
    family: "system-ui",
    popularity: 0,
    weights: [100, 200, 300, 400, 500, 600, 700, 800, 900],
  },
];

export const GOOGLE_FONTS = catalog as GoogleFontEntry[];

const SYSTEM_FAMILY_SET = new Set(SYSTEM_FONTS.map((entry) => entry.family));
const FONT_BY_FAMILY = new Map(
  [...SYSTEM_FONTS, ...GOOGLE_FONTS].map((entry) => [entry.family, entry]),
);

export const isSystemFont = (family: string) => SYSTEM_FAMILY_SET.has(family);

export const fontEntryFor = (family: string) => FONT_BY_FAMILY.get(family);

export const cssFontFamily = (family: string) =>
  /[^\w-]/.test(family) ? `"${family.replaceAll('"', "")}"` : family;

export const canvasFont = (
  fontWeight: number,
  fontSize: number,
  fontFamily: string,
) => `${fontWeight} ${fontSize}px ${cssFontFamily(fontFamily)}`;

const loading = new Map<string, Promise<boolean>>();
const injectedFamilies = new Set<string>();

const stylesheetHref = (family: string, weights: number[]) => {
  const familyParam = family.trim().replaceAll(" ", "+");
  const uniqueWeights = [...new Set(weights)].sort((a, b) => a - b);
  const weightParam = uniqueWeights.join(";");
  return `https://fonts.googleapis.com/css2?family=${familyParam}:wght@${weightParam}&display=swap`;
};

const injectStylesheet = (family: string, href: string) =>
  new Promise<void>((resolve, reject) => {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = href;
    link.dataset.googleFont = family;
    link.onload = () => resolve();
    link.onerror = () => reject(new Error(`Failed to load ${family}`));
    document.head.appendChild(link);
  });

export const loadGoogleFont = async (
  family: string,
  weights?: number[],
): Promise<boolean> => {
  if (typeof document === "undefined") return false;
  if (isSystemFont(family)) return true;
  const entry = fontEntryFor(family);
  const resolvedWeights = weights?.length
    ? weights
    : entry?.weights?.length
      ? entry.weights
      : [400, 700];
  const cacheKey = `${family}|${resolvedWeights.join(",")}`;
  const existing = loading.get(cacheKey);
  if (existing) return existing;

  const task = (async () => {
    if (!injectedFamilies.has(family)) {
      try {
        await injectStylesheet(family, stylesheetHref(family, resolvedWeights));
        injectedFamilies.add(family);
      } catch {
        await injectStylesheet(family, stylesheetHref(family, [400]));
        injectedFamilies.add(family);
      }
    }
    const faces = resolvedWeights.map((weight) => canvasFont(weight, 16, family));
    await Promise.all(
      faces.map((face) => document.fonts.load(face).catch(() => undefined)),
    );
    return document.fonts.check(canvasFont(resolvedWeights[0] ?? 400, 16, family));
  })().catch(() => false);

  loading.set(cacheKey, task);
  return task;
};

export const ensureTextFontsLoaded = async (
  families: Array<{ family: string; weight?: number }>,
) => {
  const unique = new Map<string, number[]>();
  for (const entry of families) {
    const weights = unique.get(entry.family) ?? [];
    if (entry.weight && !weights.includes(entry.weight)) weights.push(entry.weight);
    unique.set(entry.family, weights);
  }
  await Promise.all(
    [...unique.entries()].map(([family, weights]) =>
      loadGoogleFont(family, weights.length ? weights : undefined),
    ),
  );
};

const POPULAR_GOOGLE_LIMIT = 80;
const SEARCH_RESULT_LIMIT = 200;

export const filterFonts = (query: string) => {
  const normalized = query.trim().toLowerCase();
  const system = SYSTEM_FONTS.filter((entry) =>
    !normalized ? true : entry.family.toLowerCase().includes(normalized),
  );
  if (!normalized) {
    return {
      system,
      google: GOOGLE_FONTS.slice(0, POPULAR_GOOGLE_LIMIT),
      truncated: GOOGLE_FONTS.length > POPULAR_GOOGLE_LIMIT,
      totalGoogle: GOOGLE_FONTS.length,
    };
  }
  const google = GOOGLE_FONTS.filter((entry) =>
    entry.family.toLowerCase().includes(normalized),
  );
  return {
    system,
    google: google.slice(0, SEARCH_RESULT_LIMIT),
    truncated: google.length > SEARCH_RESULT_LIMIT,
    totalGoogle: GOOGLE_FONTS.length,
  };
};
