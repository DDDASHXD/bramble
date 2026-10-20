/** SMPTE-style `HH:MM:SS:FF` formatting and Premiere-like timeline ruler ticks. */

export const formatTimecode = (seconds: number, fps = 25) => {
  const safeFps = Math.max(1, fps);
  const safe = Math.max(0, seconds);
  const totalFrames = Math.round(safe * safeFps);
  const f = ((totalFrames % Math.round(safeFps)) + Math.round(safeFps)) % Math.round(safeFps);
  const totalSeconds = Math.floor(totalFrames / Math.round(safeFps));
  const s = totalSeconds % 60;
  const m = Math.floor(totalSeconds / 60) % 60;
  const h = Math.floor(totalSeconds / 3600);
  return [h, m, s, f].map((n) => String(n).padStart(2, "0")).join(":");
};

export type TimelineRulerTick = {
  time: number;
  kind: "major" | "minor" | "micro";
  label?: string;
};

/** Prefer roomy majors so SMPTE labels do not crowd. */
const MIN_LABEL_PX = 100;
/** Minors stay sparse (roughly a few marks between labels). */
const MIN_MINOR_PX = 16;
/** Micros only when quite zoomed — avoids a dense comb of ticks. */
const MIN_MICRO_PX = 12;

const majorStepCandidates = (fps: number) => {
  const frame = 1 / fps;
  const frameSteps = [Math.round(fps), Math.round(fps / 2), Math.round(fps / 5), 5, 2, 1]
    .filter((n, index, all) => n >= 1 && all.indexOf(n) === index)
    .map((n) => n * frame);
  return [
    3600, 1800, 600, 300, 120, 60, 30, 20, 15, 10, 5, 2, 1, 0.5,
    ...frameSteps,
  ].filter((value, index, all) => value > 0 && all.indexOf(value) === index);
};

const pickStep = (candidates: number[], pps: number, minPx: number) => {
  let chosen = candidates[0] ?? 1;
  for (const candidate of candidates) {
    if (candidate * pps >= minPx) chosen = candidate;
  }
  return chosen;
};

/** Build zoom-adaptive major / minor / micro ticks for the sequence timeline ruler. */
export const buildTimelineRulerTicks = (
  durationSeconds: number,
  pixelsPerSecond: number,
  fps = 25,
): TimelineRulerTick[] => {
  const safeFps = Math.max(1, fps);
  const frame = 1 / safeFps;
  const majors = majorStepCandidates(safeFps);
  const major = pickStep(majors, pixelsPerSecond, MIN_LABEL_PX);

  // Prefer fewer subdivisions (2, then 4/5) so ticks stay spaced out.
  const subdivisionSteps = [2, 4, 5]
    .map((div) => major / div)
    .filter((step) => step > 0 && step < major - frame * 0.25);
  const minor =
    subdivisionSteps.find((step) => step * pixelsPerSecond >= MIN_MINOR_PX) ?? major;

  const microCandidates = [2, 4]
    .map((div) => minor / div)
    .filter((step) => step > 0 && step < minor - frame * 0.25);
  if (frame * pixelsPerSecond >= MIN_MICRO_PX) microCandidates.push(frame);
  const micro =
    microCandidates.find((step) => step * pixelsPerSecond >= MIN_MICRO_PX) ?? minor;

  const majorFrames = Math.max(1, Math.round(major * safeFps));
  const minorFrames = Math.max(1, Math.round(minor * safeFps));
  const microFrames = Math.max(1, Math.round(micro * safeFps));
  const endFrame = Math.ceil(Math.max(0, durationSeconds) * safeFps);

  const ticks: TimelineRulerTick[] = [];
  for (let frameIndex = 0; frameIndex <= endFrame; frameIndex += microFrames) {
    const time = frameIndex / safeFps;
    if (frameIndex % majorFrames === 0) {
      ticks.push({
        time,
        kind: "major",
        label: formatTimecode(time, safeFps),
      });
    } else if (frameIndex % minorFrames === 0) {
      ticks.push({ time, kind: "minor" });
    } else if (microFrames < minorFrames) {
      ticks.push({ time, kind: "micro" });
    }
  }
  return ticks;
};
