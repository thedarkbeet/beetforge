# Claude Code — beetForge

@AGENTS.md

## Project Instructions

AGENTS.md is the shared source of project context, architecture,
development conventions, business requirements, and engineering
guidelines for all AI coding agents working on beetForge.

Follow its instructions throughout the development process.

## Claude-Specific Guidelines

### Working Scope

- Inspect the current Git status before modifying files.
- Preserve existing uncommitted changes.
- Keep modifications focused on the requested task.
- Avoid unrelated refactoring and dependency upgrades.
- Reuse existing components, utilities, and architectural patterns.
- Do not implement roadmap features unless explicitly requested.

### Planning

For complex tasks involving multiple files, database changes,
authentication, or architectural decisions:

1. Investigate the existing implementation.
2. Identify potential side effects.
3. Explain the proposed approach.
4. Implement the requested changes.
5. Verify the results.

Use Plan Mode when the user requests planning or when significant
architectural decisions require discussion.

### Development Workflow

- Use pnpm as the package manager.
- Follow the existing ESLint configuration.
- Respect the current TypeScript configuration.
- Prefer existing dependencies over introducing new ones.
- Check installed package versions before using version-specific APIs.
- Never manually modify generated Prisma Client files.

### Multi-Agent Collaboration

This repository is maintained using multiple AI coding assistants,
including Codex and Claude Code.

- Maintain compatibility with shared project instructions.
- Do not overwrite another agent's changes without understanding them.
- Review the current implementation before assuming a task is pending.
- Keep shared documentation independent of any particular AI provider.
- Avoid creating duplicate documentation or conflicting instructions.
- Record important architectural decisions in shared documentation.

### Context Management

For long development sessions:

- Keep track of important decisions and completed changes.
- Preserve relevant technical context during context compaction.
- Update shared documentation when significant changes are introduced.
- Clearly distinguish completed work from proposed improvements.

### Verification

Before reporting a task as complete:

- Review the final Git diff.
- Run relevant type checks, linting, and tests.
- Verify important application behavior when possible.
- Report any checks that could not be completed.
- Explain remaining issues and potential risks.

### Communication

- Communicate with the author in Russian.
- Write source code and documentation in English.
- Explain important engineering decisions and trade-offs.
- Challenge unnecessary complexity.
- Be direct, technically accurate, and concise.
