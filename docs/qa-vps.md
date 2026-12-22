# QA permanente en el VPS

Entorno de QA de Litoral Beach en el VPS de QA (<vps-provider>, alias SSH `<vps-host>`). No es producción. El QA ya está en marcha y responde en https://qa.example.com. Un push a `develop` monta la base desde `qa-seed.dump` (el pipeline solo la lee), aplica las migraciones del repo que esa semilla aún no tiene y los fixups, escribe `qa-run.dump` para limpiar, despliega ese commit, corre Playwright y al final restaura ese backup o, si no sirve, repite el setup (`.github/workflows/playwright-qa.yml`). El PR de `develop` a `main` no despliega: vuelve a correr la suite contra el QA que ya está en marcha, después de comprobar que la imagen es el SHA del head. Un push a `main` no corre este pipeline. Ese push solo dispara Vercel si no hay migraciones pendientes; si las hay, el job falla y hay que lanzar el workflow a mano ([prod-migrations.md](prod-migrations.md)). Este archivo no cambia ese camino. El informe HTML de Playwright se publica en https://qa-tests.example.com.

| Qué | URL | En el VPS |
| --- | --- | --- |
| App | https://qa.example.com | Caddy → 127.0.0.1:6300 |
| API Supabase | https://supabase-qa.example.com | Caddy → 127.0.0.1:54321 |
| Informe Playwright | https://qa-tests.example.com | Caddy sirve `/var/www/litoral-qa-report/current` |

Supabase se arranca con `~/apps/litoral-qa/start-supabase.sh` (Postgres 15 en `127.0.0.1:54322`), aislado del Postgres 17 compartido de <vps-host> (`5432`). No usar `supabase start` a secas: los puertos tienen que quedar en `127.0.0.1`. Caddy pone basic auth en los tres hostnames. La app exige basic auth. La API deja pasar peticiones que ya traen `Authorization: Bearer` o cabecera `apikey`. Un `OPTIONS` de preflight sin esas cabeceras puede recibir 401; el efecto en Playwright está en la sección de abajo. Este repo no cambia el Caddyfile. Studio no se publica: solo por túnel SSH al `127.0.0.1:54323` del VPS.

## Quién prueba qué

| Cambio | Qué corre | Dónde |
| --- | --- | --- |
| Push a `develop` (merge de un feature) | Setup desde `qa-seed.dump`, migraciones pendientes respecto de esa semilla, fixups, `qa-run.dump`, desplegar, esperar HTTP 200, Playwright, siempre restaurar `qa-run.dump` (o repetir el setup) y publicar el informe. Si el deploy arrancó la imagen, borrar las versiones viejas de GHCR | `playwright-qa.yml`, jobs `deploy` y `prune-ghcr` |
| PR de `develop` a `main` (`opened`, `synchronize`, `reopened`, mismo repositorio) | No despliega. Comprueba que la imagen en marcha es el SHA del head. Si no coincide, el job falla y no corre los tests. Si coincide, Playwright, siempre restaurar y publicar el informe HTML | `playwright-qa.yml`, job `promotion-test` |
| Push a `main` | Este pipeline no corre | `playwright-qa.yml` no escucha `push` a `main` |
| Push a `main` (producción) | Dry-run. Sin pendientes, deploy hook. Con pendientes, el job falla y no migra ni despliega; hay que lanzar el workflow a mano | `prod-migrations.yml`. Ver [prod-migrations.md](prod-migrations.md) |
| PR de feature a `develop` | Supabase local (sin Studio, analytics, realtime ni mailpit) y `next start` en el puerto 6310. `yarn test:smoke` con un worker. `suite=full` solo con `workflow_dispatch` | `playwright-pr.yml`. No despliega al VPS |
| Smokes programados | Playwright contra el QA (`https://qa.example.com`), solo `@smoke`. Grupo propio `qa-vps-qa-smoke`, para no echar de la cola un deploy | `playwright.yml`. No apunta a producción |
| Backup de producción | `pg_dump` programado | `supabase-backup.yml`. No se toca. El artefacto `supabase-backup` sigue alimentando `refresh_db` |
| Backup antes de migrar producción | `pg_dump` en el disco del runner, `~/backups/litoral-prod/`, 10 ficheros, modos `700`/`600` | `prod-migrations.yml`. No es un artefacto. Ver [prod-migrations.md](prod-migrations.md) |

`playwright-pr.yml` escucha los PR cuya base es `develop`, y un `workflow_dispatch` con `suite` `smoke` o `full` (los PR fuerzan smoke). El job corre en el runner self-hosted del VPS (`runs-on: [self-hosted, vps]`). Supabase local arranca con `scripts/start-local-supabase.sh`. La CLI publica con `docker create -p puerto:puerto`, y en Docker 29 eso abre `0.0.0.0` y `[::]` (le pasó al contenedor `supabase_db_*` aunque Kong ya quedara en `127.0.0.1`). En Postgres 15, `supabase db reset` borra ese contenedor y lo vuelve a crear con el mismo `-p`. La CLI 3.1.0 no tiene un flag para saltarse ese recreate. El job pone el `docker` que reescribe esos `-p` a `127.0.0.1` en `GITHUB_PATH` antes de cualquier comando `supabase` (`stop`, `start`, `db reset`, `status`; un `migration up` en el mismo job heredaría el mismo PATH). `scripts/setup-test-env.sh` vuelve a dejarlo en el PATH de ese paso. Antes de arrancar se prueba el rewrite con un contenedor creado y no arrancado. Durante el setup, un vigilante mira los puertos y, si alguno de `544xx`, analytics (`54327`) o el pooler (`54329`) aparece en `0.0.0.0` o `[::]`, para el stack y falla el paso. El mismo chequeo estricto corre justo después de `start`, de `db reset` y de `status`, antes de usar la API. El paso final lleva `if: always()` y, después de `supabase stop`, vuelve a fallar si queda un publish en wildcard. El job arranca `next start -H 127.0.0.1 -p 6310` (no `next dev`) para no ocupar el `6300` de la app de QA. Next escribe `localhost` en `request.url` aunque el socket sea `127.0.0.1`, así que `SUPABASE_AUTH_SITE_URL`, `APP_PUBLIC_URL` y `BASE_URL` son los tres `http://localhost:6310` (`config.toml` lee el site url con `env()`; en un portátil el default sigue siendo el `6300` de `yarn dev`). El proceso no escucha en `0.0.0.0`. `-H localhost` no acepta conexiones a `127.0.0.1`. `supabase start` excluye Studio, logflare, vector, imgproxy, edge runtime, realtime, postgres-meta y mailpit. El build lleva `NODE_OPTIONS=--max-old-space-size=1536` y el proceso de `next start`, `512`. Playwright corre con `--workers=1` en el host del runner, no en un contenedor. `yarn test:smoke` (o `yarn test` si el dispatch pide `full`) usa solo el proyecto `chromium` y llega a `127.0.0.1:6310` y a Supabase en `localhost:54421` porque corre en el mismo host. Node lo pone `actions/setup-node` (versión 20) y Chromium se instala con `yarn playwright install chromium`, sin `--with-deps`, en `PLAYWRIGHT_BROWSERS_PATH=$HOME/.cache/ms-playwright`. Las librerías del sistema no las instala el job. El detalle está en «Chromium en el runner». El workflow no exporta `PR_TEST`: el servidor ya está arrancado, y `PR_TEST` lanzaría otro `yarn dev` en el 6300 de QA. No despliega al VPS. Playwright rechaza cualquier `BASE_URL` que no sea ese dev server o `https://qa.example.com`.

