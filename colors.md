# Color tokens

The app exposes 27 class-based themes. Classic remains the fallback in `:root`; the
selected theme is persisted under `bramble:theme:v1`. All active CSS variables live in
`packages/ui/src/styles/globals.css`.

| Theme                | Background | Primary   | Color scheme |
| -------------------- | ---------- | --------- | ------------ |
| Classic              | `#20292b`  | `#ff6600` | Dark         |
| Classic Light        | `#f3f5f5`  | `#d95700` | Light        |
| Blue Dark            | `#0f172a`  | `#3b82f6` | Dark         |
| Blue Light           | `#eff6ff`  | `#2563eb` | Light        |
| High Contrast        | `#000000`  | `#ffff00` | Dark         |
| High Contrast Light  | `#ffffff`  | `#000000` | Light        |
| Catppuccin           | `#1e1e2e`  | `#cba6f7` | Dark         |
| Catppuccin Latte     | `#eff1f5`  | `#8839ef` | Light        |
| Nord                 | `#2e3440`  | `#88c0d0` | Dark         |
| Nord Light           | `#eceff4`  | `#5e81ac` | Light        |
| Dracula              | `#282a36`  | `#bd93f9` | Dark         |
| Tokyo Night          | `#1a1b26`  | `#7aa2f7` | Dark         |
| Tokyo Night Light    | `#e1e2e7`  | `#2e7de9` | Light        |
| Rosé Pine            | `#191724`  | `#c4a7e7` | Dark         |
| Rosé Pine Dawn       | `#faf4ed`  | `#907aa9` | Light        |
| Gruvbox              | `#282828`  | `#fe8019` | Dark         |
| Gruvbox Light        | `#fbf1c7`  | `#af3a03` | Light        |
| Solarized Dark       | `#002b36`  | `#268bd2` | Dark         |
| Solarized Light      | `#fdf6e3`  | `#268bd2` | Light        |
| Everforest           | `#2d353b`  | `#a7c080` | Dark         |
| Everforest Light     | `#fdf6e3`  | `#8da101` | Light        |
| One Dark             | `#282c34`  | `#61afef` | Dark         |
| One Light            | `#fafafa`  | `#4078f2` | Light        |
| Kanagawa             | `#1f1f28`  | `#7e9cd8` | Dark         |
| Kanagawa Light       | `#f2ecbc`  | `#4d699b` | Light        |
| VS Code Dark         | `#1e1e1e`  | `#007acc` | Dark         |
| VS Code Light        | `#ffffff`  | `#007acc` | Light        |

## PCUI source palette

| PCUI token                   | Value     | Purpose                                |
| ---------------------------- | --------- | -------------------------------------- |
| `$bcg-darkest`               | `#20292b` | App canvas and deepest surface         |
| `$bcg-darker`                | `#293538` | Cards, popovers, and sidebars          |
| `$bcg-dark`                  | `#2c393c` | Muted and input surfaces               |
| `$bcg-primary`               | `#364346` | Secondary and accent surfaces          |
| `$text-darkest`              | `#5b7073` | Subdued text and icons                 |
| `$text-dark`                 | `#9ba1a3` | Muted text                             |
| `$text-secondary`            | `#b1b8ba` | Default body text                      |
| `$text-primary`              | `#ffffff` | Emphasized text                        |
| `$text-active`               | `#ff6600` | Active and focused controls            |
| `$error`                     | `#fb222f` | Destructive and error states           |
| `$error-secondary`           | `#d34141` | Secondary error state and error shadow |
| `$border-primary`            | `#232e30` | Borders and dividers                   |
| `$element-color-placeholder` | `#829193` | Input placeholder text                 |

## App semantic tokens

Use these semantic tokens in application code instead of raw color values. Tailwind
utilities such as `bg-background`, `text-foreground`, and `border-border` resolve to
these variables.

