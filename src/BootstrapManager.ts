import { MemoryManager } from "./MemoryManager.js";

const BOOTSTRAP_TEMPLATE = `# BOOTSTRAP.md - First Time Setup

Welcome! This is your first run with pi-memory. Memory is now organized as
discrete, embedded entries rather than monolithic markdown files.

## What changed

Long-term memory lives in \`entries/\` — one file per entry, each with a summary,
tags, and an embedded vector for semantic recall. The agent sees a small catalog
of summaries at session start and uses the \`memory\` tool to pull full entries
on demand.

## Setup steps

Ask the user a few questions and create entries for the important facts. Use:

\`\`\`
memory --action remember --content "<full content>" --summary "<one-line>" \\
       --tags "tag1,tag2" --scope global
\`\`\`

Suggested initial entries:

1. **User identity** — name, role, location/timezone. Tag: \`user,profile\`.
2. **Tech stack** — primary languages, frameworks, tools. Tag: \`stack,preference\`.
3. **Communication style** — how the user wants the AI to talk. Tag: \`style,preference\`.
4. **Hard preferences** — anything that should always be respected (e.g. "always use
   PostgreSQL", "never auto-format on save"). Tag: \`preference\`.

Use \`scope: global\` for facts that apply everywhere. Use \`scope: project:<name>\`
for facts specific to a single project.

## When done

Delete this BOOTSTRAP.md so it stops showing up:

\`\`\`
bash: rm <path-to-BOOTSTRAP.md>
\`\`\`

Be conversational. Don't dump every question at once.
`;

const MIGRATION_TEMPLATE = `# BOOTSTRAP.md - Migration From Old Format

An old-format MEMORY.md was detected. The new system stores discrete embedded
entries instead of a single markdown blob.

## Migration steps

1. Read the existing memory file:
   \`\`\`
   read: <memory-dir>/MEMORY.md
   \`\`\`

2. Split the content into discrete facts/preferences. For each one, call:
   \`\`\`
   memory --action remember --content "<fact>" --summary "<one-line>" \\
          --tags "tag1,tag2" --scope global
   \`\`\`

3. Once everything is migrated, archive the old file:
   \`\`\`
   bash: mv <memory-dir>/MEMORY.md <memory-dir>/MEMORY.legacy.md
   \`\`\`

4. Delete this BOOTSTRAP.md:
   \`\`\`
   bash: rm <path-to-BOOTSTRAP.md>
   \`\`\`

Be thorough — one entry per atomic fact is better than one giant entry. Each
entry should be independently useful when recalled.
`;

export class BootstrapManager {
  private memoryManager: MemoryManager;

  constructor(memoryManager: MemoryManager) {
    this.memoryManager = memoryManager;
  }

  initialize(): void {
    this.memoryManager.ensureDirectories();
    if (this.memoryManager.needsBootstrap()) return;

    if (this.memoryManager.hasLegacyMemory() && !this.memoryManager.hasAnyEntries()) {
      this.memoryManager.writeFile(this.memoryManager.getBootstrapPath(), MIGRATION_TEMPLATE);
      return;
    }

    if (!this.memoryManager.hasAnyEntries() && !this.memoryManager.hasLegacyMemory()) {
      this.memoryManager.writeFile(this.memoryManager.getBootstrapPath(), BOOTSTRAP_TEMPLATE);
    }
  }

  isBootstrapNeeded(): boolean {
    return this.memoryManager.needsBootstrap();
  }

  isMigration(): boolean {
    return this.memoryManager.hasLegacyMemory();
  }
}
