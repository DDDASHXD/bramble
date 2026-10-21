export type ShapePreset =
  | "circle"
  | "square"
  | "rectangle"
  | "triangle"
  | "polygon"
  | "arrow";

export const defaultShapeSize = (preset: ShapePreset) =>
  preset === "rectangle" || preset === "arrow"
    ? { width: 480, height: 280 }
    : { width: 340, height: 340 };
