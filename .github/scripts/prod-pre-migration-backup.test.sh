#!/usr/bin/env bash
# Filesystem checks for the production pre-migration backup. No database.
set -euo pipefail

root="$(cd "$(dirname "$0")/../.." && pwd)"
script="${root}/.github/scripts/prod-pre-migration-backup.sh"
workflow="${root}/.github/workflows/release.yml"
doc="${root}/docs/prod-migrations.md"
backup_workflow="${root}/.github/workflows/supabase-backup.yml"

fail() {
  echo "FAIL: $*" >&2
  exit 1
}

bash -n "$script"

tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

secret='SUPER_SECRET_DUMP_BYTES'
run_id=4242

prepare() {
  env HOME="$1" GITHUB_WORKSPACE="${2:-$tmp/workspace}" GITHUB_RUN_ID="$run_id" \
    bash "$script" prepare
}

commit_file() {
  local home="$1" partial="$2"
  env HOME="$home" GITHUB_WORKSPACE="${3:-$tmp/workspace}" GITHUB_RUN_ID="$run_id" \
    bash "$script" commit "$partial"
}

mkdir -p "$tmp/workspace" "$tmp/home"
dir="$(prepare "$tmp/home")"
if [ "$dir" != "$tmp/home/backups/futbolegas-prod" ]; then
  fail "prepare did not return ~/backups/futbolegas-prod"
fi
mode="$(stat -c '%a' "$dir")"
if [ "$mode" != "700" ]; then
  fail "backup directory mode is ${mode}"
fi
if [ -e "${dir}/.write-probe" ]; then
  fail "write probe was left behind"
fi

chmod 755 "$dir"
dir="$(prepare "$tmp/home")"
mode="$(stat -c '%a' "$dir")"
if [ "$mode" != "700" ]; then
  fail "prepare did not tighten an existing directory to 700"
fi

printf '%s\n' "$secret" >"${dir}/.prod-pre-migration-1.partial"
printf '%s\n' "$secret" >"${dir}/notes.txt"
prepare "$tmp/home" >/dev/null
if [ -e "${dir}/.prod-pre-migration-1.partial" ]; then
  fail "prepare left a crashed partial dump"
fi
if [ ! -s "${dir}/notes.txt" ]; then
  fail "prepare deleted a file that is not a partial dump"
fi

partial="${dir}/.prod-pre-migration-${run_id}.partial"
printf '%s\n' "$secret" >"$partial"
set +e
out="$(commit_file "$tmp/home" "$partial" 2>"$tmp/commit.err")"
code=$?
set -e
if [ "$code" -ne 0 ]; then
  cat "$tmp/commit.err" >&2
  fail "commit failed"
fi
if [[ "$out" == *"$secret"* ]] || [[ "$(cat "$tmp/commit.err")" == *"$secret"* ]]; then
  fail "commit printed the dump"
fi
if [[ "$out" != *"Stored production backup prod-pre-migration-"*"-${run_id}.dump"* ]]; then
  fail "commit did not report the stored name"
fi
if [[ "$out" != *"Keeping at most 10 production backups"* ]]; then
  fail "commit did not report the retention limit"
fi
mapfile -t stored < <(find "$dir" -maxdepth 1 -type f -name 'prod-pre-migration-*.dump' -printf '%f\n')
if [ "${#stored[@]}" -ne 1 ]; then
  fail "expected one stored dump, found ${#stored[@]}"
fi
final="${dir}/${stored[0]}"
if ! [[ "$(basename "$final")" =~ ^prod-pre-migration-[0-9]{8}T[0-9]{6}Z-${run_id}\.dump$ ]]; then
  fail "stored name ${stored[0]} does not match the UTC pattern"
fi
if [ "$(stat -c '%a' "$final")" != "600" ]; then
  fail "stored dump is not mode 600"
fi
if [ "$(cat "$final")" != "$secret" ]; then
  fail "stored dump bytes changed"
fi
if [ -e "$partial" ]; then
  fail "partial dump was not renamed"
fi

