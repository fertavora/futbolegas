# Migraciones de producción

Un push a `main`, o un `workflow_dispatch` sobre `main`, ejecuta `.github/workflows/release.yml`. El merge del PR de release `develop` → `main` es la aprobación. El workflow, en orden: dry-run de producción; si hay pendientes, backup y `supabase db push`; migraciones de la base demo en el VPS y `reset-demo.sh`; deploy de `futbolegas-app` y `futbolegas-demo` con `vercel pull`, `vercel build` y `vercel deploy --prebuilt --prod`. QA lo aplica `.github/workflows/qa-migrations.yml` en cada push a `develop`. El mapa de entornos está en [environments.md](environments.md).

La CLI del workflow es la **3.1.0** (`supabase/setup-cli@v1`). En la v3, `supabase db push` sin `--remote` va a la base local. Los comandos de producción de este documento llevan `--remote`. QA y demo usan `--db-url` contra localhost, detrás de un túnel SSH al Postgres del VPS.

## Qué hace un push a `main`

1. `supabase db push --dry-run --remote=<pooler db-url>` contra producción, por el session pooler IPv4. El log y el resumen del job listan lo pendiente. La URL lleva la contraseña codificada y no se imprime.
2. Si hay migraciones pendientes: `pg_dump` por el session pooler, copia del dump al VPS por SCP, y solo entonces `supabase db push --remote=<pooler db-url>`. Si falta un secret SSH, falla la copia o el tamaño remoto no coincide, el job falla y no migra.
3. Si no hay pendientes, el job `migrate` queda skipped. No hay backup.
4. Túnel SSH a Postgres de demo, `db push --db-url` y `~/apps/futbolegas-demo/reset-demo.sh`. Si el seed falla, el release falla y no despliega Vercel.
5. Deploy de producción de los proyectos `futbolegas-app` y `futbolegas-demo` con la CLI de Vercel (`vercel pull` / `vercel build` / `vercel deploy --prebuilt --prod`), usando `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID_APP` y `VERCEL_PROJECT_ID_DEMO`. inicio.futbolegas.app y demo.futbolegas.app publican el mismo commit.

El auto-deploy de Git para `main` está apagado en esos dos proyectos (`git.deploymentEnabled.main=false`). Este workflow es el único camino de deploy de producción de la app y de la demo. `futbolegas-web` conserva su auto-deploy.

Dos releases no se pisan: `concurrency` `production-release`, sin cancelar la corrida en curso.

## Lanzarlo a mano

Actions → **Release** → **Run workflow** → rama **`main`**.

Eso es un `workflow_dispatch`. Si la rama elegida no es `main`, el job sale con error y no toca producción.

El relanzamiento manual recorre los mismos pasos. Si no hay migraciones pendientes, `migrate` queda skipped y siguen demo y deploy. Sirve para repetir un deploy cuando las migraciones ya se aplicaron y el build de Vercel falló, o cuando el seed de demo hay que recargarlo.

Los jobs de release usan el environment de GitHub `production`. QA usa `qa`.

El backup de `supabase-backup.yml` (cron el día 1 y el 15, o `workflow_dispatch` sobre `main`) usa el mismo `pg_dump`, el mismo directorio `~/backups/futbolegas-prod/` y la misma retención de 10 ficheros. Tampoco se sube a GitHub. Si la rama elegida no es `main`, el job no corre. El dump de esta sección es el previo a un `db push` de producción. Los dos viven solo en el disco del VPS.

## Qué no hace

- No corrige la deriva entre el esquema de producción y los SQL del repo. El detalle está más abajo.
- No usa `supabase db pull`, `supabase db diff` ni `supabase db reset --linked`.
- No aplica `supabase/seed.sql` en producción. El push no lleva `--include-seed`. Ese seed borra datos. Si el dry-run dice que va a sembrar, el workflow falla y no despliega. El seed de demo lo recarga `reset-demo.sh`, no `db push`.
- No pasa `--include-all`. Una migración con fecha anterior a la última ya aplicada hace fallar el dry-run y no hay deploy. Las migraciones nuevas tienen que llevar un timestamp posterior.
- No migra QA. Eso es `qa-migrations.yml` en `develop`.
- No restaura el dump. El fichero en el VPS es una red de seguridad. Restaurar pisa la base y no hay un job que lo haga. El comando está en «Restaurar».
- No despliega `futbolegas-web`.

