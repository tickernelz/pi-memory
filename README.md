# pi-memory

Semantic long-term memory extension for the [pi coding agent](https://pi.dev/).

Stores memories as discrete, embedded markdown entries with semantic recall via
local sentence-transformer embeddings. No external services, no API keys.

> This is a personal fork of [`tickernelz/pi-memory`](https://github.com/tickernelz/pi-memory),
> updated for the current `@earendil-works/*` pi packages and tuned so new
> entries default to `global` scope (always-available memory rather than
> per-project). Maintained at
> [`schoolblues/pi-memory`](https://github.com/schoolblues/pi-memory).

## Features

- **Embedded entries** — one markdown file per memory, each with a 384-dim vector
- **Semantic recall** — local `all-MiniLM-L6-v2` via `@huggingface/transformers` (runs in-process, fully offline after first download)
- **Catalog injection** — agent sees a one-line summary of every entry at session start, pulls full content on demand
- **Pinned memory** — top-K most-recent / most-accessed entries auto-included in full
- **Scope filtering** — entries can be `global` or `project:<name>`; only relevant ones surface per cwd
- **Daily journal** — separate per-day log files for free-form notes
- **First-run + migration flows** — interactive bootstrap and auto-detection of legacy `MEMORY.md`

## Requirements

- A pi install on the `@earendil-works/*` packages (`@earendil-works/pi-coding-agent`, `@earendil-works/pi-ai`).
- Runtime dependencies `@huggingface/transformers` and `@sinclair/typebox` (declared in `package.json`).

pi loads the extension through jiti, so the TypeScript source runs without a
build step and the `import type` references to the pi packages are erased at
load time.

## Installation

From this fork's GitHub:

```bash
pi install git:github.com/schoolblues/pi-memory
```

Or via npm (once published under your scope):

```bash
pi install npm:@schoolblues/pi-memory
```

On first use the embedding model (~22MB) downloads once and is cached. After that, everything is offline.

## Configuration

`~/.pi/agent/settings.json`:

```json
{
  "pi-memory": {
    "memoryDir": "~/.pi/agent/memory",
    "embedding": {
      "model": "Xenova/all-MiniLM-L6-v2",
      "cacheDir": null
    },
    "injection": {
      "catalogEnabled": true,
      "pinnedTopK": 5,
      "scope": "project",
      "includeIdentity": false,
      "includeUser": false,
      "maxCatalogEntries": 200
    }
  }
}
```

| Setting | Default | Description |
|---|---|---|
| `memoryDir` | `~/.pi/agent/memory` | Where entries, indexes, and daily logs live |
| `embedding.model` | `Xenova/all-MiniLM-L6-v2` | Hugging Face model id (must be ONNX-compatible) |
| `embedding.cacheDir` | (transformers default) | Override model cache location |
| `injection.catalogEnabled` | `true` | Inject the one-line catalog into the system prompt |
| `injection.pinnedTopK` | `5` | Number of high-priority entries injected in full |
| `injection.scope` | `project` | Recall/injection filter: `project` = global + current project, `global` = global only, `all` = everything |
| `injection.includeIdentity` | `false` | Inject `IDENTITY.md` (opt-in; pi has `AGENTS.md` already) |
| `injection.includeUser` | `false` | Inject `USER.md` (opt-in) |
| `injection.maxCatalogEntries` | `200` | Cap how many summaries get listed |

> **Note:** `injection.scope` is the *read/injection* filter. It is independent
> of the scope a new entry is *written* with — new entries default to `global`
> (see [Scope semantics](#the-memory-tool)).

## Disk layout

```
<memoryDir>/
  entries/
    <id>.md            # one entry per file (YAML frontmatter + body)
  index/
    vectors.json       # { id: [float32 × 384] } embedding cache
    meta.json          # { id: { summary, tags, scope, accessed, updated, ... } }
  daily/
    YYYY-MM-DD.md      # journal log per day
  IDENTITY.md          # optional, opt-in
  USER.md              # optional, opt-in
  BOOTSTRAP.md         # auto-created on first run; delete after setup
```

## Entry format

```markdown
---
id: lz4xy2-a1b2c3d4e5f6
created: 2026-05-27T12:34:56.789Z
updated: 2026-05-27T12:34:56.789Z
accessed: 0
last_accessed: null
scope: global
tags: [postgres, preference]
summary: Prefers PostgreSQL over MySQL for all projects
---

Long-form body. Whatever context you want to preserve. This text plus the
summary and tags are what gets embedded.
```

## The `memory` tool

| Action | Purpose | Required | Notable optional |
|---|---|---|---|
| `remember` | Create a new entry (auto-embedded) | `content` | `summary`, `tags`, `scope` |
| `recall` | Semantic search (`query`) or fetch by `id` | `query` or `id` | `max_results`, `scope` |
| `update` | Modify entry by id; re-embeds when content/summary/tags change | `id` | `content`, `summary`, `tags`, `scope` |
| `forget` | Delete entry + vector + meta | `id` | — |
| `list` | List catalog | — | `scope`, `tag`, `max_results` |
| `daily` | Append (with `content`) or read journal | — | `date` (YYYY-MM-DD) |
| `rebuild_index` | Re-embed every entry from disk | — | — |

**Scope semantics:**
- For `remember` / `update`: literal scope label, e.g. `global` or `project:<name>`. Defaults to `global` so entries surface everywhere; pass `project:<name>` explicitly to scope an entry to one project.
- For `recall` / `list`: filter `project` (default — global + current project), `global` (global only), or `all`.

**Examples:**

```bash
memory --action remember \
       --content "Use rg over grep for codebase search; it's faster and respects .gitignore." \
       --summary "Use ripgrep instead of grep" \
       --tags "tools,search,preference"

memory --action recall --query "what database does Kat prefer?"
memory --action recall --id lz4xy2-a1b2c3d4e5f6

memory --action list --tag preference
memory --action forget --id lz4xy2-a1b2c3d4e5f6
memory --action daily --content "Finished refactor of MemoryManager"
memory --action rebuild_index
```

## Context injection

At each `before_agent_start` the extension injects (in this order):

1. (Opt-in) `IDENTITY.md`
2. (Opt-in) `USER.md`
3. **Memory Catalog** — one line per visible entry: `` `<id>` [tags] <scope> summary ``
4. **Pinned Memory** — full body of top-K entries by `(accessed + 1) × exp(-ageDays/30)`

The model uses the catalog to decide which entries to recall via the tool, rather than having every memory's full content blasted into the prompt.

## First run / migration

- **Clean install:** A `BOOTSTRAP.md` is created with interview prompts. The agent walks the user through creating initial entries, then deletes the file.
- **Legacy `MEMORY.md` detected:** A migration `BOOTSTRAP.md` is created instead, instructing the agent to split the old blob into discrete entries and archive the original as `MEMORY.legacy.md`.

In both cases, while `BOOTSTRAP.md` exists, only its content is injected (catalog/pinned are suspended) so the agent stays focused on setup.

## Performance notes

- Cosine search is brute-force over an in-memory `{ id → number[] }` map. Fine up to several thousand entries; if you exceed that, consider sharding by scope.
- Each write triggers one embedding call (~100–300 ms on CPU for short text).
- Vectors persist as JSON for simplicity; if size becomes an issue, swap `VectorIndex` for a binary backing.

## Development

```bash
npm install          # pull pi packages + runtime deps
npm run build        # tsc --noEmit (typecheck only)
npm run lint
npm run format
```

Local typechecking resolves the pi types from `node_modules`; the extension
itself runs against whatever pi runtime loads it.

## Changelog

### 2.0.0

Fork of upstream `1.x`, re-targeted and re-owned.

- **Rescoped to `@earendil-works/*` pi packages.** Type imports in the source
  and the dev dependencies now point at `@earendil-works/pi-coding-agent` and
  `@earendil-works/pi-ai` instead of the old `@mariozechner/*` scope.
- **New-entry scope now defaults to `global`** (was the current project).
  Memories surface everywhere by default; pass `project:<name>` explicitly to
  scope an entry to a single project. The `recall` / `list` / injection filter
  is unchanged.
- **Re-owned** under `@schoolblues/pi-memory`: package name, author,
  repository, and bugs URLs updated to the fork.
- **Docs rewritten** to match the above, plus new `Requirements`,
  `Development`, and `Changelog` sections.

## Credits

Forked from [`tickernelz/pi-memory`](https://github.com/tickernelz/pi-memory).

## License

MIT
