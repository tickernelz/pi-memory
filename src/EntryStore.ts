import * as crypto from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";
import type { Entry, EntryMeta } from "./types.js";
import { entryToMarkdown, markdownToEntry } from "./frontmatter.js";

function newId(): string {
  const ts = Date.now().toString(36);
  const rand = crypto.randomBytes(6).toString("hex");
  return `${ts}-${rand}`;
}

function nowIso(): string {
  return new Date().toISOString();
}

export interface CreateEntryInput {
  content: string;
  summary?: string;
  tags?: string[];
  scope?: string;
  id?: string;
}

export interface UpdateEntryInput {
  content?: string;
  summary?: string;
  tags?: string[];
  scope?: string;
}

export class EntryStore {
  private entriesDir: string;

  constructor(memoryDir: string) {
    this.entriesDir = path.join(memoryDir, "entries");
  }

  ensure(): void {
    fs.mkdirSync(this.entriesDir, { recursive: true });
  }

  pathFor(id: string): string {
    return path.join(this.entriesDir, `${id}.md`);
  }

  exists(id: string): boolean {
    return fs.existsSync(this.pathFor(id));
  }

  list(): Entry[] {
    this.ensure();
    let files: string[] = [];
    try {
      files = fs.readdirSync(this.entriesDir).filter((f) => f.endsWith(".md"));
    } catch {
      return [];
    }
    const entries: Entry[] = [];
    for (const f of files) {
      const raw = fs.readFileSync(path.join(this.entriesDir, f), "utf-8");
      const entry = markdownToEntry(raw);
      if (entry) entries.push(entry);
    }
    return entries;
  }

  read(id: string): Entry | null {
    try {
      const raw = fs.readFileSync(this.pathFor(id), "utf-8");
      return markdownToEntry(raw);
    } catch {
      return null;
    }
  }

  create(input: CreateEntryInput): Entry {
    this.ensure();
    const now = nowIso();
    const entry: Entry = {
      id: input.id ?? newId(),
      created: now,
      updated: now,
      accessed: 0,
      last_accessed: null,
      scope: input.scope ?? "global",
      tags: input.tags ?? [],
      summary: input.summary ?? this.deriveSummary(input.content),
      body: input.content.trim(),
    };
    fs.writeFileSync(this.pathFor(entry.id), entryToMarkdown(entry), "utf-8");
    return entry;
  }

  update(id: string, patch: UpdateEntryInput): Entry | null {
    const existing = this.read(id);
    if (!existing) return null;
    const updated: Entry = {
      ...existing,
      updated: nowIso(),
      scope: patch.scope ?? existing.scope,
      tags: patch.tags ?? existing.tags,
      summary: patch.summary ?? existing.summary,
      body: patch.content !== undefined ? patch.content.trim() : existing.body,
    };
    if (patch.content !== undefined && !patch.summary) {
      // Body changed but no explicit summary: leave summary alone unless empty
      if (!existing.summary) updated.summary = this.deriveSummary(patch.content);
    }
    fs.writeFileSync(this.pathFor(id), entryToMarkdown(updated), "utf-8");
    return updated;
  }

  bumpAccess(id: string): Entry | null {
    const existing = this.read(id);
    if (!existing) return null;
    existing.accessed += 1;
    existing.last_accessed = nowIso();
    fs.writeFileSync(this.pathFor(id), entryToMarkdown(existing), "utf-8");
    return existing;
  }

  delete(id: string): boolean {
    try {
      fs.unlinkSync(this.pathFor(id));
      return true;
    } catch {
      return false;
    }
  }

  toMeta(entry: Entry): EntryMeta {
    return {
      id: entry.id,
      created: entry.created,
      updated: entry.updated,
      accessed: entry.accessed,
      last_accessed: entry.last_accessed,
      scope: entry.scope,
      tags: entry.tags,
      summary: entry.summary,
    };
  }

  embeddingText(entry: Entry): string {
    const parts: string[] = [];
    if (entry.summary) parts.push(entry.summary);
    if (entry.tags.length) parts.push(entry.tags.join(" "));
    if (entry.body) parts.push(entry.body);
    return parts.join("\n\n");
  }

  private deriveSummary(content: string): string {
    const first = content.trim().split(/\n+/)[0] ?? "";
    if (first.length <= 120) return first;
    return first.slice(0, 117) + "...";
  }
}
