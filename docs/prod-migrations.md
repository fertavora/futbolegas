# Migraciones de producción

Un push a `main` hace un dry-run de `supabase/migrations/` contra producción. Si no hay nada pendiente, dispara el deploy de Vercel y espera a que ese deployment de producción quede `READY`, salvo que la app no haya cambiado desde el último deployment correcto. Si lo hay, el job falla y no migra ni despliega: aplicarlo es lanzar el mismo workflow a mano sobre `main`. Ese lanzamiento manual siempre llama al deploy hook, también cuando no queda nada pendiente. El archivo es `.github/workflows/prod-migrations.yml`. No corre en `develop` y no toca el QA.

La CLI del workflow es la **3.1.0** (`supabase/setup-cli@v1`). En la v3, `supabase db push` sin `--remote` va a la base local. Todos los comandos de este documento llevan `--remote`.

## Qué hace un push a `main`

1. `supabase db push --dry-run` contra producción. El log y el resumen del job listan lo pendiente.
2. Si no hay nada pendiente, el job compara el commit con el último deployment de producción que llegó a `READY` (el SHA que Vercel expone como `VERCEL_GIT_PREVIOUS_SHA`). Si las rutas de `ignoreCommand` no cambiaron desde ese deployment, no llama al hook ni espera: un aviso y el run queda en verde. Producción sigue en ese build. Si cambiaron, o si ese SHA no se puede leer, un `POST` al deploy hook de Vercel (`VERCEL_DEPLOY_HOOK_PROD`) y una espera al deployment de producción de ese commit. No hay backup. El run queda en verde si Vercel marca `readyState` `READY`.
3. Si hay migraciones pendientes, el job **falla**. No hay backup, no hay `db push` y no hay deploy. El resumen lista los archivos y dice que hay que lanzar el workflow a mano. El fallo es a propósito: un run en verde con un aviso no manda correo; un workflow fallido sí, si en GitHub tienes avisos de Actions fallidas.

El código nuevo se queda en `main` sin llegar a Vercel hasta el paso manual. Con el auto-deploy de `main` apagado, producción sigue en el último build.

Un run en verde que sí llamó al hook y vio un deployment significa que ese deployment de producción, creado después del `POST`, llegó a `READY`. Que el hook responda 2xx ya no basta. `ERROR` falla el job, con la URL del inspector. `CANCELED` también lo falla, salvo cuando las rutas de `ignoreCommand` no cambiaron desde el último deployment correcto: entonces el job avisa y termina en verde, porque Vercel cancela ese build a propósito y producción no cambia. Si no aparece ningún deployment en 4 minutos, o sigue en curso a los 15, el job falla. Si el commit del run ya no es la punta de `main` antes del hook, no hay hook ni espera. Si la punta se mueve después del `POST` y todavía no hay un deployment de este commit, el job avisa y no espera esos 4 minutos: lo despliega el run del commit nuevo.

## Lanzarlo a mano (la aprobación)

Actions → **Production migrate and deploy** → **Run workflow** → rama **`main`**.

Eso es un `workflow_dispatch`. Si la rama elegida no es `main`, el job sale con error y no toca producción.

1. Otra vez el dry-run.
2. Si hay pendientes: `pg_dump` (cliente 15, el `[db].major_version` del repo) por el **session pooler IPv4**, guardado en el disco del VPS (no como artefacto; ver «Backup en el disco del VPS»), luego `supabase db push`, y solo si eso termina bien el deploy hook y la espera a `READY`. El hook se llama aunque este commit no toque las rutas de `ignoreCommand`. No se imprime el dump, ni el host, ni el usuario. Si el fichero no se puede guardar o queda vacío, el job falla y no migra.
3. Si no hay pendientes, `migrate` no corre (queda skipped) y `deploy` sí. Un `workflow_dispatch` siempre llama al hook y espera a `READY`: no consulta el salto de `ignoreCommand`. Relanzar el workflow a mano en `main` fuerza ese deploy aunque no haya migraciones pendientes. Sirve cuando el código de la app llegó a `main` en un commit que no se desplegó (el push traía migraciones pendientes) y un commit posterior solo toca workflows, scripts o docs. También sirve para repetir un deploy cuando las migraciones ya se aplicaron y el build de Vercel falló.

No hay environment de GitHub. Los required reviewers de un environment, en los planes que no son Enterprise, solo valen en repos públicos. El nombre no distingue mayúsculas: no crees uno llamado `production`. Los smokes ya no usan un environment.

