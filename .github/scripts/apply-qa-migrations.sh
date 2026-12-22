#!/usr/bin/env bash
# Apply supabase/migrations to the QA Postgres on this machine (the VPS).
#
# Each file runs in one transaction. The version is inserted in that same
# transaction, so a failure rolls the file back and later files do not run.
#
# Versions already applied by hand are probably missing from
# supabase_migrations.schema_migrations. If that table is missing or empty
# this script refuses to execute SQL. Mark the current tree once with
# --bootstrap --confirm-already-applied (it only inserts rows).
#
# Connection: if PGHOST is unset and ~/apps/litoral-qa/qa-pg.sh exists, it
# is sourced the same way as a manual psql (it must only set variables).
# Otherwise the defaults match scripts/vps-reference (127.0.0.1:54322,
# user postgres, the local supabase password). The password is never printed.
# Does not start Supabase and does not talk to production.
set -euo pipefail

usage() {
  cat <<'EOF'
Usage:
  apply-qa-migrations.sh --list <migrations-dir>
  apply-qa-migrations.sh --check <migrations-dir>
  apply-qa-migrations.sh --bootstrap --confirm-already-applied <migrations-dir>
  apply-qa-migrations.sh <migrations-dir>
EOF
}

mode="apply"
confirm=0
dir=""
while [[ $# -gt 0 ]]; do
  case "$1" in
    --list|--check|--bootstrap)
      mode="${1#--}"
      ;;
    --confirm-already-applied)
      confirm=1
      ;;
    --help|-h)
      usage
      exit 0
      ;;
    --)
      shift
      break
      ;;
    -*)
      echo "Unknown option: $1" >&2
      usage >&2
      exit 1
      ;;
    *)
      if [[ -n "$dir" ]]; then
        echo "Unexpected argument: $1" >&2
        exit 1
      fi
      dir="$1"
      ;;
  esac
  shift
done

if [[ -z "$dir" ]]; then
  usage >&2
  exit 1
fi
if [[ "$mode" == "bootstrap" && "$confirm" -ne 1 ]]; then
  echo "Refusing to mark versions without --confirm-already-applied." >&2
  echo "Bootstrap does not run SQL. Only use it when QA already has every file in this directory." >&2
  exit 1
fi
if [[ "$mode" != "bootstrap" && "$confirm" -ne 0 ]]; then
  echo "--confirm-already-applied is only valid with --bootstrap." >&2
  exit 1
fi

FILES=()
VERSIONS=()
NAMES=()

preflight() {
  local file="$1"
  local body
  body="$(grep -E -v '^[[:space:]]*--' "$file" || true)"
  # Here-strings, not pipes: grep -q would SIGPIPE the producer under pipefail.
  if grep -E -q '^[[:space:]]*(COMMIT|ROLLBACK|START[[:space:]]+TRANSACTION)[[:space:]]*;' <<< "$body"; then
    echo "Refusing ${file}: COMMIT, ROLLBACK, or START TRANSACTION cannot sit inside the migration transaction." >&2
    exit 1
  fi
  if grep -E -i -q '[[:space:]]CONCURRENTLY[[:space:]]|^[[:space:]]*VACUUM[[:space:]]|^[[:space:]]*(CREATE|DROP)[[:space:]]+DATABASE[[:space:]]' <<< "$body"; then
    echo "Refusing ${file}: CONCURRENTLY, VACUUM, or CREATE/DROP DATABASE cannot run inside the migration transaction." >&2
    exit 1
  fi
}

