import type { ExtensionAPI } from "@mariozechner/pi-coding-agent";
import type { TextContent } from "@mariozechner/pi-ai";
import { Type } from "@sinclair/typebox";
import { MemoryManager } from "./MemoryManager.js";
import { BootstrapManager } from "./BootstrapManager.js";

export function registerMemoryTool(
  pi: ExtensionAPI,
  memoryManager: MemoryManager,
  bootstrapManager: BootstrapManager
): void {
  pi.registerTool({
    name: "memory",
    label: "Memory",
    description: [
      "Manage memory files for persistent context across sessions.",
      "",
      "**Actions:**",
      "- `read`: Read a memory file (memory, identity, user, daily, or list all)",
      "- `write`: Write to a memory file (memory, identity, user, daily) with append or overwrite mode",
      "- `search`: Search across all memory files",
      "- `list`: List all memory files",
      "",
      "**Targets:**",
      "- `memory`: MEMORY.md - Long-term memory (crucial facts, decisions, preferences)",
      "- `identity`: IDENTITY.md - AI identity (name, persona, behavioral rules)",
      "- `user`: USER.md - User profile (name, preferences, context)",
      "- `daily`: daily/YYYY-MM-DD.md - Daily logs (day-to-day activities)",
    ].join("\n"),
    parameters: Type.Object({
      action: Type.Union(
        [Type.Literal("read"), Type.Literal("write"), Type.Literal("search"), Type.Literal("list")],
        { description: "Action to perform" }
      ),
      target: Type.Optional(
        Type.Union(
          [
            Type.Literal("memory"),
            Type.Literal("identity"),
            Type.Literal("user"),
            Type.Literal("daily"),
          ],
          {
            description: "Target file: memory, identity, user, or daily",
          }
        )
      ),
      content: Type.Optional(Type.String({ description: "Content to write (for write action)" })),
      mode: Type.Optional(
        Type.Union([Type.Literal("append"), Type.Literal("overwrite")], {
          description: "Write mode (default: append)",
        })
      ),
      date: Type.Optional(
        Type.String({ description: "Date for daily log (YYYY-MM-DD), defaults to today" })
      ),
      query: Type.Optional(Type.String({ description: "Search query (for search action)" })),
      max_results: Type.Optional(Type.Number({ description: "Max search results (default: 20)" })),
    }),
    async execute(_toolCallId, params, _signal, _onUpdate, _ctx) {
      memoryManager.ensureDirectories();
      const p = params as {
        action: string;
        target?: string;
        content?: string;
        mode?: string;
        date?: string;
        query?: string;
        max_results?: number;
      };

      switch (p.action) {
        case "read":
          return handleRead(p, memoryManager);
        case "write":
          return handleWrite(p, memoryManager);
        case "search":
          return handleSearch(p, memoryManager);
        case "list":
          return handleList(memoryManager);
        default:
          return {
            content: [{ type: "text", text: `Unknown action: ${p.action}` } as TextContent],
            details: {},
          };
      }
    },
  });

  pi.registerTool({
    name: "memory_complete_setup",
    label: "Complete Memory Setup",
    description: "Delete BOOTSTRAP.md after first-time setup is complete",
    parameters: Type.Object({}),
    async execute(_toolCallId, _params, _signal, _onUpdate, _ctx) {
      if (!bootstrapManager.isBootstrapNeeded()) {
        return {
          content: [
            {
              type: "text",
              text: "No bootstrap file to remove. Setup already complete.",
            } as TextContent,
          ],
          details: {},
        };
      }
      bootstrapManager.completeBootstrap();
      return {
        content: [
          { type: "text", text: "Setup complete! BOOTSTRAP.md has been removed." } as TextContent,
        ],
        details: {},
      };
    },
  });
}

function handleRead(
  params: { target?: string; date?: string },
  memoryManager: MemoryManager
): { content: TextContent[]; details: Record<string, unknown> } {
  const { target, date } = params;

  if (!target) {
    return handleList(memoryManager);
  }

  let filePath: string;
  let displayName: string;

  switch (target) {
    case "memory":
      filePath = memoryManager.getMemoryPath();
      displayName = "MEMORY.md";
      break;
    case "identity":
      filePath = memoryManager.getIdentityPath();
      displayName = "IDENTITY.md";
      break;
    case "user":
      filePath = memoryManager.getUserPath();
      displayName = "USER.md";
      break;
    case "daily": {
      const targetDate = date ?? memoryManager.todayStr();
      filePath = memoryManager.getDailyPath(targetDate);
      displayName = `daily/${targetDate}.md`;
      break;
    }
    default:
      return {
        content: [{ type: "text", text: `Unknown target: ${target}` } as TextContent],
        details: {},
      };
  }

  const content = memoryManager.readFile(filePath);
  if (!content) {
    return {
      content: [{ type: "text", text: `${displayName} not found or empty.` } as TextContent],
      details: {},
    };
  }

  return {
    content: [{ type: "text", text: content } as TextContent],
    details: { path: filePath, target },
  };
}

