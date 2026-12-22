#!/usr/bin/env bash
# Setup de QA desde una semilla fija. Postgres de usar y tirar. No toca un remoto.
set -euo pipefail

root="$(cd "$(dirname "$0")" && pwd)"
BASELINE_SH="${root}/qa-baseline.sh"
SHIP="${root}/ship-qa-baseline.sh"
REPO="$(cd "${root}/../.." && pwd)"
FIXUPS="${REPO}/supabase/qa-fixups"

failures=0
ok() { echo "ok $*"; }
fail() { echo "FAIL $*"; failures=$((failures + 1)); }

assert_eq() {
  local name="$1" got="$2" want="$3"
  if [[ "$got" != "$want" ]]; then
    fail "${name}: got [${got}] want [${want}]"
    return
  fi
  ok "$name"
}

assert_rc() {
  local name="$1" got="$2" want="$3"
  if [[ "$got" -ne "$want" ]]; then
    fail "${name}: exit ${got}, want ${want}"
    printf '%s\n' "${PREP_OUT:-}"
    return
  fi
  ok "$name"
}

assert_contains() {
  local name="$1" haystack="$2" needle="$3"
  if ! grep -F -q -- "$needle" <<< "$haystack"; then
    fail "${name}: missing [${needle}]"
    printf '%s\n' "$haystack"
    return
  fi
  ok "$name"
}

assert_not_contains() {
  local name="$1" haystack="$2" needle="$3"
  if grep -F -q -- "$needle" <<< "$haystack"; then
    fail "${name}: unexpectedly found [${needle}]"
    return
  fi
  ok "$name"
}

wf="${REPO}/.github/workflows/playwright-qa.yml"
assert_eq "el workflow hace setup en el push y en la suite full" "$(grep -c 'ship-qa-baseline.sh setup' "$wf" || true)" "2"
assert_eq "el workflow limpia en los dos jobs" "$(grep -c 'ship-qa-baseline.sh cleanup' "$wf" || true)" "2"
if grep -F 'restore-baseline.sh' "$wf" >/dev/null; then
  fail "el workflow no debe llamar a restore-baseline.sh"
else
  ok "el workflow no llama al restore del VPS"
fi
assert_contains "sigue el grupo de concurrencia" "$(cat "$wf")" "litoral-qa-deploy"
smoke="${REPO}/.github/workflows/playwright.yml"
if grep -E 'secrets\.BASE_URL|VERCEL_AUTOMATION_BYPASS_SECRET|^[[:space:]]*environment:' "$smoke" >/dev/null; then
  fail "playwright.yml todavía puede apuntar a Vercel o a un environment"
else
  ok "playwright.yml no apunta a Vercel"
fi
assert_contains "el smoke programado fija el QA" "$(cat "$smoke")" "https://qa.example.com"
if grep -R 'playwright:v1.54.0' "${REPO}/.github/workflows" >/dev/null; then
  fail "queda la imagen vieja de Playwright"
else
  ok "no queda playwright:v1.54.0"
fi
if bash "${root}/playwright-host.test.sh"; then
  ok "Playwright corre en el host"
else
  fail "Playwright corre en el host"
fi
if grep -R -E '^[[:space:]]*environment:' "${REPO}/.github/workflows" >/dev/null; then
  fail "algún workflow declara un environment de GitHub"
else
  ok "ningún workflow declara un environment"