## Secretos

Crear el environment `production` y, para QA, el environment `qa`. Los secrets de SSH pueden seguir en el repositorio. Nombres y uso:

| Nombre | Tipo | Uso |
| --- | --- | --- |
| `SUPABASE_DB_PASSWORD` | secret | Contraseña de la base de producción. El workflow la URL-encodea al construir la db-url del pooler y no la imprime. |
| `SUPABASE_DB_HOST` | secret | Host del **session pooler**, el mismo que `supabase-backup.yml`. Termina en `.pooler.supabase.com`. No es `db.<ref>.supabase.co`. El dry-run y el `db push` de producción usan esta URL IPv4. |
| `SUPABASE_DB_USER` | secret | Usuario del session pooler, `postgres.<project-ref>`. |
| `SUPABASE_DB_PORT` | secret | `5432` (session mode). `6543` es transaction mode y no sirve para `pg_dump`. |
| `SUPABASE_DB_NAME` | secret | Base, normalmente `postgres`. |
| `HOBBY_SSH_HOST` | secret | Host SSH del VPS. |
| `HOBBY_SSH_USER` | secret | Usuario SSH de ese VPS. |
| `HOBBY_SSH_KEY` | secret | Clave privada SSH. El workflow no la imprime. |
| `HOBBY_SSH_KNOWN_HOSTS` | secret | Línea de `known_hosts` del VPS. |
| `VERCEL_TOKEN` | secret | Token de Vercel para `vercel pull` / `build` / `deploy`. El workflow no lo imprime. |
| `VERCEL_ORG_ID` | secret | Org o team de Vercel. |
| `VERCEL_PROJECT_ID_APP` | secret | Id `prj_…` del proyecto `futbolegas-app`. |
| `VERCEL_PROJECT_ID_DEMO` | secret | Id `prj_…` del proyecto `futbolegas-demo`. |
| `DEMO_DB_PORT` | secret | Puerto de Postgres de demo en el VPS (solo loopback). |
| `DEMO_DB_PASSWORD` | secret | Contraseña de Postgres de demo. Usuario `postgres`, base `postgres`. |
| `QA_DB_PORT` | secret | Puerto de Postgres de QA en el VPS. Lo usa `qa-migrations.yml`. |
| `QA_DB_PASSWORD` | secret | Contraseña de Postgres de QA. |

Los valores no van en git ni en el log. El workflow no imprime el token, ni la contraseña, ni la URL de la base.

## Conexión desde el runner

La conexión directa `db.<ref>.supabase.co:5432` es IPv6, o IPv4 solo si el proyecto tiene el add-on de pago. Los runners alojados de GitHub no tienen IPv6 de salida, así que un `pg_dump` a ese host falla con *Network is unreachable*.

El backup usa el session pooler (IPv4), los mismos `SUPABASE_DB_HOST`, `SUPABASE_DB_USER`, `SUPABASE_DB_PORT` y `SUPABASE_DB_NAME` que `supabase-backup.yml`. El cliente es el `pg_dump` de la imagen `postgres:15`.

`supabase db push` y el dry-run de producción usan esos mismos secrets del session pooler. El job construye `postgresql://USER:PASSWORD@HOST:PORT/NAME?sslmode=require` con usuario y contraseña URL-encoded y llama `--remote=<esa url>`. No usa `--remote=$SUPABASE_PROJECT_REF`: esa vía intenta `db.<ref>.supabase.co` por IPv6 y el runner no tiene IPv6. La URL no se imprime.

QA y demo no exponen Postgres a internet. El job abre `ssh -L` hacia `127.0.0.1:<QA_DB_PORT o DEMO_DB_PORT>` del VPS y ejecuta `supabase db push --db-url` contra `127.0.0.1` en el runner.

## Backup en el disco del VPS