Un solo QA. El job de push a `develop`, el job del PR `develop` → `main`, el dispatch de `playwright-qa.yml`, el smoke programado y `qa-deploy.yml` comparten el grupo `litoral-qa-deploy` (`cancel-in-progress: false`): no corren en paralelo y un smoke no aborta un deploy a medias. El run en curso termina, restore incluido. Si ese run arrancó una imagen nueva, el job `prune-ghcr` sigue en el mismo grupo y no lo suelta hasta borrar las versiones viejas de GHCR: un deploy nuevo no sube otra imagen mientras tanto. GitHub solo guarda un pendiente por grupo: un push nuevo a `develop` y un `workflow_dispatch` se sustituyen entre sí mientras esperan; se queda el último. El job del PR a `main` no cambia la imagen. Un PR a `main` que no sale de `develop` no entra en ese grupo. El PR a `develop` usa otro grupo (`qa-vps-pr-<rama>`, `cancel-in-progress: true`) para cancelar el commit anterior sin tocar un deploy. El runner tiene que seguir con un solo job a la vez: si acepta varios, ese PR puede coincidir con el deploy.

## URL interna y cookie

`NEXT_PUBLIC_SUPABASE_URL` es la URL del navegador (`https://supabase-qa.example.com` en QA). El servidor no puede usarla: chocaría con el basic auth de Caddy o con el NAT.

`SUPABASE_INTERNAL_URL` la leen solo el middleware, `supabaseAuthServer` y `supabaseDBClient`. Si no está definida, usan `NEXT_PUBLIC_SUPABASE_URL`. Dev local y el CI de PR a `develop` no tienen que definirla. No va en el `env` de `next.config.ts`. En el VPS la pone el compose de `deploy.sh` al arrancar el contenedor.

Kong está ligado a `127.0.0.1` en el host (Caddy entra por ahí, y los scripts que corren en el host también). Desde el contenedor de la app esa dirección es el loopback del contenedor, no el host, y `host.docker.internal` tampoco sirve. El contenedor está en la red Docker `litoral-qa` y llama a Kong por `http://supabase_kong_litoral-beach-web-qa:8000`. Ese valor ya está aplicado en el VPS. No usar `http://127.0.0.1:54321` ni `http://host.docker.internal:54321` como `SUPABASE_INTERNAL_URL`.

El cliente de navegador (`supabaseAuthClient`) sigue con `NEXT_PUBLIC_SUPABASE_URL`.

La cookie de sesión no depende del host interno. Navegador, `supabaseAuthServer` y middleware usan el nombre calculado solo con `NEXT_PUBLIC_SUPABASE_URL` (`sb-<primer segmento del host>-auth-token`). En dev, CI y producción ese nombre es el que `@supabase/ssr` ya usaba. En QA el servidor llama a Kong por la red `litoral-qa` (`supabase_kong_litoral-beach-web-qa`) y sigue leyendo `sb-supabase-litoral-qa-auth-token`.

## Imagen

`Dockerfile` multi-stage (Node 20.19.6, `yarn install --frozen-lockfile`, `output: 'standalone'`, usuario no root, `EXPOSE 6300`, escucha en `0.0.0.0:6300`). `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_ANON_KEY` son `ARG`/`ENV` de build, vacíos por defecto. La imagen oficial de Node no trae el binario de yarn; el Dockerfile instala yarn 1.22.22.

Tags que publican el deploy manual y el job de push a `develop` de `playwright-qa.yml` (el job del PR `develop` → `main` no construye ni sube imagen):

- `ghcr.io/fertavora/litoral-beach-web:qa`
- `ghcr.io/fertavora/litoral-beach-web:sha-<sha>`

Actions sube la imagen con `GITHUB_TOKEN` (`packages: write`). El paquete de GHCR sale privado porque el repo lo es; hay que dejarlo así. La anon key queda dentro del bundle (`NEXT_PUBLIC_*`) y no es un secreto. El VPS hace pull con `HOBBY_GHCR_TOKEN`; ese token no entra en el workflow ni se imprime. `output: 'standalone'` no afecta al `next start` del job de PR ni al Supabase local de los PR a `develop`. El preview de Vercel de este cambio desplegó en Ready.

El paquete es `litoral-beach-web` del usuario `fertavora` (el nombre de `ghcr.io/fertavora/litoral-beach-web`). Estos workflows no publican otra imagen: `postgres:15` solo se descarga para `pg_dump`, y Playwright no usa imagen. Cuando `deploy.sh` termina bien, el job `prune-ghcr` (`.github/workflows/prune-ghcr.yml`, llamado desde `playwright-qa.yml` y desde `qa-deploy.yml`) borra el resto de versiones de ese paquete, también las que se quedaron sin tag o solo con un `:sha-<sha>` viejo. Se conserva la versión que ese deploy acaba de publicar y que el VPS acaba de arrancar: la etiquetada `:qa` y `:sha-<sha>` de ese commit, más los manifiestos que esa imagen referencia. Si se borraran esos hijos, un `docker pull` posterior puede fallar con `manifest unknown`. Si el push a GHCR fue bien pero `deploy.sh` no terminó bien, no se borra nada: la imagen que el contenedor sigue usando permanece en el registro. No queda copia en GHCR para volver a una imagen de QA anterior; hay que construir y desplegar otro commit. El job del PR `develop` → `main` no construye ni borra.

## Workflow manual

`.github/workflows/qa-deploy.yml` solo tiene `workflow_dispatch`. No escucha `pull_request` ni `push`. El despliegue automático es el push a `develop` en `playwright-qa.yml`. Si un dispatch manual deja otro SHA en el contenedor, el PR `develop` → `main` falla la comprobación de imagen y no corre los tests hasta que el QA vuelva a estar en el SHA del head.

Inputs:

- `ref` (string, opcional): rama, tag o SHA. Vacío usa el ref elegido en la UI de Actions.
- `refresh_db` (boolean, default `false`).

