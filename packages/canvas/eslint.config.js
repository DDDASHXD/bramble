import { config } from "@workspace/eslint-config/react-internal";

export default [
  ...config,
  {
    files: ["src/fields/**", "src/shortcut-label.tsx", "src/fonts/**", "src/rulers.tsx", "src/selection-overlay.tsx"],
    rules: {
      "react-hooks/set-state-in-effect": "off",
      "react-hooks/preserve-manual-memoization": "off",
      "@typescript-eslint/no-explicit-any": "off",
    },
  },
];
