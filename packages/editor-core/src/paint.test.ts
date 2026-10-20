import { describe, expect, it } from "vitest";
import {
  isSolidPaint,
  normalizePaint,
  solidColor,
  solidPaint,
} from "./paint";

describe("paint", () => {
  it("normalizes legacy hex strings to solid paints", () => {
    expect(normalizePaint("#f0a")).toEqual(solidPaint("#ff00aa"));
    expect(normalizePaint("aabbcc")).toEqual(solidPaint("#aabbcc"));
  });

  it("fills missing gradient stops", () => {
    const paint = normalizePaint({
      type: "linear",
      angle: 45,
      stops: [{ offset: 0.2, color: "#ffffff", opacity: 1 }],
    });
    expect(paint.type).toBe("linear");
    if (paint.type !== "linear") return;
    expect(paint.angle).toBe(45);
    expect(paint.stops).toHaveLength(2);
    expect(paint.stops[0]?.offset).toBe(0);
    expect(paint.stops[1]?.offset).toBe(1);
  });

  it("solidColor reads the first opaque gradient stop", () => {
    expect(solidColor("#112233")).toBe("#112233");
    expect(
      solidColor({
        type: "radial",
        stops: [
          { offset: 0, color: "#ff0000", opacity: 1 },
          { offset: 1, color: "#0000ff", opacity: 1 },
        ],
      }),
    ).toBe("#ff0000");
    expect(isSolidPaint(solidPaint("#000000"))).toBe(true);
  });
});
