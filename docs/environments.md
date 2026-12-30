# Entornos

Futbolegas tiene cuatro entornos. El código entra por `develop` y sale a producción solo con un PR de release `develop` → `main` que mergea Fernando.

| Entorno | Rama / origen | App | Base de datos |
| --- | --- | --- | --- |
| Local | checkout del desarrollador | http://localhost:6300 | Supabase Docker (`yarn setup:test`) |
| QA | `develop` | https://qa.futbolegas.app (contenedor en el VPS, Caddy → `127.0.0.1:3210`) | Supabase self-hosted en el VPS, proyecto `futbolegas-qa`, API `https://supabase-futbolegas-qa.fitsoluciones.net`. Postgres solo en `127.0.0.1` del VPS |
| Demo | `main` (mismo commit que producción) | https://demo.futbolegas.app | Supabase self-hosted en el VPS, proyecto `futbolegas-demo`, `~/apps/futbolegas-demo` |
| Producción | `main` | https://inicio.futbolegas.app | Supabase Cloud |

La web comercial sigue en https://www.futbolegas.app (proyecto Vercel `futbolegas-web`) y conserva su auto-deploy de Git, salvo `develop`. No forma parte del workflow de release.

Vercel ya no sirve QA. Un push o un merge a `develop` no despliega Vercel de producción ni toca Supabase Cloud.

## Ramas

- Los PR de trabajo apuntan a `develop`.
- Cada push a `develop`, o un **Run workflow** manual sobre `develop`, ejecuta `.github/workflows/qa-migrations.yml`: aplica `supabase/migrations/` a la base de QA, construye la imagen `ghcr.io/fertavora/futbolegas-qa-web`, la publica en GHCR y la arranca en el VPS (`~/apps/futbolegas-qa-web`, puerto `127.0.0.1:3210`).
- `main` solo se actualiza con el PR de release. El merge dispara `.github/workflows/release.yml`.
- Playwright y los tests de migraciones corren en `pull_request` y en pushes a ramas que no son `main` (`develop` incluido). No corren en `main`.

## QA (`develop`)

El workflow de QA, en orden:

1. Túnel SSH a Postgres de QA y `supabase db push --db-url`. El mismo camino que antes. No arranca ni para el stack de Supabase.
2. Lee solo `QA_SUPABASE_ANON_KEY` en el VPS (`~/apps/futbolegas-qa/.secrets.env`) por SSH y la enmascara. El resto de ese fichero (service role, JWT, password de Postgres) no sale del VPS. Construye el `Dockerfile` del repo con `NEXT_PUBLIC_SUPABASE_URL=https://supabase-futbolegas-qa.fitsoluciones.net`, esa anon key, `NEXT_PUBLIC_APP_URL=https://qa.futbolegas.app`, `NEXT_PUBLIC_REGISTRO_CERRADO=true` y, si existe, el secret opcional `QA_GOOGLE_MAPS_EMBED_KEY`. El flag cierra el alta de cuentas en la imagen de QA. El Supabase de QA en el VPS tiene `enable_signup=false`, puesto el 2026-12-30 en `~/apps/futbolegas-qa/supabase-project/supabase/config.toml`.
3. Publica `ghcr.io/fertavora/futbolegas-qa-web` con los tags `qa` y `sha-<sha>` usando `GITHUB_TOKEN`. Después borra las versiones viejas del paquete y deja la que acaba de subir. Si no puede demostrar cuál se publicó, no borra nada.
4. En el VPS usa un `DOCKER_CONFIG` temporal, `docker login ghcr.io`, `docker compose up -d --wait` y comprueba `curl` a `http://127.0.0.1:3210/` (200 o 307). El contenedor solo escucha en loopback, con límite de memoria de 300M. No ejecuta `docker system prune` ni `image prune`.
5. Cada deploy regenera `~/apps/futbolegas-qa-web/.runtime.env` con `APP_PUBLIC_URL`, `NEXT_PUBLIC_APP_URL`, `PLAYER_TEST_AUTH=1` y, si están en el VPS, las claves VAPID y `SUPABASE_INTERNAL_URL`. `PLAYER_TEST_AUTH=1` enciende el acceso de prueba con email y contraseña en `/acceso-jugadores`, igual que en local. Solo QA lleva esa variable: producción y demo no la reciben.

En `vercel.json` y `web/vercel.json`, `git.deploymentEnabled.develop` está en `false`, así que ningún proyecto de Vercel construye `develop`. El deploy de `main` no cambia: `futbolegas-app` y `futbolegas-demo` siguen con `main: false` y el release de la CLI; `futbolegas-web` sigue publicando `main`.

### Caddy (lo añade el owner, con sudo)

Este repo no cambia el Caddyfile. El bloque de QA, en el mismo estilo que el de la API:

```
qa.futbolegas.app {
	encode zstd gzip
	reverse_proxy 127.0.0.1:3210
}
```

Si el resto de hosts de QA usan basic auth, hay que dejar fuera las rutas estáticas de la PWA (`/manifest.webmanifest`, `/sw.js`, iconos), igual que en el README.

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

Ya existentes, environment `qa`:

- `QA_DB_PORT`
- `QA_DB_PASSWORD`

Opcional, environment `qa`:

- `QA_GOOGLE_MAPS_EMBED_KEY`

La anon key de QA no es un secret de GitHub: el workflow lee solo `QA_SUPABASE_ANON_KEY` en el VPS.

Nuevos, environment `production`:

- `DEMO_DB_PORT`
- `DEMO_DB_PASSWORD`
- `VERCEL_ORG_ID`
- `VERCEL_PROJECT_ID_APP`
- `VERCEL_PROJECT_ID_DEMO`

Usuario y base de los stacks self-hosted: `postgres` / `postgres`. El puerto es el de Postgres en el VPS, no el de la API.

## Pasos fuera del repo

Los hace DevOps / Fernando:

1. Añadir el bloque de Caddy de QA y recargar Caddy.
2. DNS de `qa.futbolegas.app` hacia el VPS, si aún apunta a Vercel.
3. Quitar el dominio `qa.futbolegas.app` del proyecto Vercel cuando Caddy ya responda.
4. Crear `QA_GOOGLE_MAPS_EMBED_KEY` en el environment `qa` si el mapa de campos debe usar la clave de Embed.
5. Protección de `develop` y de `main`.
6. En GHCR, el paquete `futbolegas-qa-web` lo crea el primer push del workflow. El `GITHUB_TOKEN` del job tiene que poder escribir packages.
