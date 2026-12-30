# Futbolegas

Gestión de la liga de fútbol: temporadas, equipos, jugadores, partidos e inscripciones. Next.js y Supabase. En local y en CI las migraciones solo tocan el Supabase de Docker. QA se migra en cada push a `develop`. Producción, demo y los deploys de `inicio.futbolegas.app` y `demo.futbolegas.app` salen del workflow de release en `main`, después de un bootstrap del historial: [docs/environments.md](docs/environments.md), [docs/prod-migrations.md](docs/prod-migrations.md).

## Arranque en local

Hace falta Node.js 20 o superior, Docker Desktop y la Supabase CLI.

```bash
yarn install
yarn dev
```

`yarn dev` ejecuta `next dev -p 6300`. La app queda en http://localhost:6300.

La web comercial vive en `web/` y es un Next.js aparte. La encuesta pública (`/encuesta`) habla con Supabase mediante `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` y, solo en el servidor, `ENCUESTA_RPC_TOKEN` (ver `web/.env.example` y [docs/encuesta-rpc-token.md](docs/encuesta-rpc-token.md)):

```bash
cd web
yarn install
yarn dev
```

Queda en http://localhost:6301. `Ver la demo` usa `NEXT_PUBLIC_DEMO_URL` (por defecto `http://localhost:6300/demo`). `Crear mi grupo` usa `NEXT_PUBLIC_APP_URL` (por defecto `http://localhost:6300`). Con `NEXT_PUBLIC_REGISTRO_CERRADO=true` esos CTA pasan a un único «Probar la demo». En la app, `/demo` entra con la cuenta de demostración del seed, que administra el grupo de ejemplo. El despliegue `demo.futbolegas.app` usa `NEXT_PUBLIC_DEMO_MODE=true`. Esa demo se construye sin `NEXT_PUBLIC_REGISTRO_CERRADO`; con `NEXT_PUBLIC_REGISTRO_CERRADO_EN_INICIO=true` la franja deja de ofrecer «Crear mi grupo real».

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

Desde el portátil no ejecutes estos comandos. En la CLI v3, sin `--remote`, `db push` va al Docker local; con el checkout enlazado, va al proyecto remoto. `scripts/assert-supabase-local.sh` corta el arranque local si el checkout está enlazado. Los `db push` remotos son `.github/workflows/qa-migrations.yml` y `.github/workflows/release.yml`.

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

- Los workflows de test corren en `ubuntu-latest`. Ningún job de Playwright apunta a producción.
- Un `pull_request`, o un `push` a una rama que no es `main`, corre `playwright-pr.yml`: Supabase local y `next start` en el puerto 6310, y `yarn test:smoke`. La suite completa es un `workflow_dispatch` con `suite=full`.
- Un push a `main` no corre esos tests. Dispara el workflow de release: migraciones de producción y demo, seed de demo y deploy de los dos proyectos Vercel. [docs/environments.md](docs/environments.md).
- El job instala Chromium con `yarn playwright install-deps chromium` y `yarn playwright install chromium` en `~/.cache/ms-playwright`.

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

Las migraciones de `supabase/migrations/` entran solas en el Supabase local de los PR y, en QA, en cada push a `develop`. En producción y demo las aplica `.github/workflows/release.yml` al entrar en `main`, una vez marcado el historial que ya estaba aplicado ([docs/prod-migrations.md](docs/prod-migrations.md)).
