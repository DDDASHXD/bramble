# Color tokens

The app exposes five class-based themes: Classic, Classic Light, Blue Dark, Blue Light,
and High Contrast. Classic remains the fallback in `:root`; the selected theme is
persisted under `bramble:theme:v1`. All active CSS variables live in
`packages/ui/src/styles/globals.css`.

| Theme         | Background | Primary   | Color scheme |
| ------------- | ---------- | --------- | ------------ |
| Classic       | `#20292b`  | `#ff6600` | Dark         |
| Classic Light | `#f3f5f5`  | `#d95700` | Light        |
| Blue Dark     | `#0f172a`  | `#3b82f6` | Dark         |
| Blue Light    | `#eff6ff`  | `#2563eb` | Light        |
| High Contrast | `#000000`  | `#ffff00` | Dark         |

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
| `--primary`              | `#ff6600` | `bg-primary`, `text-primary`         | Primary action and active state |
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

Opacity variants such as `bg-primary/80`, `ring-ring/50`, and `text-foreground/50` are
generated from the same semantic tokens.
