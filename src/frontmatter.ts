// Minimal frontmatter parser/serializer for our constrained entry format.
// Not a general YAML implementation — only the shapes we actually emit.

import type { Entry } from "./types.js";

const FENCE = "---";

function parseScalar(value: string): string | number | boolean | null {
  const trimmed = value.trim();
  if (trimmed === "null") return null;
  if (trimmed === "true") return true;
  if (trimmed === "false") return false;
  // Strip surrounding quotes
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1);
  }
  if (/^-?\d+$/.test(trimmed)) return parseInt(trimmed, 10);
  return trimmed;
}

function parseInlineList(value: string): string[] {
  const trimmed = value.trim();
  if (!trimmed.startsWith("[") || !trimmed.endsWith("]")) return [];
  const inner = trimmed.slice(1, -1).trim();
  if (!inner) return [];
  return inner.split(",").map((item) => {
    const stripped = item.trim();
    if (
      (stripped.startsWith('"') && stripped.endsWith('"')) ||
      (stripped.startsWith("'") && stripped.endsWith("'"))
    ) {
      return stripped.slice(1, -1);
    }
    return stripped;
  });
}

function quoteIfNeeded(value: string): string {
  if (value === "" || /[:#[\]{}&*!|>'"%@`,]/.test(value) || /^\s|\s$/.test(value)) {
    return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
  }
  return value;
}

function serializeList(items: string[]): string {
  return `[${items.map((i) => quoteIfNeeded(i)).join(", ")}]`;
}

export interface ParsedFrontmatter {
  data: Record<string, unknown>;
  body: string;
}

export function parseFrontmatter(content: string): ParsedFrontmatter {
  const lines = content.split(/\r?\n/);
  if (lines[0]?.trim() !== FENCE) {
    return { data: {}, body: content };
  }
  let end = -1;
  for (let i = 1; i < lines.length; i++) {
    if (lines[i].trim() === FENCE) {
      end = i;
      break;
    }
  }
  if (end === -1) return { data: {}, body: content };

  const data: Record<string, unknown> = {};
  for (let i = 1; i < end; i++) {
    const line = lines[i];
    const colon = line.indexOf(":");
    if (colon === -1) continue;
    const key = line.slice(0, colon).trim();
    const rawValue = line.slice(colon + 1).trim();
    if (rawValue.startsWith("[")) {
      data[key] = parseInlineList(rawValue);
    } else {
      data[key] = parseScalar(rawValue);
    }
  }

  const body = lines
    .slice(end + 1)
    .join("\n")
    .replace(/^\n+/, "");
  return { data, body };
}

export function entryToMarkdown(entry: Entry): string {
  const fm: string[] = [FENCE];
  fm.push(`id: ${entry.id}`);
  fm.push(`created: ${entry.created}`);
  fm.push(`updated: ${entry.updated}`);
  fm.push(`accessed: ${entry.accessed}`);
  fm.push(`last_accessed: ${entry.last_accessed ?? "null"}`);
  fm.push(`scope: ${quoteIfNeeded(entry.scope)}`);
  fm.push(`tags: ${serializeList(entry.tags)}`);
  fm.push(`summary: ${quoteIfNeeded(entry.summary)}`);
  fm.push(FENCE);
  fm.push("");
  fm.push(entry.body.trim());
  fm.push("");
  return fm.join("\n");
}

export function markdownToEntry(content: string): Entry | null {
  const { data, body } = parseFrontmatter(content);
  if (!data.id || typeof data.id !== "string") return null;
  const tags = Array.isArray(data.tags) ? (data.tags as string[]) : [];
  return {
    id: data.id,
    created: typeof data.created === "string" ? data.created : new Date().toISOString(),
    updated: typeof data.updated === "string" ? data.updated : new Date().toISOString(),
    accessed: typeof data.accessed === "number" ? data.accessed : 0,
    last_accessed:
      typeof data.last_accessed === "string" && data.last_accessed !== "null"
        ? data.last_accessed
        : null,
    scope: typeof data.scope === "string" ? data.scope : "global",
    tags,
    summary: typeof data.summary === "string" ? data.summary : "",
    body: body.trim(),
  };
}
