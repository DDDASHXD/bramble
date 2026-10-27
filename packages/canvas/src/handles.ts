export type ResizeHandle = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w";

export const resizeHandles: Array<{
  id: ResizeHandle;
  x: -1 | 0 | 1;
  y: -1 | 0 | 1;
  cursor: string;
}> = [
  { id: "nw", x: -1, y: -1, cursor: "nwse-resize" },
  { id: "n", x: 0, y: -1, cursor: "ns-resize" },
  { id: "ne", x: 1, y: -1, cursor: "nesw-resize" },
  { id: "e", x: 1, y: 0, cursor: "ew-resize" },
  { id: "se", x: 1, y: 1, cursor: "nwse-resize" },
  { id: "s", x: 0, y: 1, cursor: "ns-resize" },
  { id: "sw", x: -1, y: 1, cursor: "nesw-resize" },
  { id: "w", x: -1, y: 0, cursor: "ew-resize" },
];

export const resizeHandleById = (id: ResizeHandle) =>
  resizeHandles.find((handle) => handle.id === id) ?? resizeHandles[0]!;