Pasos: checkout; build y push de los dos tags con build-arg `NEXT_PUBLIC_SUPABASE_URL=https://supabase-qa.example.com` y `NEXT_PUBLIC_SUPABASE_ANON_KEY` desde el secret `QA_SUPABASE_ANON_KEY`; SSH al VPS; aplicar migraciones pendientes (`.github/scripts/ship-qa-migrations.sh`); `~/apps/litoral-qa/deploy.sh` con `LITORAL_QA_IMAGE` apuntando al tag `sha-<sha>`. Si `deploy.sh` termina bien, al final del workflow `prune-ghcr` borra las demás versiones de ese paquete en GHCR (véase «Imagen»), también si la migración de después de `refresh_db` falla: el contenedor ya cambió de imagen. Este dispatch no restaura, no aplica `supabase/qa-fixups/` y no reescribe `qa-baseline.dump`. Una migración con `UPDATE` que entre por aquí no se vuelve a ejecutar en el siguiente push a `develop`: ese push restaura el dump que haya (sin esos `UPDATE`) y la versión ya está en `schema_migrations`. El camino para una migración que cambia datos es el push a `develop`.

Con `refresh_db` el orden cambia: primero `deploy.sh` (restaura el dump de producción y reescribe la instantánea) y después las migraciones. El detalle está en «Migraciones en el deploy de QA».

`deploy.sh` solo recrea el contenedor de la app (`127.0.0.1:6300`). No reinicia Supabase y no toca la base si `REFRESH_DB` no es `1`.

### `refresh_db`

No es el reset de cada suite. Si el input es true, el workflow descarga el último run exitoso de `supabase-backup.yml` (artefacto `supabase-backup`; retención 30 días) y lo copia a `~/apps/litoral-qa/backups/supabase-backup.dump` antes de llamar a `deploy.sh` con `REFRESH_DB=1`. Hace falta `actions: read`. Si el artefacto caducó, el job falla y lo dice, sin imprimir secretos.

En el VPS, `REFRESH_DB=1` hace tres cosas, en este orden:

1. `restore-backup.sh` carga el dump de producción (datos reales de jugadores). El QA no es público.
2. `create-test-users.sh` crea los usuarios de Playwright por la Admin API de GoTrue en `127.0.0.1:54321` (sin basic auth). Esos usuarios no vienen en el dump. El workflow pasa `TEST_USER_EMAIL` / `TEST_USER_PASSWORD` (var y secret que ya usa el CI local) y, si existen, `TEST_USER2_*`. No imprime las contraseñas. Sin el usuario principal, `deploy.sh` sale con error y no deja una instantánea a medias.
3. `snapshot-qa-seed.sh` reescribe `~/apps/litoral-qa/backups/qa-seed.dump`. El pipeline no lo hace: solo lee ese fichero.

El primer arranque del VPS hace lo mismo a mano: restore del artefacto de producción, `create-test-users.sh`, y solo entonces `snapshot-baseline.sh`. Sin esa instantánea, el restore de después de la suite no puede correr.

No se anonimiza el dump: eso exigiría tocar `supabase-backup.yml`.

### Secrets del deploy

Crear en el repo (Actions → Secrets, no Variables), salvo las que ya son variables. No van en git. No se documentan aquí los valores. Los workflows ya no leen `HOBBY_SSH_*`: el runner es el VPS y ejecuta `deploy.sh` y los scripts de la base en local. Esas cuatro filas quedan para un SSH manual.

| Nombre | Uso |
| --- | --- |
| `HOBBY_SSH_HOST` | Host SSH del VPS |
| `HOBBY_SSH_USER` | Usuario SSH |
| `HOBBY_SSH_KEY` | Clave privada |
| `HOBBY_SSH_KNOWN_HOSTS` | Línea de `known_hosts` |
| `HOBBY_GHCR_TOKEN` | Pull de GHCR en el VPS (`read:packages`). No lo usa el push de Actions |
| `QA_SUPABASE_ANON_KEY` | Anon key de QA, build-arg de la imagen y cleanup REST de Playwright |
| `QA_BASIC_AUTH_USER` / `QA_BASIC_AUTH_PASSWORD` | Basic auth de Caddy. Los usa `playwright-qa.yml` (el `curl` que espera el 200 y `httpCredentials`). Nunca en el repo |
| `TEST_USER_EMAIL` (variable) / `TEST_USER_PASSWORD` (secret) | Usuario de los specs. También los usa `REFRESH_DB=1` |
| `TEST_USER2_EMAIL` / `TEST_USER2_PASSWORD` | Segundo usuario, opcional. Los specs actuales no inician sesión con él |

## Acceso de jugadores (Google e invitaciones)

El login de administración sigue siendo email y contraseña. Los jugadores entran en «Acceso jugadores» con Google. El alta es solo por invitación de un solo uso. No hay teléfono, SMS ni OTP: hay que quitar `[auth.sms]`, `[auth.sms.test_otp]`, `[auth.sms.twilio]` y el hook `before_user_created` del `config.toml` de QA y de producción, y reiniciar GoTrue.

Google no va en el repo. En el GoTrue de QA (y en el de producción, con otro client id) hacen falta:

| Variable | Uso |
| --- | --- |
| `GOTRUE_EXTERNAL_GOOGLE_ENABLED` | `true` |
| `GOTRUE_EXTERNAL_GOOGLE_CLIENT_ID` | Client ID de la credencial Web de Google |
| `GOTRUE_EXTERNAL_GOOGLE_SECRET` | Client secret. Solo en el entorno de GoTrue |
| `GOTRUE_EXTERNAL_GOOGLE_REDIRECT_URI` | Opcional. Si se fija, es la callback de GoTrue (`https://supabase-qa.example.com/auth/v1/callback` en QA) |

En la consola de Google, la URI de redirección autorizada es esa callback de Supabase, no la de la app. En GoTrue, el Site URL y las Redirect URLs tienen que incluir `https://qa.example.com/auth/callback`. En local, `config.toml` lee `env(SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID)` y `env(SUPABASE_AUTH_EXTERNAL_GOOGLE_SECRET)`. `scripts/supabase-local.sh` pone placeholders si no hay credenciales, solo para que el stack arranque.

Playwright no abre la pantalla de Google. En local y en QA los jugadores de prueba entran con email y contraseña por `POST /api/auth/prueba`, que responde 404 si `PLAYER_TEST_AUTH` no es `1`. Esa variable se lee en caliente en el proceso de Next. No hay que ponerla en la imagen ni en producción. En Vercel con `VERCEL_ENV=production` el endpoint sigue apagado aunque alguien copie la variable.