El `pg_dump` de antes de migrar y el de `supabase-backup.yml` no se suben a Actions. Cada job corre en un runner de GitHub (`runs-on: ubuntu-latest`), escribe el custom dump en el runner y lo copia por SCP al VPS. El paso comprueba el fichero local y la copia remota. En el release, si falta un secret SSH, falla la copia o el tamaño remoto no coincide, el job falla y no migra. El backup programado usa el environment `production`, igual que el release, y solo corre desde `main`.

- Directorio durable: `~/backups/futbolegas-prod/` del usuario SSH del VPS (`HOBBY_SSH_USER`).
- Nombre: `prod-pre-migration-<YYYYMMDD>T<HHMMSS>Z-<run_id>.dump`. La fecha es UTC. `<run_id>` es el id de la corrida de Actions.
- Permisos: el directorio `700`, el fichero `600`. El log dice el nombre y el tamaño. No imprime el dump, ni el host, ni el usuario, ni la contraseña.
- Rotación: se quedan como mucho **10** ficheros con ese nombre, y el que acaba de escribirse no se borra. Cada dump pesa unos cientos de KB; diez son unos pocos MB y cubren varios intentos manuales. Un fichero del directorio que no encaje en ese nombre no se toca.

El job crea el directorio en el VPS (`mkdir` y `chmod 700`) por SSH. Solo hace falta crearlo a mano si ese usuario no puede escribir en su home. Hay que hacerlo como `HOBBY_SSH_USER`, no como root: un directorio de root con modo `700` el job no lo puede usar.

```bash
mkdir -p ~/backups/futbolegas-prod
chmod 700 ~/backups/futbolegas-prod
```

### Restaurar

No hay un job que restaure. Restaurar pisa la base de destino. Desde el VPS, con los mismos secrets del session pooler ya en el entorno (no en la línea de comandos) y el fichero elegido con `ls -l ~/backups/futbolegas-prod`:

```bash
docker run --rm --network host \
  --entrypoint /usr/lib/postgresql/15/bin/pg_restore \
  --user "$(id -u):$(id -g)" \
  -e PGPASSWORD \
  -e PGSSLMODE=require \
  -v "${HOME}/backups/futbolegas-prod:/backup:ro" \
  postgres:15 \
    --host="$SUPABASE_DB_HOST" \
    --port="$SUPABASE_DB_PORT" \
    --username="$SUPABASE_DB_USER" \
    --dbname="$SUPABASE_DB_NAME" \
    --no-password \
    --no-owner \
    --no-privileges \
    --clean \
    --if-exists \
    "/backup/prod-pre-migration-<fecha>Z-<run_id>.dump"
```

`--clean --if-exists` borra objetos antes de crearlos. En un proyecto de Supabase, esquemas que gestiona la plataforma (`auth`, `storage`, extensiones) pueden dar error: hay que leer el log. No es un rollback automático. El workflow no lanza este comando.

`PGPASSWORD` es `SUPABASE_DB_PASSWORD`. No lo pongas en el comando ni en un fichero del repo.

## Vercel

`vercel.json` deja el auto-deploy de git apagado solo para `main`:

```json
"git": {
  "deploymentEnabled": {
    "main": false,
    "develop": false
  }
}
```

`develop` también está en `false`: Vercel no construye QA. QA lo sirve el contenedor del VPS detrás de Caddy ([environments.md](environments.md)). Una rama que no esté en esa lista sigue en `true` (previews de PR).

El release no usa deploy hook. El job `deploy` usa Node 26 y Vercel CLI 69.10.0, alineados con el Node 26.x de los proyectos. Tras migrar producción y demo, ejecuta para cada proyecto:

```bash
vercel pull --yes --environment=production
vercel build --prod
vercel deploy --prebuilt --prod
```

`ignoreCommand` sigue valiendo para los builds de Git (previews y `develop`). El deploy de producción del release es un `vercel deploy --prebuilt --prod` del commit de `main`.

`futbolegas-web` no entra en este workflow.

## Bootstrap, una sola vez

