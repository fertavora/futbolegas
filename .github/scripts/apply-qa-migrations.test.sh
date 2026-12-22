#!/usr/bin/env bash
# Cases for the QA migration runner. Starts a throwaway Postgres (initdb or
# docker) and never uses a remote database.
set -euo pipefail

root="$(cd "$(dirname "$0")" && pwd)"
APPLY="${root}/apply-qa-migrations.sh"
SHIP="${root}/ship-qa-migrations.sh"
REPO="$(cd "${root}/../.." && pwd)"

failures=0

ok() { echo "ok $*"; }

fail() {
  echo "FAIL $*"
  failures=$((failures + 1))
}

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
    return
  fi
  ok "$name"
}

assert_contains() {
  local name="$1" haystack="$2" needle="$3"
  if ! printf '%s\n' "$haystack" | grep -F -q -- "$needle"; then
    fail "${name}: missing [${needle}]"
    printf '%s\n' "$haystack"
    return
  fi
  ok "$name"
}

assert_not_contains() {
  local name="$1" haystack="$2" needle="$3"
  if printf '%s\n' "$haystack" | grep -F -q -- "$needle"; then
    fail "${name}: unexpectedly found [${needle}]"
    return
  fi
  ok "$name"
}

run_apply() {
  local db="$1"
  shift
  set +e
  APPLY_OUT="$(PGDATABASE="$db" bash "$APPLY" "$@" 2>&1)"
  APPLY_RC=$?
  set -e
}

q() {
  local db="$1"
  local sql="$2"
  PGPASSWORD="$PGPASSWORD" psql -h "$PGHOST" -p "$PGPORT" -U "$PGUSER" -d "$db" \
    -v ON_ERROR_STOP=1 -X -q -tA -c "$sql"
}

reset_db() {
  local name="$1"
  q postgres "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${name}' AND pid <> pg_backend_pid();" >/dev/null || true
  q postgres "DROP DATABASE IF EXISTS ${name};" >/dev/null
  q postgres "CREATE DATABASE ${name};" >/dev/null
}

# --- offline ---------------------------------------------------------------

list_out="$(bash "$APPLY" --list "${REPO}/supabase/migrations")"
list_n="$(printf '%s\n' "$list_out" | grep -c . || true)"
file_n="$(find "${REPO}/supabase/migrations" -maxdepth 1 -type f -name '*.sql' | wc -l | tr -d ' ')"
assert_eq "repo migrations all listed" "$list_n" "$file_n"
assert_contains "latest migration listed" "$list_out" "20261202130000 inscripcion_partido"
first_line="$(printf '%s\n' "$list_out" | head -n 1)"
assert_eq "migrations listed in version order" "$first_line" "20260105000001 initial_schema"

tmp_off="$(mktemp -d)"
trap 'rm -rf "$tmp_off"' EXIT
printf '%s\n' 'SELECT 1;' > "${tmp_off}/not-a-version.sql"
set +e
bad_out="$(bash "$APPLY" --list "$tmp_off" 2>&1)"
bad_rc=$?
set -e
assert_rc "reject filename" "$bad_rc" 1
assert_contains "filename message" "$bad_out" "not <14 digits>_<name>.sql"

rm -f "${tmp_off}/not-a-version.sql"
printf '%s\n' 'SELECT 1;' > "${tmp_off}/20260101000000_one.sql"
printf '%s\n' 'SELECT 2;' > "${tmp_off}/20260101000000_two.sql"
set +e
dup_out="$(bash "$APPLY" --list "$tmp_off" 2>&1)"
dup_rc=$?
set -e
assert_rc "reject duplicate version" "$dup_rc" 1
assert_contains "duplicate message" "$dup_out" "Duplicate migration version 20260101000000"