| Variable | Uso |
| --- | --- |
| `PLAYER_TEST_AUTH` | `1` en el contenedor de Next de QA. Nunca en producción |
| `TEST_PLAYER_EMAIL` / `TEST_PLAYER_PASSWORD` | Jugador vinculado al primero de la tabla |
| `TEST_PLAYER2_EMAIL` / `TEST_PLAYER2_PASSWORD` | Segundo jugador vinculado |
| `TEST_PLAYER_NUEVO_EMAIL` / `TEST_PLAYER_NUEVO_PASSWORD` / `TEST_PLAYER_NUEVO_NAME` | Cuenta sin ficha, para invitaciones y el rechazo |

Si esas variables no están definidas, el script y los specs usan `jugador1@litoralbeach.com`, `jugador2@litoralbeach.com` y `jugador-nuevo@litoralbeach.com` con la misma contraseña local que el admin de desarrollo. En QA conviene definirlas junto al resto de secretos de test.

Estas migraciones ya se aplicaron a mano en QA. El bootstrap de «Migraciones en el deploy de QA» tiene que marcarlas: no están en `schema_migrations` y, si no se marcan, el deploy se niega a correrlas otra vez. Producción no se migra desde este workflow. El camino está en [prod-migrations.md](prod-migrations.md).

`supabase/migrations/20261111140000_player_profile_and_admin_rls.sql` separa el perfil del jugador y la RLS de admin.

`supabase/migrations/20261124120000_push_subscriptions.sql` crea las suscripciones push. Caddy tiene que dejar pasar, sin basic auth, las rutas estáticas de la PWA (la app instalada en iOS puede no conservar esas credenciales, y Chrome pide el badge de la notificación sin esa cabecera): `/manifest.webmanifest`, `/sw.js`, `/apple-touch-icon.png`, `/icons/icon-192.png`, `/icons/icon-512.png`, `/icons/icon-maskable-512.png`, `/icons/badge-96.png` y `/icons/badge-72.png`. No llevan secretos. Las claves `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` y `VAPID_SUBJECT` se leen en el proceso del contenedor; la pública no va en `NEXT_PUBLIC_` porque la imagen se construye en GitHub Actions.

`supabase/migrations/20261201120000_google_invitaciones_sin_telefono.sql` quita `jugadores.telefono`, las funciones de OTP y crea `invitaciones`. Es idempotente (`DROP … IF EXISTS`).

`supabase/migrations/20261202130000_inscripcion_partido.sql` añade en `alineaciones` el estado (`titular`, `suplente`, `baja`), el orden de llegada de los suplentes y las RPC `registrar_inscripcion_partido` y `listar_push_suscripciones_baja`. No reabre la RLS de `alineaciones`. Es idempotente (`ADD COLUMN IF NOT EXISTS`, `CREATE OR REPLACE`).

`restore-baseline.sh` vuelve a cargar `qa-baseline.dump` (incluye `auth` y `public`). Las cuentas de prueba y su `user_id` tienen que estar ya en esa instantánea, o hay que recrearlas después del restore. `create-test-users.sh` marca `app_metadata.role = admin` en los usuarios de email de administración y vincula los dos primeros jugadores a las cuentas de prueba. Eso entra en la instantánea solo si se lanza antes de `snapshot-baseline.sh` (el camino de `REFRESH_DB=1`).

`PLAYER_TEST_AUTH` no se activa en producción. El rol de admin está en el JWT (`app_metadata.role`): quitarlo no afecta a una sesión ya abierta hasta que el token se refresque.

En QA la columna `telefono` ya no existe, anon no puede leer `user_id` y las invitaciones no tienen política para anon:

```sql
SELECT polname FROM pg_policies WHERE tablename = 'jugadores' ORDER BY polname;
SELECT has_column_privilege('anon', 'public.jugadores', 'user_id', 'SELECT');
SELECT count(*) FROM pg_policies WHERE tablename = 'invitaciones' AND roles::text LIKE '%anon%';
```

## Migraciones en el deploy de QA

Un push a `develop` restaura `qa-baseline.dump`, aplica `supabase/migrations/` y luego los fixups de `supabase/qa-fixups/`, y solo entonces llama a `deploy.sh`. Si un archivo de migración falla, esa transacción se deshace, el job sale con error y no arranca la imagen nueva ni corre Playwright. Las versiones anteriores de esa misma corrida, si llegaron a confirmarse, se quedan aplicadas. El restore del final (`if: always()`) no carga el dump si quedó un prepare a medias: recargar datos pisaría los `UPDATE` ya registrados y el siguiente push no podría recuperarlos. El DDL confirmado no se deshace en ningún caso.

Producción no entra aquí. Este apartado no usa `supabase db push`, ni `supabase link`, ni `supabase-backup.yml`. El push a `main` sí usa `db push`, en [prod-migrations.md](prod-migrations.md).

En el push a `develop` el script que orquesta es `.github/scripts/qa-baseline.sh`, copiado en cada corrida por `.github/scripts/ship-qa-baseline.sh` junto con `apply-qa-migrations.sh`, `supabase/migrations/` y `supabase/qa-fixups/`. No hace falta dejarlos instalados en `~/apps/litoral-qa/`. El dispatch manual sigue usando `.github/scripts/ship-qa-migrations.sh`, que solo aplica migraciones. `apply-qa-migrations.sh` es el que ejecuta cada archivo. En el servidor usa `psql`. Si existe `~/apps/litoral-qa/qa-pg.sh`, lo carga igual que el `psql` a mano; ese archivo solo tiene que exportar variables y no imprimirlas. Si no existe, usa `127.0.0.1:54322`, usuario `postgres` y la contraseña por defecto de `supabase start`, la misma de `scripts/vps-reference/`. No llama a `supabase start` ni a `supabase migration up`. Supabase tiene que estar ya en marcha con `~/apps/litoral-qa/start-supabase.sh`. Hace falta `psql` en el VPS, el mismo que ya usan `restore-baseline.sh` y `snapshot-baseline.sh`.

Cada archivo va en una sola transacción, con `lock_timeout` de 30s y `statement_timeout` de 10 minutos. En la misma transacción se inserta la versión en `supabase_migrations.schema_migrations` (`version`, `name`, `created_by`). Si el SQL falla, no queda a medias y la versión no se registra. El archivo siguiente no se ejecuta. Un `COMMIT`, un `ROLLBACK` o un `CREATE INDEX CONCURRENTLY` en el archivo se rechaza antes de tocarlo: no puede ir dentro de esa transacción.

Los archivos que ya se aplicaron a mano casi seguro no están en esa tabla. Un `supabase migration up` o un `db push` los volvería a correr (el esquema inicial no es idempotente). Si la tabla no existe o no tiene filas, el script no ejecuta ningún SQL y el deploy falla.

### Una vez, en el VPS, antes de mergear

En un checkout de este cambio. El directorio `supabase/migrations/` tiene que ser el que QA ya tiene aplicado. Este cambio no añade SQL.

