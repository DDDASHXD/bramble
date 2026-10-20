"use client";

import * as React from "react";
import { ThemeProvider as NextThemesProvider } from "next-themes";
import "@playcanvas/pcui/styles";

export type AppThemeScheme = "dark" | "light";

export type AppThemeOption = {
  value: string;
  label: string;
  scheme: AppThemeScheme;
};

export const APP_THEMES: readonly AppThemeOption[] = [
  { value: "classic", label: "Classic", scheme: "dark" },
  { value: "classic-light", label: "Classic Light", scheme: "light" },
  { value: "blue-dark", label: "Blue Dark", scheme: "dark" },
  { value: "blue-light", label: "Blue Light", scheme: "light" },
  { value: "high-contrast", label: "High Contrast", scheme: "dark" },
  { value: "high-contrast-light", label: "High Contrast Light", scheme: "light" },
  { value: "catppuccin", label: "Catppuccin", scheme: "dark" },
  { value: "catppuccin-latte", label: "Catppuccin Latte", scheme: "light" },
  { value: "nord", label: "Nord", scheme: "dark" },
  { value: "nord-light", label: "Nord Light", scheme: "light" },
  { value: "dracula", label: "Dracula", scheme: "dark" },
  { value: "tokyo-night", label: "Tokyo Night", scheme: "dark" },
  { value: "tokyo-night-light", label: "Tokyo Night Light", scheme: "light" },
  { value: "rose-pine", label: "Rosé Pine", scheme: "dark" },
  { value: "rose-pine-dawn", label: "Rosé Pine Dawn", scheme: "light" },
  { value: "gruvbox", label: "Gruvbox", scheme: "dark" },
  { value: "gruvbox-light", label: "Gruvbox Light", scheme: "light" },
  { value: "solarized-dark", label: "Solarized Dark", scheme: "dark" },
  { value: "solarized-light", label: "Solarized Light", scheme: "light" },
  { value: "everforest", label: "Everforest", scheme: "dark" },
  { value: "everforest-light", label: "Everforest Light", scheme: "light" },
  { value: "one-dark", label: "One Dark", scheme: "dark" },
  { value: "one-light", label: "One Light", scheme: "light" },
  { value: "kanagawa", label: "Kanagawa", scheme: "dark" },
  { value: "kanagawa-light", label: "Kanagawa Light", scheme: "light" },
  { value: "vscode-dark", label: "VS Code Dark", scheme: "dark" },
  { value: "vscode-light", label: "VS Code Light", scheme: "light" },
  { value: "theme-8008", label: "8008", scheme: "dark" },
  { value: "eighties-after-dark", label: "80s After Dark", scheme: "dark" },
  { value: "theme-9009", label: "9009", scheme: "light" },
  { value: "aether", label: "Aether", scheme: "dark" },
  { value: "alduin", label: "Alduin", scheme: "dark" },
  { value: "arch", label: "Arch", scheme: "dark" },
  { value: "aurora", label: "Aurora", scheme: "dark" },
  { value: "beach", label: "Beach", scheme: "light" },
  { value: "bento", label: "Bento", scheme: "dark" },
  { value: "bliss", label: "Bliss", scheme: "dark" },
  { value: "blue-dolphin", label: "Blue Dolphin", scheme: "dark" },
  { value: "botanical", label: "Botanical", scheme: "dark" },
  { value: "bouquet", label: "Bouquet", scheme: "dark" },
  { value: "breeze", label: "Breeze", scheme: "light" },
  { value: "bushido", label: "Bushido", scheme: "dark" },
  { value: "cafe", label: "Cafe", scheme: "light" },
  { value: "camping", label: "Camping", scheme: "light" },
  { value: "carbon", label: "Carbon", scheme: "dark" },
  { value: "chaos-theory", label: "Chaos Theory", scheme: "dark" },
  { value: "cheesecake", label: "Cheesecake", scheme: "light" },
  { value: "cherry-blossom", label: "Cherry Blossom", scheme: "dark" },
  { value: "comfy", label: "Comfy", scheme: "dark" },
  { value: "copper", label: "Copper", scheme: "dark" },
  { value: "creamsicle", label: "Creamsicle", scheme: "dark" },
  { value: "cyberspace", label: "Cyberspace", scheme: "dark" },
  { value: "simple-dark", label: "Dark", scheme: "dark" },
  { value: "dollar", label: "Dollar", scheme: "light" },
  { value: "earthsong", label: "Earthsong", scheme: "dark" },
  { value: "froyo", label: "Froyo", scheme: "light" },
  { value: "godspeed", label: "Godspeed", scheme: "light" },
  { value: "grand-prix", label: "Grand Prix", scheme: "dark" },
  { value: "grape", label: "Grape", scheme: "dark" },
  { value: "hammerhead", label: "Hammerhead", scheme: "dark" },
  { value: "honey", label: "Honey", scheme: "dark" },
  { value: "horizon", label: "Horizon", scheme: "dark" },
  { value: "joker", label: "Joker", scheme: "dark" },
  { value: "laser", label: "Laser", scheme: "dark" },
  { value: "lavender", label: "Lavender", scheme: "light" },
  { value: "lil-dragon", label: "Lil Dragon", scheme: "light" },
  { value: "luna", label: "Luna", scheme: "dark" },
  { value: "matrix", label: "Matrix", scheme: "dark" },
  { value: "menthol", label: "Menthol", scheme: "dark" },
  { value: "metaverse", label: "Metaverse", scheme: "dark" },
  { value: "miami", label: "Miami", scheme: "dark" },
  { value: "miami-nights", label: "Miami Nights", scheme: "dark" },
  { value: "midnight", label: "Midnight", scheme: "dark" },
  { value: "milkshake", label: "Milkshake", scheme: "light" },
  { value: "mint", label: "Mint", scheme: "dark" },
  { value: "mizu", label: "Mizu", scheme: "light" },
  { value: "modern-dolch", label: "Modern Dolch", scheme: "dark" },
  { value: "modern-ink", label: "Modern Ink", scheme: "light" },
  { value: "monokai", label: "Monokai", scheme: "dark" },
  { value: "moonlight", label: "Moonlight", scheme: "dark" },
  { value: "ms-cupcakes", label: "Ms Cupcakes", scheme: "light" },
  { value: "nautilus", label: "Nautilus", scheme: "dark" },
  { value: "nebula", label: "Nebula", scheme: "dark" },
  { value: "night-runner", label: "Night Runner", scheme: "dark" },
  { value: "olivia", label: "Olivia", scheme: "dark" },
  { value: "paper", label: "Paper", scheme: "light" },
  { value: "pastel", label: "Pastel", scheme: "light" },
  { value: "pulse", label: "Pulse", scheme: "dark" },
  { value: "purpleish", label: "Purpleish", scheme: "dark" },
  { value: "red-dragon", label: "Red Dragon", scheme: "dark" },
  { value: "retro", label: "Retro", scheme: "light" },
  { value: "rudy", label: "Rudy", scheme: "dark" },
  { value: "serika", label: "Serika", scheme: "light" },
  { value: "serika-dark", label: "Serika Dark", scheme: "dark" },
  { value: "shadow", label: "Shadow", scheme: "dark" },
  { value: "shoko", label: "Shoko", scheme: "light" },
  { value: "stealth", label: "Stealth", scheme: "dark" },
  { value: "strawberry", label: "Strawberry", scheme: "dark" },
  { value: "sunset", label: "Sunset", scheme: "dark" },
  { value: "superuser", label: "Superuser", scheme: "dark" },
  { value: "sweden", label: "Sweden", scheme: "dark" },
  { value: "tangerine", label: "Tangerine", scheme: "light" },
  { value: "taro", label: "Taro", scheme: "light" },
  { value: "terminal", label: "Terminal", scheme: "dark" },
  { value: "terra", label: "Terra", scheme: "dark" },
  { value: "trance", label: "Trance", scheme: "dark" },
  { value: "vaporwave", label: "Vaporwave", scheme: "dark" },
  { value: "vesper", label: "Vesper", scheme: "dark" },
  { value: "viridescent", label: "Viridescent", scheme: "dark" },
  { value: "voc", label: "VOC", scheme: "dark" },
  { value: "wavez", label: "Wavez", scheme: "dark" },
] as const;

export const applyThemeClass = (value: string) => {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  const option = APP_THEMES.find((theme) => theme.value === value);
  for (const theme of APP_THEMES) {
    root.classList.remove(theme.value);
  }
  root.classList.add(value);
  if (option) root.style.colorScheme = option.scheme;
};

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