fi
assert_target="${root}/assert-playwright-target.sh"
set +e
bad_out="$(BASE_URL=https://example.com NEXT_PUBLIC_SUPABASE_URL=https://supabase-qa.example.com bash "$assert_target" 2>&1)"
bad_rc=$?
set -e
PREP_OUT="$bad_out"
assert_rc "rechaza un BASE_URL que no es QA ni local" "$bad_rc" 1
set +e
ok_rc="$(BASE_URL=https://qa.example.com NEXT_PUBLIC_SUPABASE_URL=https://supabase-qa.example.com bash "$assert_target" >/dev/null 2>&1; echo $?)"
set -e
assert_eq "acepta el origen de QA" "$ok_rc" "0"
set +e
local_rc="$(BASE_URL=http://127.0.0.1:6310 NEXT_PUBLIC_SUPABASE_URL=http://localhost:55421 bash "$assert_target" >/dev/null 2>&1; echo $?)"
set -e
assert_eq "acepta el dev server del PR" "$local_rc" "0"
set +e
bypass_rc="$(BASE_URL=https://qa.example.com NEXT_PUBLIC_SUPABASE_URL=https://supabase-qa.example.com VERCEL_AUTOMATION_BYPASS_SECRET=x bash "$assert_target" >/dev/null 2>&1; echo $?)"
set -e
assert_eq "rechaza el bypass de Vercel" "$bypass_rc" "1"
assert_contains "la doc nombra la semilla" "$(cat "${REPO}/docs/qa-vps.md")" "qa-seed.dump"
assert_contains "la doc menciona los fixups" "$(cat "${REPO}/docs/qa-vps.md")" "supabase/qa-fixups"
if grep -F -- '--disable-triggers' "$BASELINE_SH" "${REPO}/scripts/vps-reference/restore-baseline.sh" >/dev/null; then
  fail "no debe quedar --disable-triggers"
else
  ok "sin --disable-triggers"
fi
baseline_src="$(cat "$BASELINE_SH")"
assert_not_contains "sin GRANT de todas las tablas" "$baseline_src" "ON ALL TABLES"
assert_not_contains "sin GRANT de todas las secuencias" "$baseline_src" "ON ALL SEQUENCES"
assert_not_contains "sin GRANT de todas las funciones" "$baseline_src" "ON ALL FUNCTIONS"
assert_contains "queda el USAGE de anon" "$baseline_src" "GRANT USAGE ON SCHEMA public TO anon"
assert_contains "queda el USAGE de authenticated" "$baseline_src" "GRANT USAGE ON SCHEMA public TO authenticated"
assert_contains "queda el USAGE de service_role" "$baseline_src" "GRANT USAGE ON SCHEMA public TO service_role"
if grep -E -- '--schema=public' "$BASELINE_SH" | grep -E -q -- '--no-acl|(^|[[:space:]])-x([[:space:]]|$)'; then
  fail "el restore de public no debe saltarse las ACL"
else
  ok "el restore de public conserva las ACL"
fi

fakehome="$(mktemp -d)"
set +e
ship_out="$(HOME="$fakehome" SSH_HOST='' SSH_USER='' bash "$SHIP" setup 2>&1)"
ship_rc=$?
set -e
PREP_OUT="$ship_out"
assert_rc "setup exige SSH" "$ship_rc" 1
assert_contains "setup nombra SSH_HOST" "$ship_out" "SSH_HOST"
set +e
ship_out="$(HOME="$fakehome" SSH_HOST='h' SSH_USER='u' bash "$SHIP" cleanup 2>&1)"
ship_rc=$?
set -e
PREP_OUT="$ship_out"
assert_rc "cleanup sin clave no llama al VPS" "$ship_rc" 0
rm -rf "$fakehome"

find_bin() {
  local name="$1" candidate
  if command -v "$name" >/dev/null 2>&1; then command -v "$name"; return; fi
  candidate="$(find /usr/lib/postgresql -type f -name "$name" 2>/dev/null | sort | tail -n 1 || true)"
  [[ -n "$candidate" && -x "$candidate" ]] && printf '%s\n' "$candidate"
}

INITDB="$(find_bin initdb || true)"
PG_CTL="$(find_bin pg_ctl || true)"
PG_ISREADY="$(find_bin pg_isready || true)"
[[ -n "$INITDB" && -n "$PG_CTL" && -n "$PG_ISREADY" ]] || { echo "Hacen falta initdb, pg_ctl y pg_isready." >&2; exit 1; }