```bash
ssh <vps-host> 'rm -rf ~/apps/litoral-qa/migrations-bootstrap && mkdir -p ~/apps/litoral-qa/migrations-bootstrap'
scp supabase/migrations/*.sql <vps-host>:apps/litoral-qa/migrations-bootstrap/
scp .github/scripts/apply-qa-migrations.sh <vps-host>:apps/litoral-qa/apply-qa-migrations.sh
ssh <vps-host> 'bash ~/apps/litoral-qa/apply-qa-migrations.sh --bootstrap --confirm-already-applied ~/apps/litoral-qa/migrations-bootstrap'
ssh <vps-host> 'bash ~/apps/litoral-qa/apply-qa-migrations.sh --check ~/apps/litoral-qa/migrations-bootstrap'
```

`--bootstrap --confirm-already-applied` solo inserta filas. No ejecuta los archivos. Si la tabla ya tiene historial y en el directorio falta alguna versión, se niega: así no se marca como hecha una migración nueva. `--check` tiene que terminar en 0. El número de filas tiene que coincidir con `ls supabase/migrations/*.sql | wc -l`.

```bash
ssh <vps-host> 'cd ~/apps/litoral-qa && source ./qa-pg.sh && psql -c "SELECT version, name, created_by FROM supabase_migrations.schema_migrations ORDER BY version;"'
```

`created_by` queda en `qa-bootstrap`. Las copias bajo `migrations-bootstrap/` no las usa el deploy; se pueden borrar. Cada corrida manda la suya.

El workflow no hace este marcado. Hace falta SSH al VPS y hay que lanzarlo a mano antes del primer deploy que use el script.

Si el bootstrap se niega porque ya hay filas y lista versiones pendientes, no lo fuerces. Esas pendientes las aplicaría el deploy. Si también se ejecutaron a mano y no están registradas, inserta solo esas versiones con el `INSERT` de más abajo, sin volver a correr el SQL.

Si el cambio ya está en `develop` y el bootstrap no se hizo, el job falla antes de `deploy.sh`. No toca el esquema `public` y no corre los tests. Se puede lanzar el bootstrap entonces y volver a correr el workflow.

### Después del bootstrap

La próxima migración que entre en `develop` se aplica sola, en orden de versión, dentro del prepare. El log imprime `Applied <version> <name>` y `QA_MIGRATIONS_APPLIED=<n>`. El job de PR `develop` → `main` no migra: el esquema ya quedó al desplegar ese SHA.

### Semilla, fixups y backup de la corrida

`~/apps/litoral-qa/backups/qa-seed.dump` es fijo. El pipeline solo lo lee. Lo crea o refresca un paso manual: `scripts/vps-reference/snapshot-qa-seed.sh`, también al final de `REFRESH_DB=1` en la copia de referencia de `deploy.sh`. Si el fichero no está, el job falla y dice cómo crearlo. No hay rotación, ni sello, ni `qa-baseline.dump` que el job reescriba.

La semilla tiene que traer el esquema y los datos de `public`, el historial `supabase_migrations.schema_migrations`, y los datos de `auth` y `storage` (incluidas las cuentas de test). El setup, en una sola transacción:

1. `DROP SCHEMA public CASCADE` y lo vuelve a crear desde la semilla (esquema y datos).
2. Vacía `auth` y `storage` y carga sus datos. `session_replication_role=replica` evita el orden de las claves. No se usa `--disable-triggers`: en Supabase las tablas `auth.*` son de `supabase_auth_admin`.
3. Repone los `GRANT` de `anon`, `authenticated` y `service_role` sobre `public` si esos roles existen. Las políticas RLS viajan en el esquema de la semilla.
4. Sustituye `supabase_migrations.schema_migrations` por el de la semilla.

Después, ya fuera de esa transacción, aplica las migraciones del repo que ese historial no tiene (un `UPDATE` como el color de los equipos corre en cada push, porque el historial vuelve a la semilla) y `supabase/qa-fixups/`. Si están `TEST_USER_EMAIL` y `TEST_USER_PASSWORD`, llama a `create-test-users.sh` en el VPS. Es idempotente y pasa por GoTrue: no inserta en `auth.users` a mano.

Luego cuenta `public.jugadores`, `public.equipos`, `public.partidos` y `auth.users`. Cada una tiene que ser mayor que 0 y no menor que la semilla. El recuento de la semilla sale del `COPY` del fichero. Para permitir un borrado a propósito, `supabase/qa-allow-shrink` (una tabla por línea, por ejemplo `public.jugadores`) o la variable `QA_ALLOW_SHRINK` relajan solo el «no menor». Cero filas sigue siendo un fallo. El fichero no está en el repo: se añade en el push que borra y se quita en el siguiente.

Si eso cuadra, escribe `qa-run.dump` (solo datos de `public`, `auth` y `storage`) y lo valida igual. La semilla no se abre en escritura.

Cualquier error de `psql`, `COPY` o clave ajena aborta. El `TRUNCATE` y el `DROP SCHEMA` van en la misma transacción que la carga: si falla, la base queda como estaba. `SET transaction_timeout` se quita del volcado porque un `pg_dump` reciente lo escribe y el Postgres de QA no lo tiene.

Al final del job, y también en el PR `develop` → `main`, `cleanup` restaura `qa-run.dump` (solo datos, misma transacción). Si no existe o no entra, repite el setup desde la semilla. El PR no despliega. Ese fallback sí aplica migraciones: solo cuando no hay backup de la corrida.

Los fixups viven en `supabase/qa-fixups/`. No los lee `supabase db reset`, ni `seed.sql`, ni producción. El primero reparte `posicion_principal` y `nivel` (defensa, mediocampista, delantero; paquete, federado, leyenda; sin portero) y no toca `posicion_alternativa`. El segundo, si la temporada 23/24 no tiene campeón, marca al jugador de menor id. Si ya hay uno, no lo cambia.

`qa-deploy.yml` aplica las mismas migraciones antes de `deploy.sh` y no hace este prepare. Con `refresh_db` las aplica después, porque `deploy.sh` restaura el dump de producción dentro de ese script y la imagen ya está en marcha. Este repo no contiene `restore-backup.sh`. Si ese restore pisa `supabase_migrations` o deja el esquema de producción por detrás de versiones ya registradas, el paso de migraciones falla a propósito: no reejecuta el historial. Hay que mirar la tabla y el log. El siguiente push a `develop` reescribe la instantánea si el sello o los fixups no cuadran; no rehace un `UPDATE` cuya versión ya esté registrada.

Un `psql` a mano sigue sirviendo para un arreglo urgente. Si el archivo ya está en `supabase/migrations/` y no insertas su versión, el siguiente deploy lo vuelve a correr. Cambia la versión y el nombre del ejemplo por los del archivo:

