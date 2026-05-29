import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import type { MemoryConfig } from "./types.js";
import { DEFAULT_CONFIG } from "./types.js";

function getHomeDir(): string {
  return os.homedir();
}

function expandTilde(filePath: string): string {
  if (filePath.startsWith("~")) {
    return path.join(getHomeDir(), filePath.slice(1));
  }
  return filePath;
}

const SETTINGS_FILE = path.join(getHomeDir(), ".pi", "agent", "settings.json");

function detectProjectScope(): string {
  try {
    const base = path.basename(process.cwd());
    if (!base || base === "/" || base === path.sep) return "global";
    return `project:${base}`;
  } catch {
    return "global";
  }
}

function readSettings(): Record<string, unknown> {
  try {
    if (!fs.existsSync(SETTINGS_FILE)) return {};
    const content = fs.readFileSync(SETTINGS_FILE, "utf-8");
    return JSON.parse(content) as Record<string, unknown>;
  } catch {
    return {};
  }
}

export function loadConfig(): MemoryConfig {
  const settings = readSettings();
  const raw = (settings["pi-memory"] ?? {}) as Partial<MemoryConfig> & {
    embedding?: Partial<MemoryConfig["embedding"]>;
    injection?: Partial<MemoryConfig["injection"]>;
  };

  const memoryDir = expandTilde(raw.memoryDir ?? DEFAULT_CONFIG.memoryDir);
  const embedding = {
    model: raw.embedding?.model ?? DEFAULT_CONFIG.embedding.model,
    cacheDir: raw.embedding?.cacheDir
      ? expandTilde(raw.embedding.cacheDir)
      : DEFAULT_CONFIG.embedding.cacheDir,
  };
  const injection = {
    catalogEnabled: raw.injection?.catalogEnabled ?? DEFAULT_CONFIG.injection.catalogEnabled,
    pinnedTopK: raw.injection?.pinnedTopK ?? DEFAULT_CONFIG.injection.pinnedTopK,
    scope: raw.injection?.scope ?? DEFAULT_CONFIG.injection.scope,
    includeIdentity: raw.injection?.includeIdentity ?? DEFAULT_CONFIG.injection.includeIdentity,
    includeUser: raw.injection?.includeUser ?? DEFAULT_CONFIG.injection.includeUser,
    maxCatalogEntries:
      raw.injection?.maxCatalogEntries ?? DEFAULT_CONFIG.injection.maxCatalogEntries,
  };

  return {
    memoryDir,
    dashboard: raw.dashboard ?? DEFAULT_CONFIG.dashboard,
    embedding,
    injection,
    projectScope: detectProjectScope(),
  };
}
