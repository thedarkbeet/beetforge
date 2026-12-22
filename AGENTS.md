# beetForge contributor guide

beetForge turns real-world goals into RPG-style skill progression. The current app supports sessions, skills and goal completion. XP rewards and automatic leveling are planned.

## Start here

- Check `git status --short --branch` and inspect the relevant code before editing. Preserve uncommitted work.
- Read only the references needed for the task. If documentation conflicts with implementation, report the discrepancy and use the code to describe current behavior.
- Keep changes within the requested scope. Roadmap entries are proposals, not authorization to implement them.
- Use Russian for discussion unless asked otherwise. Write code, documentation and commit messages in English.
- Explain important decisions and trade-offs. For a question, explain the behavior. For an implementation request, make and verify the change.

## Where to look

| Task                                          | Reference                            | Start in the code                                     |
| --------------------------------------------- | ------------------------------------ | ----------------------------------------------------- |
| Product scope, terminology and MVP            | [Product](docs/PRODUCT.md)           | `src/app/app/page.tsx`                                |
| XP, ranks, leveling and rewards               | [Gamification](docs/GAMIFICATION.md) | `src/entities/rank/`                                  |
| UI, state, server boundaries and dependencies | [Architecture](docs/ARCHITECTURE.md) | `src/components/`, `src/app/`                         |
| REST endpoints                                | [API](docs/API.md)                   | `src/app/api/`                                        |
| Schema, migrations and seed data              | [Database](docs/DATABASE.md)         | `prisma/schema.prisma`, `prisma.config.ts`            |
| Sessions, redirects and ownership             | [Security](docs/SECURITY.md)         | `src/lib/auth/sessions.ts`, `src/proxy.ts`            |
| Setup, Prisma compatibility, commands and Git | [Development](docs/DEVELOPMENT.md)   | `package.json`, `pnpm-lock.yaml`                      |
| Integration tests and test database           | [Testing](docs/TESTING.md)           | `tests/`, `vitest.config.ts`                          |
| Current gaps and proposed milestones          | [Roadmap](docs/ROADMAP.md)           | Check the relevant feature before changing its status |

## Working agreements

- Use pnpm and the existing lockfile. Inspect installed versions and lifecycle scripts before dependency changes. Keep major upgrades separate from unrelated work.
- Use the existing Next.js App Router, TypeScript, REST and Prisma patterns. Extract domain logic when it needs independent tests or reuse.
- Follow the repository ESLint configuration. Reuse UI components and rank mappings. Avoid unrelated reformatting.
- Validate input, sessions and ownership in protected handlers. The proxy only checks cookie presence.
- Keep generated Prisma files untouched. Preserve applied migrations.
- Never expose secrets. Before database operations, verify both `DATABASE_URL` and `DIRECT_URL` without printing credentials. The CLI and application may target different databases.
- Use a dedicated disposable database for integration tests. Seed can replace the seed user's password and delete their skills and goals. Never run it against valuable data.
- Obtain explicit approval for destructive operations. Do not commit or push unless requested.

## Verification and handoff

- For documentation, verify links, paths and commands against the repository.
- For code, run relevant checks such as `pnpm exec tsc --noEmit`, `pnpm lint` and `pnpm build`. Add focused regression tests for changed behavior.
- Check Prisma compatibility before schema validation or generation. See [Development](docs/DEVELOPMENT.md) for the known CLI mismatch.
- Review the final diff and untracked files. Report changes, checks, blockers and unverified behavior.
- Update the relevant reference when behavior changes. Keep this file focused on instructions shared by all agents.
