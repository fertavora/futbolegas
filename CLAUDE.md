# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Litoral Beach Web is a beach volleyball league management application built with Next.js 15 and React 19. It tracks temporadas (seasons), equipos (teams), jugadores (players), partidos (matches), and alineaciones (lineups/scores).

## Development Commands

```bash
yarn dev          # Start dev server on port 6300
yarn build        # Production build
yarn lint         # ESLint check
```

**IMPORTANT:** Always run `yarn lint` after every code change.

### Local Development Environment

"Levantar el entorno de desarrollo local" means starting **both** Supabase and the Next.js dev server:

```bash
yarn setup:test       # 1. Start Supabase, run migrations + seed, create test users, generate .env.local
yarn dev              # 2. Start Next.js dev server on port 6300
```

`yarn setup:test` is the same script used by GitHub Actions in CI. It handles everything Supabase-related in one step.

## Testing

Uses Playwright for E2E testing against a **local Supabase instance** (never production). Tests target `BASE_URL` (default `http://localhost:6300`) and require the dev server running, OR set `PR_TEST=1` so Playwright autostarts it (see `playwright.config.ts`). GitHub Actions Playwright jobs run on the self-hosted VPS runner and may target only that local dev server or `https://qa.example.com`. They never target production or Vercel.

**Test environment isolation**: Both locally and in CI, tests run against a throwaway local Supabase instance started by `yarn setup:test`. The `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` in `.env.local` point to `localhost:54421` — the local Docker container — never to a remote or production project. Direct REST calls using the anon key in test helpers (e.g. cleanup functions) are therefore safe: they hit only the ephemeral local DB.

### Local test workflow

```bash
# 1. Set up env (Docker required). Starts Supabase, runs migrations + seed,
#    creates test users (admin@litoralbeach.com / password123), writes .env.local.
yarn setup:test          # alias of ./scripts/setup-test-env.sh

# 2. Start the Next.js dev server in another terminal
yarn dev

# 3. Run tests
yarn test                # All tests
yarn test:smoke          # Only @smoke-tagged tests
yarn test:ui             # Interactive UI mode
yarn test:headed         # Visible browser
yarn test:debug          # Debug mode

# Single file / single test
yarn playwright test tests/home.spec.ts
yarn playwright test -g "Home - Último Partido"

# Tear down (stops Supabase, removes .env.local)
yarn teardown:test       # alias of ./scripts/teardown-test-env.sh
```

If the dev server isn't running, alternative: `PR_TEST=1 yarn test` (Playwright spins up `yarn dev` itself).

### Database Management

Local scripts and the PR CI apply `supabase/migrations/` only to the Docker Supabase. A push to `develop` applies those files on the QA VPS (`.github/scripts/apply-qa-migrations.sh`) before the new app container starts. Production changes go through `.github/workflows/prod-migrations.yml` after a one-time history bootstrap. A push to `main` deploys only when no migration is pending; applying pending migrations is a manual run of that workflow on `main`. See `docs/prod-migrations.md`. QA history has to be bootstrapped once; see `docs/qa-vps.md`.

Do not point the QA script at production. Do not run these from a developer machine:

- `supabase link`
- `supabase db push`
- `supabase db reset --linked`
- `supabase db reset --db-url <remote>`

CLI v3 targets the local database unless `--remote` is set. A linked checkout makes `scripts/assert-supabase-local.sh` refuse `yarn setup:test`, `yarn supabase:start`, and `yarn supabase:reset`. The production workflow is the only sanctioned `supabase db push`. It does not rewrite the known production drift (bigint identity versus serial, `partidos.fecha` timestamp versus timestamptz, foreign keys `NO ACTION` versus `CASCADE`).

```bash
yarn supabase:start   # Start local Supabase
yarn supabase:stop    # Stop local Supabase
yarn supabase:reset   # Reset local DB with migrations + seed
yarn supabase:studio  # Open Supabase Studio (localhost:54423)

# Create new migration (local only)
supabase migration new <name>
```