PORT="${QA_BASELINE_TEST_PORT:-55451}"
export PGHOST=127.0.0.1 PGPORT="$PORT" PGUSER=postgres
export PGPASSWORD="super-secret-qa-seed-do-not-print"
export PGDATABASE=postgres
cluster="$(mktemp -d)"
QA_ROOT="$(mktemp -d)"
MIG_DIR="$(mktemp -d)"
export QA_ROOT
SEED="${QA_ROOT}/backups/qa-seed.dump"
RUN="${QA_ROOT}/backups/qa-run.dump"
mkdir -p "${QA_ROOT}/backups"

cleanup_all() {
  "$PG_CTL" -D "${cluster}/data" -m immediate stop >/dev/null 2>&1 || true
  rm -rf "$cluster" "$QA_ROOT" "$MIG_DIR"
}
trap cleanup_all EXIT

"$INITDB" -D "${cluster}/data" --username=postgres --auth=trust --no-instructions >/dev/null
"$PG_CTL" -D "${cluster}/data" -l "${cluster}/postgres.log" -w start \
  -o "-p ${PORT} -c listen_addresses=127.0.0.1 -c unix_socket_directories=${cluster}" >/dev/null
for _ in $(seq 1 50); do
  "$PG_ISREADY" -h "$PGHOST" -p "$PGPORT" -U "$PGUSER" >/dev/null 2>&1 && break
  sleep 0.2
done

q() {
  PGPASSWORD="$PGPASSWORD" psql -h "$PGHOST" -p "$PGPORT" -U "$PGUSER" -d "$1" -v ON_ERROR_STOP=1 -X -q -tA -c "$2"
}
reset_db() {
  q postgres "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '$1' AND pid <> pg_backend_pid();" >/dev/null || true
  q postgres "DROP DATABASE IF EXISTS $1;" >/dev/null
  q postgres "CREATE DATABASE $1;" >/dev/null
}

build_seed() {
  reset_db qa_base
  psql -h "$PGHOST" -p "$PGPORT" -U "$PGUSER" -d qa_base -v ON_ERROR_STOP=1 -X -q <<'SQL'
    DO $roles$ BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon NOLOGIN; END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN CREATE ROLE service_role NOLOGIN; END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'supabase_auth_admin') THEN CREATE ROLE supabase_auth_admin NOLOGIN; END IF;
    END $roles$;
