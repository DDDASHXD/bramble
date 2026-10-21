import { describe, expect, it } from "vitest";
import type { EditorProject, Sequence, Track } from "./model";
import {
  TRACK_COLORS,
  assignMissingTrackColors,
  colorForUnstoredTrack,
  nextTrackColor,
  trackColorAt,
} from "./track-color";

const track = (id: string, order: number, color?: string): Track => ({
  id: id as Track["id"],
  name: id,
  kind: "mixed",
  order,
  visible: true,
  muted: false,
  solo: false,
  locked: false,
  height: 72,
  ...(color ? { color } : {}),
  items: [],
});

const projectWith = (tracks: Track[]): EditorProject =>
  ({
    sequences: [{ tracks } as Sequence],
  }) as EditorProject;

describe("track colors", () => {
  it("cycles the palette", () => {
    expect(trackColorAt(0)).toBe(TRACK_COLORS[0]);
    expect(trackColorAt(TRACK_COLORS.length)).toBe(TRACK_COLORS[0]);
    expect(trackColorAt(-1)).toBe(TRACK_COLORS[TRACK_COLORS.length - 1]);
  });

  it("skips colors already stored on other tracks", () => {
    expect(nextTrackColor([TRACK_COLORS[0], undefined])).toBe(TRACK_COLORS[1]);
    expect(nextTrackColor([...TRACK_COLORS])).toBe(TRACK_COLORS[0]);
  });

  it("assigns missing colors from current order and leaves them when order changes", () => {
    const stored = assignMissingTrackColors(
      projectWith([track("lower", 1), track("upper", 0, TRACK_COLORS[3])]),
    );
    const tracks = stored.sequences[0]?.tracks ?? [];
    expect(tracks.find((item) => item.id === "upper")?.color).toBe(TRACK_COLORS[3]);
    expect(tracks.find((item) => item.id === "lower")?.color).toBe(TRACK_COLORS[1]);

    const moved = projectWith(
      tracks.map((item) =>
        item.id === "lower" ? { ...item, order: 0 } : { ...item, order: 1 },
      ),
    );
    expect(assignMissingTrackColors(moved)).toBe(moved);
    expect(moved.sequences[0]?.tracks.find((item) => item.id === "lower")?.color).toBe(
      TRACK_COLORS[1],
    );
  });

  it("reads the pre-move index only for tracks without a color", () => {
    const ordered = [track("upper", 0), track("lower", 1, TRACK_COLORS[4])];
    expect(colorForUnstoredTrack(ordered, "upper")).toBe(TRACK_COLORS[0]);
    expect(colorForUnstoredTrack(ordered, "lower")).toBeUndefined();
  });
});