```bash
ssh <vps-host> "cd ~/apps/litoral-qa && source ./qa-pg.sh && psql -v ON_ERROR_STOP=1 -c \"INSERT INTO supabase_migrations.schema_migrations (version, name, created_by) VALUES ('20260101000000', 'nombre', 'manual');\""
```

### Cómo comprobar un deploy con migración nueva

En el log del job `Deploy QA and run Playwright smoke`, el paso «Setup QA from seed» tiene que imprimir `Applied <version> <name>` de las migraciones que la semilla aún no tiene, `QA_FIXUPS_CHANGED=` y `QA_SETUP_OK=1`. El paso de deploy va después. Si falla, no hay `yarn test:smoke` y `qa-seed.dump` sigue byte a byte igual. Un segundo push vuelve a aplicar esas migraciones, porque el historial se repone desde la semilla: el resultado es el mismo.

```bash
ssh <vps-host> 'cd ~/apps/litoral-qa && source ./qa-pg.sh && psql -c "SELECT version, name, created_by FROM supabase_migrations.schema_migrations ORDER BY version;"'
```

`created_by` de lo que aplicó el deploy es `qa-auto`.

## Scripts del VPS

`deploy.sh`, `restore-baseline.sh`, `snapshot-baseline.sh` y `create-test-users.sh` siguen siendo los de `~/apps/litoral-qa/` en el servidor. `scripts/vps-reference/` es una copia de ese paquete. Actions no los ejecuta y este cambio no los pisa: el push a `develop` manda `qa-baseline.sh` en cada corrida, igual que las migraciones. `REFRESH_DB=1` sí llama a `snapshot-baseline.sh` y `create-test-users.sh`, los que ya están en el VPS.

`deploy.sh` usa el `docker compose` y el `.env` del servidor (la anon key vive ahí, no en git). La contraseña del Postgres local que aparece en los scripts de instantánea es la de `supabase start` en `127.0.0.1`. No es la de basic auth ni la de producción. `create-test-users.sh` llama a Kong en `127.0.0.1:54321` porque corre en el host, sin basic auth. Esa URL no es `SUPABASE_INTERNAL_URL`.

## Chromium en el runner

`playwright-pr.yml`, `playwright-qa.yml` y el smoke programado (`playwright.yml`) corren Playwright en el host del runner (`runs-on: [self-hosted, vps]`, usuario sin sudo). No usan la imagen `mcr.microsoft.com/playwright`. `qa-deploy.yml` no corre Playwright y tampoco usa esa imagen.

Node lo instala `actions/setup-node` con la versión 20 del repo. Si Yarn no está, Corepack activa 1.22.22. La caché de Yarn es `~/.cache/litoral-yarn`. `yarn install --frozen-lockfile` lleva `PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1` para no bajar Firefox ni WebKit.

Después, `.github/scripts/install-playwright-chromium.sh` ejecuta `yarn playwright install chromium`, sin `--with-deps`. Instala el Chromium de la versión de Playwright del lockfile (1.54.2) y exporta `PLAYWRIGHT_BROWSERS_PATH=$HOME/.cache/ms-playwright`. Ese directorio es del usuario del runner y se reutiliza: a partir de la segunda corrida el paso casi no descarga. Los workflows no dependen de que esa variable ya estuviera en el entorno.

El VPS es Ubuntu 26.04. Playwright 1.54.2 no tiene fila `ubuntu26.04-x64`: sin más, el install sale con `does not support chromium`. En Ubuntu 26 o posterior el script exporta `PLAYWRIGHT_HOST_PLATFORM_OVERRIDE=ubuntu24.04-x64` (o `arm64`) antes de bajar el binario y también al correr los tests. El zip de Chromium es el mismo para Ubuntu 20.04, 22.04 y 24.04. No cambia la versión de Playwright del lockfile.

El job no entra como root y no monta el workspace en `/__w`. Playwright habla con `127.0.0.1:6310` (el `next start` del PR) y con el Supabase local en loopback porque corre en el mismo host. Contra el QA usa las URLs públicas. El informe de los jobs de QA se publica igual, con `QA_LOCAL=1`, en https://qa-tests.example.com. Los guards no cambian: solo el QA o `http://127.0.0.1:6310` / `http://localhost:6310`, nunca producción; el Supabase local solo en loopback, con el shim de Docker y el vigilante de puertos. No se define `PR_TEST` ni el bypass de Vercel. En CI el único proyecto es `chromium` (viewport y user agent de iPhone 14). `.github/scripts/run-playwright.sh` pasa `--project=chromium --workers=1`. El proyecto local `iPhone 14` es WebKit y no corre cuando `CI` está definido.

### Librerías del sistema

Ese `yarn playwright install` baja el binario. No instala librerías del sistema: el usuario del runner no tiene sudo, y el workflow no llama a `install-deps` ni pasa `--with-deps`. Hay que instalarlas una vez en el VPS, con sudo. Sin ellas Chromium no arranca (`error while loading shared libraries`, por ejemplo `libnss3.so` o `libatk-1.0.so`). Los workflows no rodean ese fallo.

El binario que bajamos es el de Ubuntu 24.04. Playwright 1.54.2 pide para ese Chromium: `libasound2t64`, `libatk-bridge2.0-0t64`, `libatk1.0-0t64`, `libatspi2.0-0t64`, `libcairo2`, `libcups2t64`, `libdbus-1-3`, `libdrm2`, `libgbm1`, `libglib2.0-0t64`, `libnspr4`, `libnss3`, `libpango-1.0-0`, `libx11-6`, `libxcb1`, `libxcomposite1`, `libxdamage1`, `libxext6`, `libxfixes3`, `libxkbcommon0` y `libxrandr2`. En Ubuntu 22.04 los nombres no llevan el sufijo `t64` (`libasound2`, `libatk-bridge2.0-0`, `libatk1.0-0`, `libatspi2.0-0`, `libcups2`, `libglib2.0-0`) y además entra `libwayland-client0`.

Con el checkout y `node_modules` ya instalados, quien tenga sudo puede instalar ese conjunto. En el VPS (Ubuntu 26.04) hace falta el mismo override que usa el job; si no, `install-deps` no encuentra la tabla y no instala nada:

```bash
sudo PLAYWRIGHT_HOST_PLATFORM_OVERRIDE=ubuntu24.04-x64 yarn playwright install-deps chromium
```

Ese comando no forma parte de los workflows. Playwright también lista fuentes (`fonts-liberation`, `fonts-noto-color-emoji`, `fonts-unifont`, `fonts-freefont-ttf`) para que el texto se dibuje; no hacen falta para que el proceso arranque. Borrar la imagen vieja de Playwright del disco del VPS tampoco es un paso de estos workflows: de la poda se encarga el cron del VPS.

## Playwright contra el QA