SQL
  q qa_base "
    CREATE SCHEMA extensions;
    CREATE TABLE extensions.sobrevive (id integer PRIMARY KEY);
    INSERT INTO extensions.sobrevive VALUES (1);
    CREATE SCHEMA auth AUTHORIZATION supabase_auth_admin;
    CREATE TABLE auth.users (id uuid PRIMARY KEY, email text);
    ALTER TABLE auth.users OWNER TO supabase_auth_admin;
    CREATE TABLE auth.identities (
      id uuid PRIMARY KEY,
      user_id uuid NOT NULL REFERENCES auth.users(id)
    );
    ALTER TABLE auth.identities OWNER TO supabase_auth_admin;
    CREATE SCHEMA storage;
    CREATE TABLE storage.objetos (id integer PRIMARY KEY);
    CREATE SCHEMA supabase_migrations;
    CREATE TABLE supabase_migrations.schema_migrations (
      version text PRIMARY KEY,
      statements text[],
      name text,
      created_by text
    );
    INSERT INTO supabase_migrations.schema_migrations (version, name, created_by)
      VALUES ('20260101000000', 'base', 'qa-bootstrap');
    CREATE TABLE public.temporadas (id integer PRIMARY KEY);
    CREATE TABLE public.equipos (id integer PRIMARY KEY, nombre text NOT NULL);
    CREATE TABLE public.jugadores (
      id integer PRIMARY KEY,
      nombre text NOT NULL,
      dorsal integer NOT NULL UNIQUE,
      user_id uuid REFERENCES auth.users(id),
      posicion_principal text,
      posicion_alternativa text,
      nivel text
    );
    CREATE TABLE public.partidos (
      id integer PRIMARY KEY,
      temporada_id integer REFERENCES public.temporadas(id)
    );
    CREATE TABLE public.alineaciones (
      id integer PRIMARY KEY,
      equipo_id integer REFERENCES public.equipos(id),
      jugador_id integer REFERENCES public.jugadores(id)
    );
    CREATE TABLE public.puntuaciones (
      id integer PRIMARY KEY,
      jugador_id integer REFERENCES public.jugadores(id)
    );
    ALTER TABLE public.jugadores ENABLE ROW LEVEL SECURITY;
    CREATE POLICY jugadores_sel ON public.jugadores FOR SELECT TO anon USING (true);
    REVOKE ALL ON TABLE public.jugadores FROM PUBLIC;
    REVOKE ALL ON TABLE public.jugadores FROM anon;
    GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
    GRANT SELECT (
      id,
      nombre,
      dorsal,
      posicion_principal,
      posicion_alternativa
    ) ON TABLE public.jugadores TO anon;
    ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
      GRANT SELECT ON TABLES TO authenticated;
    INSERT INTO auth.users (id, email) VALUES
      ('11111111-1111-1111-1111-111111111111', 'a@test'),
      ('22222222-2222-2222-2222-222222222222', 'b@test');
    INSERT INTO auth.identities (id, user_id) VALUES
      ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '11111111-1111-1111-1111-111111111111');
    INSERT INTO storage.objetos (id) VALUES (1);
    INSERT INTO public.temporadas (id) VALUES (2);
    INSERT INTO public.equipos (id, nombre) VALUES (3, 'Rosa'), (4, 'Amarillo');
    INSERT INTO public.jugadores (id, nombre, dorsal, user_id) VALUES
      (1, 'J1', 1, '11111111-1111-1111-1111-111111111111'),
      (2, 'J2', 2, '22222222-2222-2222-2222-222222222222');
    INSERT INTO public.partidos (id, temporada_id) VALUES (10, 2), (11, 2);
    INSERT INTO public.alineaciones (id, equipo_id, jugador_id) VALUES (1, 3, 1);
    INSERT INTO public.puntuaciones (id, jugador_id) VALUES (1, 1);
  " >/dev/null
  chmod u+w "$SEED" 2>/dev/null || true
  PGDATABASE=qa_base pg_dump -F c --no-owner \
    --schema=public --schema=auth --schema=storage --schema=supabase_migrations \
    --file="$SEED"
  chmod a-w "$SEED"
}

write_color_migration() {
  cat > "${MIG_DIR}/20261209190000_equipos_color.sql" <<'SQL'
ALTER TABLE public.equipos ADD COLUMN color text NOT NULL DEFAULT '#6b7280';
ALTER TABLE public.equipos ADD COLUMN camiseta text;
UPDATE public.equipos SET color = '#cc379b', camiseta = '/rosa.png' WHERE id = 3;
UPDATE public.equipos SET color = '#b2cf01', camiseta = '/amarillo.png' WHERE id = 4;
SQL
}

base_migrations() {
  find "$MIG_DIR" -maxdepth 1 -type f -name '*.sql' -delete
  printf '%s\n' 'SELECT 1;' > "${MIG_DIR}/20260101000000_base.sql"
  write_color_migration
}

