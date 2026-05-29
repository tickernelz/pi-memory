import * as fs from "node:fs";
import * as path from "node:path";
import type { EntryMeta, MetaMap } from "./types.js";

export class MetaIndex {
  private indexPath: string;
  private meta: MetaMap = {};
  private loaded = false;

  constructor(memoryDir: string) {
    this.indexPath = path.join(memoryDir, "index", "meta.json");
  }

  private ensureDir(): void {
    fs.mkdirSync(path.dirname(this.indexPath), { recursive: true });
  }

  load(): void {
    if (this.loaded) return;
    this.ensureDir();
    try {
      if (fs.existsSync(this.indexPath)) {
        const raw = fs.readFileSync(this.indexPath, "utf-8");
        this.meta = JSON.parse(raw) as MetaMap;
      }
    } catch {
      this.meta = {};
    }
    this.loaded = true;
  }

  save(): void {
    this.ensureDir();
    fs.writeFileSync(this.indexPath, JSON.stringify(this.meta, null, 2), "utf-8");
  }

  set(meta: EntryMeta): void {
    this.load();
    this.meta[meta.id] = meta;
    this.save();
  }

  setMany(metas: EntryMeta[]): void {
    this.load();
    for (const m of metas) {
      this.meta[m.id] = m;
    }
    this.save();
  }

  remove(id: string): void {
    this.load();
    if (id in this.meta) {
      delete this.meta[id];
      this.save();
    }
  }

  get(id: string): EntryMeta | null {
    this.load();
    return this.meta[id] ?? null;
  }

  all(): EntryMeta[] {
    this.load();
    return Object.values(this.meta);
  }

  clear(): void {
    this.meta = {};
    this.save();
  }

  filterByScope(scope: "all" | "global" | "project", projectScope: string): EntryMeta[] {
    const all = this.all();
    if (scope === "all") return all;
    if (scope === "global") return all.filter((m) => m.scope === "global");
    // "project": include global + matching project scope
    return all.filter((m) => m.scope === "global" || m.scope === projectScope);
  }
}