| CSS token                | Value     | Tailwind examples                    | Purpose                         |
| ------------------------ | --------- | ------------------------------------ | ------------------------------- |
| `--background`           | `#20292b` | `bg-background`                      | App canvas                      |
| `--foreground`           | `#b1b8ba` | `text-foreground`                    | Default body text               |
| `--card`                 | `#293538` | `bg-card`                            | Card surface                    |
| `--card-foreground`      | `#b1b8ba` | `text-card-foreground`               | Card text                       |
| `--popover`              | `#293538` | `bg-popover`                         | Popover surface                 |
| `--popover-foreground`   | `#b1b8ba` | `text-popover-foreground`            | Popover text                    |
| `--primary`              | `#ff6600` | `bg-primary`, `text-primary`         | Primary action, progress fill, and active state |
| `--primary-foreground`   | `#ffffff` | `text-primary-foreground`            | Text on primary surfaces        |
| `--secondary`            | `#364346` | `bg-secondary`                       | Secondary surface               |
| `--secondary-foreground` | `#b1b8ba` | `text-secondary-foreground`          | Text on secondary surfaces      |
| `--muted`                | `#2c393c` | `bg-muted`                           | Muted surface and hover state   |
| `--muted-foreground`     | `#9ba1a3` | `text-muted-foreground`              | Muted text                      |
| `--accent`               | `#364346` | `bg-accent`                          | Accent surface                  |
| `--accent-foreground`    | `#ffffff` | `text-accent-foreground`             | Text on accent surfaces         |
| `--destructive`          | `#fb222f` | `bg-destructive`, `text-destructive` | Destructive and error state     |
| `--border`               | `#232e30` | `border-border`                      | Default border                  |
| `--input`                | `#2c393c` | `bg-input`, `border-input`           | Input surface                   |
| `--ring`                 | `#ff6600` | `ring-ring`, `outline-ring`          | Focus ring                      |

## Sidebar tokens

| CSS token                      | Value     | Purpose                            |
| ------------------------------ | --------- | ---------------------------------- |
| `--sidebar`                    | `#293538` | Sidebar surface                    |
| `--sidebar-foreground`         | `#b1b8ba` | Sidebar text                       |
| `--sidebar-primary`            | `#ff6600` | Primary sidebar action             |
| `--sidebar-primary-foreground` | `#ffffff` | Text on the primary sidebar action |
| `--sidebar-accent`             | `#364346` | Sidebar accent surface             |
| `--sidebar-accent-foreground`  | `#ffffff` | Text on sidebar accent surfaces    |
| `--sidebar-border`             | `#232e30` | Sidebar border                     |
| `--sidebar-ring`               | `#ff6600` | Sidebar focus ring                 |

## Chart tokens

| CSS token   | Value     |
| ----------- | --------- |
| `--chart-1` | `#ff6600` |
| `--chart-2` | `#b1b8ba` |
| `--chart-3` | `#9ba1a3` |
| `--chart-4` | `#5b7073` |
| `--chart-5` | `#364346` |

## PCUI effects

| PCUI token               | Value                              | Purpose       |
| ------------------------ | ---------------------------------- | ------------- |
| `$element-shadow-hover`  | `0 0 2px 1px rgb(255 102 0 / 30%)` | Hover glow    |
| `$element-shadow-active` | `0 0 0 1px rgb(255 102 0 / 30%)`   | Active glow   |
| `$element-shadow-error`  | `0 0 0 1px #d34141`                | Error outline |

## Timeline clip tokens

These override on every light theme class. Dark themes keep the `:root` values.

| CSS token                        | Dark default              | Light override                         | Purpose                    |
| -------------------------------- | ------------------------- | -------------------------------------- | -------------------------- |
| `--timeline-clip-fill`           | `0.2`                     | `0.55`                                 | Clip fill mix amount       |
| `--timeline-clip-transition-fill`| `0.4`                     | `0.7`                                  | Transition clip fill mix   |
| `--timeline-clip-ink`            | `#ffffff`                 | `var(--foreground)`                    | Clip name                  |
| `--timeline-clip-ink-muted`      | `rgb(255 255 255 / 0.6)`  | mixed `--foreground`                   | Clip duration              |
| `--timeline-clip-waveform`       | `rgb(255 255 255 / 0.42)` | mixed `--foreground`                   | Waveform canvas fill       |

Opacity variants such as `bg-primary/80`, `ring-ring/50`, and `text-foreground/50` are
generated from the same semantic tokens.