run_setup() {
  set +e
  PREP_OUT="$(QA_SKIP_TEST_USERS=1 PGDATABASE=qa_base QA_ROOT="$QA_ROOT" bash "$BASELINE_SH" setup "$MIG_DIR" "$FIXUPS" 2>&1)"
  PREP_RC=$?
  set -e
}
run_cleanup() {
  set +e
  PREP_OUT="$(QA_SKIP_TEST_USERS=1 PGDATABASE=qa_base QA_ROOT="$QA_ROOT" bash "$BASELINE_SH" cleanup "$MIG_DIR" "$FIXUPS" 2>&1)"
  PREP_RC=$?
  set -e
}
seed_sum() { sha256sum "$SEED" | awk '{print $1}'; }

build_seed
base_migrations
seed_before="$(seed_sum)"
q qa_base "CREATE TABLE public.marca (id integer PRIMARY KEY); INSERT INTO public.marca VALUES (7);" >/dev/null

# Una carga que falla deshace el DROP SCHEMA: la marca sigue.
real_pg_restore="$(command -v pg_restore)"
fakebin="$(mktemp -d)"
cat > "${fakebin}/pg_restore" <<EOF
#!/bin/bash
args=("\$@")
i=0
while [[ "\$i" -lt "\${#args[@]}" ]]; do
  if [[ "\${args[\$i]}" == "--schema=public" && "\${args[\$((i + 1))]:-}" != "-f" ]]; then
    :
  fi
  if [[ "\${args[\$i]}" == "--schema=public" ]]; then
    printf '%s\n' 'SELECT 1/0;'
    exit 0
  fi
  i=\$((i + 1))
done
exec ${real_pg_restore} "\$@"
EOF
chmod +x "${fakebin}/pg_restore"
set +e
PREP_OUT="$(PATH="${fakebin}:${PATH}" QA_SKIP_TEST_USERS=1 PGDATABASE=qa_base QA_ROOT="$QA_ROOT" bash "$BASELINE_SH" setup "$MIG_DIR" "$FIXUPS" 2>&1)"
PREP_RC=$?
set -e
assert_rc "una carga rota falla" "$PREP_RC" 1
assert_eq "el fallo deshace el drop" "$(q qa_base "SELECT count(*) FROM public.marca")" "1"
assert_eq "la semilla no cambia si la carga falla" "$(seed_sum)" "$seed_before"
rm -rf "$fakebin"

# Camino viejo: public antes que auth, sin replica, con auth vacío. Pierde las claves.
q qa_base "TRUNCATE auth.identities, auth.users, public.puntuaciones, public.alineaciones, public.jugadores, public.partidos, public.equipos, public.temporadas CASCADE;" >/dev/null
set +e
old_err="$(pg_restore --no-owner --no-acl --data-only --schema=public --dbname=qa_base "$SEED" 2>&1)"
set -e
assert_contains "el camino viejo choca con auth.users" "$old_err" "violates foreign key"

