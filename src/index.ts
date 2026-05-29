import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { loadConfig } from "./ConfigLoader.js";
import { MemoryManager } from "./MemoryManager.js";
import { BootstrapManager } from "./BootstrapManager.js";
import { ContextInjector } from "./ContextInjector.js";
import { registerMemoryTool } from "./MemoryTool.js";

export default function (pi: ExtensionAPI) {
  const config = loadConfig();
  const memoryManager = new MemoryManager(config);
  const bootstrapManager = new BootstrapManager(memoryManager);
  const contextInjector = new ContextInjector(memoryManager, bootstrapManager);

  bootstrapManager.initialize();
  contextInjector.registerHooks(pi);
  registerMemoryTool(pi, memoryManager);

  // Capture the most recent ctx so async embedding progress (which has no
  // event context) can still surface through the UI.
  let lastCtx: ExtensionContext | null = null;
  let downloadAnnounced = false;

  memoryManager.embeddings.onProgress((event) => {
    const ctx = lastCtx;
    if (!ctx) return;
    if (event.status === "progress" && typeof event.progress === "number") {
      ctx.ui.setStatus(
        "memory",
        `| Memory: downloading ${event.file ?? "model"} ${event.progress.toFixed(0)}% |`
      );
    } else if (event.status === "ready" || event.status === "done") {
      const count = memoryManager.meta.all().length;
      ctx.ui.setStatus(
        "memory",
        `| Memory: ${config.projectScope} • ${count} entr${count === 1 ? "y" : "ies"} |`
      );
    } else if ((event.status === "download" || event.status === "initiate") && !downloadAnnounced) {
      downloadAnnounced = true;
      ctx.ui.notify(
        `Memory: downloading embedding model ${config.embedding.model} (one-time, ~22MB)...`,
        "info"
      );
    }
  });

  pi.on("session_start", async (_event, ctx) => {
    lastCtx = ctx;
    if (bootstrapManager.isBootstrapNeeded()) {
      const kind = bootstrapManager.isMigration() ? "Migration" : "First run";
      ctx.ui.notify(
        `Memory: ${kind} detected. Follow BOOTSTRAP.md instructions to set up.`,
        "info"
      );
    } else {
      const count = memoryManager.meta.all().length;
      ctx.ui.setStatus(
        "memory",
        `| Memory: ${config.projectScope} • ${count} entr${count === 1 ? "y" : "ies"} |`
      );
    }
  });
}
