# AGENTS.md

Guía para agentes de programación en este repo. El detalle de entornos, migraciones y arranque está en los documentos enlazados: no lo dupliques.

## Qué es

Futbolegas gestiona ligas de fútbol por grupos: temporadas, equipos, jugadores, partidos, inscripciones y clasificación. Hay una app Next.js y una web comercial aparte en `web/`.

**Stack:** Next.js 15, React 19, TypeScript, Tailwind, Supabase (Postgres, Auth, Storage), Yarn Classic 1, Playwright. Node.js 20 o superior, Docker y la CLI de Supabase.

Más contexto: [README.md](README.md), [CLAUDE.md](CLAUDE.md).

## Arranque local

```bash
yarn install
yarn setup:test    # Supabase local + migraciones + seed + .env.local
yarn dev           # app en http://localhost:6300
```

Web comercial (Next.js aparte):

```bash
cd web
yarn install
yarn dev           # http://localhost:6301
```

`yarn setup:test` es `./scripts/setup-test-env.sh`: el mismo script que usa el CI. Arranca Supabase, hace `db reset` (migraciones y seed), crea las cuentas de prueba y regenera `.env.local`. Úsalo para dejar el entorno de cero. Si el stack ya está en marcha, no lo relances: aplica migraciones con `migration up`. `yarn teardown:test` para el stack y borra `.env.local`.

Otros comandos de `package.json`:

| Comando | Uso |
| --- | --- |
| `yarn supabase:start` | Arranca el stack local |
| `yarn supabase:stop` | Para el stack |
| `yarn supabase:studio` | Studio en http://localhost:55423 |
| `yarn build` / `yarn start` | Build y servidor de producción de la app |

Puertos del stack (`supabase/config.toml`, `project_id = "futbolegas"`): API/Kong **55421**, Postgres **55422**, Studio **55423**, SMTP local **55424–55426**, analytics **55427**, pooler **55429**, shadow **55420**. El rango documentado es **55421–55429**.

Si el volumen de Postgres ya existe y hay migraciones nuevas, aplícalas sin borrar datos:

```bash
./scripts/supabase-local.sh migration up
```

`scripts/assert-supabase-local.sh` corta el arranque si el checkout está enlazado a un proyecto remoto. Desde el portátil no ejecutes `supabase link`, `supabase db push` ni `supabase db reset --linked`.

### Cuentas del seed local

Documentadas en [README.md](README.md), `supabase/seed.sql` y `scripts/setup-test-env.sh`. Contraseña local: `password123`.

| Cuenta | Rol |
| --- | --- |
| `jugador1@futbolegas.com` … `jugador20@futbolegas.com` | Jugadores del seed, cada uno vinculado a su ficha |
| `jugador-nuevo@futbolegas.com` | Cuenta sin ficha |
| `superadmin@futbolegas.com` | Superadmin |
| `demo@futbolegas.com` | Cuenta de demostración; `/demo` entra con ella |
| `admin@futbolegas.com` | Admin de pruebas; la crea `yarn setup:test` |
| `user@futbolegas.com` | Sesión sin rol de admin; la crea `yarn setup:test` |

En local y QA, `/acceso-jugadores` muestra el acceso de prueba cuando `PLAYER_TEST_AUTH=1`.

## Tests

Tras cada cambio de código: `yarn lint`. En `web/`: `yarn lint` dentro de esa carpeta. El ESLint de la raíz ignora `web/`.

| Qué | Cómo |
| --- | --- |
| Lint app | `yarn lint` |
| Lint web | `cd web && yarn lint` |
| Typecheck | No hay script en `package.json`. Pendiente de comando oficial. |
| Unitarios | `yarn test:unit` |
| E2E | `yarn test` (hace falta Supabase local, `.env.local` y la app en el 6300) |
| E2E smoke | `yarn test:smoke` (`--grep @smoke`) |
| E2E UI / headed / debug | `yarn test:ui`, `yarn test:headed`, `yarn test:debug` |
| Un spec | `yarn playwright test tests/home.spec.ts` |

