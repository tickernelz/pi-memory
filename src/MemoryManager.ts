import * as fs from "node:fs";
import * as path from "node:path";
import type { Entry, EntryMeta, MemoryConfig } from "./types.js";
import { EntryStore, type CreateEntryInput, type UpdateEntryInput } from "./EntryStore.js";
import { EmbeddingService } from "./EmbeddingService.js";
import { VectorIndex, type SearchHit } from "./VectorIndex.js";
import { MetaIndex } from "./MetaIndex.js";

export interface RecallResult {
  entry: Entry;
  score: number;
}

export interface PinnedResult {
  entry: Entry;
  rankScore: number;
}

export class MemoryManager {
  readonly config: MemoryConfig;
  readonly entries: EntryStore;
  readonly vectors: VectorIndex;
  readonly meta: MetaIndex;
  readonly embeddings: EmbeddingService;

  private dailyDir: string;

  constructor(config: MemoryConfig) {
    this.config = config;
    this.entries = new EntryStore(config.memoryDir);
    this.vectors = new VectorIndex(config.memoryDir);
    this.meta = new MetaIndex(config.memoryDir);
    this.embeddings = new EmbeddingService(config.embedding);
    this.dailyDir = path.join(config.memoryDir, "daily");
  }

  ensureDirectories(): void {
    fs.mkdirSync(this.config.memoryDir, { recursive: true });
    fs.mkdirSync(this.dailyDir, { recursive: true });
    this.entries.ensure();
  }

  // -------------------- Identity / User (opt-in) --------------------

  getIdentityPath(): string {
    return path.join(this.config.memoryDir, "IDENTITY.md");
  }

  getUserPath(): string {
    return path.join(this.config.memoryDir, "USER.md");
  }

  getBootstrapPath(): string {
    return path.join(this.config.memoryDir, "BOOTSTRAP.md");
  }

  getLegacyMemoryPath(): string {
    return path.join(this.config.memoryDir, "MEMORY.md");
  }

  readOptional(filePath: string): string | null {
    try {
      return fs.readFileSync(filePath, "utf-8");
    } catch {
      return null;
    }
  }

  writeFile(filePath: string, content: string): void {
    fs.writeFileSync(filePath, content, "utf-8");
  }

  deleteFile(filePath: string): void {
    try {
      fs.unlinkSync(filePath);
    } catch {
      // ignore
    }
  }

  fileExists(filePath: string): boolean {
    return fs.existsSync(filePath);
  }

  // -------------------- Daily logs --------------------

  todayStr(): string {
    return new Date().toISOString().slice(0, 10);
  }

  getDailyPath(date: string): string {
    return path.join(this.dailyDir, `${date}.md`);
  }

  appendDaily(date: string, content: string): void {
    fs.mkdirSync(this.dailyDir, { recursive: true });
    const filePath = this.getDailyPath(date);
    let existing = "";
    try {
      existing = fs.readFileSync(filePath, "utf-8");
    } catch {
      // new file
    }
    const separator = existing.trim() ? "\n\n" : "";
    const timestamp = new Date()
      .toISOString()
      .replace("T", " ")
      .replace(/\.\d+Z$/, "");
    const stamped = `<!-- ${timestamp} -->\n${content}`;
    fs.writeFileSync(filePath, existing + separator + stamped, "utf-8");
  }

  readDaily(date: string): string | null {
    return this.readOptional(this.getDailyPath(date));
  }

  listDaily(): string[] {
    try {
      return fs
        .readdirSync(this.dailyDir)
        .filter((f) => f.endsWith(".md"))
        .sort()
        .reverse();
    } catch {
      return [];
    }
  }

  // -------------------- High-level entry ops --------------------

  async remember(input: CreateEntryInput): Promise<Entry> {
    const entry = this.entries.create({
      ...input,
      scope: input.scope ?? "global",
    });
    const vector = await this.embeddings.embed(this.entries.embeddingText(entry));
    this.vectors.set(entry.id, vector);
    this.meta.set(this.entries.toMeta(entry));
    return entry;
  }

  async update(id: string, patch: UpdateEntryInput): Promise<Entry | null> {
    const updated = this.entries.update(id, patch);
    if (!updated) return null;
    const reembed =
      patch.content !== undefined || patch.summary !== undefined || patch.tags !== undefined;
    if (reembed) {
      const vector = await this.embeddings.embed(this.entries.embeddingText(updated));
      this.vectors.set(id, vector);
    }
    this.meta.set(this.entries.toMeta(updated));
    return updated;
  }

  forget(id: string): boolean {
    const ok = this.entries.delete(id);
    this.vectors.remove(id);
    this.meta.remove(id);
    return ok;
  }

  async recallByQuery(
    query: string,
    topK: number,
    scope: "all" | "global" | "project" = "project"
  ): Promise<RecallResult[]> {
    const vector = await this.embeddings.embed(query);
    const allowed = new Set(
      this.meta.filterByScope(scope, this.config.projectScope).map((m) => m.id)
    );
    const hits: SearchHit[] = this.vectors.search(vector, topK, allowed);
    const results: RecallResult[] = [];
    for (const hit of hits) {
      const entry = this.entries.bumpAccess(hit.id);
      if (entry) {
        this.meta.set(this.entries.toMeta(entry));
        results.push({ entry, score: hit.score });
      }
    }
    return results;
  }

  recallById(id: string): Entry | null {
    const entry = this.entries.bumpAccess(id);
    if (entry) this.meta.set(this.entries.toMeta(entry));
    return entry;
  }

  listMeta(scope: "all" | "global" | "project" = "project", tag?: string): EntryMeta[] {
    let list = this.meta.filterByScope(scope, this.config.projectScope);
    if (tag) list = list.filter((m) => m.tags.includes(tag));
    list.sort((a, b) => (a.updated < b.updated ? 1 : -1));
    return list;
  }

  selectPinned(topK: number, scope: "all" | "global" | "project" = "project"): PinnedResult[] {
    const all = this.meta.filterByScope(scope, this.config.projectScope);
    const now = Date.now();
    const scored = all.map((m) => {
      const lastTs = m.last_accessed
        ? new Date(m.last_accessed).getTime()
        : new Date(m.updated).getTime();
      const ageDays = Math.max(0, (now - lastTs) / (1000 * 60 * 60 * 24));
      const recency = Math.exp(-ageDays / 30); // half-life ~21 days
      const rankScore = (m.accessed + 1) * recency;
      return { meta: m, rankScore };
    });
    scored.sort((a, b) => b.rankScore - a.rankScore);
    const out: PinnedResult[] = [];
    for (const s of scored.slice(0, topK)) {
      const entry = this.entries.read(s.meta.id);
      if (entry) out.push({ entry, rankScore: s.rankScore });
    }
    return out;
  }

  async rebuildIndex(): Promise<{ count: number }> {
    const all = this.entries.list();
    this.vectors.clear();
    this.meta.clear();
    let count = 0;
    for (const entry of all) {
      const vector = await this.embeddings.embed(this.entries.embeddingText(entry));
      this.vectors.set(entry.id, vector);
      this.meta.set(this.entries.toMeta(entry));
      count += 1;
    }
    return { count };
  }

  // -------------------- State checks --------------------

  hasAnyEntries(): boolean {
    return this.entries.list().length > 0;
  }

  needsBootstrap(): boolean {
    return this.fileExists(this.getBootstrapPath());
  }

  hasLegacyMemory(): boolean {
    return this.fileExists(this.getLegacyMemoryPath());
  }
}
