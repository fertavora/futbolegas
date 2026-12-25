# Futbolegas

Gestión de la liga de fútbol: temporadas, equipos, jugadores, partidos e inscripciones. Next.js y Supabase. En local y en los PR a `develop` las migraciones solo tocan el Supabase de Docker. En QA las aplica el push a `develop`. En producción, un push a `main` solo despliega si no hay migraciones pendientes; aplicarlas es un Run workflow a mano, después de un bootstrap del historial: [docs/prod-migrations.md](docs/prod-migrations.md).

## Arranque en local

Hace falta Node.js 20 o superior, Docker Desktop y la Supabase CLI.

```bash
yarn install
yarn dev
```

`yarn dev` ejecuta `next dev -p 6300`. La app queda en http://localhost:6300.

La web comercial vive en `web/` y es un Next.js aparte, sin claves de Supabase:

```bash
cd web
yarn install
yarn dev
```

Queda en http://localhost:6301. `Ver la demo` usa `NEXT_PUBLIC_DEMO_URL` (por defecto `http://localhost:6300/demo`). `Crear mi grupo` usa `NEXT_PUBLIC_APP_URL` (por defecto `http://localhost:6300`). En la app, `/demo` entra con la cuenta de demostración del seed, que administra el grupo de ejemplo. El despliegue `demo.futbolegas.app` usa `NEXT_PUBLIC_DEMO_MODE=true`.

## Base de datos local y usuarios de prueba

El stack local usa `project_id = "futbolegas"` y puertos **55421–55429**, distintos de otra instancia de Supabase en la misma máquina. Kong escucha en **55421**. Studio, tras `yarn supabase:studio`, queda en http://localhost:55423.

