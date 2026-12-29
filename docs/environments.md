# Entornos

Futbolegas tiene cuatro entornos. El código entra por `develop` y sale a producción solo con un PR de release `develop` → `main` que mergea Fernando.

| Entorno | Rama / origen | App | Base de datos |
| --- | --- | --- | --- |
| Local | checkout del desarrollador | http://localhost:6300 | Supabase Docker (`yarn setup:test`) |
| QA | `develop` | https://qa.futbolegas.app | Supabase self-hosted en el VPS, proyecto `futbolegas-qa`, API `https://supabase-futbolegas-qa.fitsoluciones.net`. Postgres solo en `127.0.0.1` del VPS |
| Demo | `main` (mismo commit que producción) | https://demo.futbolegas.app | Supabase self-hosted en el VPS, proyecto `futbolegas-demo`, `~/apps/futbolegas-demo` |
| Producción | `main` | https://inicio.futbolegas.app | Supabase Cloud |

La web comercial sigue en https://www.futbolegas.app (proyecto Vercel `futbolegas-web`) y conserva su auto-deploy de Git. No forma parte del workflow de release.

## Ramas

- Los PR de trabajo apuntan a `develop`.
- Cada push a `develop` aplica `supabase/migrations/` a la base de QA (`.github/workflows/qa-migrations.yml`). La app de QA la construye la integración Git de Vercel desde `develop` (entorno Preview apuntando a QA). El workflow no despliega Vercel.
- `main` solo se actualiza con el PR de release. El merge dispara `.github/workflows/release.yml`.
- Playwright y los tests de migraciones corren en `pull_request` y en pushes a ramas que no son `main` (`develop` incluido). No corren en `main`.

## Release (`main`)

Un push a `main`, o un **Run workflow** manual sobre `main`, ejecuta en orden:

1. Dry-run y, si hay pendientes, backup `pg_dump` copiado al VPS y `supabase db push` a producción. Si SSH falla, no migra.
2. Túnel SSH a Postgres de demo, `supabase db push --db-url` y `~/apps/futbolegas-demo/reset-demo.sh`. Si el seed falla, el job falla.
3. Deploy de producción de `futbolegas-app` y `futbolegas-demo` con `vercel pull` / `vercel build` / `vercel deploy --prebuilt --prod`, Node 26 y Vercel CLI 69.10.0. Los dos proyectos publican el mismo commit.

En esos dos proyectos el auto-deploy de Git para `main` está apagado (`git.deploymentEnabled.main=false`). El workflow es el único camino de deploy de producción de la app y de la demo.

El detalle del backup, el bootstrap del historial y la deriva conocida de producción sigue en [prod-migrations.md](prod-migrations.md).

Los runners son `ubuntu-latest`. El repo es público: no hay runners self-hosted. QA y demo se alcanzan con los secrets SSH `HOBBY_SSH_*`, un port-forward local y `supabase db push --db-url` contra localhost. Producción se migra por el session pooler IPv4 (`SUPABASE_DB_HOST`, `SUPABASE_DB_PORT`, `SUPABASE_DB_USER`, `SUPABASE_DB_NAME`, `SUPABASE_DB_PASSWORD`); el runner no tiene IPv6.

## Secrets y environments que hay que crear

Solo nombres. Los valores no van en git.

Environments de GitHub: `qa`, `production`.

Ya existentes, se reutilizan (repositorio o environment `production`):

- `SUPABASE_ACCESS_TOKEN`
- `SUPABASE_DB_PASSWORD`
- `SUPABASE_PROJECT_REF`
- `SUPABASE_DB_HOST`
- `SUPABASE_DB_USER`
- `SUPABASE_DB_PORT`
- `SUPABASE_DB_NAME`
- `HOBBY_SSH_HOST`
- `HOBBY_SSH_USER`
- `HOBBY_SSH_KEY`
- `HOBBY_SSH_KNOWN_HOSTS`
- `VERCEL_TOKEN`

Nuevos, environment `qa`:

- `QA_DB_PORT`
- `QA_DB_PASSWORD`

Nuevos, environment `production`:

- `DEMO_DB_PORT`
- `DEMO_DB_PASSWORD`
- `VERCEL_ORG_ID`
- `VERCEL_PROJECT_ID_APP`
- `VERCEL_PROJECT_ID_DEMO`

Usuario y base de los stacks self-hosted: `postgres` / `postgres`. El puerto es el de Postgres en el VPS, no el de la API.

## Pasos fuera del repo

Los hace DevOps / Fernando; este cambio no crea la rama ni toca Vercel, secretos ni producción:

1. Crear `develop` desde `main`.
2. Retarget del PR #12 a `develop`.
3. En Vercel, variables de Preview de la app hacia QA.
4. Dominio `qa.futbolegas.app` para la rama `develop`.
5. Protección de `develop` y de `main`.
6. Crear los environments y secrets de la lista anterior **antes** del primer push a `develop` o del primer merge a `main` con este workflow.
