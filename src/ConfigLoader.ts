import * as fs from "node:fs";
import * as path from "node:path";
import type { MemoryConfig } from "./types.js";
import { DEFAULT_CONFIG } from "./types.js";

const SETTINGS_FILE = path.join(process.env.HOME ?? "~", ".pi", "settings.json");

export function loadConfig(): MemoryConfig {
  try {
    if (!fs.existsSync(SETTINGS_FILE)) {
      return DEFAULT_CONFIG;
    }
    const content = fs.readFileSync(SETTINGS_FILE, "utf-8");
    const settings = JSON.parse(content);
    const memorySettings = settings["pi-memory"];
    if (!memorySettings) {
      return DEFAULT_CONFIG;
    }
    return {
      memoryDir: expandTilde(memorySettings.memoryDir ?? DEFAULT_CONFIG.memoryDir),
      dashboard: memorySettings.dashboard ?? DEFAULT_CONFIG.dashboard,
    };
  } catch {
    return DEFAULT_CONFIG;
  }
}

function expandTilde(filePath: string): string {
  if (filePath.startsWith("~")) {
    return path.join(process.env.HOME ?? "", filePath.slice(1));
  }
  return filePath;
}
