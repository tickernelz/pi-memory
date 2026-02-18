export interface MemoryConfig {
  memoryDir: string;
  dashboard: boolean;
}

export const DEFAULT_CONFIG: MemoryConfig = {
  memoryDir: "~/.pi/agent/memory",
  dashboard: false,
};

export type MemoryTarget = "memory" | "identity" | "user" | "daily";
export type WriteMode = "append" | "overwrite";
export type MemoryAction = "read" | "write" | "search" | "list";
