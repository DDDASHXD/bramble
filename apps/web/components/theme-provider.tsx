"use client";

import * as React from "react";
import { ThemeProvider as NextThemesProvider } from "next-themes";
import "@playcanvas/pcui/styles";

export const APP_THEMES = [
  { value: "classic", label: "Classic" },
  { value: "classic-light", label: "Classic Light" },
  { value: "blue-dark", label: "Blue Dark" },
  { value: "blue-light", label: "Blue Light" },
  { value: "high-contrast", label: "High Contrast" },
  { value: "high-contrast-light", label: "High Contrast Light" },
  { value: "catppuccin", label: "Catppuccin" },
  { value: "catppuccin-latte", label: "Catppuccin Latte" },
  { value: "nord", label: "Nord" },
  { value: "nord-light", label: "Nord Light" },
  { value: "dracula", label: "Dracula" },
  { value: "tokyo-night", label: "Tokyo Night" },
  { value: "tokyo-night-light", label: "Tokyo Night Light" },
  { value: "rose-pine", label: "Rosé Pine" },
  { value: "rose-pine-dawn", label: "Rosé Pine Dawn" },
  { value: "gruvbox", label: "Gruvbox" },
  { value: "gruvbox-light", label: "Gruvbox Light" },
  { value: "solarized-dark", label: "Solarized Dark" },
  { value: "solarized-light", label: "Solarized Light" },
  { value: "everforest", label: "Everforest" },
  { value: "everforest-light", label: "Everforest Light" },
  { value: "one-dark", label: "One Dark" },
  { value: "one-light", label: "One Light" },
  { value: "kanagawa", label: "Kanagawa" },
  { value: "kanagawa-light", label: "Kanagawa Light" },
  { value: "vscode-dark", label: "VS Code Dark" },
  { value: "vscode-light", label: "VS Code Light" },
] as const;

function ThemeProvider({
  children,
  ...props
}: React.ComponentProps<typeof NextThemesProvider>) {
  return (
    <NextThemesProvider
      attribute="class"
      defaultTheme="classic"
      enableSystem={false}
      storageKey="bramble:theme:v1"
      themes={APP_THEMES.map((theme) => theme.value)}
      disableTransitionOnChange
      {...props}
    >
      {children}
    </NextThemesProvider>
  );
}

export { ThemeProvider };