`.github/workflows/playwright-qa.yml`. El QA ya responde en https://qa.example.com. Hay dos jobs y ninguno escucha `push` a `main`. Los PR a `develop` siguen en `playwright-pr.yml`.

Esos jobs y el deploy manual comparten `litoral-qa-deploy` con `cancel-in-progress: false` (detalle en «Quién prueba qué»). Corren en el runner self-hosted del VPS, sin contenedor de job: el build usa el daemon del host, y la base y el informe se tocan en local (`QA_LOCAL=1`), no por SSH. El push a `develop` corre `yarn test:smoke`. `workflow_dispatch` con `suite=full` corre `yarn test` contra el QA ya desplegado, sin reconstruir la imagen de la app. Playwright corre en el host, solo Chromium (Playwright 1.54.2, `yarn.lock`), instalado por `.github/scripts/install-playwright-chromium.sh`. No hay imagen `mcr.microsoft.com/playwright`. `yarn install` lleva `PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1`. No se pone `REFRESH_DB`, `PR_TEST` ni el bypass de Vercel. Playwright rechaza un `BASE_URL` que no sea el QA. Las librerías del sistema de Chromium están en «Chromium en el runner».

El prepare, el deploy, el restore y la publicación del informe tienen tope de paso (20, 15, 10 y 5 minutos) y el SSH manda keepalive (`ServerAliveInterval=15`, `ServerAliveCountMax=4`) para no retener el grupo si la sesión se cuelga. La comprobación de imagen del PR tiene tope de 5 minutos y el mismo keepalive.

### Push a `develop`

Job `deploy`. El checkout es el commit del push (`github.sha`): en un merge a `develop`, el merge commit. Si el checkout no es ese SHA, el job no despliega.

Antes de abrir la sesión de QA se instalan las dependencias de Node y Chromium (`yarn playwright install chromium`, sin `--with-deps`). El binario es el de Playwright 1.54.2 (`yarn.lock`) y queda en `~/.cache/ms-playwright`. Si eso falla, no hay setup ni `deploy.sh`.

1. Construir y subir la imagen de ese SHA. Mismos tags que `qa-deploy.yml`: `ghcr.io/fertavora/litoral-beach-web:qa` y `:sha-<sha>`. El tag `:qa` se publica en el push a GHCR, antes de saber si el contenedor llega a responder. `deploy.sh` arranca `:sha-<sha>` (`LITORAL_QA_IMAGE`) en esta misma máquina. El login de GHCR del job usa un `DOCKER_CONFIG` temporal para no pisar las credenciales del usuario del runner. `HOBBY_GHCR_TOKEN` no entra en el workflow: el pull de `deploy.sh` sigue usando el Docker del VPS.
2. Setup desde la semilla (`.github/scripts/ship-qa-baseline.sh setup`). El detalle está en «Semilla, fixups y backup de la corrida». Si `qa-seed.dump` no está, o falla una migración, un fixup o el recuento, no hay deploy ni tests, y la semilla no cambia.
3. `~/apps/litoral-qa/deploy.sh` con `LITORAL_QA_IMAGE`, sin `REFRESH_DB`. El deploy termina antes de los tests. Si este paso termina bien, al acabar el job (aunque fallen el 200 o los tests) `prune-ghcr` borra las versiones viejas de GHCR. El detalle está en «Imagen».
4. Esperar un 200 con basic auth. El job reintenta hasta que este `curl -f` devuelva 200:

```bash
curl -f -u "$QA_BASIC_AUTH_USER:$QA_BASIC_AUTH_PASSWORD" https://qa.example.com/
```

5. `yarn test:smoke` en el host del runner, solo el proyecto `chromium`, con las variables de abajo. El workflow no las imprime. El restore y la publicación del informe corren en la misma máquina (`QA_LOCAL=1`), en el mismo job (`if: always()`).
6. Después de la suite, **siempre** (`if: always()`, éxito o fallo): restaurar la instantánea, como se describe más abajo.
7. **Siempre**, después del restore: publicar el informe HTML en https://qa-tests.example.com. Si Playwright no generó `playwright-report/index.html`, el paso sale 0.

### PR de `develop` a `main`

Job `promotion-test`. Corre en `opened`, `synchronize` y `reopened` cuando la base es `main`, el head es `develop` y el PR es del mismo repositorio. No construye imagen, no hace push a GHCR, no aplica migraciones y no llama a `deploy.sh`. El esquema es el que dejó el push a `develop` de ese SHA.

El checkout es el SHA del head del PR, no `github.sha`: en `pull_request`, `github.sha` es el merge commit con `main`. Si el checkout no es el head, el job no sigue.

Orden:

1. SSH y leer la imagen del contenedor en marcha que publica el puerto `6300` (el que recrea `deploy.sh`). `docker inspect` solo con `--format`: `Config.Image`, `.Image` (el ID local), la etiqueta `com.docker.compose.image`, los `RepoTags` `sha-<sha>` y los `RepoDigests` de esa imagen. No se imprime el entorno del contenedor. El script remoto (`.github/scripts/probe-qa-image.sh`) no recibe el SHA esperado. La decisión está en `.github/scripts/verify-qa-image-ref.sh`.
2. El deploy deja el contenedor con `ghcr.io/fertavora/litoral-beach-web:sha-<sha>` (un `@sha256:…` al final de la referencia también vale). Ese SHA tiene que ser el del head, 40 hex en minúsculas. Compose guarda en `com.docker.compose.image` el ID o el digest de la imagen (`sha256:` y 64 hex), no el tag: vale cuando ese valor es `.Image` o el digest de uno de sus `RepoDigests`. Si la etiqueta es una referencia por nombre, tiene que decir lo mismo que `Config.Image`. El commit no sale de esa etiqueta. Si la referencia es el tag flotante `:qa`, solo el digest, o un id `sha256:…`, el job acepta la imagen cuando sus tags tienen exactamente un `sha-<40 hex>`. Si no puede determinar un solo SHA, o el digest de Compose no es el de la imagen en marcha, falla. En todos esos fallos no corre `yarn test`.
3. Si el SHA coincide, `yarn test:smoke` en el host del runner, con Chromium y las mismas variables que el job de push. Si no coincide, no se instalan dependencias ni Chromium. Un `workflow_dispatch` no comprueba el SHA: corre `suite` (`smoke` por defecto, `full` si se pide) contra el QA que ya está en marcha.
4. **Siempre** (`if: always()`, éxito o fallo, también si la comprobación del SHA falló y SSH ya estaba configurado): restaurar la instantánea con el mismo script que envía el job. No migra ni fotografía. Si hay un pending, no carga el dump y el paso sale con error: la base se deja como está para que el próximo push a `develop` pueda terminar la instantánea. Si no hay pending, vacía datos y carga el dump. No cambia la imagen.
5. **Siempre**, después del restore: publicar el informe HTML. Si la comprobación del SHA falló y no hay `playwright-report/index.html`, el paso sale 0.

