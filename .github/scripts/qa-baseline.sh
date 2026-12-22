#!/usr/bin/env bash
# Prepara la base de QA en esta máquina (el VPS) a partir de una semilla fija.
#
# El pipeline solo LEE backups/qa-seed.dump. No lo reescribe, no lo rota y
# no usa sello ni pending. La semilla se crea a mano (snapshot-qa-seed.sh o
# REFRESH_DB=1). Si falta, el job se detiene y lo dice.
#
# setup <migrations-dir> <fixups-dir>
#   1. Comprueba que Postgres responde.
#   2. En una sola transacción: deja public como en la semilla (esquema y
#      datos), repone el historial supabase_migrations, y carga los datos
#      de auth y storage. session_replication_role=replica evita el orden
#      de las claves. No se apagan los triggers con pg_restore: en Supabase
#      auth.* es de supabase_auth_admin y postgres puede no ser su dueño.
#   3. Aplica las migraciones del repo que no estén en ese historial, así
#      un UPDATE (el color de los equipos, por ejemplo) corre en cada push.
#   4. Aplica supabase/qa-fixups.
#   5. Si hay TEST_USER_EMAIL, llama a create-test-users.sh (idempotente).
#   6. Exige jugadores, equipos, partidos y auth.users > 0 y no por debajo
#      de la semilla. QA_ALLOW_SHRINK (o supabase/qa-allow-shrink) permite
#      bajar tablas concretas, nunca dejarlas a cero.
#   7. Escribe backups/qa-run.dump (solo datos de esta corrida) para el
#      cleanup. No toca la semilla.
#
# cleanup <migrations-dir> <fixups-dir>
#   Restaura qa-run.dump (solo datos, misma transacción). Si no existe o
#   el restore falla, repite setup desde la semilla.
#
# Conexión: igual que apply-qa-migrations.sh. La contraseña no se imprime.
#
# Uso:
#   qa-baseline.sh setup <migraciones> <fixups>
#   qa-baseline.sh cleanup <migraciones> <fixups>
set -euo pipefail

usage() {
  cat <<'EOF'
Uso:
  qa-baseline.sh setup <directorio-migraciones> <directorio-fixups>
  qa-baseline.sh cleanup <directorio-migraciones> <directorio-fixups>
EOF
}

QA_ROOT="${QA_ROOT:-${HOME}/apps/litoral-qa}"
SEED="${QA_SEED_DUMP:-${QA_ROOT}/backups/qa-seed.dump}"
RUN="${QA_RUN_DUMP:-${QA_ROOT}/backups/qa-run.dump}"

die() {
  echo "$*" >&2
  exit 1
}

configure_connection() {
  if [[ -z "${PGHOST:-}" && -f "${QA_ROOT}/qa-pg.sh" ]]; then
    pushd "${QA_ROOT}" >/dev/null
    set +u
    # shellcheck disable=SC1091
    source ./qa-pg.sh
    set -u
    popd >/dev/null
  fi
  export PGHOST="${PGHOST:-127.0.0.1}"
  export PGPORT="${PGPORT:-54322}"
  export PGUSER="${PGUSER:-postgres}"
  export PGPASSWORD="${PGPASSWORD:-postgres}"
  export PGDATABASE="${PGDATABASE:-postgres}"
  export PGCLIENTENCODING="${PGCLIENTENCODING:-UTF8}"

  if ! command -v psql >/dev/null 2>&1; then
    die "psql no está instalado en este host."
  fi
  if ! psql_cmd -q -c 'SELECT 1' >/dev/null; then
    die "Postgres de QA no responde en ${PGHOST}:${PGPORT}. Tiene que estar ya en marcha (start-supabase.sh). No uses un supabase start a secas."
  fi
}

psql_cmd() {
  psql -v ON_ERROR_STOP=1 -X "$@"
}

require_seed() {
  if [[ ! -f "$SEED" || ! -r "$SEED" ]]; then
    die "No está la semilla ${SEED}. El pipeline solo la lee: no la crea. A partir del dump bueno (backups/qa-baseline.dump.1) genera qa-seed.dump con scripts/vps-reference/snapshot-qa-seed.sh, o con REFRESH_DB=1 cuando deploy.sh ya llame a ese script. Ver docs/qa-vps.md."
  fi
  if [[ "$SEED" == "$RUN" ]]; then
    die "qa-run.dump no puede ser la misma ruta que la semilla."
  fi
}

