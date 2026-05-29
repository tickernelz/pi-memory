import * as fs from "node:fs";
import * as path from "node:path";
import type { VectorMap } from "./types.js";
import { EmbeddingService } from "./EmbeddingService.js";

export interface SearchHit {
  id: string;
  score: number;
}

export class VectorIndex {
  private indexPath: string;
  private vectors: VectorMap = {};
  private loaded = false;

  constructor(memoryDir: string) {
    this.indexPath = path.join(memoryDir, "index", "vectors.json");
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
        this.vectors = JSON.parse(raw) as VectorMap;
      }
    } catch {
      this.vectors = {};
    }
    this.loaded = true;
  }

  save(): void {
    this.ensureDir();
    fs.writeFileSync(this.indexPath, JSON.stringify(this.vectors), "utf-8");
  }

  set(id: string, vector: number[]): void {
    this.load();
    this.vectors[id] = vector;
    this.save();
  }

  setMany(items: Array<{ id: string; vector: number[] }>): void {
    this.load();
    for (const { id, vector } of items) {
      this.vectors[id] = vector;
    }
    this.save();
  }

  remove(id: string): void {
    this.load();
    if (id in this.vectors) {
      delete this.vectors[id];
      this.save();
    }
  }

  has(id: string): boolean {
    this.load();
    return id in this.vectors;
  }

  ids(): string[] {
    this.load();
    return Object.keys(this.vectors);
  }

  search(queryVector: number[], topK: number, allowedIds?: Set<string>): SearchHit[] {
    this.load();
    const hits: SearchHit[] = [];
    for (const id in this.vectors) {
      if (allowedIds && !allowedIds.has(id)) continue;
      const score = EmbeddingService.cosine(queryVector, this.vectors[id]);
      hits.push({ id, score });
    }
    hits.sort((a, b) => b.score - a.score);
    return hits.slice(0, topK);
  }

  clear(): void {
    this.vectors = {};
    this.save();
  }
}