Producción se migró a mano. Esas versiones no están en `supabase_migrations.schema_migrations`. Sin este paso, el primer `db push` intenta reejecutar el esquema inicial, que no es idempotente. Si el historial no está marcado, el `db push` del release falla y no hay deploy.

`supabase migration repair --status applied` solo escribe el historial. No ejecuta el SQL de las migraciones. Crea `supabase_migrations.schema_migrations` si no existe. Lee cada archivo para guardar `statements` en esa tabla (un upsert: repetir una versión no relanza el SQL). La deriva de esquema no se toca.

Hay que lanzarlo desde la raíz de un checkout del commit que va a entrar en `main`, con la CLI 3.1.0 (`supabase --version`). El checkout no puede estar enlazado: si existe `supabase/.temp/project-ref`, la CLI no manda `SUPABASE_DB_PASSWORD` a otro ref. `supabase unlink` y no vuelvas a hacer `supabase link` en este repo. `yarn setup:test` se niega si ese fichero existe. Estos comandos pueden dejar `supabase/.temp/linked-project.json`; está en `.gitignore`. No lo subas.

Exporta el token, la contraseña y el ref en la shell de esa sesión. No los pongas en la línea del comando, ni en un fichero del repo, ni en el PR.

```bash
export SUPABASE_ACCESS_TOKEN
export SUPABASE_DB_PASSWORD
export SUPABASE_PROJECT_REF
```

En el SQL editor de producción, antes del repair:

```sql
select to_regclass('public.objeciones_nivel') as objeciones;
select version from supabase_migrations.schema_migrations order by version;
```

Si la segunda consulta dice que la tabla no existe, el historial está vacío.

Si esa tabla ya tiene filas cuya versión **no** está en `supabase/migrations/`, hay que sacarlas del historial antes del repair `applied`. En producción ocurrió: 8 filas con versión que empieza por `20261203`, escritas por un apply manual, sin archivo en el repo. Mientras sigan ahí, la CLI no hace `db push` (el remoto tiene versiones que el checkout no tiene). Márcalas `--status reverted` pasando **esas versiones explícitas**, copiadas del `select`, una por argumento. No lances el repair sin la lista: sin argumentos, la CLI sustituye la tabla de historial entera. `--status reverted` solo borra esas filas del historial. No ejecuta SQL y no toca las tablas de la aplicación.

```bash
supabase migration repair --status reverted --yes --remote="$SUPABASE_PROJECT_REF" \
  <las 8 versiones 20261203… del select, una por argumento>
```

Después sigue el repair `--status applied` de más abajo. El dry-run de «Comprobar» tiene que quedar como dice esa sección. Si todavía menciona versiones remotas que no están en el repo, para y no lances el workflow.

Quita del comando cualquier versión que **no** esté aplicada de verdad en producción. Marcarla hace que el pipeline no la ejecute. Quita también las que ya salgan en `schema_migrations` (el repair hace upsert y reescribiría `statements`, pero no hace falta). No lances `supabase migration repair` sin la lista de versiones: sin argumentos, la CLI sustituye la tabla de historial entera.