filtrar_restore_sql() {
  sed -E \
    -e '/^SET[[:space:]]+transaction_timeout[[:space:]]*=/d' \
    -e "/set_config\\('transaction_timeout'/d" \
    -e '/^\\restrict/d' \
    -e '/^\\unrestrict/d' \
    -e '/^BEGIN;[[:space:]]*$/d' \
    -e '/^COMMIT;[[:space:]]*$/d'
}

# Lee el SQL por stdin. stderr de psql entra en la comprobación: si no,
# el grep no vería ERROR. Devuelve 1 si la transacción se deshace.
ejecutar_sql_atomico() {
  local sql out rc
  sql="$(mktemp)"
  {
    printf '%s\n' 'SET session_replication_role = replica;'
    printf '%s\n' "SET lock_timeout = '30s';"
    printf '%s\n' "SET statement_timeout = '10min';"
    cat
  } > "$sql"
  set +e
  out="$(psql_cmd -1 -v ON_ERROR_STOP=1 -f "$sql" 2>&1)"
  rc=$?
  set -e
  rm -f "$sql"
  printf '%s\n' "$out"
  if [[ "$rc" -ne 0 ]] || grep -E -q 'ERROR:|COPY failed|violates foreign key|errors ignored on restore' <<< "$out"; then
    echo "La carga falló y la transacción se deshizo. qa-seed.dump no se ha tocado." >&2
    return 1
  fi
}

# Solo USAGE del esquema. pg_restore de public (sin --no-acl) repone las ACL
# y las DEFAULT ACL de la semilla, incluidos los GRANT por columna. Un GRANT
# sobre todas las tablas, secuencias o funciones las pisa: anon volvería a
# leer jugadores.nivel y jugadores.user_id.
sql_grants_public() {
  cat <<'SQL'
DO $grants$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    EXECUTE 'GRANT USAGE ON SCHEMA public TO anon';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    EXECUTE 'GRANT USAGE ON SCHEMA public TO authenticated';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    EXECUTE 'GRANT USAGE ON SCHEMA public TO service_role';
  END IF;
END
$grants$;
SQL
}

sql_truncate_datos() {
  local schemas="$1"
  cat <<SQL
DO \$trunc\$
DECLARE
  stmt text;
BEGIN
  SELECT 'TRUNCATE TABLE ' || string_agg(format('%I.%I', schemaname, tablename), ', ')
         || ' RESTART IDENTITY CASCADE'
    INTO stmt
  FROM pg_tables
  WHERE schemaname IN (${schemas});
  IF stmt IS NOT NULL THEN
    EXECUTE stmt;
  END IF;
END
\$trunc\$;
SQL
}

# public entero (esquema y datos) + historial + datos de auth y storage.
cargar_semilla() {
  local dump="$1"
  echo "Cargando la semilla ${dump} (public con esquema, auth y storage solo datos)..."
  if ! {
    printf '%s\n' 'DROP SCHEMA IF EXISTS public CASCADE;'
    printf '%s\n' 'CREATE SCHEMA public;'
    printf '%s\n' 'GRANT ALL ON SCHEMA public TO postgres;'
    sql_truncate_datos "'auth', 'storage'"
    pg_restore --data-only --no-owner --no-acl --schema=auth -f - "$dump" | filtrar_restore_sql
    pg_restore --data-only --no-owner --no-acl --schema=storage -f - "$dump" | filtrar_restore_sql
    pg_restore --no-owner --schema=public -f - "$dump" | filtrar_restore_sql | sed -E '/^CREATE SCHEMA (IF NOT EXISTS )?public;/d'
    sql_grants_public
    printf '%s\n' 'CREATE SCHEMA IF NOT EXISTS supabase_migrations;'
    printf '%s\n' 'DROP TABLE IF EXISTS supabase_migrations.schema_migrations;'
    pg_restore --no-owner --schema=supabase_migrations -f - "$dump" | filtrar_restore_sql | sed -E '/^CREATE SCHEMA supabase_migrations;/d'
  } | ejecutar_sql_atomico; then
    die "No se pudo cargar la semilla. qa-seed.dump no se ha tocado."
  fi
}

