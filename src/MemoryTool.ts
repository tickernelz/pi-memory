import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import type { TextContent } from "@earendil-works/pi-ai";
import { Type } from "@sinclair/typebox";
import { MemoryManager } from "./MemoryManager.js";

type ToolResult = { content: TextContent[]; details: Record<string, unknown> };

function text(s: string, details: Record<string, unknown> = {}): ToolResult {
  return { content: [{ type: "text", text: s } as TextContent], details };
}

function parseTags(raw: string | undefined): string[] | undefined {
  if (raw === undefined) return undefined;
  return raw
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);
}

function parseScope(raw: string | undefined): "all" | "global" | "project" | undefined {
  if (raw === undefined) return undefined;
  if (raw === "all" || raw === "global" || raw === "project") return raw;
  return undefined;
}

export function registerMemoryTool(pi: ExtensionAPI, memoryManager: MemoryManager): void {
  pi.registerTool({
    name: "memory",
    label: "Memory",
    description: [
      "Manage long-term embedded memory plus daily journal.",
      "",
      "**Actions:**",
      '- `remember`: create new entry (auto-embedded). Required: `content`. Optional: `summary`, `tags` (comma list), `scope` ("global" or "project:<name>", defaults to global).',
      '- `recall`: semantic search by `query` (top-k cosine similarity) OR fetch by `id`. Optional: `max_results` (default 5), `scope` ("all"|"global"|"project", default "project").',
      "- `update`: modify entry by `id`. Any of `content`, `summary`, `tags`, `scope` may be provided. Re-embeds when content/summary/tags change.",
      "- `forget`: delete entry by `id`.",
      "- `list`: list catalog. Optional: `tag`, `scope`.",
      "- `daily`: journal. With `content` appends; without, reads. Optional: `date` (YYYY-MM-DD, default today).",
      "- `rebuild_index`: re-embed every entry from disk (recovery).",
      "",
      "Entries are markdown files in `entries/` with YAML frontmatter. Vectors live in `index/vectors.json`. Catalog at `index/meta.json`.",
    ].join("\n"),
    parameters: Type.Object({
      action: Type.Union(
        [
          Type.Literal("remember"),
          Type.Literal("recall"),
          Type.Literal("update"),
          Type.Literal("forget"),
          Type.Literal("list"),
          Type.Literal("daily"),
          Type.Literal("rebuild_index"),
        ],
        { description: "Action to perform" }
      ),
      content: Type.Optional(Type.String({ description: "Body content (remember/update/daily)" })),
      summary: Type.Optional(Type.String({ description: "One-line summary (remember/update)" })),
      tags: Type.Optional(
        Type.String({ description: "Comma-separated tags (remember/update/list filter)" })
      ),
      scope: Type.Optional(
        Type.String({
          description:
            'For remember/update: "global" or "project:<name>". For recall/list: "all"|"global"|"project".',
        })
      ),
      id: Type.Optional(Type.String({ description: "Entry id (recall/update/forget)" })),
      query: Type.Optional(Type.String({ description: "Semantic query (recall)" })),
      max_results: Type.Optional(
        Type.Number({
          description: "Max results for recall/list (default 5 for recall, 50 for list)",
        })
      ),
      tag: Type.Optional(Type.String({ description: "Filter by single tag (list)" })),
      date: Type.Optional(
        Type.String({ description: "Daily date YYYY-MM-DD (defaults to today)" })
      ),
    }),
    async execute(_toolCallId, params, _signal, _onUpdate, _ctx) {
      memoryManager.ensureDirectories();
      const p = params as {
        action: string;
        content?: string;
        summary?: string;
        tags?: string;
        scope?: string;
        id?: string;
        query?: string;
        max_results?: number;
        tag?: string;
        date?: string;
      };

      try {
        switch (p.action) {
          case "remember":
            return await handleRemember(p, memoryManager);
          case "recall":
            return await handleRecall(p, memoryManager);
          case "update":
            return await handleUpdate(p, memoryManager);
          case "forget":
            return handleForget(p, memoryManager);
          case "list":
            return handleList(p, memoryManager);
          case "daily":
            return handleDaily(p, memoryManager);
          case "rebuild_index":
            return await handleRebuild(memoryManager);
          default:
            return text(`Unknown action: ${p.action}`);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        return text(`Error: ${msg}`);
      }
    },
  });
}

async function handleRemember(
  p: { content?: string; summary?: string; tags?: string; scope?: string },
  mm: MemoryManager
): Promise<ToolResult> {
  if (!p.content) return text("Error: `content` is required for remember.");
  const tags = parseTags(p.tags);
  // For remember, scope is a literal scope string (e.g. "global", "project:foo"), not the filter enum.
  const scope = p.scope && p.scope !== "all" && p.scope !== "project" ? p.scope : undefined;
  const entry = await mm.remember({
    content: p.content,
    summary: p.summary,
    tags,
    scope,
  });
  return text(
    `Remembered \`${entry.id}\` [${entry.tags.join(", ")}] <${entry.scope}>\n${entry.summary}`,
    { id: entry.id, scope: entry.scope }
  );
}

async function handleRecall(
  p: { id?: string; query?: string; max_results?: number; scope?: string },
  mm: MemoryManager
): Promise<ToolResult> {
  if (p.id) {
    const entry = mm.recallById(p.id);
    if (!entry) return text(`No entry found for id \`${p.id}\`.`);
    return text(formatEntryFull(entry), { id: entry.id });
  }
  if (!p.query) return text("Error: `query` or `id` is required for recall.");
  const k = p.max_results ?? 5;
  const scope = parseScope(p.scope) ?? "project";
  const results = await mm.recallByQuery(p.query, k, scope);
  if (results.length === 0) return text(`No matches for "${p.query}" (scope=${scope}).`);
  const blocks = results.map(
    ({ entry, score }) =>
      `### \`${entry.id}\` (score ${score.toFixed(3)}) [${entry.tags.join(", ")}] <${entry.scope}>\n**${entry.summary}**\n\n${entry.body}`
  );
  return text(`Top ${results.length} for "${p.query}":\n\n${blocks.join("\n\n---\n\n")}`, {
    query: p.query,
    count: results.length,
  });
}

async function handleUpdate(
  p: { id?: string; content?: string; summary?: string; tags?: string; scope?: string },
  mm: MemoryManager
): Promise<ToolResult> {
  if (!p.id) return text("Error: `id` is required for update.");
  const tags = parseTags(p.tags);
  const scope = p.scope && p.scope !== "all" && p.scope !== "project" ? p.scope : undefined;
  const updated = await mm.update(p.id, {
    content: p.content,
    summary: p.summary,
    tags,
    scope,
  });
  if (!updated) return text(`No entry found for id \`${p.id}\`.`);
  return text(`Updated \`${updated.id}\`\n${updated.summary}`, { id: updated.id });
}

function handleForget(p: { id?: string }, mm: MemoryManager): ToolResult {
  if (!p.id) return text("Error: `id` is required for forget.");
  const ok = mm.forget(p.id);
  return text(ok ? `Forgot \`${p.id}\`.` : `No entry found for id \`${p.id}\`.`, { id: p.id });
}

function handleList(
  p: { scope?: string; tag?: string; max_results?: number },
  mm: MemoryManager
): ToolResult {
  const scope = parseScope(p.scope) ?? "project";
  const metas = mm.listMeta(scope, p.tag);
  if (metas.length === 0) {
    return text(`No entries (scope=${scope}${p.tag ? `, tag=${p.tag}` : ""}).`);
  }
  const cap = p.max_results ?? 50;
  const shown = metas.slice(0, cap);
  const lines = shown.map((m) => {
    const tags = m.tags.length ? ` [${m.tags.join(", ")}]` : "";
    return `- \`${m.id}\`${tags} <${m.scope}> — ${m.summary}`;
  });
  const more = metas.length > shown.length ? `\n\n_(+${metas.length - shown.length} more)_` : "";
  return text(`${metas.length} entries (scope=${scope}):\n\n${lines.join("\n")}${more}`, {
    count: metas.length,
    scope,
  });
}

function handleDaily(p: { content?: string; date?: string }, mm: MemoryManager): ToolResult {
  const date = p.date ?? mm.todayStr();
  if (p.content) {
    mm.appendDaily(date, p.content);
    return text(`Appended to daily/${date}.md`, { date });
  }
  const content = mm.readDaily(date);
  if (!content) return text(`daily/${date}.md not found or empty.`, { date });
  return text(content, { date });
}

async function handleRebuild(mm: MemoryManager): Promise<ToolResult> {
  const { count } = await mm.rebuildIndex();
  return text(`Rebuilt index: ${count} entries re-embedded.`, { count });
}

function formatEntryFull(entry: {
  id: string;
  tags: string[];
  scope: string;
  summary: string;
  body: string;
  created: string;
  updated: string;
  accessed: number;
}): string {
  const tags = entry.tags.length ? ` [${entry.tags.join(", ")}]` : "";
  return [
    `### \`${entry.id}\`${tags} <${entry.scope}>`,
    `**${entry.summary}**`,
    `_created ${entry.created} • updated ${entry.updated} • accessed ${entry.accessed}_`,
    ``,
    entry.body,
  ].join("\n");
}