Los datos de prueba de `supabase/seed.sql` usan nombres y retratos de [randomuser.me](https://randomuser.me/) con `nat=es` y `seed=futbolegas`. Los retratos están en `public/jugadores/{id}.png`, así que en local se ven sin llamar a ese host.

Los 20 jugadores del seed tienen cuenta local en Supabase Auth: `jugador1@futbolegas.com` … `jugador20@futbolegas.com`, contraseña `password123`, cada una vinculada a su fila de `jugadores`. En local y QA, `/acceso-jugadores` muestra el acceso de prueba para entrar con esas cuentas. `jugador-nuevo@futbolegas.com` sigue sin ficha.

`yarn supabase:start` (`./scripts/supabase-local.sh start`) aplica las migraciones solo si el volumen de Postgres es nuevo. Si el volumen ya existe y hay migraciones nuevas, aplícalas sin borrar datos:

```bash
./scripts/supabase-local.sh migration up
```

`scripts/supabase-local.sh` reenvía los argumentos a `supabase`. En la CLI v3 el destino local es el predeterminado; `scripts/setup-test-env.sh` ya no pasa `--local` porque esa opción desapareció.

`yarn supabase:reset` exige el stack en marcha. Ejecuta `./scripts/supabase-local.sh db reset`: rehace la base desde cero (migraciones y seed) y borra `auth.users`.

`yarn setup:test` es `./scripts/setup-test-env.sh`. Arranca Supabase, hace `db reset` (el seed deja las 20 cuentas de jugador vinculadas), crea el admin, el usuario sin rol y la cuenta sin ficha, y regenera `.env.local`. Si `SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID` y `SUPABASE_AUTH_EXTERNAL_GOOGLE_SECRET` ya están exportadas, el script las conserva para arrancar GoTrue; si no, usa unos placeholders que no autentican contra Google. Esas variables no se escriben en `.env.local`.

Desde el portátil no ejecutes estos comandos. En la CLI v3, sin `--remote`, `db push` va al Docker local; con el checkout enlazado, va al proyecto remoto. `scripts/assert-supabase-local.sh` corta el arranque local si el checkout está enlazado. El único `db push` a producción es `.github/workflows/prod-migrations.yml`.

- `supabase link`
- `supabase db push`
- `supabase db reset --linked`

## Tests (Playwright)

Con Supabase local, `.env.local` y `yarn dev` en el puerto 6300:

```bash
yarn test
yarn test:ui
yarn test:headed
yarn test:debug
```

`yarn test` es `yarn playwright test`. Los otros tres lanzan `playwright test` en modo UI, con navegador visible o en depuración. `yarn test:smoke` corre solo los tests con la etiqueta `@smoke`.

En CI:

- Los workflows de Actions corren en el runner self-hosted del VPS (`qa-vps`). Ningún job de Playwright apunta a producción.
- Un PR hacia `develop` corre `playwright-pr.yml`: Supabase local y `next start` en el puerto 6310, y `yarn test:smoke` en el host del runner, solo con Chromium. La suite completa es un `workflow_dispatch` con `suite=full`. No despliega al VPS.
- Un push a `develop` despliega ese commit en el QA, lanza `yarn test:smoke` contra https://qa.example.com y restaura la instantánea. El informe HTML se publica en https://qa-tests.example.com, no como artifact de GitHub Actions. La suite completa contra ese QA es un `workflow_dispatch` de `playwright-qa.yml` con `suite=full`.
- Un PR de `develop` a `main` no despliega: comprueba que la imagen en marcha es ese SHA y, si coincide, corre el smoke contra el QA y publica el mismo informe.
- Un push a `main` no dispara ese pipeline. Si no hay migraciones pendientes, dispara el deploy de Vercel. Si las hay, el job falla y no despliega: hay que lanzar el workflow a mano. [docs/prod-migrations.md](docs/prod-migrations.md).
- `playwright.yml` lanza el smoke contra el QA los martes, jueves y sábados a las 9:00. No usa Vercel ni un environment de GitHub.
- Esos jobs no usan la imagen de Playwright. Instalan solo Chromium (`yarn playwright install chromium`, sin `--with-deps`) en `~/.cache/ms-playwright`. El runner no tiene sudo: las librerías del sistema (libnss3, libatk y el resto) hay que instalarlas una vez en el VPS. El detalle está en [docs/qa-vps.md](docs/qa-vps.md) («Chromium en el runner»).

El detalle del QA está en [docs/qa-vps.md](docs/qa-vps.md).

## Operativa rápida en QA (VPS)

No es producción. La app responde en https://qa.example.com. En el VPS, Supabase se levanta siempre con `~/apps/litoral-qa/start-supabase.sh`, nunca con `supabase start` a pelo.

Un push a `develop` aplica solo las migraciones de `supabase/migrations/` que todavía no están en `supabase_migrations.schema_migrations`, antes de arrancar la imagen nueva. La primera vez hay que marcar a mano las que QA ya tiene; los comandos están en [docs/qa-vps.md](docs/qa-vps.md). Producción no entra en ese camino.

Un arreglo urgente en QA, si hace falta correr un archivo antes de ese push (y registrar la versión para que el deploy no lo repita):

```bash
ssh <vps-host> 'cd ~/apps/litoral-qa && source ./qa-pg.sh && psql -v ON_ERROR_STOP=1 -1 -f -' < supabase/migrations/<archivo>.sql
```

Comprobación rápida, con la misma conexión:

```bash
ssh <vps-host> 'cd ~/apps/litoral-qa && source ./qa-pg.sh && psql -c "\dt public.*"'
```

`snapshot-baseline.sh` reescribe `~/apps/litoral-qa/backups/qa-baseline.dump`. `restore-baseline.sh` vuelve a cargar esa instantánea (esquemas `auth` y `public`). `scripts/vps-reference/` es una copia de esos scripts; el que corre es el del VPS. El informe HTML de Playwright en QA se publica en https://qa-tests.example.com, no como artifact de GitHub Actions.

Arquitectura, variables, OAuth, Caddy y logs: [docs/qa-vps.md](docs/qa-vps.md).

## Notificaciones (webhook y push)

Al crear un partido, la app puede avisar a un webhook con el texto listo para copiar al grupo. Si `NOTIFY_WEBHOOK_URL` no está definida o está vacía, no se envía nada. Local, el CI de PR y QA no deben apuntar a un destino real.

| Variable | Uso |
| --- | --- |
| `APP_PUBLIC_URL` | Origen público de la app, sin barra final. El enlace del mensaje es `<APP_PUBLIC_URL>/proximoPartido`. |
| `NOTIFY_WEBHOOK_URL` | URL que recibe el `POST`. Vacía o ausente: no hay aviso. |
| `NOTIFY_WEBHOOK_SECRET` | Secreto compartido. El cuerpo JSON se firma con HMAC-SHA256 en `X-Litoral-Signature: sha256=<hex>`. |

`X-Litoral-Timestamp` lleva los segundos Unix del envío. La firma es del cuerpo exacto, no del timestamp. El envío va en segundo plano (`after()`), con un timeout corto, y un fallo del webhook no impide crear el partido. Los errores se registran sin el secreto ni el cuerpo.

En local y en el CI de PR, `scripts/setup-test-env.sh` escribe en `.env.local` (no se versiona) una URL de loopback (`127.0.0.1`) y un secreto generado al vuelo. El test de Playwright abre ese receptor. En QA remoto no definas `NOTIFY_WEBHOOK_URL`: el test se salta. En producción, define las tres variables solo en el entorno, nunca en el repositorio ni en la pull request.

Los nombres, sin valores, están en `.env.example`.

Además del webhook, un jugador (y un administrador) puede activar notificaciones en el navegador, desde el menú del avatar. Al crear un partido se avisa a los jugadores suscritos. Si cambia la hora, el aviso es el mismo y el toque abre el próximo partido. Si se cancela, se avisa a quien está apuntado y el toque abre el próximo partido, porque esa fila ya no existe.

Hay un cupo de 16 titulares. Mientras el partido está abierto (hasta el día del partido en `Europe/Madrid`), cada jugador vinculado elige titular, suplente o baja. El aviso push sale cuando un titular pasa a baja, o cuando un admin quita a un titular: lo reciben los jugadores registrados y los admins con suscripción activa, nunca quien causa la baja. Apuntarse, pasar a suplente o darse de baja desde suplente no envía nada. El texto sigue contando una baja como «Falta 1 jugador». No hay cola de tareas: el envío sale en el acto con `after()`, igual que el webhook.

Si faltan `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` o `VAPID_SUBJECT`, no se envía push y el partido se crea, se modifica o se cancela igual. La clave pública no va en `NEXT_PUBLIC_`: la imagen de QA se construye en GitHub Actions y se hornearía. El navegador la pide a `GET /api/push/vapid-public-key` en el servidor que está en marcha. La privada solo existe en el entorno del servidor.

Estas rutas son ficheros estáticos, sin secretos. En QA hay que excluirlas del basic auth de Caddy, porque la web instalada en el iPhone puede no conservar esas credenciales:

- `/manifest.webmanifest`
- `/sw.js`
- `/apple-touch-icon.png`
- `/icons/icon-192.png`
- `/icons/icon-512.png`
- `/icons/icon-maskable-512.png`
- `/icons/badge-96.png`
- `/icons/badge-72.png`

Las migraciones de `supabase/migrations/` entran solas en el Supabase local de los PR y, en QA, en el deploy de `develop`. En producción, `.github/workflows/prod-migrations.yml` despliega un push a `main` cuando no hay migraciones pendientes. Si las hay, el job falla y hay que lanzarlo a mano sobre `main`, una vez marcado el historial que ya estaba aplicado ([docs/prod-migrations.md](docs/prod-migrations.md)).
