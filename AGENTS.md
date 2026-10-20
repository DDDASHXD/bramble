In EVERY response to me, add:

```
Sebastian,

{Message}
```

changing {Message} to your actual message

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ
from your training data. Read the relevant guide in `node_modules/next/dist/docs/`
before writing any code. Heed deprecation notices.

<!-- END:nextjs-agent-rules -->

Please search for relevant information in [API.md](./API.md) before making changes.
Every time you make any changes to how the app works, add components, change behaviour
and so on, add it to [API.md](./API.md) where relevant. If you discover anything while
browsing the code, that isn't described in [API.md](./API.md), please add it.

## Shared Select labels

The shared `Select` (Base UI via `@workspace/ui`) renders the **raw value** in the closed
trigger when `<SelectValue />` has no label mapping. Whenever the stored value differs
from the visible name (e.g. font weight `700` → Bold, sizing `auto` → Automatic), always
pass `items` on `Select` and/or a `SelectValue` children lookup that resolves value →
label. Do not ship a Select that shows the option label only while open.
