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