# Solo datos. El esquema ya es el de esta corrida (limpieza tras Playwright).
cargar_datos() {
  local dump="$1"
  echo "Restaurando solo datos desde ${dump}..."
  {
    sql_truncate_datos "'public', 'auth', 'storage'"
    pg_restore --data-only --no-owner --no-acl --schema=auth -f - "$dump" | filtrar_restore_sql
    pg_restore --data-only --no-owner --schema=public -f - "$dump" | filtrar_restore_sql
    pg_restore --data-only --no-owner --no-acl --schema=storage -f - "$dump" | filtrar_restore_sql
  } | ejecutar_sql_atomico
}

filas_en_dump() {
  local dump="$1" schema="$2" table="$3" err n rc
  err="$(mktemp)"
  set +e
  n="$(pg_restore --data-only --no-owner -n "$schema" -t "$table" -f - "$dump" 2>"$err" | awk 'BEGIN{n=0;c=0} /^COPY /{c=1; next} c && $0=="\\."{c=0; next} c{n++} END{print n+0}')"
  rc=$?
  set -e
  if [[ "$rc" -ne 0 ]]; then
    cat "$err" >&2 || true
    rm -f "$err"
    die "No pude contar ${schema}.${table} en ${dump}."
  fi
  rm -f "$err"
  if [[ ! "$n" =~ ^[0-9]+$ ]]; then
    die "El recuento de ${schema}.${table} no es un número."
  fi
  printf '%s' "$n"
}

filas_en_db() {
  local schema="$1" table="$2" n
  n="$(psql_cmd -q -tA -c "SELECT count(*) FROM ${schema}.${table}")"
  n="${n//[[:space:]]/}"
  if [[ ! "$n" =~ ^[0-9]+$ ]]; then
    die "No pude contar ${schema}.${table} en la base."
  fi
  printf '%s' "$n"
}

