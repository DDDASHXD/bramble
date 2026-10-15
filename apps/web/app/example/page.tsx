import type { Metadata } from "next";
import { AppChrome, AppProviders } from "@/components/app-chrome";
import { ExampleGallery } from "@/components/example-gallery";

export const metadata: Metadata = {
  title: "Bramble components",
  description: "Gallery of shared UI primitives used throughout Bramble.",
};

export default function ExamplePage() {
  return (
    <AppProviders>
      <AppChrome>
        <ExampleGallery />
      </AppChrome>
    </AppProviders>
  );
}