rm -f "${tmp_off}"/*.sql
printf '%s\n' 'COMMIT;' > "${tmp_off}/20260101000000_commits.sql"
set +e
commit_rc="$(bash "$APPLY" --list "$tmp_off" >/dev/null 2>&1; echo $?)"
set -e
assert_eq "reject COMMIT" "$commit_rc" "1"

printf '%s\n' '--   COMMIT;' 'SELECT 1;' > "${tmp_off}/20260101000000_comment.sql"
rm -f "${tmp_off}/20260101000000_commits.sql"
set +e
comment_rc="$(bash "$APPLY" --list "$tmp_off" >/dev/null 2>&1; echo $?)"
set -e
assert_eq "allow COMMIT inside a comment" "$comment_rc" "0"

printf '%s\n' 'CREATE INDEX CONCURRENTLY idx ON t (id);' > "${tmp_off}/20260102000000_conc.sql"
set +e
conc_rc="$(bash "$APPLY" --list "$tmp_off" >/dev/null 2>&1; echo $?)"
set -e
assert_eq "reject CONCURRENTLY" "$conc_rc" "1"

set +e
ship_out="$(SSH_HOST='' SSH_USER='' bash "$SHIP" 2>&1)"
ship_rc=$?
set -e
assert_rc "ship requires SSH vars" "$ship_rc" 1
assert_contains "ship names SSH_HOST" "$ship_out" "SSH_HOST"

# --- postgres --------------------------------------------------------------

find_bin() {
  local name="$1" candidate
  if command -v "$name" >/dev/null 2>&1; then
    command -v "$name"
    return
  fi
  candidate="$(find /usr/lib/postgresql -type f -name "$name" 2>/dev/null | sort | tail -n 1 || true)"
  if [[ -n "$candidate" && -x "$candidate" ]]; then
    printf '%s\n' "$candidate"
    return
  fi
  return 1
}

INITDB="$(find_bin initdb || true)"
PG_CTL="$(find_bin pg_ctl || true)"
PG_ISREADY="$(find_bin pg_isready || true)"
if [[ -z "$INITDB" || -z "$PG_CTL" || -z "$PG_ISREADY" ]]; then
  echo "initdb, pg_ctl, and pg_isready are required to run the database cases." >&2
  exit 1
fi

PORT="${QA_MIGRATION_TEST_PORT:-55432}"
PGHOST=127.0.0.1
PGPORT="$PORT"
PGUSER=postgres
PGPASSWORD="super-secret-qa-password-do-not-print"
PGDATABASE=postgres
export PGHOST PGPORT PGUSER PGPASSWORD PGDATABASE

cluster="$(mktemp -d)"
cleanup_all() {
  if [[ -n "${PG_CTL:-}" && -d "${cluster}/data" ]]; then
    "$PG_CTL" -D "${cluster}/data" -m immediate stop >/dev/null 2>&1 || true
  fi
  rm -rf "$cluster" "$tmp_off"
}
trap cleanup_all EXIT

"$INITDB" -D "${cluster}/data" --username=postgres --auth=trust --no-instructions >/dev/null
"$PG_CTL" -D "${cluster}/data" -l "${cluster}/postgres.log" -w start \
  -o "-p ${PORT} -c listen_addresses=127.0.0.1 -c unix_socket_directories=${cluster}" >/dev/null

ready=0
for _ in $(seq 1 50); do
  if "$PG_ISREADY" -h "$PGHOST" -p "$PGPORT" -U "$PGUSER" >/dev/null 2>&1; then
    ready=1
    break
  fi
  sleep 0.2
done
if [[ "$ready" -ne 1 ]]; then
  echo "Throwaway Postgres did not start. Log:" >&2
  cat "${cluster}/postgres.log" >&2 || true
  exit 1
fi

sql_dir="$(mktemp -d)"
write_sql() {
  local name="$1"
  shift
  printf '%s\n' "$@" > "${sql_dir}/${name}"
}
clear_sql() {
  find "$sql_dir" -maxdepth 1 -type f -name '*.sql' -delete
}

# Refuse to replay when nothing is recorded, and do not create the tracking table.
reset_db qa_empty
clear_sql
write_sql 20260101000000_should_not.sql "CREATE TABLE should_not (id int);"
run_apply qa_empty --check "$sql_dir"
assert_rc "check refuses empty history" "$APPLY_RC" 1
run_apply qa_empty "$sql_dir"
assert_rc "apply refuses empty history" "$APPLY_RC" 1
assert_contains "empty history explains itself" "$APPLY_OUT" "No migration file was executed."
assert_not_contains "refusal does not print the password" "$APPLY_OUT" "$PGPASSWORD"
assert_eq "refusal does not create tracking table" "$(q qa_empty "SELECT COALESCE(to_regclass('supabase_migrations.schema_migrations')::text, '')")" ""
assert_eq "refusal does not run SQL" "$(q qa_empty "SELECT COALESCE(to_regclass('public.should_not')::text, '')")" ""

run_apply qa_empty --bootstrap "$sql_dir"
assert_rc "bootstrap requires confirmation" "$APPLY_RC" 1
assert_eq "unconfirmed bootstrap creates nothing" "$(q qa_empty "SELECT COALESCE(to_regclass('supabase_migrations.schema_migrations')::text, '')")" ""

# Bootstrap records a file that would fail if executed.
clear_sql
write_sql 20260101000000_already.sql "SELECT 1/0;"
write_sql 20260102000000_also.sql "CREATE TABLE bootstrap_ran (id int);"
run_apply qa_empty --bootstrap --confirm-already-applied "$sql_dir"
assert_rc "bootstrap skips SQL" "$APPLY_RC" 0
assert_contains "bootstrap says it did not execute" "$APPLY_OUT" "without executing SQL"
assert_not_contains "bootstrap does not print the password" "$APPLY_OUT" "$PGPASSWORD"
assert_eq "bootstrap row count" "$(q qa_empty "SELECT count(*) FROM supabase_migrations.schema_migrations")" "2"
assert_eq "bootstrap created_by" "$(q qa_empty "SELECT created_by FROM supabase_migrations.schema_migrations ORDER BY version LIMIT 1")" "qa-bootstrap"
assert_eq "bootstrap did not create table" "$(q qa_empty "SELECT COALESCE(to_regclass('public.bootstrap_ran')::text, '')")" ""

run_apply qa_empty --bootstrap --confirm-already-applied "$sql_dir"
assert_rc "second bootstrap is a no-op" "$APPLY_RC" 0

write_sql 20260103000000_new.sql "SELECT 1;"
run_apply qa_empty --bootstrap --confirm-already-applied "$sql_dir"
assert_rc "bootstrap will not mark a new file" "$APPLY_RC" 1
assert_contains "bootstrap names the pending file" "$APPLY_OUT" "20260103000000"
assert_eq "new version was not inserted" "$(q qa_empty "SELECT count(*) FROM supabase_migrations.schema_migrations WHERE version = '20260103000000'")" "0"
rm -f "${sql_dir}/20260103000000_new.sql"

run_apply qa_empty --check "$sql_dir"
assert_rc "check passes when every file is recorded" "$APPLY_RC" 0

# Pending files run in order, in one transaction, including PL/pgSQL BEGIN.
reset_db qa_apply
clear_sql
write_sql 20260101000000_base.sql "SELECT 1;"
run_apply qa_apply --bootstrap --confirm-already-applied "$sql_dir"
assert_rc "bootstrap base for apply" "$APPLY_RC" 0

write_sql 20260102000000_first.sql \
  "CREATE TABLE order_log (id serial, step text);" \
  "INSERT INTO order_log (step) VALUES ('first');"
write_sql 20260103000000_second.sql \
  "INSERT INTO order_log (step) VALUES ('second');" \
  "CREATE FUNCTION qa_mig_touch() RETURNS void LANGUAGE plpgsql AS \$\$" \
  "BEGIN" \
  "  INSERT INTO order_log (step) VALUES ('fn');" \
  "END;" \
  "\$\$;" \
  "SELECT qa_mig_touch();"
run_apply qa_apply "$sql_dir"
assert_rc "apply pending" "$APPLY_RC" 0
assert_contains "reports applied count" "$APPLY_OUT" "QA_MIGRATIONS_APPLIED=2"
assert_contains "warns about the baseline dump" "$APPLY_OUT" "snapshot-baseline.sh"
assert_not_contains "apply does not print the password" "$APPLY_OUT" "$PGPASSWORD"
assert_eq "applied in order" "$(q qa_apply "SELECT string_agg(step, ',' ORDER BY id) FROM order_log")" "first,second,fn"
assert_eq "recorded by the deploy" "$(q qa_apply "SELECT created_by FROM supabase_migrations.schema_migrations WHERE version = '20260103000000'")" "qa-auto"

run_apply qa_apply "$sql_dir"
assert_rc "second apply is a no-op" "$APPLY_RC" 0
assert_contains "nothing pending" "$APPLY_OUT" "QA_MIGRATIONS_APPLIED=0"
assert_not_contains "no baseline warning when nothing ran" "$APPLY_OUT" "WARNING:"

# A failing file rolls back, and the next file does not run.
reset_db qa_fail
clear_sql
write_sql 20260101000000_base.sql "SELECT 1;"
run_apply qa_fail --bootstrap --confirm-already-applied "$sql_dir"
assert_rc "bootstrap base for failure" "$APPLY_RC" 0

write_sql 20260102000000_kept.sql "CREATE TABLE kept (id int);"
write_sql 20260103000000_bad.sql "CREATE TABLE lost (id int);" "SELECT 1/0;"
write_sql 20260104000000_later.sql "CREATE TABLE later (id int);"
run_apply qa_fail "$sql_dir"
assert_rc "failed migration fails the run" "$APPLY_RC" 1
assert_contains "names the failed version" "$APPLY_OUT" "20260103000000_bad"
assert_contains "reports how many committed before the failure" "$APPLY_OUT" "QA_MIGRATIONS_APPLIED=1"
assert_not_contains "failure does not print the password" "$APPLY_OUT" "$PGPASSWORD"
assert_eq "earlier file stayed" "$(q qa_fail "SELECT COALESCE(to_regclass('public.kept')::text, '')")" "kept"
assert_eq "failed file rolled back" "$(q qa_fail "SELECT COALESCE(to_regclass('public.lost')::text, '')")" ""
assert_eq "later file did not run" "$(q qa_fail "SELECT COALESCE(to_regclass('public.later')::text, '')")" ""
assert_eq "failed version not recorded" "$(q qa_fail "SELECT count(*) FROM supabase_migrations.schema_migrations WHERE version = '20260103000000'")" "0"
assert_eq "later version not recorded" "$(q qa_fail "SELECT count(*) FROM supabase_migrations.schema_migrations WHERE version = '20260104000000'")" "0"
assert_eq "earlier version recorded" "$(q qa_fail "SELECT count(*) FROM supabase_migrations.schema_migrations WHERE version = '20260102000000'")" "1"

# After the bad file is removed, the later one still applies. The bad version
# was not recorded, so a fixed file with that version can run too.
rm -f "${sql_dir}/20260103000000_bad.sql"
write_sql 20260103000000_fixed.sql "CREATE TABLE fixed (id int);"
run_apply qa_fail "$sql_dir"
assert_rc "resume after a failed migration" "$APPLY_RC" 0
assert_eq "fixed table exists" "$(q qa_fail "SELECT COALESCE(to_regclass('public.fixed')::text, '')")" "fixed"
assert_eq "later table exists" "$(q qa_fail "SELECT COALESCE(to_regclass('public.later')::text, '')")" "later"

run_apply qa_fail --check "$sql_dir"
assert_rc "check passes after resume" "$APPLY_RC" 0

if [[ "$failures" -ne 0 ]]; then
  echo "${failures} failed"
  exit 1
fi
echo "all passed"