El hook despliega la punta de `main` en el momento del `POST`, no un SHA fijo. El workflow solo lo llama si el commit del run sigue siendo esa punta. Si entre esa comprobación y el `POST` entra otro push, vuelve a leer la punta: si ya no es este commit y todavía no hay un deployment suyo, no espera y avisa. Después consulta `GET /v7/deployments` con `projectId`, `target=production` y el `sha` de ese commit, cada 12 segundos. Solo cuenta un deployment de ese SHA creado después del POST (con 15 segundos de margen por si el reloj del runner va por delante del de Vercel). Un deployment sin SHA de git no cuenta. En un dispatch sobre `main`, el commit es el HEAD de ese momento; si entra otro push mientras corre el backup, no llama al hook y el run del commit nuevo decide. Dos corridas no migran a la vez (`concurrency` `prod-migrations`, sin cancelar la que ya corre).

El backup mensual de `supabase-backup.yml` (30 días, artefacto `supabase-backup`) no cambia. El dump de esta sección es otro: solo el previo a un `db push` de producción, y solo vive en el disco del VPS.

## Qué no hace

- No corrige la deriva entre el esquema de producción y los SQL del repo. El detalle está más abajo.
- No usa `supabase db pull`, `supabase db diff` ni `supabase db reset --linked`.
- No aplica `supabase/seed.sql`. El push no lleva `--include-seed`. Ese seed borra datos. Si el dry-run dice que va a sembrar, el workflow falla y no despliega.
- No pasa `--include-all`. Una migración con fecha anterior a la última ya aplicada hace fallar el dry-run y no hay deploy. Las migraciones nuevas tienen que llevar un timestamp posterior.
- No migra un entorno de QA. Este workflow solo habla con producción.
- No restaura el dump. El fichero en el VPS es una red de seguridad. Restaurar pisa la base y no hay un job que lo haga. El comando está en «Restaurar».

## Secretos

Crear en el repositorio (Settings → Secrets and variables → Actions). El workflow no usa un environment de GitHub:

| Nombre | Tipo | Uso |
| --- | --- | --- |
| `SUPABASE_ACCESS_TOKEN` | secret | Personal access token de Supabase, acotado al proyecto: solo lectura de Project settings y de Database. El CLI lo usa para la Management API (resolver el proyecto y el pooler). El SQL lo ejecuta la contraseña de la base, no este token. No hace falta un token de cuenta completa ni `supabase login` en el runner. |
| `SUPABASE_DB_PASSWORD` | secret | Contraseña de la base de producción. |
| `SUPABASE_PROJECT_REF` | variable, o secret con el mismo nombre | Ref del proyecto: 20 letras minúsculas, el id de `https://supabase.com/dashboard/project/<ref>`. Si existen la variable y el secret, gana la variable. Lo usa `db push --remote`. No se construye con él el host de `pg_dump`. |
| `SUPABASE_DB_HOST` | secret | Host del **session pooler**, el mismo que ya usa `supabase-backup.yml`. Termina en `.pooler.supabase.com`. No es `db.<ref>.supabase.co`: esa conexión directa es solo IPv6 (salvo el add-on de IPv4 de pago) y los runners de GitHub no tienen IPv6. El índice del pooler no se deduce de la región; se copia del diálogo Connect. |
| `SUPABASE_DB_USER` | secret | Usuario del session pooler, `postgres.<project-ref>`. No `postgres`. El mismo secret que `supabase-backup.yml`. |
| `SUPABASE_DB_PORT` | secret | `5432` (session mode). `6543` es transaction mode y no sirve para `pg_dump`. |
| `SUPABASE_DB_NAME` | secret | Base, normalmente `postgres`. El mismo secret que `supabase-backup.yml`. |
| `HOBBY_SSH_HOST` | secret | Host SSH del VPS donde se guarda el dump previo a migrar. |
| `HOBBY_SSH_USER` | secret | Usuario SSH de ese VPS. |
| `HOBBY_SSH_KEY` | secret | Clave privada SSH. El workflow no la imprime. |
| `HOBBY_SSH_KNOWN_HOSTS` | secret | Línea de `known_hosts` del VPS. |
| `VERCEL_DEPLOY_HOOK_PROD` | secret | URL `https://…` del deploy hook de la rama `main` (Project → Settings → Git → Deploy Hooks). |
| `VERCEL_TOKEN` | secret | Token de acceso de Vercel que pueda leer los deployments del proyecto. El workflow lo manda como `Authorization: Bearer` y no lo imprime. Sin este secret el job de deploy falla antes del hook: no se salta la espera ni se da el deploy por hecho. |
| `VERCEL_PROJECT_ID` | variable, opcional | Id del proyecto, `prj_…`. Si no está definida, se usa `prj_yourvercelprojectid`. |
| `VERCEL_TEAM_ID` | variable, opcional | Id del team, `team_…`. Solo se manda como `teamId` si la variable existe. |
| `VERCEL_TEAM_SLUG` | variable, opcional | Slug del team. Solo se manda como `slug` si la variable existe. El proyecto está en el team `your-vercel-team`: hay que definir esta variable (o `VERCEL_TEAM_ID`). Sin una de las dos la API responde 403 y el job falla. |

