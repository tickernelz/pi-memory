export interface EmbeddingConfig {
  model: string;
  cacheDir: string | null;
}

export interface InjectionConfig {
  catalogEnabled: boolean;
  pinnedTopK: number;
  scope: "project" | "global" | "all";
  includeIdentity: boolean;
  includeUser: boolean;
  maxCatalogEntries: number;
}

export interface MemoryConfig {
  memoryDir: string;
  dashboard: boolean;
  embedding: EmbeddingConfig;
  injection: InjectionConfig;
  projectScope: string;
}

export const DEFAULT_CONFIG: MemoryConfig = {
  memoryDir: "~/.pi/agent/memory",
  dashboard: false,
  embedding: {
    model: "Xenova/all-MiniLM-L6-v2",
    cacheDir: null,
  },
  injection: {
    catalogEnabled: true,
    pinnedTopK: 5,
    scope: "project",
    includeIdentity: false,
    includeUser: false,
    maxCatalogEntries: 200,
  },
  projectScope: "global",
};

export type Scope = string; // "global" | "project:<name>" | "session"

export interface Entry {
  id: string;
  created: string;
  updated: string;
  accessed: number;
  last_accessed: string | null;
  scope: Scope;
  tags: string[];
  summary: string;
  body: string;
}

export interface EntryMeta {
  id: string;
  created: string;
  updated: string;
  accessed: number;
  last_accessed: string | null;
  scope: Scope;
  tags: string[];
  summary: string;
}

export type VectorMap = Record<string, number[]>;
export type MetaMap = Record<string, EntryMeta>;

export type WriteMode = "append" | "overwrite";
export type MemoryAction =
  | "remember"
  | "recall"
  | "update"
  | "forget"
  | "list"
  | "daily"
  | "rebuild_index";