# Drop the dump just written so the rotation case is 12 old files plus one new.
rm -f "$dir"/prod-pre-migration-*-"${run_id}".dump
for i in $(seq -w 0 11); do
  hour="$(printf '%02d' "$((10#$i))")"
  older="${dir}/prod-pre-migration-20260101T${hour}0000Z-100${i}.dump"
  printf 'old-%s\n' "$i" >"$older"
  touch -d "2026-01-01 ${hour}:00:00 UTC" "$older"
done
printf '%s\n' "$secret" >"$partial"
commit_file "$tmp/home" "$partial" >/dev/null
mapfile -t kept < <(find "$dir" -maxdepth 1 -type f -name 'prod-pre-migration-*.dump' -printf '%f\n' | sort)
if [ "${#kept[@]}" -ne 10 ]; then
  printf '%s\n' "${kept[@]}" >&2
  fail "rotation kept ${#kept[@]} dumps, expected 10"
fi
new_count="$(find "$dir" -maxdepth 1 -type f -name "prod-pre-migration-*-${run_id}.dump" | wc -l | tr -d ' ')"
if [ "$new_count" != "1" ]; then
  fail "rotation dropped the dump just written"
fi
if [ -e "${dir}/prod-pre-migration-20260101T000000Z-10000.dump" ]; then
  fail "rotation kept the oldest dump"
fi
if [ ! -e "${dir}/prod-pre-migration-20260101T030000Z-10003.dump" ]; then
  fail "rotation deleted a dump that should still be inside the newest 10"
fi
# 12 old (00-11) + 1 new = 13. Keep new + the 9 newest old (03-11). 00, 01 and 02 go.
if [ -e "${dir}/prod-pre-migration-20260101T020000Z-10002.dump" ]; then
  fail "rotation kept an 11th older dump"
fi
if [ ! -s "${dir}/notes.txt" ]; then
  fail "rotation deleted notes.txt"
fi

empty="${dir}/.prod-pre-migration-${run_id}.partial"
: >"$empty"
set +e
empty_err="$(commit_file "$tmp/home" "$empty" 2>&1 >/dev/null)"
empty_code=$?
set -e
if [ "$empty_code" -eq 0 ]; then
  fail "commit accepted an empty file"
fi
if [[ "$empty_err" != *"empty"* ]] || [[ "$empty_err" != *"Migrations were not applied."* ]]; then
  fail "empty backup did not fail closed"
fi
if [ -e "$empty" ]; then
  fail "empty backup was left on disk"
fi

outside="${tmp}/outside.partial"
printf '%s\n' "$secret" >"$outside"
set +e
outside_code=0
commit_file "$tmp/home" "$outside" >/dev/null 2>"$tmp/outside.err" || outside_code=$?
set -e
if [ "$outside_code" -eq 0 ]; then
  fail "commit accepted a file outside the backup directory"
fi

ln -s "${tmp}/elsewhere" "${tmp}/home/backups/futbolegas-linked"
# Replace the real directory with a symlink via a fresh home.
link_home="${tmp}/link-home"
mkdir -p "${link_home}/backups" "$tmp/elsewhere"
ln -s "$tmp/elsewhere" "${link_home}/backups/futbolegas-prod"
set +e
link_code=0
prepare "$link_home" >/dev/null 2>"$tmp/link.err" || link_code=$?
set -e
if [ "$link_code" -eq 0 ]; then
  fail "prepare followed a symlink"
fi
if [[ "$(cat "$tmp/link.err")" == *"$secret"* ]]; then
  fail "symlink refusal printed dump bytes"
fi

ws_home="${tmp}/ws-home"
mkdir -p "$ws_home"
set +e
ws_code=0
env HOME="$ws_home" GITHUB_WORKSPACE="${ws_home}/backups" GITHUB_RUN_ID="$run_id" \
  bash "$script" prepare >/dev/null 2>"$tmp/ws.err" || ws_code=$?
set -e
if [ "$ws_code" -eq 0 ]; then
  fail "prepare accepted a directory inside GITHUB_WORKSPACE"
fi
if [[ "$(cat "$tmp/ws.err")" != *"workspace"* ]]; then
  fail "workspace refusal did not say why"
fi

if grep -q 'upload-artifact' "$workflow"; then
  fail "production workflow still uploads an artifact"
fi
if grep -q 'actions: write' "$workflow"; then
  fail "production workflow still requests actions: write"
fi
if grep -q 'retention-days:' "$workflow"; then
  fail "production workflow still sets an artifact retention"
fi
if ! grep -q 'prod-pre-migration-backup.sh' "$workflow"; then
  fail "production workflow does not source the backup script"
fi
if ! grep -q 'prod_backup_prepare' "$workflow" || ! grep -q 'prod_backup_commit' "$workflow"; then
  fail "production workflow does not prepare and commit the backup"
fi
if ! grep -q 'prod_backup_ship_to_vps' "$workflow"; then
  fail "production workflow does not copy the backup to the VPS"
fi
if ! grep -q 'HOBBY_SSH_HOST' "$workflow" || ! grep -q 'HOBBY_SSH_KEY' "$workflow"; then
  fail "production workflow does not use the VPS SSH secrets"
fi
if ! grep -q -- '--file=".prod-pre-migration-${GITHUB_RUN_ID}.partial"' "$workflow"; then
  fail "pg_dump does not write the partial backup outside the workspace name"
fi
if ! grep -q -- '-v "${backup_dir}:/backup"' "$workflow"; then
  fail "pg_dump does not mount the VPS backup directory"
fi
if grep -q 'cat prod-pre-migration' "$workflow" || grep -q 'cat "$final"' "$workflow"; then
  fail "workflow prints a dump"
fi
prepare_line="$(grep -n 'prod_backup_prepare' "$workflow" | head -1 | cut -d: -f1)"
commit_line="$(grep -n 'prod_backup_commit' "$workflow" | head -1 | cut -d: -f1)"
ship_line="$(grep -n 'prod_backup_ship_to_vps' "$workflow" | head -1 | cut -d: -f1)"
apply_line="$(grep -n 'Apply pending migrations' "$workflow" | head -1 | cut -d: -f1)"
if [ -z "$prepare_line" ] || [ -z "$commit_line" ] || [ -z "$ship_line" ] || [ -z "$apply_line" ]; then
  fail "could not find prepare, commit, ship, or apply in the workflow"
fi
if [ "$prepare_line" -ge "$commit_line" ] || [ "$commit_line" -ge "$ship_line" ] || [ "$ship_line" -ge "$apply_line" ]; then
  fail "backup is not verified on the VPS before migrations are applied"
fi

if grep -q 'upload-artifact' "$backup_workflow"; then
  fail "scheduled supabase backup still uploads an artifact"
fi
if grep -q 'actions: write' "$backup_workflow"; then
  fail "scheduled supabase backup still requests actions: write"
fi
if grep -q 'retention-days:' "$backup_workflow"; then
  fail "scheduled supabase backup still sets an artifact retention"
fi
if grep -q 'actions/cache' "$backup_workflow"; then
  fail "scheduled supabase backup still uses the Actions cache"
fi
if grep -q 'set -x' "$backup_workflow"; then
  fail "scheduled supabase backup enables xtrace"
fi
if grep -q 'self-hosted' "$backup_workflow"; then
  fail "scheduled supabase backup must not use a self-hosted runner"
fi
if ! grep -q 'runs-on: ubuntu-latest' "$backup_workflow"; then
  fail "scheduled supabase backup must run on GitHub-hosted ubuntu-latest"
fi
if ! grep -Eq '^[[:space:]]*environment: production$' "$backup_workflow"; then
  fail "scheduled supabase backup must use the production GitHub environment"
fi
if grep -q 'refs/heads/develop' "$backup_workflow"; then
  fail "scheduled supabase backup still allows develop"
fi
if ! grep -q 'require_main' "$backup_workflow"; then
  fail "scheduled supabase backup does not require main"
fi
if ! grep -q "github.ref == 'refs/heads/main'" "$backup_workflow"; then
  fail "scheduled supabase backup is not limited to main"
fi
if ! grep -q 'prod-pre-migration-backup.sh' "$backup_workflow"; then
  fail "scheduled supabase backup does not source the backup script"
fi
if ! grep -q 'prod_backup_prepare' "$backup_workflow" || ! grep -q 'prod_backup_commit' "$backup_workflow"; then
  fail "scheduled supabase backup does not prepare and commit the backup"
fi
if ! grep -q 'prod_backup_ship_to_vps' "$backup_workflow"; then
  fail "scheduled supabase backup does not copy the backup to the VPS"
fi
if ! grep -q 'HOBBY_SSH_HOST' "$backup_workflow" || ! grep -q 'HOBBY_SSH_KEY' "$backup_workflow"; then
  fail "scheduled supabase backup does not use the VPS SSH secrets"
fi
if ! grep -q -- '--file=".prod-pre-migration-${GITHUB_RUN_ID}.partial"' "$backup_workflow"; then
  fail "scheduled pg_dump does not write the partial backup outside the workspace name"
fi
if ! grep -q -- '-v "${backup_dir}:/backup"' "$backup_workflow"; then
  fail "scheduled pg_dump does not mount the backup directory"
fi
if ! grep -q 'show_log "$dump_log" --hide-endpoint' "$backup_workflow"; then
  fail "scheduled supabase backup does not hide the dump endpoint in logs"
fi
if grep -q 'cat prod-pre-migration' "$backup_workflow" || grep -q 'cat "$final"' "$backup_workflow"; then
  fail "scheduled supabase backup prints a dump"
fi
backup_prepare_line="$(grep -n 'prod_backup_prepare' "$backup_workflow" | head -1 | cut -d: -f1)"
backup_commit_line="$(grep -n 'prod_backup_commit' "$backup_workflow" | head -1 | cut -d: -f1)"
backup_ship_line="$(grep -n 'prod_backup_ship_to_vps' "$backup_workflow" | head -1 | cut -d: -f1)"
if [ -z "$backup_prepare_line" ] || [ -z "$backup_commit_line" ] || [ -z "$backup_ship_line" ]; then
  fail "could not find prepare, commit, or ship in the scheduled backup workflow"
fi
if [ "$backup_prepare_line" -ge "$backup_commit_line" ] || [ "$backup_commit_line" -ge "$backup_ship_line" ]; then
  fail "scheduled backup is not copied to the VPS after it is committed"
fi
if ! grep -q 'backups/futbolegas-prod' "$doc" || ! grep -q 'pg_restore' "$doc"; then
  fail "prod migration docs do not say where the backup is or how to restore it"
fi
if ! grep -q '10' "$doc" || ! grep -q '700' "$doc" || ! grep -q '600' "$doc"; then
  fail "prod migration docs do not document retention or permissions"
fi
if ! grep -q 'HOBBY_SSH_HOST' "$doc"; then
  fail "prod migration docs do not name the VPS SSH secrets"
fi

ship_file="$(find "$dir" -maxdepth 1 -type f -name "prod-pre-migration-*-${run_id}.dump" | head -n 1)"
if [ -z "$ship_file" ] || [ ! -s "$ship_file" ]; then
  fail "no committed dump available for the ship check"
fi
set +e
ship_err="$(env -u HOBBY_SSH_HOST -u HOBBY_SSH_USER -u HOBBY_SSH_KEY -u HOBBY_SSH_KNOWN_HOSTS \
  bash "$script" ship "$ship_file" 2>&1 >/dev/null)"
ship_code=$?
set -e
if [ "$ship_code" -eq 0 ]; then
  fail "ship accepted missing SSH secrets"
fi
if [[ "$ship_err" != *"HOBBY_SSH_HOST"* ]] || [[ "$ship_err" != *"Migrations were not applied."* ]]; then
  fail "missing SSH secrets did not fail closed"
fi
if [[ "$ship_err" == *"$secret"* ]]; then
  fail "missing SSH secrets printed the dump"
fi

echo "prod-pre-migration-backup tests ok"