## Architecture

### Directory Structure

- `src/app/` - Next.js App Router pages and API routes
- `src/app/api/` - REST API endpoints (partidos, jugadores, equipos, clasificacion)
- `src/components/` - React components (including Skeleton loading states)
- `src/lib/` - Supabase client configuration
- `src/types/` - TypeScript types for domain models and Supabase responses

### Key Patterns

**API Routes**: Located in `src/app/api/`, each route uses the Supabase client from `src/lib/supabaseDBClient.ts`. Routes filter by `temporadaActualId` (current season based on date).

**Page Components**: Client-side rendered (`'use client'`) pages that fetch from internal API routes. Each page has a corresponding Skeleton component for loading states.

**Supabase Integration**: Three client types in `src/lib/`:
- `supabaseDBClient.ts` - General database queries
- `supabaseAuthClient.ts` - Client-side auth
- `supabaseAuthServer.ts` - Server-side auth

### Database Schema

Main entities in `supabase/migrations/`:
- `temporadas` - Seasons with date ranges
- `equipos` - Teams (Equipo Blanco, Equipo Negro)
- `jugadores` - Players with dorsales
- `partidos` - Matches with scores
- `alineaciones` - Player lineups per match with individual points

### Fecha / Timezone convention

`partidos.fecha` is stored as a **naive local datetime** (no UTC offset), e.g. `2026-06-15T19:00:00`. This is intentional:

- **Writing**: always use `toLocalISOString(date)` from `src/lib/dateUtils.ts`. Never use `date.toISOString()` — that converts to UTC and shifts the time by the local offset, which was the source of a previous bug.
- **Reading**: always use `dayjs.utc(fecha)` (via `src/lib/dayjsConfig.ts`). The `.utc()` call tells dayjs to interpret the value as-is, without applying a UTC→local conversion.

The league operates in a single timezone, so wall-clock time is all that matters. The round-trip (write naive local → read back with `.utc()`) keeps the displayed time identical to what the admin selected.

### Testing Structure

Uses Page Object Model pattern in `tests/pageobjects/`. Test fixtures provide pre-configured page objects via `tests/fixtures/baseFixture.ts`.

### Playwright directives (ALWAYS follow)

- **data-testid in UI**: every meaningful interactive or content element (headings, tables, rows, buttons, inputs, clickable cards) MUST have a `data-testid` attribute. Skeleton and purely decorative wrappers are exempt.
- **getByTestId in page objects**: all locators MUST use `page.getByTestId(...)`. `getByRole` is only acceptable for third-party components whose DOM cannot be instrumented (e.g. shadcn Calendar).
- **test.step**: every test MUST wrap each logical assertion group in `await test.step('description', async () => { ... })`.
- **expect messages**: every `expect(...)` call MUST include a description string as second argument, e.g. `expect(count, 'La tabla debe tener filas').toBeGreaterThan(0)`.
- **datos de la base**: los tests no verifican textos fijos del seed ni de la base (nombres de jugadores, temporadas, etc.). QA no usa `supabase/seed.sql`. Comprueban propiedades de lo que muestra la pantalla, o textos que el propio test acaba de crear.

### Adding a new spec

1. Create `tests/pageobjects/FooPage.ts` — locators (all `getByTestId`), `goto()`, and `isReady()` (waits for a stable element).
2. Export it from `tests/pageobjects/index.ts`.
3. Create `tests/foo.spec.ts` importing from `@playwright/test` directly (or from `./fixtures/baseFixture` if you need `homePage`).

`isReady()` convention: wait for the first meaningful element that proves the page finished loading (e.g., a table, a key card, or the `season-selector`). Components that depend on async data (like `SeasonSelector`) only render after the API resolves, so they make a reliable ready signal.

## Environment Variables

Required in `.env.local`:
```
NEXT_PUBLIC_SUPABASE_URL=http://localhost:54421
NEXT_PUBLIC_SUPABASE_ANON_KEY=<from supabase status>
BASE_URL=http://localhost:6300
```
