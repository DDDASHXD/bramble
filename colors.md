# Color tokens

The app exposes 111 class-based themes. Classic remains the fallback in `:root`; the
selected theme is persisted under `bramble:theme:v1`. All active CSS variables live in
`packages/ui/src/styles/globals.css`. `--background` is the page canvas and shows through
as the gap between panels (`bg-card`). View > Choose Theme… opens the command palette
on that list, grouped into Dark and Light
by each theme’s `scheme`. Monkeytype-inspired themes adjust surfaces and text so
foreground/muted text stay readable on panels. Native scrollbars follow `--muted` /
`--muted-foreground` via `scrollbar-color` and WebKit scrollbar rules in the base layer.
Sequence and Controls timelines opt out with `.skx-zoom-scroll` (custom zoom scrollbar).

| Theme                        | Background | Primary   | Color scheme |
| ---------------------------- | ---------- | --------- | ------------ |
| Classic                      | `#20292b`  | `#ff6600`  | Dark         |
| Classic Light                | `#f3f5f5`  | `#d95700`  | Light        |
| Blue Dark                    | `#0f172a`  | `#3b82f6`  | Dark         |
| Blue Light                   | `#eff6ff`  | `#2563eb`  | Light        |
| High Contrast                | `#000000`  | `#ffff00`  | Dark         |
| High Contrast Light          | `#ffffff`  | `#000000`  | Light        |
| Catppuccin                   | `#1e1e2e`  | `#cba6f7`  | Dark         |
| Catppuccin Latte             | `#eff1f5`  | `#8839ef`  | Light        |
| Nord                         | `#2e3440`  | `#88c0d0`  | Dark         |
| Nord Light                   | `#eceff4`  | `#5e81ac`  | Light        |
| Dracula                      | `#282a36`  | `#bd93f9`  | Dark         |
| Tokyo Night                  | `#1a1b26`  | `#7aa2f7`  | Dark         |
| Tokyo Night Light            | `#e1e2e7`  | `#2e7de9`  | Light        |
| Rosé Pine                    | `#191724`  | `#c4a7e7`  | Dark         |
| Rosé Pine Dawn               | `#faf4ed`  | `#907aa9`  | Light        |
| Gruvbox                      | `#282828`  | `#fe8019`  | Dark         |
| Gruvbox Light                | `#fbf1c7`  | `#af3a03`  | Light        |
| Solarized Dark               | `#002b36`  | `#268bd2`  | Dark         |
| Solarized Light              | `#fdf6e3`  | `#268bd2`  | Light        |
| Everforest                   | `#2d353b`  | `#a7c080`  | Dark         |
| Everforest Light             | `#fdf6e3`  | `#8da101`  | Light        |
| One Dark                     | `#282c34`  | `#61afef`  | Dark         |
| One Light                    | `#fafafa`  | `#4078f2`  | Light        |
| Kanagawa                     | `#1f1f28`  | `#7e9cd8`  | Dark         |
| Kanagawa Light               | `#f2ecbc`  | `#4d699b`  | Light        |
| VS Code Dark                 | `#1e1e1e`  | `#007acc`  | Dark         |
| VS Code Light                | `#ffffff`  | `#007acc`  | Light        |
| 8008                         | `#333a45`  | `#f7789f`  | Dark         |
| 80s After Dark               | `#1b1d36`  | `#f71285`  | Dark         |
| 9009                         | `#eeebe2`  | `#2e9e9e`  | Light        |
| Aether                       | `#101820`  | `#c841ad`  | Dark         |
| Alduin                       | `#1c1c1c`  | `#c8b141`  | Dark         |
| Arch                         | `#0c0d11`  | `#41c8bd`  | Dark         |
| Aurora                       | `#011926`  | `#0aff91`  | Dark         |
| Beach                        | `#ffeead`  | `#2e9e6a`  | Light        |
| Bento                        | `#2d394d`  | `#ff7088`  | Dark         |
| Bliss                        | `#262727`  | `#d07657`  | Dark         |
| Blue Dolphin                 | `#003950`  | `#ff0aeb`  | Dark         |
| Botanical                    | `#3f514e`  | `#59b5cf`  | Dark         |
| Bouquet                      | `#173f35`  | `#e0726c`  | Dark         |
| Breeze                       | `#e8d5c4`  | `#7d67a9`  | Light        |
| Bushido                      | `#242933`  | `#ee5e67`  | Dark         |
| Cafe                         | `#ceb18d`  | `#9e712e`  | Light        |
| Camping                      | `#faf1e4`  | `#459e2e`  | Light        |
| Carbon                       | `#313131`  | `#f66e0d`  | Dark         |
| Chaos Theory                 | `#141221`  | `#fb0eb8`  | Dark         |
| Cheesecake                   | `#fdf0d5`  | `#b67489`  | Light        |
| Cherry Blossom               | `#323437`  | `#db70d2`  | Dark         |
| Comfy                        | `#404e5f`  | `#f8cdc6`  | Dark         |
| Copper                       | `#442f29`  | `#d78a75`  | Dark         |
| Creamsicle                   | `#6f422e`  | `#ff9d70`  | Dark         |
| Cyberspace                   | `#181c18`  | `#0aff9e`  | Dark         |
| Dark                         | `#111111`  | `#cf5959`  | Dark         |
| Dollar                       | `#e4e4d4`  | `#2e9e2e`  | Light        |
| Earthsong                    | `#292521`  | `#41c845`  | Dark         |
| Froyo                        | `#e1dacb`  | `#2e9e9e`  | Light        |
| Godspeed                     | `#eae4cf`  | `#2e769e`  | Light        |
| Grand Prix                   | `#36475c`  | `#c0d036`  | Dark         |
| Grape                        | `#2c003e`  | `#ff8f00`  | Dark         |
| Hammerhead                   | `#030613`  | `#40c9b3`  | Dark         |
| Honey                        | `#664800`  | `#fff20a`  | Dark         |
| Horizon                      | `#1c1e26`  | `#c88741`  | Dark         |
| Joker                        | `#1a0e25`  | `#99de1e`  | Dark         |
| Laser                        | `#221b44`  | `#0ae7ff`  | Dark         |
| Lavender                     | `#ada6c2`  | `#ca4754`  | Light        |
| Lil Dragon                   | `#ebe1ef`  | `#8a5bd6`  | Light        |
| Luna                         | `#221c35`  | `#f2366a`  | Dark         |
| Matrix                       | `#000000`  | `#15ff00`  | Dark         |
| Menthol                      | `#005840`  | `#39d08f`  | Dark         |
| Metaverse                    | `#232323`  | `#e36870`  | Dark         |
| Miami                        | `#852e4a`  | `#10faf1`  | Dark         |
| Miami Nights                 | `#18181a`  | `#e0488c`  | Dark         |
| Midnight                     | `#0b0e13`  | `#416ec8`  | Dark         |
| Milkshake                    | `#d0e1e4`  | `#6f7585`  | Light        |
| Mint                         | `#05385b`  | `#36d37d`  | Dark         |
| Mizu                         | `#afcbdd`  | `#2e709e`  | Light        |
| Modern Dolch                 | `#2d2e30`  | `#3dccbd`  | Dark         |
| Modern Ink                   | `#dedede`  | `#ff360d`  | Light        |
| Monokai                      | `#272822`  | `#a3e128`  | Dark         |
| Moonlight                    | `#191f28`  | `#c89041`  | Dark         |
| Ms Cupcakes                  | `#dfe9eb`  | `#0e9abe`  | Light        |
| Nautilus                     | `#132237`  | `#ebb61f`  | Dark         |
| Nebula                       | `#212135`  | `#cf599e`  | Dark         |
| Night Runner                 | `#212121`  | `#e5e600`  | Dark         |
| Olivia                       | `#1c1b1d`  | `#c86741`  | Dark         |
| Paper                        | `#eeeeee`  | `#858585`  | Light        |
| Pastel                       | `#e2b7c1`  | `#a49509`  | Light        |
| Pulse                        | `#181818`  | `#25dfe4`  | Dark         |
| Purpleish                    | `#1e1e32`  | `#9575d7`  | Dark         |
| Red Dragon                   | `#1a0b0c`  | `#ff140a`  | Dark         |
| Retro                        | `#dad3c1`  | `#9e792e`  | Light        |
| Rudy                         | `#1a2b3e`  | `#c89441`  | Dark         |
| Serika                       | `#e1e1e3`  | `#9f810e`  | Light        |
| Serika Dark                  | `#323437`  | `#ebc01e`  | Dark         |
| Shadow                       | `#000000`  | `#c84141`  | Dark         |
| Shoko                        | `#ced7e0`  | `#2b81a1`  | Light        |
| Stealth                      | `#010203`  | `#418cc8`  | Dark         |
| Strawberry                   | `#753d3f`  | `#f4b9c0`  | Dark         |
| Sunset                       | `#211e24`  | `#f14e18`  | Dark         |
| Superuser                    | `#262a33`  | `#0aff97`  | Dark         |
| Sweden                       | `#004e91`  | `#ffcc02`  | Dark         |
| Tangerine                    | `#ffede0`  | `#fe5503`  | Light        |
| Taro                         | `#b3baff`  | `#66636a`  | Light        |
| Terminal                     | `#191a1b`  | `#a7e128`  | Dark         |
| Terra                        | `#0c100e`  | `#7dc841`  | Dark         |
| Trance                       | `#00021b`  | `#ec1d7f`  | Dark         |
| Vaporwave                    | `#494b69`  | `#e987e1`  | Dark         |
| Vesper                       | `#101010`  | `#ff790a`  | Dark         |
| Viridescent                  | `#2c3333`  | `#41c87e`  | Dark         |
| VOC                          | `#190618`  | `#c88f41`  | Dark         |
| Wavez                        | `#1c292f`  | `#61dc2d`  | Dark         |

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