Los valores no van en git ni en el log. El workflow no imprime el token, ni la URL del hook, ni la contraseña. Si `pg_dump` escupe el host o el usuario, ese paso no enseña el log. No hace falta crear un environment `production`: este workflow no lo usa, y los smokes tampoco.

## Conexión desde el runner

La conexión directa `db.<ref>.supabase.co:5432` es IPv6, o IPv4 solo si el proyecto tiene el add-on de pago. Los runners alojados de GitHub no tienen IPv6 de salida, así que un `pg_dump` a ese host falla con *Network is unreachable* y, con el auto-deploy de `main` apagado, ese push no migra ni despliega.

El backup usa el session pooler (IPv4), los mismos `SUPABASE_DB_HOST`, `SUPABASE_DB_USER`, `SUPABASE_DB_PORT` y `SUPABASE_DB_NAME` que `supabase-backup.yml`. El cliente es el `pg_dump` de la imagen `postgres:15` (`/usr/lib/postgresql/15/bin/pg_dump`), alineado con `[db].major_version = 15` en `supabase/config.toml`. El runner del VPS no tiene sudo sin contraseña, así que no se instala el cliente con apt. Si producción cambia de major, hay que subir el 15 del workflow junto con `major_version`.

`supabase db push` y el dry-run no usan esos secrets de host. La CLI 3.1.0 prueba `db.<ref>.supabase.co:5432` y, si ese TCP no responde (el caso del runner), pide el pooler IPv4 a la Management API con `SUPABASE_ACCESS_TOKEN` y conecta con `SUPABASE_DB_PASSWORD`. No depende de que el runner tenga IPv6. Ese pooler de respaldo es el de transacciones; `pg_dump` no va por ahí.

## Backup en el disco del VPS

El `pg_dump` de antes de migrar no se sube a Actions. El job corre en un runner de GitHub (`runs-on: ubuntu-latest`), escribe el custom dump en el runner y lo copia por SCP al VPS. El paso comprueba el fichero local y la copia remota antes de `supabase db push`. Si falta un secret SSH, falla la copia o el tamaño remoto no coincide, el job falla y no migra.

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
    "main": false
  }
}
```

Una rama que no esté en esa lista sigue en `true`. Los previews y `develop` no se apagan.

`ignoreCommand` compara el commit con `$VERCEL_GIT_PREVIOUS_SHA`, el SHA del último deployment correcto de esa rama. No compara con `HEAD^`. Vercel solo rellena esa variable cuando hay un Ignored Build Step, y queda vacía en el primer deployment de la rama. Si falta, no es un SHA de 40 caracteres, o ese commit no está en el clon, el comando hace `git fetch` (el clon de Vercel puede ser shallow). Si el fetch no lo trae, el build sigue: no se ignora. El comando sale 0, y Vercel cancela el build, solo cuando ese SHA existe y el diff de las rutas listadas está vacío. La lista de rutas sale solo de ese comando en `vercel.json`.

Eso cubre un push de la app que no llegó a desplegarse (había migraciones pendientes) seguido de un commit que solo toca workflows, scripts o docs. Contra `HEAD^` el diff de la app está vacío y Vercel cancela el deployment: le pasó al deploy manual `dpl_your_deployment_id` del commit `630a9b0` (run 49584241903). Contra el último deployment correcto el diff incluye la app y el build sigue.

El mismo comando vale para los previews y para `develop`. Un build se salta cuando la app no cambió desde el último deployment correcto de esa rama, no cuando el último commit dejó esas rutas quietas.

En un push a `main`, antes del `POST`, el workflow lee el SHA del último deployment de producción en `READY` y hace la misma comparación. Si no puede leerlo, llama al hook y deja que Vercel decida. En un `workflow_dispatch` no hace esa consulta: siempre llama al hook y espera a `READY`. Si Vercel aun así cancela porque la app no cambió desde el último deployment correcto, el job avisa y queda en verde. Un `CANCELED` por otra causa falla el job e incluye la URL del inspector. Cuando el cancel es el de `ignoreCommand`, las migraciones ya se habrán aplicado y el código de producción sigue en el último build que sí terminó. Una migración que el código ya desplegado no pueda tolerar tiene que llegar en un árbol que cambie alguna ruta de `ignoreCommand` respecto de ese deployment. Si no, Vercel cancela el build y producción se queda con el código viejo y la base nueva.

Este `vercel.json` y el workflow tienen que llegar a `main` juntos. Apagar el auto-deploy en el dashboard antes de eso deja `main` sin deploys. Subir solo el `vercel.json` hace lo mismo. No se hace cherry-pick de uno sin el otro. Mergear este PR a `develop` no migra producción y no apaga los previews: la clave `main` no es la rama `develop`.

El primer push a `main` lleva las dos cosas. Vercel lee `git.deploymentEnabled` del commit. Si aun así construye ese commit por la integración de git, puede coincidir con el hook. No pasa en los pushes siguientes.

## Bootstrap, una sola vez

Producción se migró a mano. Esas versiones no están en `supabase_migrations.schema_migrations`. Sin este paso, el primer `db push` intenta reejecutar el esquema inicial, que no es idempotente. Si alguien aprueba ese run, el push falla y no hay deploy.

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
- `to_regclass` devuelve null: no la incluyas. El primer push a `main` la enseña como única pendiente (si el resto se marcó), el job falla y no despliega. Entonces Actions → Production migrate and deploy → Run workflow → rama `main`: backup, push y deploy. El archivo elige el tipo real de `jugadores.id` (integer en el repo, bigint en producción) y no reescribe la deriva de abajo.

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
```

