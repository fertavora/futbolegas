#!/usr/bin/env bash
# Apply supabase/migrations to a VPS-local Postgres through an SSH tunnel.
# Usage: apply-vps-migrations.sh qa|demo
# Does not seed. Does not print passwords or database URLs.
set -euo pipefail

target="${1:-}"
root="$(cd "$(dirname "$0")/../.." && pwd)"
# shellcheck source=.github/scripts/prod-migration-lib.sh
source "${root}/.github/scripts/prod-migration-lib.sh"
# shellcheck source=.github/scripts/vps-db-tunnel.sh
source "${root}/.github/scripts/vps-db-tunnel.sh"

cleanup() {
  vps_ssh_cleanup
}
trap cleanup EXIT

case "$target" in
  qa)
    port_name=QA_DB_PORT
    password_name=QA_DB_PASSWORD
    local_port=15432
    label=QA
    ;;
  demo)
    port_name=DEMO_DB_PORT
    password_name=DEMO_DB_PASSWORD
    local_port=15433
    label=demo
    ;;
  *)
    echo "usage: apply-vps-migrations.sh qa|demo" >&2
    exit 2
    ;;
esac

require_vps_db "$port_name" "$password_name"
remote_port="${!port_name}"
password="${!password_name}"

if ! command -v supabase >/dev/null 2>&1; then
  echo "supabase CLI is required. ${label} was not migrated." >&2
  exit 1
fi

open_vps_db_tunnel "$local_port" "$remote_port"
db_url="$(vps_db_url "$password" "$local_port")"

umask 077
dry_log="$(mktemp)"
set +e
supabase db push \
  --dry-run \
  --skip-vault \
  --agent=no \
  --output-format text \
  --db-url="$db_url" \
  >"$dry_log" 2>&1
dry_status=$?
set -e
show_log "$dry_log"
if [ "$dry_status" -ne 0 ]; then
  echo "supabase db push --dry-run failed (exit ${dry_status}). ${label} was not migrated." >&2
  exit "$dry_status"
fi
pending="$(classify_vps_dry_run "$dry_log")"
files="$(list_pending_migrations "$dry_log")"
{
  echo "## ${label} migration dry-run"
  echo
  echo "Pending migrations: ${pending}"
  echo
  if [ -n "$files" ]; then
    echo '```'
    printf '%s\n' "$files"
    echo '```'
    echo
  fi
} >> "${GITHUB_STEP_SUMMARY:-/dev/null}"

apply_log="$(mktemp)"
set +e
supabase db push \
  --yes \
  --skip-vault \
  --agent=no \
  --output-format text \
  --db-url="$db_url" \
  >"$apply_log" 2>&1
apply_status=$?
set -e
show_log "$apply_log"
if [ "$apply_status" -ne 0 ]; then
  echo "supabase db push failed (exit ${apply_status}). ${label} was not migrated." >&2
  exit "$apply_status"
fi
echo "${label} migrations are applied."
