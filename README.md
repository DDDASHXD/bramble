# Bramble

**Short:** A focused, local-first video and vector editor.

**Long:** Bramble runs in the browser. You cut video on a timeline and draw vectors on an artboard, in the same project. Files stay on your machine. There is no account and no server.

## Cores

Four packages. The Next.js app in `apps/web` only hosts them.

**Editor core** (`packages/editor-core`) holds the document, commands, history, shortcuts, and project files.

**Renderer** (`packages/renderer`) draws the live picture and the export. WebGL2 compositing, effects, playback audio, and FFmpeg. It does not use React.

**Canvas** (`packages/canvas`) is the shared artboard: zoom, pan, rulers, guides, snap, and selection. The player and the vector workspace both use it.

**Vector** (`packages/vector`) is the vector UI: layers, pen, shapes, and the inspector. Writes go through editor-core.

## Run locally

Node 20 or newer, and pnpm.

```sh
pnpm install
pnpm dev
```

Open http://localhost:3000.

## Contributing

Read [API.md](./API.md) before changing behavior. It is the map of the repo.

From the repo root:

```sh
pnpm test
pnpm typecheck
pnpm lint
```

## AI

AI was used to write and change code in this project.