<!-- /repair-set:without-objeciones -->

`--yes` salta la pregunta de la CLI. Sin `--yes`, en una terminal la respuesta por defecto es No y no escribe nada. La pregunta lista las versiones: si no son las que ya están aplicadas, no confirmes.

Estas dos listas tienen que coincidir con `supabase/migrations/`. `.github/scripts/prod-migration-lib.test.sh` lo comprueba. Al añadir un archivo, actualiza la lista de este documento y no marques esa versión en producción salvo que ya se haya aplicado a mano.

`20261209180000` (`avisos_equipos_armados`), `20261209190000` (`equipos.color` y `equipos.camiseta`), `20261212200000` (`jugadores.es_admin`), `20261213120000` (`agregar_jugador_partido`), `20261213130000` (`pendiente_confirmacion`), `20261214180000` (`avatares`), `20261214190840` (`campeones_historicos`), `20261215190209` (`color` de Naranja y Blanco) y `20261218153000` (`ON DELETE CASCADE` en `alineaciones_partido_id_fkey`), `20261222120000` (logo de avatar), `20261222180000` (multi-grupo) y `20261222190000` (seed de `es_admin`), `20261222200000` (sin lectura anon), `20261222210000` (onboarding, camisetas de grupo y recálculo de puntos) `20261223120000` (nombre de camiseta sin slug) `20261223180000` (enlace del grupo recuperable), `20261223190000` (clasificación solo del grupo), `20261223200000` (campos por grupo) y `20261227210000` (temporada activa con fecha_fin nula) no están aplicadas en producción. Quítalas del repair hasta que el workflow de producción las ejecute. `color` nace en `#6b7280` y `camiseta` en NULL. El UPDATE de `20261209190000` pone el PNG y el hex solo en los ids 3 (Rosa) y 4 (Amarillo). `20261215190209` pone el id 1 en `#FFFFFF` y el id 2 en `#F97316` solo si el nombre normalizado es blanco o naranja. Si no coincide, no actualiza. No toca Rosa ni Amarillo. `20261218153000` no borra ni reescribe filas: solo deja la clave ajena de `alineaciones.partido_id` hacia `partidos.id` en `ON DELETE CASCADE`, también si en producción esa clave está en `NO ACTION` o `RESTRICT` o se llama de otra forma. Vale con `integer` y con `bigint`.

### Comprobar

```bash
supabase migration list --remote="$SUPABASE_PROJECT_REF"
supabase db push --dry-run --skip-vault --agent=no --output-format text --remote="$SUPABASE_PROJECT_REF"
```

`migration list` tiene que mostrar la misma versión en Local y en Remote para cada una que reparaste. El dry-run tiene que decir `Remote database is up to date.` o, si dejaste fuera `20261204140000`, solo `Would push these migrations:` con `20261204140000_objeciones_nivel.sql`. Si el dry-run o `migration list` se quejan de versiones remotas que no existen en el repo (las 8 filas `20261203` de arriba), el `reverted` no llegó a esas versiones. Para.