tabla_puede_bajar() {
  local spec="$1" item lista
  lista="${QA_ALLOW_SHRINK:-}"
  [[ -n "$lista" ]] || return 1
  # shellcheck disable=SC2086
  for item in ${lista//,/ }; do
    [[ "$item" == "$spec" ]] && return 0
  done
  return 1
}

exigir_recuentos_contra_semilla() {
  local origen="$1" spec schema table ahora semilla
  for spec in public.jugadores public.equipos public.partidos auth.users; do
    schema="${spec%%.*}"
    table="${spec##*.}"
    if [[ "$origen" == "db" ]]; then
      ahora="$(filas_en_db "$schema" "$table")"
    else
      ahora="$(filas_en_dump "$origen" "$schema" "$table")"
    fi
    semilla="$(filas_en_dump "$SEED" "$schema" "$table")"
    echo "Recuento ${spec}: semilla=${semilla} ahora=${ahora}"
    if [[ "$ahora" -le 0 ]]; then
      die "${spec} se quedaría en 0 filas. qa-seed.dump no se ha tocado y no se escribe qa-run.dump."
    fi
    if [[ "$ahora" -lt "$semilla" ]]; then
      if tabla_puede_bajar "$spec"; then
        echo "QA_ALLOW_SHRINK permite que ${spec} baje de ${semilla} a ${ahora}."
      else
        die "${spec} bajaría de ${semilla} a ${ahora}. Para permitirlo en un push, lista la tabla en supabase/qa-allow-shrink o en QA_ALLOW_SHRINK. qa-seed.dump no se ha tocado."
      fi
    fi
  done
}

aplicar_migraciones() {
  local dir="$1" apply out rc line
  apply="$(cd "$(dirname "$0")" && pwd)/apply-qa-migrations.sh"
  [[ -f "$apply" ]] || die "No está apply-qa-migrations.sh junto a este script."
  if ! bash "$apply" --list "$dir" >/dev/null; then
    die "Las migraciones no pasan la comprobación. qa-seed.dump no se ha tocado."
  fi
  set +e
  out="$(bash "$apply" "$dir" 2>&1)"
  rc=$?
  set -e
  printf '%s\n' "$out"
  line="$(printf '%s\n' "$out" | grep '^QA_MIGRATIONS_APPLIED=' | tail -n 1 || true)"
  APPLIED="${line#QA_MIGRATIONS_APPLIED=}"
  APPLIED="${APPLIED//[[:space:]]/}"
  if [[ "$rc" -ne 0 ]]; then
    die "Las migraciones de QA fallaron. qa-seed.dump no se ha tocado."
  fi
  if [[ ! "$APPLIED" =~ ^[0-9]+$ ]]; then
    die "apply-qa-migrations.sh terminó sin QA_MIGRATIONS_APPLIED."
  fi
}

preflight_sql() {
  local file="$1" body
  body="$(grep -E -v '^[[:space:]]*--' "$file" || true)"
  if grep -E -q '^[[:space:]]*(COMMIT|ROLLBACK|START[[:space:]]+TRANSACTION)[[:space:]]*;' <<< "$body"; then
    die "Rechazo ${file}: COMMIT, ROLLBACK o START TRANSACTION no pueden ir dentro de la transacción del fixup."
  fi
  if grep -E -i -q '[[:space:]]CONCURRENTLY[[:space:]]|^[[:space:]]*VACUUM[[:space:]]|^[[:space:]]*(CREATE|DROP)[[:space:]]+DATABASE[[:space:]]' <<< "$body"; then
    die "Rechazo ${file}: CONCURRENTLY, VACUUM o CREATE/DROP DATABASE no pueden ir dentro de la transacción del fixup."
  fi
}

load_fixups() {
  local dir="$1" path base
  FIXUP_FILES=()
  if [[ ! -d "$dir" ]]; then
    die "No está el directorio de fixups: ${dir}"
  fi
  while IFS= read -r path || [[ -n "$path" ]]; do
    [[ -n "$path" ]] || continue
    base="$(basename "$path")"
    if [[ ! "$base" =~ ^[0-9]+_[A-Za-z0-9_-]+\.sql$ ]]; then
      die "Nombre de fixup no válido (esperado NNN_nombre.sql): ${base}"
    fi
    preflight_sql "$path"
    FIXUP_FILES+=("$path")
  done < <(find "$dir" -maxdepth 1 -type f -name '*.sql' | LC_ALL=C sort)
}

run_fixups() {
  local file tmp out rc changed_line changed
  FIXUP_CHANGED=0
  if [[ ${#FIXUP_FILES[@]} -eq 0 ]]; then
    echo "No hay fixups de QA."
    echo "QA_FIXUPS_CHANGED=0"
    return 0
  fi
  for file in "${FIXUP_FILES[@]}"; do
    echo "Aplicando fixup $(basename "$file")"
    tmp="$(mktemp)"
    {
      printf '%s\n' "BEGIN;"
      printf '%s\n' "SET LOCAL lock_timeout = '30s';"
      printf '%s\n' "SET LOCAL statement_timeout = '10min';"
      printf '%s\n' "SET LOCAL client_min_messages = notice;"
      cat "$file"
      printf '\n'
      printf '%s\n' "COMMIT;"
    } > "$tmp"
    set +e
    out="$(psql_cmd -f "$tmp" 2>&1)"
    rc=$?
    set -e
    rm -f "$tmp"
    printf '%s\n' "$out"
    if [[ "$rc" -ne 0 ]]; then
      die "El fixup $(basename "$file") falló y se deshizo. qa-seed.dump no se ha tocado."
    fi
    changed_line="$(printf '%s\n' "$out" | grep -E 'QA_FIXUP_CHANGED=[0-9]+' | tail -n 1 || true)"
    if [[ -z "$changed_line" ]]; then
      die "$(basename "$file") no informó QA_FIXUP_CHANGED."
    fi
    changed="${changed_line##*QA_FIXUP_CHANGED=}"
    changed="${changed//[^0-9]/}"
    FIXUP_CHANGED=$((FIXUP_CHANGED + changed))
    echo "Fixup $(basename "$file") cambió ${changed} fila(s)."
  done
  echo "QA_FIXUPS_CHANGED=${FIXUP_CHANGED}"
}

ensure_test_users() {
  local script
  if [[ "${QA_SKIP_TEST_USERS:-}" == "1" ]]; then
    echo "QA_TEST_USERS=skipped"
    return 0
  fi
  if [[ -z "${TEST_USER_EMAIL:-}" || -z "${TEST_USER_PASSWORD:-}" ]]; then
    echo "QA_TEST_USERS=skipped"
    echo "Sin TEST_USER_EMAIL la semilla tiene que traer ya las cuentas de Playwright."
    return 0
  fi
  script="${QA_ROOT}/create-test-users.sh"
  if [[ ! -f "$script" ]]; then
    die "No está ${script}. Sin la Admin API de GoTrue no se recrean las cuentas (insertar en auth.users rompe GoTrue)."
  fi
  bash "$script"
  echo "QA_TEST_USERS=1"
}

escribir_run_dump() {
  local dir tmp
  dir="$(dirname "$RUN")"
  mkdir -p "$dir"
  tmp="$(mktemp "${dir}/.qa-run.tmp.XXXXXX")"
  echo "Escribiendo el backup de esta corrida en un temporal..."
  if ! pg_dump -F c --no-owner --data-only \
    --schema=public --schema=auth --schema=storage \
    --file="$tmp"; then
    rm -f "$tmp"
    die "pg_dump del backup de la corrida falló. qa-seed.dump no se ha tocado."
  fi
  if ! pg_restore --list "$tmp" >/dev/null; then
    rm -f "$tmp"
    die "pg_restore --list rechazó qa-run.dump. qa-seed.dump no se ha tocado."
  fi
  exigir_recuentos_contra_semilla "$tmp"
  chmod 600 "$tmp"
  mv -f "$tmp" "$RUN"
  echo "Backup de la corrida: ${RUN}"
}

cmd_setup() {
  local migrations="$1" fixups="$2"
  if [[ -z "$migrations" || -z "$fixups" ]]; then
    usage >&2
    exit 1
  fi
  require_seed
  configure_connection
  for cmd in pg_dump pg_restore; do
    command -v "$cmd" >/dev/null 2>&1 || die "${cmd} no está instalado."
  done
  load_fixups "$fixups"
  cargar_semilla "$SEED"
  aplicar_migraciones "$migrations"
  run_fixups
  ensure_test_users
  exigir_recuentos_contra_semilla db
  escribir_run_dump
  echo "QA_MIGRATIONS_APPLIED=${APPLIED}"
  echo "QA_FIXUPS_CHANGED=${FIXUP_CHANGED}"
  echo "QA_SETUP_OK=1"
}

run_dump_valido() {
  local n
  [[ -f "$RUN" && -r "$RUN" ]] || return 1
  pg_restore --list "$RUN" >/dev/null 2>&1 || return 1
  set +e
  n="$(pg_restore --data-only --no-owner -n public -t jugadores -f - "$RUN" 2>/dev/null | awk 'BEGIN{n=0;c=0} /^COPY /{c=1; next} c && $0=="\\."{c=0; next} c{n++} END{print n+0}')"
  set -e
  [[ "$n" =~ ^[0-9]+$ && "$n" -gt 0 ]]
}

cmd_cleanup() {
  local migrations="$1" fixups="$2"
  require_seed
  configure_connection
  if run_dump_valido && cargar_datos "$RUN"; then
    echo "QA_CLEANUP=run"
    echo "QA restaurado al backup de la corrida."
    return 0
  fi
  echo "No hay un qa-run.dump utilizable. Se repite el setup desde la semilla." >&2
  echo "QA_CLEANUP=seed"
  cmd_setup "$migrations" "$fixups"
}

mode="${1:-}"
shift || true
case "$mode" in
  setup)
    cmd_setup "${1:-}" "${2:-}"
    ;;
  cleanup)
    cmd_cleanup "${1:-}" "${2:-}"
    ;;
  --help|-h|help)
    usage
    ;;
  *)
    usage >&2
    exit 1
    ;;
esac
