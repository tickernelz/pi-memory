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

export function loadConfig(): MemoryConfig {
  try {
    if (!fs.existsSync(SETTINGS_FILE)) {
      return {
        memoryDir: expandTilde(DEFAULT_CONFIG.memoryDir),
        dashboard: DEFAULT_CONFIG.dashboard,
      };
    }
    const content = fs.readFileSync(SETTINGS_FILE, "utf-8");
    const settings = JSON.parse(content);
    const memorySettings = settings["pi-memory"];
    if (!memorySettings) {
      return {
        memoryDir: expandTilde(DEFAULT_CONFIG.memoryDir),
        dashboard: DEFAULT_CONFIG.dashboard,
      };
    }
    return {
      memoryDir: expandTilde(memorySettings.memoryDir ?? DEFAULT_CONFIG.memoryDir),
      dashboard: memorySettings.dashboard ?? DEFAULT_CONFIG.dashboard,
    };
  } catch {
    return {
      memoryDir: expandTilde(DEFAULT_CONFIG.memoryDir),
      dashboard: DEFAULT_CONFIG.dashboard,
    };
  }
}