Si el dry-run lista el esquema inicial o cualquier archivo viejo, para. No lances el workflow a mano. El repair no llegó a esas versiones o el `--remote` no es el proyecto de producción.

No lances `supabase db pull` ni `supabase db diff --remote` para “cuadrar” producción con el repo. Eso generaría una migración que intenta cerrar la deriva de abajo.

Haz este bootstrap antes de mergear a `main`. Mergear a `develop` no lo dispara. Si `main` recibe el workflow antes del repair, el push falla a propósito y lista todo el historial: no pulses Run workflow. Repara, comprueba el dry-run y vuelve a lanzarlo a mano sobre `main` (o espera un push que ya no tenga pendientes).

## Deriva que este cambio no corrige

El esquema de producción no es el texto de las migraciones viejas. El repair las marca como aplicadas y el `db push` no las vuelve a correr. No se añade un SQL para igualar el resto de esa deriva.

- Identidades `bigint` en producción frente a `serial` / `integer` en el repo.
- `partidos.fecha` es `timestamp` en un lado y `timestamptz` en el otro.
- Algunas claves ajenas están en `NO ACTION` en un lado y en `CASCADE` en el otro. `20261218153000` solo corrige `alineaciones_partido_id_fkey` y no toca filas ni el resto de esas claves.

## Checklist de producción

1. No crear un environment `production`. Este workflow no lo usa. Required reviewers no están en un repo privado con este plan. Los smokes tampoco usan un environment.
2. Crear a nivel de repositorio el token (PAT del proyecto, solo lectura de Project settings y Database), la contraseña, el ref, el hook y `VERCEL_TOKEN` (token de Vercel con lectura de los deployments del proyecto). Definir la variable `VERCEL_TEAM_SLUG` como `your-vercel-team` (o `VERCEL_TEAM_ID` si tienes el id `team_…`). `VERCEL_PROJECT_ID` solo hace falta si el proyecto no es `prj_yourvercelprojectid`. Reutilizar también `SUPABASE_DB_HOST`, `SUPABASE_DB_USER`, `SUPABASE_DB_PORT` (`5432`) y `SUPABASE_DB_NAME` del session pooler, los mismos de `supabase-backup.yml`. No apuntes el host a `db.<ref>.supabase.co`.
3. En un checkout sin `supabase/.temp/project-ref`, con la CLI 3.1.0, mirar `objeciones_nivel` y `schema_migrations` en el SQL editor de producción.
4. Si el historial tiene versiones que no están en el repo (las 8 filas `20261203` de un apply manual), `migration repair --status reverted` con esas versiones explícitas. Después el `migration repair --status applied` de arriba, quitando cualquier versión que no esté aplicada de verdad. `20261204140000` entra solo si la tabla ya existe.
5. `supabase migration list --remote=…` y `supabase db push --dry-run --remote=…` tienen que quedar como dice «Comprobar».
6. Mergear este PR entero a `develop` y después a `main`. El `vercel.json` y el workflow van juntos. No apagar el auto-deploy de `main` antes.
7. En el primer push a `main`: si el dry-run está al día y la app cambió desde el último deployment correcto, el hook despliega y el job espera a `READY`. No hay backup. Si no cambió, no llama al hook y el run queda en verde con un aviso. Si el dry-run lista migraciones (por ejemplo solo `20261204140000`, o todo el historial porque faltó el repair), el job falla, no migra y no despliega. Con el dry-run ya limpio salvo lo que quieras aplicar, Actions → Production migrate and deploy → Run workflow → rama `main`. Ese lanzamiento manual despliega aunque no haya migraciones pendientes y aunque el commit de la punta no toque la app: `migrate` queda skipped y `deploy` llama al hook. Un verde después de llamar al hook significa que Vercel llegó a `READY`, o que canceló el build porque `ignoreCommand` no vio cambios de app desde el último deployment correcto.
8. El backup previo a migrar lo copia el propio job a `~/backups/futbolegas-prod/` del usuario `HOBBY_SSH_USER` en el VPS. Hacen falta los secrets `HOBBY_SSH_HOST`, `HOBBY_SSH_USER`, `HOBBY_SSH_KEY` y `HOBBY_SSH_KNOWN_HOSTS`. No hace falta crear el directorio a mano salvo que ese usuario no pueda escribir en su home: entonces, como ese usuario y no como root, `mkdir -p ~/backups/futbolegas-prod` y `chmod 700 ~/backups/futbolegas-prod`. No borres a mano los artefactos viejos de Playwright: la siguiente corrida de `playwright-pr.yml` deja un solo `playwright-report`.
