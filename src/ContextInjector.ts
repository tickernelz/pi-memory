import type { ExtensionAPI } from "@mariozechner/pi-coding-agent";
import { MemoryManager } from "./MemoryManager.js";
import { BootstrapManager } from "./BootstrapManager.js";

export class ContextInjector {
  private memoryManager: MemoryManager;
  private bootstrapManager: BootstrapManager;

  constructor(memoryManager: MemoryManager, bootstrapManager: BootstrapManager) {
    this.memoryManager = memoryManager;
    this.bootstrapManager = bootstrapManager;
  }

  buildContext(): string {
    const sections: string[] = [];
    if (this.bootstrapManager.isBootstrapNeeded()) {
      const bootstrapContent = this.memoryManager.readFile(this.memoryManager.getBootstrapPath());
      if (bootstrapContent?.trim()) {
        sections.push(`## BOOTSTRAP.md (First Run Setup)\n\n${bootstrapContent.trim()}`);
      }
    } else {
      const contextFiles = this.memoryManager.getContextFiles();
      for (const file of contextFiles) {
        sections.push(`## ${file.name}\n\n${file.content}`);
      }
    }
    if (sections.length === 0) return "";
    return `# Memory Context\n\n${sections.join("\n\n---\n\n")}`;
  }

  getMemoryInstructions(): string {
    if (this.bootstrapManager.isBootstrapNeeded()) {
      return [
        "\n\n## Memory Setup",
        "This is your first run. Read BOOTSTRAP.md above and follow the setup instructions.",
        "Ask the user questions interactively, then write to MEMORY.md, IDENTITY.md, and USER.md.",
        "After setup is complete, delete BOOTSTRAP.md using the memory tool or filesystem.",
      ].join("\n");
    }
    return [
      "\n\n## Memory",
      "Memory files have been loaded above. Use the memory tool to manage them:",
      "- `memory --action write --target memory|daily` - write to MEMORY.md or daily log",
      "- `memory --action read --target memory|identity|user|daily|list` - read memory files",
      "- `memory --action search --query <text>` - search across all memory files",
      "- `memory --action list` - list all memory files",
    ].join("\n");
  }

  registerHooks(pi: ExtensionAPI): void {
    pi.on("before_agent_start", async (event) => {
      const memoryContext = this.buildContext();
      if (!memoryContext) return;
      const instructions = this.getMemoryInstructions();
      return {
        systemPrompt: event.systemPrompt + memoryContext + instructions,
      };
    });
  }
}
