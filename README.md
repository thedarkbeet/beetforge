# beetForge

**Level up your life, one task at a time.**

[![API tests on dev](https://github.com/thedarkbeet/beetforge/actions/workflows/test.yaml/badge.svg?branch=dev)](https://github.com/thedarkbeet/beetforge/actions/workflows/test.yaml)
![Next.js 16](https://img.shields.io/badge/Next.js-16-171717)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6)
![PostgreSQL 16](https://img.shields.io/badge/PostgreSQL-16-4169E1)

beetForge is a personal skill tracker with an RPG-inspired dashboard. Pick a skill, define what you want to accomplish and check off goals as you go. When you come back, your completed work and next steps are in one place.

[Quick start](#quick-start) · [Architecture](#architecture) · [Documentation](#documentation) · [Roadmap](docs/ROADMAP.md)

## What you can do today

- Register, sign in and return to your own dashboard.
- Create a skill with a description, a difficulty rank from C to S and one or more goals.
- Select a skill to review its goals. On smaller screens, selection opens the goals panel.
- Mark goals complete or reopen them. Changes persist in PostgreSQL.

For example, a **Networking** skill might contain two goals: “Match a DNS response to its query” and “Explain the TCP handshake in the same capture.” Finish the first, sign out and come back to the second.

**Development status:** The dashboard displays stored skill values and a sample character. Completing a goal currently changes its checkbox. The [planned progression system](docs/GAMIFICATION.md) awards rank-based XP and raises a skill one level every four credited goals. Archiving and restoring progress are also planned. Recurring habits and achievements are outside the first MVP.

## Quick start

For a fresh local checkout, use Git, Node.js 22.12 or later in the 22.x line, pnpm 10.28.1 and Docker Compose v2. Start Docker Desktop or your local Docker engine.

Already have a checkout? See [daily startup](docs/DEVELOPMENT.md#daily-startup). If Prisma reports `CLI.V7_COMMAND`, a Prisma 8 CLI is installed; follow the [Prisma 7 recovery guide](docs/DEVELOPMENT.md#recover-the-prisma-7-baseline). This application still uses `prisma generate`.

### 1. Clone the development branch

```sh
git clone --branch dev https://github.com/thedarkbeet/beetforge.git
cd beetforge
```

### 2. Configure a local database

Create `.env` in the repository root **before installing dependencies**. The postinstall script loads [Prisma configuration](prisma.config.ts). Replace both password placeholders with the same random URL-safe value. This example uses a new local volume and host port 5433.

```dotenv
COMPOSE_PROJECT_NAME=beetforge_dev
POSTGRES_DB=beetforge_dev
POSTGRES_USER=beetforge
POSTGRES_PASSWORD=REPLACE_DB_PASSWORD
POSTGRES_PORT=5433
DATABASE_URL="postgresql://beetforge:REPLACE_DB_PASSWORD@127.0.0.1:5433/beetforge_dev?schema=public"
```

Leave `DIRECT_URL` unset for this setup. The CLI prefers it over `DATABASE_URL`. [Verify the destination](docs/DEVELOPMENT.md#verify-the-destination) if your shell or checkout already has database settings. Never overwrite an existing cloud configuration or run the local setup against a shared database.

### 3. Start PostgreSQL and the app

```sh
docker compose up -d postgres
docker compose exec -T postgres pg_isready -U beetforge -d beetforge_dev
```

Repeat the second command until PostgreSQL reports `accepting connections`. Then run these commands in order, stopping if any step fails.

```sh
pnpm install --frozen-lockfile
pnpm exec prisma migrate deploy
pnpm dev
```

Open [localhost:3000](http://localhost:3000) or the address printed by Next.js. Register, sign in and create your first skill. No seed data is required.

To stop, press Ctrl+C and run `docker compose stop postgres`. For subsequent sessions, start the database and run `pnpm dev`.

## Architecture

A single Next.js App Router application serves the dashboard and REST API. React components send same-origin requests. Protected route handlers validate the database-backed session and scope operations to the signed-in user.

```mermaid
flowchart TD
    UI["React dashboard"] -->|HTTP| API["Next.js route handlers"]
    API --> Auth["Session lookup"]
    Auth --> Prisma["Prisma ORM"]
    API -->|User-scoped queries| Prisma
    Prisma --> DB[("PostgreSQL")]
```

| Area         | Implementation                                                                                     |
| ------------ | -------------------------------------------------------------------------------------------------- |
| Interface    | [React 19 dashboard](src/app/app/page.tsx), TypeScript, Tailwind CSS 4 and Radix UI                |
| Backend      | [Next.js 16 route handlers](src/app/api/) and [HttpOnly cookie sessions](src/lib/auth/sessions.ts) |
| Storage      | [Prisma schema](prisma/schema.prisma), PostgreSQL 16 and [Docker Compose](docker-compose.yml)      |
| Verification | [Vitest HTTP integration tests](tests/api/), ESLint and [GitHub Actions](.github/workflows/)       |

## Checks

| Command                | Purpose                                             |
| ---------------------- | --------------------------------------------------- |
| `pnpm lint`            | Check code conventions                              |
| `pnpm typecheck`       | Type-check the application and tests                |
| `pnpm build`           | Build for production                                |
| `pnpm test:unit`       | Run unit tests (no database)                        |
| `pnpm test:db:up`      | Start the disposable test database on port 55432    |
| `pnpm test:db:migrate` | Apply migrations to the test database               |
| `pnpm test:api`        | Run the API suite against an isolated test database |

**Before running tests**, stop the dev server and follow [test database setup](docs/TESTING.md#protect-the-database-before-any-api-run). The suite refuses any database whose name does not end with `_test`, starts its own Next.js server and deletes fixture users with cascading records.

## Documentation

| Guide                                | What it covers                                                 |
| ------------------------------------ | -------------------------------------------------------------- |
| [Product](docs/PRODUCT.md)           | User journeys, terminology and MVP acceptance scenarios        |
| [Gamification](docs/GAMIFICATION.md) | Rank, XP, level boundaries and credit reversal                 |
| [Architecture](docs/ARCHITECTURE.md) | Current request flow and proposed module boundaries            |
| [Database](docs/DATABASE.md)         | Relationships, ownership, archive rules and migration planning |
| [REST API](docs/API.md)              | Current endpoints, JSON examples and proposed changes          |
| [Security](docs/SECURITY.md)         | Trust boundaries, access checks and release criteria           |
| [Testing](docs/TESTING.md)           | Test isolation, coverage priorities and CI                     |
| [Development](docs/DEVELOPMENT.md)   | Windows and macOS setup, everyday commands and troubleshooting |
| [Roadmap](docs/ROADMAP.md)           | Milestones, dependencies and the next task                     |

For AI-assisted development, start with [AGENTS.md](AGENTS.md). [CLAUDE.md](CLAUDE.md) imports the same project instructions.

Built by [Serhii Buriak](https://github.com/thedarkbeet) · The Dark Beet