load_files() {
  local path base version name
  local -A seen=()
  if [[ ! -d "$dir" ]]; then
    echo "Migrations directory not found: ${dir}" >&2
    exit 1
  fi
  while IFS= read -r path || [[ -n "$path" ]]; do
    [[ -n "$path" ]] || continue
    base="$(basename "$path")"
    if [[ ! "$base" =~ ^([0-9]{14})_([A-Za-z0-9_-]+)\.sql$ ]]; then
      echo "Migration filename is not <14 digits>_<name>.sql: ${base}" >&2
      exit 1
    fi
    version="${BASH_REMATCH[1]}"
    name="${BASH_REMATCH[2]}"
    if [[ -n "${seen[$version]+x}" ]]; then
      echo "Duplicate migration version ${version}." >&2
      exit 1
    fi
    seen["$version"]=1
    preflight "$path"
    FILES+=("$path")
    VERSIONS+=("$version")
    NAMES+=("$name")
  done < <(find "$dir" -maxdepth 1 -type f -name '*.sql' | LC_ALL=C sort)
  if [[ ${#FILES[@]} -eq 0 ]]; then
    echo "No migration files in ${dir}" >&2
    exit 1
  fi
}

load_files

if [[ "$mode" == "list" ]]; then
  for i in "${!FILES[@]}"; do
    printf '%s %s\n' "${VERSIONS[$i]}" "${NAMES[$i]}"
  done
  exit 0
fi

configure_connection() {
  if [[ -z "${PGHOST:-}" && -f "${HOME}/apps/litoral-qa/qa-pg.sh" ]]; then
    pushd "${HOME}/apps/litoral-qa" >/dev/null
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
    echo "psql is not installed on this host." >&2
    exit 1
  fi
  if command -v ss >/dev/null 2>&1; then
    if ! ss -ltn | grep -F -q -- "${PGHOST}:${PGPORT}"; then
      echo "QA Postgres is not listening on ${PGHOST}:${PGPORT}. Start it with ~/apps/litoral-qa/start-supabase.sh. Do not run a bare supabase start." >&2
      exit 1
    fi
  fi
}

psql_cmd() {
  psql -v ON_ERROR_STOP=1 -X "$@"
}

configure_connection

history_table() {
  local found
  found="$(psql_cmd -q -tA -c "SELECT COALESCE(to_regclass('supabase_migrations.schema_migrations')::text, '')")"
  found="${found//[[:space:]]/}"
  printf '%s' "$found"
}

load_recorded() {
  local version
  RECORDED_COUNT=0
  declare -gA RECORDED=()
  local list
  list="$(psql_cmd -q -tA -c "SELECT version FROM supabase_migrations.schema_migrations ORDER BY version")"
  while IFS= read -r version || [[ -n "$version" ]]; do
    version="${version//[[:space:]]/}"
    [[ -n "$version" ]] || continue
    RECORDED["$version"]=1
    RECORDED_COUNT=$((RECORDED_COUNT + 1))
  done <<< "$list"
}

pending_indexes() {
  PENDING=()
  local i
  for i in "${!FILES[@]}"; do
    if [[ -z "${RECORDED[${VERSIONS[$i]}]+x}" ]]; then
      PENDING+=("$i")
    fi
  done
}

bootstrap_needed_message() {
  echo "QA has no recorded migrations in supabase_migrations.schema_migrations." >&2
  echo "Refusing to run migration SQL. Files already applied by hand would run again." >&2
  echo "On the VPS, once, mark the versions QA already has (this does not execute SQL):" >&2
  echo "  bash apply-qa-migrations.sh --bootstrap --confirm-already-applied <migrations-dir>" >&2
  echo "See docs/qa-vps.md. No migration file was executed." >&2
}

warn_baseline() {
  local applied="$1"
  cat <<EOF
WARNING: Applied ${applied} migration(s) to QA. restore-baseline.sh reloads data only and does not revert schema or touch supabase_migrations. The push-to-develop job rewrites qa-baseline.dump after the QA fixups, once pg_restore --list accepts the new snapshot. If you ran this script by hand, that next push does the same; to refresh the dump before then, and only while the data is still the intended baseline:
  cd ~/apps/litoral-qa && ./snapshot-baseline.sh
Do not point that command at production.
EOF
}

ensure_history_table() {
  psql_cmd -q <<'SQL'
CREATE SCHEMA IF NOT EXISTS supabase_migrations;
CREATE TABLE IF NOT EXISTS supabase_migrations.schema_migrations (
  version text PRIMARY KEY,
  statements text[],
  name text,
  created_by text
);
ALTER TABLE supabase_migrations.schema_migrations ADD COLUMN IF NOT EXISTS statements text[];
ALTER TABLE supabase_migrations.schema_migrations ADD COLUMN IF NOT EXISTS name text;
ALTER TABLE supabase_migrations.schema_migrations ADD COLUMN IF NOT EXISTS created_by text;
SQL
}

table="$(history_table)"
if [[ -z "$table" ]]; then
  RECORDED_COUNT=0
  declare -gA RECORDED=()
else
  load_recorded
fi
pending_indexes

if [[ "$mode" == "check" ]]; then
  if [[ -z "$table" || "$RECORDED_COUNT" -eq 0 ]]; then
    bootstrap_needed_message
    exit 1
  fi
  if [[ ${#PENDING[@]} -gt 0 ]]; then
    echo "Pending migrations: ${#PENDING[@]}"
    for i in "${PENDING[@]}"; do
      printf 'pending %s %s\n' "${VERSIONS[$i]}" "${NAMES[$i]}"
    done
    exit 1
  fi
  echo "QA schema history covers all ${#FILES[@]} migration file(s)."
  exit 0
fi

if [[ "$mode" == "bootstrap" ]]; then
  if [[ -n "$table" && "$RECORDED_COUNT" -gt 0 ]]; then
    if [[ ${#PENDING[@]} -gt 0 ]]; then
      echo "schema_migrations already has ${RECORDED_COUNT} version(s)." >&2
      echo "Refusing to mark these as applied without running them:" >&2
      for i in "${PENDING[@]}"; do
        printf '  %s %s\n' "${VERSIONS[$i]}" "${NAMES[$i]}" >&2
      done
      echo "Pending files are applied by the deploy, not by bootstrap." >&2
      exit 1
    fi
    echo "Bootstrap already recorded all ${#FILES[@]} migration file(s). No SQL was executed."
    exit 0
  fi
  ensure_history_table
  tmp="$(mktemp)"
  trap 'rm -f "$tmp"' EXIT
  {
    printf '%s\n' "BEGIN;"
    for i in "${!FILES[@]}"; do
      printf "INSERT INTO supabase_migrations.schema_migrations (version, name, created_by) VALUES ('%s', '%s', 'qa-bootstrap');\n" \
        "${VERSIONS[$i]}" "${NAMES[$i]}"
    done
    printf '%s\n' "COMMIT;"
  } > "$tmp"
  psql_cmd -q -f "$tmp"
  rm -f "$tmp"
  trap - EXIT
  echo "Recorded ${#FILES[@]} migration version(s) without executing SQL."
  exit 0
fi

if [[ -z "$table" || "$RECORDED_COUNT" -eq 0 ]]; then
  bootstrap_needed_message
  exit 1
fi

if [[ ${#PENDING[@]} -eq 0 ]]; then
  echo "QA schema is up to date (${RECORDED_COUNT} recorded, 0 pending)."
  echo "QA_MIGRATIONS_APPLIED=0"
  exit 0
fi

echo "Pending migrations: ${#PENDING[@]}"
applied=0
for i in "${PENDING[@]}"; do
  file="${FILES[$i]}"
  version="${VERSIONS[$i]}"
  name="${NAMES[$i]}"
  echo "Applying ${version} ${name}"
  tmp="$(mktemp)"
  {
    printf '%s\n' "BEGIN;"
    printf '%s\n' "SET LOCAL lock_timeout = '30s';"
    printf '%s\n' "SET LOCAL statement_timeout = '10min';"
    cat "$file"
    printf '\n'
    printf "INSERT INTO supabase_migrations.schema_migrations (version, name, created_by) VALUES ('%s', '%s', 'qa-auto');\n" \
      "$version" "$name"
    printf '%s\n' "COMMIT;"
  } > "$tmp"
  if ! psql_cmd -q -f "$tmp"; then
    rm -f "$tmp"
    echo "ERROR: $(basename "$file") failed and was rolled back. No later migration ran." >&2
    echo "QA_MIGRATIONS_APPLIED=${applied}"
    if [[ "$applied" -gt 0 ]]; then
      warn_baseline "$applied"
    fi
    exit 1
  fi
  rm -f "$tmp"
  applied=$((applied + 1))
  echo "Applied ${version} ${name}"
done

echo "QA_MIGRATIONS_APPLIED=${applied}"
warn_baseline "$applied"