### Variables de `yarn test`

Los dos jobs usan estas variables y no definen `PR_TEST` ni `VERCEL_AUTOMATION_BYPASS_SECRET`.

| Variable | Valor |
| --- | --- |
| `BASE_URL` | `https://qa.example.com` |
| `NEXT_PUBLIC_SUPABASE_URL` | `https://supabase-qa.example.com` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | secret `QA_SUPABASE_ANON_KEY` (algunos tests hacen cleanup por la REST API con `apikey` y `Authorization: Bearer`) |
| `TEST_USER_EMAIL` / `TEST_USER_PASSWORD` | usuario con el que inician sesión los specs |
| `TEST_USER2_EMAIL` / `TEST_USER2_PASSWORD` | opcional; los specs actuales no lo usan |
| `QA_BASIC_AUTH_USER` / `QA_BASIC_AUTH_PASSWORD` | basic auth de Caddy. Nunca en el repo |

Con las dos variables de basic auth definidas, `playwright.config.ts` pone `use.httpCredentials` con `origin` estrictamente `https://qa.example.com`. Eso autentica `context.request` (los `POST` a `/api/...`). En el CI el proyecto es Chromium y esas credenciales también cubren las navegaciones. El proyecto local `iPhone 14` sigue en WebKit, y ahí Playwright 1.54.2 compara el puerto del challenge (443) con un origin https sin puerto y no manda `Authorization`. La config añade ese header, solo para ese origin y solo en WebKit, en las peticiones del navegador. No se envía a la API de Supabase. Ese proyecto no corre cuando `CI` está definido. Si falta una de las dos variables, la config se queda sin basic auth.

`webServer` sigue arrancando solo con `PR_TEST`. Contra el QA no se define `PR_TEST`; además, si `BASE_URL` es el origen de la app de QA, el `webServer` no arranca.

El login de los specs sí sale al hostname público de Supabase. `signInWithPassword` corre en el navegador, desde `https://qa.example.com` hacia `https://supabase-qa.example.com`. El cliente manda `apikey` y `Authorization`, así que el navegador manda antes un `OPTIONS` sin esas cabeceras y sin basic auth (las credenciales de Playwright solo van a la app). Si Caddy responde 401 a ese `OPTIONS`, el login falla, y también una consulta posterior del cliente de navegador. El cleanup REST de `armarEquipos.spec.ts` y `partidoFecha.spec.ts` es `fetch` de Node con `apikey` y `Bearer` en la petición misma: no depende de ese preflight. Este repo no cambia el Caddyfile.

### Restaurar la instantánea

Los dos jobs, **siempre** (`if: always()`, éxito o fallo): `.github/scripts/ship-qa-baseline.sh cleanup`. Restaura `qa-run.dump` (solo datos, en una transacción). Si no existe o el restore falla, repite el setup desde `qa-seed.dump`. No reescribe la semilla. No llama al `restore-baseline.sh` que pueda seguir en el VPS. En el PR, el paso también corre si la comprobación del SHA falló después de configurar SSH.

El paso del workflow:

```yaml
- name: Restore QA run backup
  if: always()
  env:
    QA_LOCAL: "1"
  run: bash .github/scripts/ship-qa-baseline.sh cleanup
```

El paso solo corre si esta corrida abrió sesión de QA. Si el restore falla, sale con error y deja una anotación `::error::`. Sin pending, el QA puede haber quedado sucio. Con pending, la base no se ha pisado. Este paso no pone `REFRESH_DB` ni copia `supabase-backup.dump`.

### Publicar el informe HTML

Los dos jobs publican `playwright-report/` en el VPS **siempre** (`if: always()`, éxito o fallo), después del restore, también si el restore falló. El paso llama a `.github/scripts/publish-playwright-report.sh` con `QA_LOCAL=1`: escribe en `/var/www/litoral-qa-report` como el usuario del runner. No sube el informe a Actions. El directorio tiene que existir y ser escribible por ese usuario. Si no hay `playwright-report/index.html`, el paso sale 0.

El artefacto `playwright-qa-report` no se vuelve a crear: la copia que vale es https://qa-tests.example.com. `playwright-report` (el HTML de los PR a `develop`, en `playwright-pr.yml`) tampoco se sube. Los que siguen ocupando cuota son corridas viejas, con retención de 30 días. Justo después del checkout, en `playwright-pr.yml` y en los dos jobs de este workflow, con `actions: write` y sin poner el job en rojo si la API falla, se llama a `.github/scripts/prune-playwright-artifacts.sh`:

- `playwright-report`: se conserva solo el más reciente. Si hay uno sin caducar, es ese; los caducados se borran.
- `playwright-qa-report`: no se conserva ninguno.

Ese script no toca el artefacto `supabase-backup` ni ningún dump de producción. El backup previo a migrar producción está en `~/backups/litoral-prod/` de este mismo usuario del runner (modo `700` el directorio, `600` cada fichero, como mucho 10). No está en `~/apps/litoral-qa/backups/`. Cómo restaurarlo está en [prod-migrations.md](prod-migrations.md).

Si falta `~/.ssh/vps-host`, `~/.ssh/known_hosts` o `playwright-report/index.html`, el paso escribe una línea y sale 0. Un fallo anterior a Playwright (por ejemplo la comprobación del SHA) no cuenta como fallo de publicación.

Si el informe existe, el runner manda `tar -C playwright-report -czf - .` por esa sesión. En el VPS:

1. `/var/www/litoral-qa-report` tiene que existir y ser escribible por el usuario SSH. Si no, el paso falla y lo dice. El directorio se prepara en el servidor. Este repo no lo crea y no cambia el Caddyfile.
2. El tar se extrae en un directorio nuevo `/var/www/litoral-qa-report/.release-*`. Si el paso remoto falla antes de mover el symlink, `current` sigue como estaba y el directorio a medias se borra.
3. `chmod -R a+rX` deja el directorio legible por Caddy.
4. Si quedó un `.current.tmp` de una corrida cortada, se borra. `current` apunta al nombre del release, no a una ruta absoluta, así Caddy lo resuelve en el host y también si ese directorio está montado en otra ruta: `ln -s "$(basename "$new_dir")" /var/www/litoral-qa-report/.current.tmp && mv -Tf /var/www/litoral-qa-report/.current.tmp /var/www/litoral-qa-report/current`.
5. Se borran los `.release-*` anteriores cuyo nombre no es el del release activo, para que el disco no crezca en cada corrida.

Caddy sirve https://qa-tests.example.com desde `/var/www/litoral-qa-report/current`, con el mismo basic auth que https://qa.example.com. El informe no tiene un secreto propio. El paso imprime esa URL y añade una línea al resumen del job.