Si el servidor de desarrollo no está en marcha: `PR_TEST=1 yarn test` (Playwright arranca `yarn dev`).

El informe HTML está en `playwright.config.ts` con `open: 'never'`. En el repo no aparece la variable `PLAYWRIGHT_HTML_OPEN`.

CI de PR (`.github/workflows/playwright-pr.yml`): Supabase local, `next start` en el puerto **6310**, `yarn test:smoke`. Los specs `dashboard-*.spec.ts` corren en el proyecto `desktop` y llevan `@smoke`. La suite completa es un `workflow_dispatch` con `suite=full`. Playwright nunca apunta a producción.

Convenciones E2E (detalle en [CLAUDE.md](CLAUDE.md)):

- Page Object Model en `tests/pageobjects/`. Localizadores con `getByTestId`.
- Cada elemento interactivo o de contenido relevante lleva `data-testid`.
- Cada test agrupa aserciones con `test.step`. Cada `expect` lleva mensaje.
- No verifiques textos fijos del seed ni de la base, ni dependas del orden de las filas. Comprueba propiedades de la pantalla o datos que el propio test acaba de crear.

Los tests de la encuesta (`tests/encuesta.spec.ts`) necesitan la web en el 6301 (`WEB_BASE_URL`, por defecto `http://localhost:6301`). No llevan `@smoke`: el CI del PR no arranca esa web.

## Variables de entorno

Solo nombres. Los valores no van en git. Plantillas: `.env.example`, `.env.test.example`, `web/.env.example`. `.env.local` no se versiona.

### App

**Supabase**

- `NEXT_PUBLIC_SUPABASE_URL` — URL de la API de Supabase (en local, Kong en el 55421).
- `NEXT_PUBLIC_SUPABASE_ANON_KEY` — clave anónima; el cliente y el servidor la usan con la sesión y RLS.
- `SUPABASE_INTERNAL_URL` — URL interna para llamadas de servidor (QA). Si falta, el servidor usa la URL pública.
- `SUPABASE_SERVICE_ROLE_KEY` — solo servidor, para las RPC de push (`listar_push_suscripciones`, `listar_push_suscripciones_baja`, `borrar_push_endpoints`, `tomar_avisos_comentarios_partido`). Nunca `NEXT_PUBLIC_`. Si falta, el push no se envía y la acción del usuario sigue. La escribe `yarn setup:test` en `.env.local`; algunos tests también la leen.

**Público y demo**

- `APP_PUBLIC_URL` — origen público sin barra final; el aviso de partido enlaza a `/proximoPartido`.
- `NEXT_PUBLIC_APP_URL` — URL de la app real; en la demo, destino de «Crear mi grupo real».
- `NEXT_PUBLIC_DEMO_MODE` — solo `"true"` enciende el despliegue demo.
- `NEXT_PUBLIC_DEMO_EMAIL` / `NEXT_PUBLIC_DEMO_PASSWORD` — credenciales públicas de la cuenta demo.
- `DEMO_AUTH` / `DEMO_EMAIL` / `DEMO_PASSWORD` / `DEMO_GRUPO_SLUG` — entrada `/demo` en servidor.
- `NEXT_PUBLIC_REGISTRO_CERRADO` — solo `"true"` cierra el alta de cuentas.
- `NEXT_PUBLIC_REGISTRO_CERRADO_EN_INICIO` — en la demo, oculta «Crear mi grupo real» en la franja.

**Avisos**

- `NOTIFY_WEBHOOK_URL` / `NOTIFY_WEBHOOK_SECRET` — webhook al crear un partido. Vacío: no se envía nada.
- `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` / `VAPID_SUBJECT` — Web Push. Si falta alguna, no hay push y el partido se guarda igual.

**Mapas**

- `NEXT_PUBLIC_GOOGLE_MAPS_EMBED_KEY` — Maps Embed en el mapa de cada campo. Sin ella se usa el embed clásico.

**Solo local / tests**

