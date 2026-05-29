import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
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
    if (this.bootstrapManager.isBootstrapNeeded()) {
      const content = this.memoryManager.readOptional(this.memoryManager.getBootstrapPath());
      if (!content?.trim()) return "";
      return `# Memory Context\n\n## BOOTSTRAP.md (First Run / Migration)\n\n${content.trim()}`;
    }

    const sections: string[] = [];
    const cfg = this.memoryManager.config.injection;
    const scope = cfg.scope;

    if (cfg.includeIdentity) {
      const identity = this.memoryManager.readOptional(this.memoryManager.getIdentityPath());
      if (identity?.trim()) sections.push(`## IDENTITY.md\n\n${identity.trim()}`);
    }
    if (cfg.includeUser) {
      const user = this.memoryManager.readOptional(this.memoryManager.getUserPath());
      if (user?.trim()) sections.push(`## USER.md\n\n${user.trim()}`);
    }

    if (cfg.catalogEnabled) {
      const metas = this.memoryManager.listMeta(scope);
      if (metas.length > 0) {
        const capped = metas.slice(0, cfg.maxCatalogEntries);
        const lines = capped.map((m) => {
          const tags = m.tags.length ? ` [${m.tags.join(", ")}]` : "";
          const scopeLabel = m.scope === "global" ? "" : ` <${m.scope}>`;
          return `- \`${m.id}\`${tags}${scopeLabel} ${m.summary}`;
        });
        const more =
          metas.length > capped.length ? `\n\n_(+${metas.length - capped.length} more)_` : "";
        sections.push(
          `## Memory Catalog (${metas.length} entr${metas.length === 1 ? "y" : "ies"}, scope=${scope})\n\n${lines.join("\n")}${more}`
        );
      }
    }

    if (cfg.pinnedTopK > 0) {
      const pinned = this.memoryManager.selectPinned(cfg.pinnedTopK, scope);
      if (pinned.length > 0) {
        const blocks = pinned.map(({ entry }) => {
          const tags = entry.tags.length ? ` [${entry.tags.join(", ")}]` : "";
          return `### \`${entry.id}\`${tags}\n**${entry.summary}**\n\n${entry.body}`;
        });
        sections.push(`## Pinned Memory (top ${pinned.length})\n\n${blocks.join("\n\n---\n\n")}`);
      }
    }

    if (sections.length === 0) return "";
    return `# Memory Context (project: ${this.memoryManager.config.projectScope})\n\n${sections.join("\n\n---\n\n")}`;
  }

  getMemoryInstructions(): string {
    if (this.bootstrapManager.isBootstrapNeeded()) {
      return [
        "",
        "",
        "## Memory Setup",
        "BOOTSTRAP.md is shown above. Follow it: interview the user, create entries with",
        "`memory --action remember`, then delete BOOTSTRAP.md.",
      ].join("\n");
    }
    return [
      "",
      "",
      "## Memory",
      "Long-term memory is organized as discrete embedded entries. The catalog above lists",
      "what's available. Use the `memory` tool to interact:",
      '- `memory --action recall --query "<question>"` — semantic top-k search',
      "- `memory --action recall --id <id>` — pull a specific entry by id",
      '- `memory --action remember --content "..." --summary "..." --tags "a,b" --scope global|project:<name>` — save a new entry',
      '- `memory --action update --id <id> --content "..."` — modify an existing entry',
      "- `memory --action forget --id <id>` — delete an entry",
      "- `memory --action list [--tag x] [--scope all|global|project]` — list summaries",
      '- `memory --action daily --content "..."` / `--date YYYY-MM-DD` — daily journal',
      "",
      "Prefer many small atomic entries over few large ones. Recall is semantic so phrasing",
      "the query naturally works better than keyword matching.",
    ].join("\n");
  }

  registerHooks(pi: ExtensionAPI): void {
    pi.on("before_agent_start", async (event) => {
      const memoryContext = this.buildContext();
      if (!memoryContext) return;
      const instructions = this.getMemoryInstructions();
      return {
        systemPrompt: event.systemPrompt + "\n\n" + memoryContext + instructions,
      };
    });
  }
}