build_seed
base_migrations
seed_before="$(seed_sum)"
run_setup
assert_rc "setup con migración de color" "$PREP_RC" 0
assert_contains "aplicó la migración" "$PREP_OUT" "QA_MIGRATIONS_APPLIED=1"
assert_contains "setup listo" "$PREP_OUT" "QA_SETUP_OK=1"
assert_not_contains "no imprime la contraseña" "$PREP_OUT" "$PGPASSWORD"
assert_eq "la semilla no se reescribe" "$(seed_sum)" "$seed_before"
assert_eq "el color del update está" "$(q qa_base "SELECT color FROM equipos WHERE id = 3")" "#cc379b"
assert_eq "amarillo está" "$(q qa_base "SELECT camiseta FROM equipos WHERE id = 4")" "/amarillo.png"
assert_eq "los dos jugadores tienen puesto" "$(q qa_base "SELECT count(*) FROM jugadores WHERE posicion_principal IS NOT NULL AND nivel IS NOT NULL")" "2"
assert_eq "las claves cruzadas volvieron" "$(q qa_base "SELECT count(*) FROM alineaciones")" "1"
assert_eq "auth.users sigue de supabase_auth_admin" "$(q qa_base "SELECT tableowner FROM pg_tables WHERE schemaname = 'auth' AND tablename = 'users'")" "supabase_auth_admin"
assert_eq "anon usa public" "$(q qa_base "SELECT has_schema_privilege('anon', 'public', 'USAGE')")" "t"
assert_eq "authenticated usa public" "$(q qa_base "SELECT has_schema_privilege('authenticated', 'public', 'USAGE')")" "t"
assert_eq "service_role usa public" "$(q qa_base "SELECT has_schema_privilege('service_role', 'public', 'USAGE')")" "t"
assert_eq "anon lee el nombre" "$(q qa_base "SELECT has_column_privilege('anon', 'public.jugadores', 'nombre', 'SELECT')")" "t"
assert_eq "anon no lee nivel" "$(q qa_base "SELECT has_column_privilege('anon', 'public.jugadores', 'nivel', 'SELECT')")" "f"
assert_eq "anon no lee user_id" "$(q qa_base "SELECT has_column_privilege('anon', 'public.jugadores', 'user_id', 'SELECT')")" "f"
assert_eq "anon no inserta jugadores" "$(q qa_base "SELECT has_table_privilege('anon', 'public.jugadores', 'INSERT')")" "f"
assert_eq "authenticated no recibe INSERT global" "$(q qa_base "SELECT has_table_privilege('authenticated', 'public.jugadores', 'INSERT')")" "f"
assert_eq "la semilla repone el DEFAULT ACL" "$(q qa_base "SELECT EXISTS (SELECT 1 FROM pg_default_acl d JOIN pg_namespace n ON n.oid = d.defaclnamespace WHERE n.nspname = 'public' AND d.defaclobjtype = 'r' AND d.defaclacl::text LIKE '%authenticated=r/%')")" "t"
assert_eq "la política de la semilla volvió" "$(q qa_base "SELECT count(*) FROM pg_policies WHERE policyname = 'jugadores_sel'")" "1"
assert_eq "extensions sobrevivió al drop de public" "$(q qa_base "SELECT count(*) FROM extensions.sobrevive")" "1"
assert_eq "hay backup de la corrida" "$([[ -f $RUN ]] && echo yes || echo no)" "yes"

run_setup
assert_rc "segunda corrida" "$PREP_RC" 0
assert_contains "la segunda también aplica el color" "$PREP_OUT" "QA_MIGRATIONS_APPLIED=1"
assert_eq "segunda corrida, mismo color" "$(q qa_base "SELECT color || camiseta FROM equipos WHERE id = 3")" "#cc379b/rosa.png"
assert_eq "la semilla sigue igual" "$(seed_sum)" "$seed_before"
assert_eq "puestos estables" "$(q qa_base "SELECT count(*) FROM jugadores WHERE posicion_principal IS NOT NULL")" "2"

# Migración que falla: la semilla no cambia y no se publica otro backup.
run_before="$(sha256sum "$RUN" | awk '{print $1}')"
printf '%s\n' 'SELECT 1/0;' > "${MIG_DIR}/20261209195000_mala.sql"
run_setup
assert_rc "migración que falla" "$PREP_RC" 1
assert_eq "fallo de migración, semilla idéntica" "$(seed_sum)" "$seed_before"
assert_eq "el backup de la corrida anterior sigue" "$(sha256sum "$RUN" | awk '{print $1}')" "$run_before"
rm -f "${MIG_DIR}/20261209195000_mala.sql"

# Fixup que falla.
bad_fix="$(mktemp -d)"
printf '%s\n' 'SELECT 1/0;' > "${bad_fix}/001_malo.sql"
set +e
PREP_OUT="$(QA_SKIP_TEST_USERS=1 PGDATABASE=qa_base QA_ROOT="$QA_ROOT" bash "$BASELINE_SH" setup "$MIG_DIR" "$bad_fix" 2>&1)"
PREP_RC=$?
set -e
assert_rc "fixup que falla" "$PREP_RC" 1
assert_eq "fallo de fixup, semilla idéntica" "$(seed_sum)" "$seed_before"
rm -rf "$bad_fix"

