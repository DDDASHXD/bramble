import type { NextConfig } from "next"

const nextConfig: NextConfig = {
  transpilePackages: ["@workspace/ui", "@workspace/editor-core", "@workspace/renderer", "@workspace/canvas", "@workspace/vector"],
  // PCUI 6's React adapters create their imperative DOM from callback refs but
  // do not tear it down when Strict Mode replays those refs in development.
  // The replay leaves a second header/input inside every PCUI component.
  reactStrictMode: false,
}

export default nextConfig