- `BASE_URL` — origen que usa Playwright.
- `PLAYER_TEST_AUTH` — `"1"` enciende el login de prueba en local y QA.
- `TEST_USER_EMAIL` / `TEST_USER_PASSWORD` — admin de Playwright.
- `TEST_USER2_EMAIL` / `TEST_USER2_PASSWORD` — usuario sin rol.
- `TEST_PLAYER_EMAIL` / `TEST_PLAYER_PASSWORD` / `TEST_PLAYER2_*` — jugadores de prueba.
- `TEST_PLAYER_NUEVO_EMAIL` / `TEST_PLAYER_NUEVO_PASSWORD` / `TEST_PLAYER_NUEVO_NAME` — cuenta sin ficha.
- `TEST_SUPERADMIN_EMAIL` / `TEST_SUPERADMIN_PASSWORD` — superadmin de prueba.
- `PR_TEST` — Playwright arranca `yarn dev`.
- `WEB_BASE_URL` — origen de la web comercial en los E2E de la encuesta.
- `SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID` / `SUPABASE_AUTH_EXTERNAL_GOOGLE_SECRET` — OAuth de Google al arrancar GoTrue local. No se escriben en `.env.local`.
- `SUPABASE_AUTH_SITE_URL` / `SUPABASE_AUTH_REDIRECT_WILDCARD` — URLs de Auth del stack local.

### Web (`web/`)

- `NEXT_PUBLIC_APP_URL` — destino de «Crear mi grupo».
- `NEXT_PUBLIC_DEMO_URL` — destino de «Ver la demo».
- `NEXT_PUBLIC_REGISTRO_CERRADO` — solo `"true"` cambia los CTA a «Probar la demo».
- `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` — encuesta pública (`/encuesta`).
- `ENCUESTA_RPC_TOKEN` — token de servidor del RPC de la encuesta. Nunca `NEXT_PUBLIC_`. Ver [docs/encuesta-rpc-token.md](docs/encuesta-rpc-token.md).
- `ENCUESTA_IP_SALT` — sal del hash de IP. Solo servidor.
- `NEXT_PUBLIC_TURNSTILE_SITE_KEY` / `TURNSTILE_SECRET_KEY` — captcha. Si faltan las dos, en local se omite.

## Estructura

| Ruta | Contenido |
| --- | --- |
| `src/app/` | App Router: páginas y `src/app/api/` |
| `src/components/` | UI, incluido el esqueleto de carga |
| `src/lib/` | Clientes Supabase, dominio, auth, fechas |
| `src/hooks/` | Hooks de cliente |
| `src/types/` | Tipos de dominio y respuestas |
| `web/` | Web comercial y encuesta (`web/src/`) |
| `supabase/migrations/` | Migraciones SQL |
| `supabase/seed.sql` | Seed solo del stack local |
| `supabase/config.toml` | Stack local y puertos |
| `tests/` | Playwright (`*.spec.ts`) |
| `tests/unit/` | Tests unitarios (`*.unit.ts`) |
| `tests/pageobjects/` | Page objects |
| `scripts/` | Arranque y teardown del entorno local |
| `docs/` | Entornos, migraciones de prod, token de la encuesta |
| `deploy/qa/` | Compose de la app de QA en el VPS |
| `public/` | Estáticos, PWA, retratos del seed |
| `.github/workflows/` | CI, QA, release, backup |
| `.github/scripts/` | Scripts de CI |

Clientes Supabase: `src/lib/supabaseAuthClient.ts` (navegador), `src/lib/supabaseAuthServer.ts` (sesión en servidor), `src/lib/supabaseDBClient.ts` (lecturas anónimas en Route Handlers). Las escrituras van con la sesión (`requireUser` / `requireAdmin` / `requireAdminGrupo` / `requireSuperadmin`).

## Convenciones

### Código

