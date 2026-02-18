import type { ExtensionAPI } from "@mariozechner/pi-coding-agent";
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

  registerMemoryTool(pi, memoryManager, bootstrapManager);

  pi.on("session_start", async (_event, ctx) => {
    if (bootstrapManager.isBootstrapNeeded()) {
      ctx.ui.notify(
        "Memory: First run detected. Follow BOOTSTRAP.md instructions to set up.",
        "info"
      );
    } else {
      ctx.ui.setStatus("memory", `Memory: ${config.memoryDir}`);
    }
  });
}