# Menos filas que la semilla: no hay setup ok.
cat > "${MIG_DIR}/20261209200000_borra.sql" <<'SQL'
DELETE FROM public.puntuaciones;
DELETE FROM public.alineaciones;
DELETE FROM public.jugadores WHERE id > 1;
SQL
run_setup
assert_rc "recuento bajo falla" "$PREP_RC" 1
assert_contains "explica la bajada" "$PREP_OUT" "public.jugadores bajaría"
assert_eq "recuento bajo, semilla idéntica" "$(seed_sum)" "$seed_before"
rm -f "${MIG_DIR}/20261209200000_borra.sql"

# La misma bajada, permitida a mano, sí termina. Cero seguiría siendo fallo.
cat > "${MIG_DIR}/20261209200000_borra.sql" <<'SQL'
DELETE FROM public.puntuaciones;
DELETE FROM public.alineaciones;
DELETE FROM public.jugadores WHERE id > 1;
SQL
set +e
PREP_OUT="$(QA_ALLOW_SHRINK=public.jugadores QA_SKIP_TEST_USERS=1 PGDATABASE=qa_base QA_ROOT="$QA_ROOT" bash "$BASELINE_SH" setup "$MIG_DIR" "$FIXUPS" 2>&1)"
PREP_RC=$?
set -e
assert_rc "QA_ALLOW_SHRINK deja bajar jugadores" "$PREP_RC" 0
assert_contains "avisa del permiso" "$PREP_OUT" "QA_ALLOW_SHRINK permite"
assert_eq "queda un jugador" "$(q qa_base "SELECT count(*) FROM jugadores")" "1"
rm -f "${MIG_DIR}/20261209200000_borra.sql"

# Vuelve el estado completo y se prueba la limpieza.
run_setup
assert_rc "setup para limpiar" "$PREP_RC" 0
q qa_base "DELETE FROM puntuaciones; DELETE FROM alineaciones; DELETE FROM jugadores WHERE id = 2;" >/dev/null
assert_eq "un test ensució jugadores" "$(q qa_base "SELECT count(*) FROM jugadores")" "1"
run_cleanup
assert_rc "cleanup restaura el backup" "$PREP_RC" 0
assert_contains "limpieza por backup" "$PREP_OUT" "QA_CLEANUP=run"
assert_eq "los jugadores volvieron" "$(q qa_base "SELECT count(*) FROM jugadores")" "2"
assert_eq "el color sigue tras la limpieza" "$(q qa_base "SELECT color FROM equipos WHERE id = 3")" "#cc379b"
assert_eq "la limpieza no abre nivel" "$(q qa_base "SELECT has_column_privilege('anon', 'public.jugadores', 'nivel', 'SELECT')")" "f"
assert_eq "la limpieza no abre user_id" "$(q qa_base "SELECT has_column_privilege('anon', 'public.jugadores', 'user_id', 'SELECT')")" "f"

rm -f "$RUN"
q qa_base "DELETE FROM puntuaciones; DELETE FROM alineaciones; DELETE FROM jugadores;" >/dev/null
run_cleanup
assert_rc "sin backup se repite el setup" "$PREP_RC" 0
assert_contains "limpieza desde la semilla" "$PREP_OUT" "QA_CLEANUP=seed"
assert_eq "el setup de respaldo repuso jugadores" "$(q qa_base "SELECT count(*) FROM jugadores")" "2"
assert_eq "y el update del color" "$(q qa_base "SELECT color FROM equipos WHERE id = 3")" "#cc379b"
assert_eq "la semilla sigue sin tocarse" "$(seed_sum)" "$seed_before"

if [[ "$failures" -ne 0 ]]; then
  echo "${failures} failed"
  exit 1
fi
echo "all passed"