`20261204140000` es `objeciones_nivel` (PR #147). Puede no estar en producción.

- `to_regclass` devuelve `objeciones_nivel`: la tabla ya está. Inclúyela en el repair. El archivo hace `CREATE TABLE` y no es idempotente; si el pipeline lo corre otra vez, falla y no despliega.
- `to_regclass` devuelve null: no la incluyas. El primer release a `main` la aplica (backup, push, demo y deploy) si el resto del historial ya está marcado. El archivo elige el tipo real de `jugadores.id` (integer en el repo, bigint en producción) y no reescribe la deriva de abajo.

Lista completa, solo si **cada** archivo de `supabase/migrations/` ya está aplicado en producción, incluido `20261204140000`:

<!-- repair-set:all -->

```bash
supabase migration repair --status applied --yes --remote="$SUPABASE_PROJECT_REF" \
  20260105000001 \
  20260105000002 \
  20260105000003 \
  20260105000004 \
  20260105000005 \
  20260105000006 \
  20260105000007 \
  20260105000008 \
  20261016000001 \
  20261020081424 \
  20261111140000 \
  20261112081500 \
  20261113120000 \
  20261114100000 \
  20261114142457 \
  20261114143006 \
  20261124120000 \
  20261129120000 \
  20261129140000 \
  20261201120000 \
  20261202130000 \
  20261204140000 \
  20261209180000 \
  20261209190000 \
  20261212200000 \
  20261213120000 \
  20261213130000 \
  20261214180000 \
  20261214190840 \
  20261215190209 \
  20261218153000
  20261222120000
  20261222180000
  20261222190000
  20261222200000
  20261222210000
  20261223120000
  20261223180000
  20261223190000
  20261223200000
  20261227210000
  20261230205326 \
  20261230210542 \
  20261230214614 \
  20261231110000 \
  20261231233410 \
  20261231235545 \
  20270101170000 \
  20270101180000 \
  20270101225000 \
  20270101233000 \
  20270101234500
```

<!-- /repair-set:all -->

La misma lista sin `20261204140000`. Úsala cuando esa migración no se aplicó a mano y el resto sí:

<!-- repair-set:without-objeciones -->

```bash
supabase migration repair --status applied --yes --remote="$SUPABASE_PROJECT_REF" \
  20260105000001 \
  20260105000002 \
  20260105000003 \
  20260105000004 \
  20260105000005 \
  20260105000006 \
  20260105000007 \
  20260105000008 \
  20261016000001 \
  20261020081424 \
  20261111140000 \
  20261112081500 \
  20261113120000 \
  20261114100000 \
  20261114142457 \
  20261114143006 \
  20261124120000 \
  20261129120000 \
  20261129140000 \
  20261201120000 \
  20261202130000 \
  20261209180000 \
  20261209190000 \
  20261212200000 \
  20261213120000 \
  20261213130000 \
  20261214180000 \
  20261214190840 \
  20261215190209 \
  20261218153000
  20261222120000
  20261222180000
  20261222190000
  20261222200000
  20261222210000
  20261223120000
  20261223180000
  20261223190000
  20261223200000
  20261227210000
  20261230205326 \
  20261230210542 \
  20261230214614 \
  20261231110000 \
  20261231233410 \
  20261231235545 \
  20270101170000 \
  20270101180000 \
  20270101225000 \
  20270101233000 \
  20270101234500
```

<!-- /repair-set:without-objeciones -->

`--yes` salta la pregunta de la CLI. Sin `--yes`, en una terminal la respuesta por defecto es No y no escribe nada. La pregunta lista las versiones: si no son las que ya están aplicadas, no confirmes.

Estas dos listas tienen que coincidir con `supabase/migrations/`. `.github/scripts/prod-migration-lib.test.sh` lo comprueba. Al añadir un archivo, actualiza la lista de este documento y no marques esa versión en producción salvo que ya se haya aplicado a mano.

`20261209180000` (`avisos_equipos_armados`), `20261209190000` (`equipos.color` y `equipos.camiseta`), `20261212200000` (`jugadores.es_admin`), `20261213120000` (`agregar_jugador_partido`), `20261213130000` (`pendiente_confirmacion`), `20261214180000` (`avatares`), `20261214190840` (`campeones_historicos`), `20261215190209` (`color` de Naranja y Blanco) y `20261218153000` (`ON DELETE CASCADE` en `alineaciones_partido_id_fkey`), `20261222120000` (logo de avatar), `20261222180000` (multi-grupo) y `20261222190000` (seed de `es_admin`), `20261222200000` (sin lectura anon), `20261222210000` (onboarding, camisetas de grupo y recálculo de puntos) `20261223120000` (nombre de camiseta sin slug) `20261223180000` (enlace del grupo recuperable), `20261223190000` (clasificación solo del grupo), `20261223200000` (campos por grupo), `20261227210000` (temporada activa con fecha_fin nula), `20261230205326` (encuesta pública), `20261230210542` (RPC de encuesta solo para service role), `20261230214614` (RPC de encuesta con token; el hash vive en `private.encuesta_config`), `20261231110000` (rangos de precio de la encuesta) `20261231233410` (revoca EXECUTE de anon y fija search_path) y `20261231235545` (el nivel de ficha no se abre cuando no hay grupo compartido) no están aplicadas en producción. Tras aplicar `20261230214614`, carga el hash del token como indica [encuesta-rpc-token.md](encuesta-rpc-token.md). Quítalas del repair hasta que el workflow de producción las ejecute. `color` nace en `#6b7280` y `camiseta` en NULL. El UPDATE de `20261209190000` pone el PNG y el hex solo en los ids 3 (Rosa) y 4 (Amarillo). `20261215190209` pone el id 1 en `#FFFFFF` y el id 2 en `#F97316` solo si el nombre normalizado es blanco o naranja. Si no coincide, no actualiza. No toca Rosa ni Amarillo. `20261218153000` no borra ni reescribe filas: solo deja la clave ajena de `alineaciones.partido_id` hacia `partidos.id` en `ON DELETE CASCADE`, también si en producción esa clave está en `NO ACTION` o `RESTRICT` o se llama de otra forma. Vale con `integer` y con `bigint`.

### Comprobar

```bash
# Desde un runner o una red sin IPv6, usa la db-url del session pooler
# (usuario y contraseña URL-encoded). No la pegues en el repo ni en el log.
supabase migration list --remote="$PROD_POOLER_DB_URL"
supabase db push --dry-run --skip-vault --agent=no --output-format text --remote="$PROD_POOLER_DB_URL"
```

`migration list` tiene que mostrar la misma versión en Local y en Remote para cada una que reparaste. El dry-run tiene que decir `Remote database is up to date.` o, si dejaste fuera `20261204140000`, solo `Would push these migrations:` con `20261204140000_objeciones_nivel.sql`. Si el dry-run o `migration list` se quejan de versiones remotas que no existen en el repo (las 8 filas `20261203` de arriba), el `reverted` no llegó a esas versiones. Para.

Si el dry-run lista el esquema inicial o cualquier archivo viejo, para. No lances el release a mano. El repair no llegó a esas versiones o el `--remote` no es el proyecto de producción.

No lances `supabase db pull` ni `supabase db diff --remote` para “cuadrar” producción con el repo. Eso generaría una migración que intenta cerrar la deriva de abajo.

Haz este bootstrap antes del primer release a `main`. Un push a `develop` no migra producción. Si `main` recibe el workflow antes del repair, el `db push` falla y no despliega. Repara, comprueba el dry-run y vuelve a lanzar el release a mano sobre `main`.

## Deriva que este cambio no corrige

El esquema de producción no es el texto de las migraciones viejas. El repair las marca como aplicadas y el `db push` no las vuelve a correr. No se añade un SQL para igualar el resto de esa deriva.

- Identidades `bigint` en producción frente a `serial` / `integer` en el repo.
- `partidos.fecha` es `timestamp` en un lado y `timestamptz` en el otro.
- Algunas claves ajenas están en `NO ACTION` en un lado y en `CASCADE` en el otro. `20261218153000` solo corrige `alineaciones_partido_id_fkey` y no toca filas ni el resto de esas claves.

## Checklist de producción

1. Crear los environments `qa` y `production` y los secrets de [environments.md](environments.md). Reutilizar `SUPABASE_*`, `HOBBY_SSH_*` y `VERCEL_TOKEN`. Añadir `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID_APP`, `VERCEL_PROJECT_ID_DEMO`, `DEMO_DB_PORT` y `DEMO_DB_PASSWORD` en `production`, y `QA_DB_PORT` y `QA_DB_PASSWORD` en `qa`.
2. Completar el bootstrap del historial de más arriba y comprobar el dry-run.
3. No mergear a `main` hasta que esos secrets existan: el primer push dispara el release.
4. El backup previo a migrar lo copia el propio job a `~/backups/futbolegas-prod/` del usuario `HOBBY_SSH_USER` en el VPS. No hace falta crear el directorio a mano salvo que ese usuario no pueda escribir en su home: entonces, como ese usuario y no como root, `mkdir -p ~/backups/futbolegas-prod` y `chmod 700 ~/backups/futbolegas-prod`.