- Textos de UI y mensajes de error en español.
- App multigrupo. La información de un grupo solo se ve con sesión: superadmin, admin del grupo o jugador invitado. Rutas públicas: las de `src/lib/privacidad.ts`.
- `partidos.fecha` es hora de pared en `Europe/Madrid`. Al escribir: `toLocalISOString` de `src/lib/dateUtils.ts`. Al leer: `dayjs.utc(fecha)` vía `src/lib/dayjsConfig.ts`. Para «ahora» en servidor: `nowInLeagueTimezone()`.
- Alias `@/` → `src/`.
- Tras cada cambio: `yarn lint`.

### Git, ramas y PR

- Ramas de feature desde `develop`. Los PR apuntan a `develop` (despliega QA en https://qa.futbolegas.app).
- `main` es la release: migra producción y demo, y despliega app y demo juntas.
- Commits: Conventional Commits (`feat(scope):`, `fix(scope):`, `docs:`, `test:`, `chore:`, `ci:`).
- En PR y commits: `Relacionado con #N`. Los issues se cierran cuando el cambio llega a producción.
- Merge con merge commit, nunca squash.
- El PR de release `develop` → `main` lo mergea Fernando. Ver [docs/environments.md](docs/environments.md).
- Stage explícito (`git add` de rutas concretas). `yarn install` solo si cambia `package.json`.

### Prohibido salvo petición explícita

- Tocar `.github/workflows/*`, `.github/scripts/*` u otros scripts de CI.
- Editar migraciones ya aplicadas.
- Resetear la base local (`yarn supabase:reset`, `supabase db reset`).
- `git add -A`.
- Meter en el repo secretos, tokens, dumps o datos personales. El repositorio es público.

### Migraciones nuevas

1. Crea el fichero en `supabase/migrations/` con timestamp **estrictamente posterior** al último (`20261230214614` en `develop` al escribir esto; comprueba `ls supabase/migrations`).
2. Añade esa versión a `repair-set:all` y `repair-set:without-objeciones` en [docs/prod-migrations.md](docs/prod-migrations.md). `.github/scripts/prod-migration-lib.test.sh` comprueba que las listas coinciden con los ficheros.
3. Aplica en local con `./scripts/supabase-local.sh migration up`.
4. No uses `--include-all`. Una fecha anterior a la última aplicada hace fallar el dry-run de producción.

## Despliegue

Mapa completo: [docs/environments.md](docs/environments.md) y [docs/prod-migrations.md](docs/prod-migrations.md).

| Entorno | Origen | Dónde |
| --- | --- | --- |
| Local | checkout | App `:6300`, web `:6301`, Supabase Docker |
| QA | `develop` | https://qa.futbolegas.app — contenedor en el VPS, Caddy → `127.0.0.1:3210`. Workflow `.github/workflows/qa-migrations.yml` |
| Demo | `main` | https://demo.futbolegas.app — Vercel `futbolegas-demo` |
| Producción | `main` | https://inicio.futbolegas.app — Vercel `futbolegas-app`, Supabase Cloud |
| Web comercial | `main` (auto-deploy de Git) | https://www.futbolegas.app — Vercel `futbolegas-web`. Fuera del workflow de release |

- Push a `develop`: migra QA, construye `ghcr.io/fertavora/futbolegas-qa-web` y la arranca en el VPS. Vercel no construye `develop` (`vercel.json` y `web/vercel.json`).
- Push a `main`: `.github/workflows/release.yml` migra producción (backup previo), migra y resetea el seed de demo, y despliega `futbolegas-app` y `futbolegas-demo` con la CLI de Vercel. Esos dos proyectos tienen el auto-deploy de `main` apagado.
- `futbolegas-web` conserva su auto-deploy de Git, salvo `develop`.
- Registro cerrado: `NEXT_PUBLIC_REGISTRO_CERRADO=true` en QA (imagen) y, según `.env.example`, en Vercel `futbolegas-app` Production y `futbolegas-web` Production y Preview. La demo usa `NEXT_PUBLIC_REGISTRO_CERRADO_EN_INICIO`. Local deja el flag vacío.
- Desde un checkout de desarrollo no despliegues, no migres remoto y no lances `supabase db push`.