function handleWrite(
  params: { target?: string; content?: string; mode?: string; date?: string },
  memoryManager: MemoryManager
): { content: TextContent[]; details: Record<string, unknown> } {
  const { target, content, mode, date } = params;

  if (!content) {
    return {
      content: [
        { type: "text", text: "Error: content is required for write action." } as TextContent,
      ],
      details: {},
    };
  }

  if (!target) {
    return {
      content: [
        { type: "text", text: "Error: target is required for write action." } as TextContent,
      ],
      details: {},
    };
  }

  let filePath: string;
  let displayName: string;

  switch (target) {
    case "memory":
      filePath = memoryManager.getMemoryPath();
      displayName = "MEMORY.md";
      break;
    case "identity":
      filePath = memoryManager.getIdentityPath();
      displayName = "IDENTITY.md";
      break;
    case "user":
      filePath = memoryManager.getUserPath();
      displayName = "USER.md";
      break;
    case "daily": {
      const targetDate = date ?? memoryManager.todayStr();
      filePath = memoryManager.getDailyPath(targetDate);
      displayName = `daily/${targetDate}.md`;
      break;
    }
    default:
      return {
        content: [
          {
            type: "text",
            text: `Unknown target: ${target}. Use 'memory', 'identity', 'user', or 'daily'.`,
          } as TextContent,
        ],
        details: {},
      };
  }

  if (mode === "overwrite") {
    const timestamp = new Date()
      .toISOString()
      .replace("T", " ")
      .replace(/\.\d+Z$/, "");
    memoryManager.writeFile(filePath, `<!-- last updated: ${timestamp} -->\n${content}`);
  } else {
    memoryManager.appendFile(filePath, content);
  }

  return {
    content: [
      {
        type: "text",
        text: `${mode === "overwrite" ? "Wrote to" : "Appended to"} ${displayName}`,
      } as TextContent,
    ],
    details: { path: filePath, target, mode: mode ?? "append" },
  };
}

function handleSearch(
  params: { query?: string; max_results?: number },
  memoryManager: MemoryManager
): { content: TextContent[]; details: Record<string, unknown> } {
  const { query, max_results } = params;

  if (!query) {
    return {
      content: [
        { type: "text", text: "Error: query is required for search action." } as TextContent,
      ],
      details: {},
    };
  }

  const results = memoryManager.searchFiles(query, max_results ?? 20);

  if (results.length === 0) {
    return {
      content: [{ type: "text", text: `No results for "${query}".` } as TextContent],
      details: { query },
    };
  }

  const output = results.map((r) => `${r.file}:${r.line}: ${r.text}`).join("\n");
  return {
    content: [
      { type: "text", text: `Found ${results.length} results:\n\n${output}` } as TextContent,
    ],
    details: { query, count: results.length },
  };
}

function handleList(memoryManager: MemoryManager): {
  content: TextContent[];
  details: Record<string, unknown>;
} {
  const files = memoryManager.listFiles();
  const parts: string[] = [];

  if (files.root.length > 0) {
    parts.push(`Root files:\n${files.root.map((f) => `- ${f}`).join("\n")}`);
  }

  if (files.daily.length > 0) {
    const displayDaily = files.daily.slice(0, 10);
    const more = files.daily.length > 10 ? `\n  ... and ${files.daily.length - 10} more` : "";
    parts.push(
      `Daily logs (${files.daily.length}):\n${displayDaily.map((f) => `- daily/${f}`).join("\n")}${more}`
    );
  }

  if (parts.length === 0) {
    return {
      content: [{ type: "text", text: "No memory files found." } as TextContent],
      details: {},
    };
  }

  return {
    content: [{ type: "text", text: parts.join("\n\n") } as TextContent],
    details: { rootCount: files.root.length, dailyCount: files.daily.length },
  };
}
