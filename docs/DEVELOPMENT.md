# Local development

[Contributor guide](../AGENTS.md) · [Database safety](DATABASE.md) · [Testing](TESTING.md) · [API](API.md)

## Choose a starting point

| Situation                                     | Start here                                                        |
| --------------------------------------------- | ----------------------------------------------------------------- |
| Local setup worked yesterday                  | [Daily startup](#daily-startup)                                   |
| First checkout or new computer                | [First setup](#first-setup)                                       |
| Returning after a break or switching branches | [Check the checkout](#check-the-checkout)                         |
| Prisma reports CLI.V7_COMMAND                 | [Recover the Prisma 7 baseline](#recover-the-prisma-7-baseline)   |
| The server starts but a feature fails         | [Smoke test](#smoke-test) and [Troubleshooting](#troubleshooting) |

Run commands from the folder containing [package.json](../package.json) and [docker-compose.yml](../docker-compose.yml). Except where labeled, the same commands work in Windows PowerShell and macOS zsh. Stop at the first error. This guide assumes the Prisma 7 application layout.

## Daily startup

For an already configured local checkout, start Docker Desktop and use a fresh terminal. On the original Windows machine run `Set-Location D:\DEV\beetforge`. On macOS use `cd ~/Developer/beetforge` if you cloned there.

```sh
docker compose up -d postgres
docker compose exec -T postgres pg_isready
```

Wait for **accepting connections**. Run `pnpm dev` and open the URL printed by Next.js, normally [localhost:3000](http://localhost:3000). If the application intentionally uses an external development database, skip Docker. Starting Docker does not switch the application away from Supabase.

Stop Next.js with Ctrl+C. Use `docker compose stop postgres` to pause local PostgreSQL. No daily seed, migration reset or dependency reinstall is needed.

## First setup

### Tools and checkout

Use Git, Node.js 22.12 or newer within the 22.x line, pnpm 10.28.1 and Docker Compose v2 for local PostgreSQL. Node 22 matches [CI](../.github/workflows/test.yaml). The reviewed [manifest](../package.json) pins pnpm. Recheck these values after toolchain changes.

```sh
git --version
node --version
pnpm --version
docker compose version
```

For a fresh clone, open the parent directory of your choice and run the following once. Skip cloning when the repository already exists.

```sh
git clone --branch dev https://github.com/thedarkbeet/beetforge.git
cd beetforge
```

### Check the checkout

```sh
git status --short --branch
git log -1 --oneline
git diff --stat
node -e "const p=require('./package.json'); console.log(p.packageManager.split('+')[0],p.devDependencies.prisma,p.dependencies['@prisma/client'],p.dependencies['@prisma/adapter-pg'])"
```

Review local and staged work before switching branches or pulling. If the current branch is clean and tracks the intended remote, `git pull --ff-only` updates it without creating a merge commit. Recheck the manifest after updating. After pulling new dependencies or migrations, repeat the installation and database checks below.

### Recover the Prisma 7 baseline

The application uses Prisma 7: the `prisma-client` generator, the generated client in `src/generated/prisma` and `prisma generate` in postinstall and CI. The manifest pins all three Prisma packages to the same exact version:

| Package            | Version |
| ------------------ | ------- |
| prisma             | 7.9.0   |
| @prisma/client     | 7.9.0   |
| @prisma/adapter-pg | 7.9.0   |

Keep the CLI and client on the same version. 7.9.0 is the newest 7.x release with npm provenance for all three packages. The `prisma` CLI 7.10.0 and 7.10.1 were published without provenance, so the `trustPolicy: no-downgrade` setting in [pnpm-workspace.yaml](../pnpm-workspace.yaml) rejects them with `ERR_PNPM_TRUST_DOWNGRADE`. Do not add a trust exclusion without reviewing the release.

Prisma 8 removes client generation. Its CLI rejects `prisma generate` with `CLI.V7_COMMAND` and points to `prisma contract emit`. Changing only the command would leave the application, seed, tests and CI incompatible. A Prisma 8 port is separate work.

If Prisma reports `CLI.V7_COMMAND`, a Prisma 8 CLI is installed. Check the manifest and installed versions, restore the pinned versions above and reinstall:

```sh
pnpm list prisma @prisma/client @prisma/adapter-pg --depth 0
pnpm install
pnpm exec prisma --version
```

### Configure local PostgreSQL before installation

The root Prisma config reads the environment during postinstall. [Git ignore rules](../.gitignore) exclude `.env*`, including the local example file. A fresh clone may have no template. Create a new `.env` in the checkout root only if none exists. Preserve existing cloud credentials. Use a separate working directory if unsure.

Example for a fresh, isolated local volume. Replace both occurrences of the database password with the same random URL-safe value. Use a different seed password. The example port 5433 leaves 5432 free and differs from the test example on 55432.

```dotenv
COMPOSE_PROJECT_NAME=beetforge_dev
POSTGRES_DB=beetforge_dev
POSTGRES_USER=beetforge
POSTGRES_PASSWORD=REPLACE_DB_PASSWORD
POSTGRES_PORT=5433
DATABASE_URL="postgresql://beetforge:REPLACE_DB_PASSWORD@127.0.0.1:5433/beetforge_dev?schema=public"
SEED_EMAIL="seed@example.test"
SEED_PASSWORD="REPLACE_SEED_PASSWORD"
```

For an existing local database keep its original project name, port and credentials. A new Compose project name selects a different named volume. Changing the password in the file does not rotate a role in a previously initialized database. Keep the PostgreSQL service private to the development machine. The current Compose port mapping has no explicit loopback bind.

### Verify the destination

| Consumer                                                                                                       | Connection selection                                  |
| -------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| [Next.js runtime](../src/lib/prisma.ts), [seed](../prisma/seed.ts), [test cleanup](../tests/helpers/prisma.ts) | DATABASE_URL (tests require a guarded `_test` target) |
| [Root Prisma CLI config](../prisma.config.ts)                                                                  | DIRECT_URL when present, otherwise DATABASE_URL       |

For the local example leave `DIRECT_URL` unset, including in the shell. An empty string is still defined. Check for inherited variables and other environment files. Next.js can load overrides that the root Prisma config does not load. Restart the dev server after changing environments.

This diagnostic uses Node 22 and prints only host, port and database for the shell plus root `.env`. It makes no connection. It does not evaluate Next.js-specific overrides, PostgreSQL query options or external deployment settings.

```sh
node --env-file=.env -e "for(const k of ['DATABASE_URL','DIRECT_URL']){const v=process.env[k]; if(v===undefined){console.log(k,'unset');continue} try{const u=new URL(v);console.log(k,u.hostname,u.port||'5432',u.pathname)}catch{console.log(k,'invalid URL');process.exitCode=1}}"
```

For this example expect `DATABASE_URL 127.0.0.1 5433 /beetforge_dev` and `DIRECT_URL unset`. If a target is unexpected, stop before database operations. For an intentional Supabase development setup, verify that both targets refer to the intended project. Do not execute the local migration, seed or test instructions on a shared database.

### Install and initialize

With verified local settings, start the database. The service is named `postgres` and uses PostgreSQL 16 Alpine. Repeat the readiness check until it accepts connections.

```sh
docker compose config --services
docker compose up -d postgres
docker compose ps
docker compose exec -T postgres pg_isready -U beetforge -d beetforge_dev
```

Adapt the role and database for existing installations. Readiness checks the server. Prisma migration status below checks the application tooling and database access.

```sh
pnpm install --frozen-lockfile
pnpm exec prisma validate
pnpm exec prisma migrate status
```

Installation runs Prisma generation and Husky setup. The generated client belongs in `src/generated/prisma/`. Do not edit it. On a new database, status may exit nonzero for unapplied migrations. Proceed only if the target is correct and the only issue is pending committed migrations or an empty new database. Stop on authentication errors, failed migrations or divergent history.

```sh
pnpm exec prisma migrate deploy
pnpm exec prisma migrate status
pnpm dev
```

Expect the schema to be up to date before starting Next.js. Register a new local account, then log in. **Optional demo data** on a disposable database only: `pnpm db:seed` resets the matching seed user's password and deletes that user's existing goals and skills before recreating sample records. It is unnecessary for normal startup.

## Smoke test

1. In a private browser window, open `/api/auth/me` without signing in. Expect HTTP 401. This checks the route, not database connectivity.
2. Open `/app` and confirm a redirect to login. Register at `/register`, then log in at `/login`. Registration alone does not start a session.
3. On the local database, create a skill with a description, rank and one goal. Reload. Select the skill and mark its goal complete once. Reload again to verify persistence.
4. Log out. Check that `/api/auth/me` returns 401 again. For XP, levels, archive and account switching, walk through the [MVP acceptance matrix](ROADMAP.md#mvp-acceptance-matrix). See [API](API.md) for the current contract.

## Development loop

| Task                                                | Command or action                                                                                                                                                                                               |
| --------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Start a focused branch from an updated dev checkout | `git switch -c feature/skill-editing`                                                                                                                                                                           |
| Review work                                         | `git status -sb`, `git diff`, `git diff --cached`. Inspect untracked files separately.                                                                                                                          |
| Check code                                          | `pnpm lint` and `pnpm typecheck` (application and tests).                                                                                                                                                       |
| Apply automatic lint edits                          | `pnpm lint:fix` then inspect the diff.                                                                                                                                                                          |
| Regenerate after a schema or dependency change      | `pnpm exec prisma generate`                                                                                                                                                                                     |
| Create a migration after editing the schema         | `pnpm exec prisma migrate dev --name add_goal_archive` on a verified local development database. Decline unexpected reset prompts. Review generated SQL and regenerate the client.                              |
| Preview the reward backfill                         | `pnpm db:backfill-rewards` is read-only. `--apply` writes; see [Database](DATABASE.md#reward-backfill-and-rollout-bf-05) first.                                                                                 |
| Inspect data                                        | `pnpm exec prisma studio` after checking the CLI destination. Studio can edit records.                                                                                                                          |
| Test the API                                        | Stop the dev server. Run `pnpm test:db:up` and `pnpm test:db:migrate`, then `pnpm test`. See [Testing](TESTING.md). The API runner refuses non-test databases, starts its own server and deletes fixture users. |
| Check the production build locally                  | Stop the dev server. Run `pnpm build`, then `pnpm start` only if the build succeeds. Use local database settings.                                                                                               |
| Inspect PostgreSQL                                  | `docker compose logs --tail 50 postgres`. Redact sensitive values before sharing logs.                                                                                                                          |

Use focused commits such as `docs: clarify local setup`. Review the [pre-commit hook](../.husky/pre-commit) and staged changes. Keep intentional lockfile updates with their matching manifest changes. Never commit credentials, generated Prisma output or unrelated edits.

## Deployment

Vercel runs the `vercel-build` script ([vercel-build.ts](../prisma/scripts/vercel-build.ts)) instead of `build`, unless the project overrides the Build Command. On production deployments (`VERCEL_ENV=production`) it runs `prisma migrate deploy` before `next build`. Preview and development deployments only build and never migrate.

- Set `DIRECT_URL` for the Production environment only. With Supabase use the Session pooler string on port 5432. The direct host is IPv6-only and the transaction pooler on port 6543 cannot run migrations. The script fails the build when `DIRECT_URL` is missing instead of falling back to `DATABASE_URL`.
- Do not expose production database variables to Preview deployments.
- Writes are accepted only from the request's own origin ([request integrity](API.md#request-integrity)). Set the optional `TRUSTED_ORIGINS` (comma-separated origins) only if another origin must write to the API; no environment needs it today.
- A failed migration fails the deployment, and the previous deployment keeps serving. Fix the migration state with `pnpm exec prisma migrate status` from a temporary shell before redeploying.
- To migrate by hand, set both URLs in a temporary shell rather than editing `.env`, then run `pnpm exec prisma migrate status` and `pnpm exec prisma migrate deploy`. Never run the seed against production.

## Troubleshooting

| Symptom                                        | First action                                                                                                                                                 |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| pnpm reports EPERM creating a temporary file   | Verify the checkout is writable by the current user or agent. A readable folder can still be read-only.                                                      |
| Frozen lockfile mismatch                       | Compare the manifest and lockfile on this branch. Restore a reviewed matching pair or deliberately regenerate the lockfile as part of the dependency change. |
| Missing DIRECT_URL or DATABASE_URL             | Check the root environment before installing. Remove an empty direct URL from the active environment.                                                        |
| CLI.V7_COMMAND or client imports fail          | Check the installed versions with `pnpm list prisma @prisma/client @prisma/adapter-pg --depth 0`. Use the recovery section above.                            |
| Docker daemon unavailable                      | Start Docker Desktop, check `docker version` for a server response and confirm the active Docker context.                                                    |
| Port already in use                            | Check `docker compose ps` and `docker compose port postgres 5432`. For a new port, update both POSTGRES_PORT and the host port in DATABASE_URL.              |
| Database appears empty after switching folders | Check the Compose project, named volume, database and environment overrides before seeding. Never use volume deletion as a diagnostic step.                  |
| Database rejects login                         | Verify the role, database, saved volume credentials and URL encoding. Do not paste connection strings into tickets.                                          |
| Next dev lock or unexpected port               | Stop the other dev or test process for this checkout. Use the actual URL printed in the terminal.                                                            |
| Build fails fetching Google fonts              | [Root layout](../src/app/layout.tsx) imports Google fonts. Check network access to the font provider before investigating Prisma.                            |

References: [pnpm install](https://pnpm.io/10.x/cli/install), [Next.js environment loading](https://nextjs.org/docs/app/guides/environment-variables), [Prisma 7 to 8](https://www.prisma.io/docs/orm/coming-from-prisma-orm-7), [Compose stop](https://docs.docker.com/reference/cli/docker/compose/stop/).
