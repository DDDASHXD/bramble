import type { Metadata } from "next";
import { CanvasPlayground } from "@/components/canvas-playground";

export const metadata: Metadata = {
  title: "Canvas",
  description: "Shared artboard playground.",
};

const CanvasPage = () => <CanvasPlayground />;

export default CanvasPage;
