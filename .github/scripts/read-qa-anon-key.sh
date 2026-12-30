#!/usr/bin/env bash
# Fetch ONLY QA_SUPABASE_ANON_KEY from the VPS over SSH.
# The rest of ~/apps/futbolegas-qa/.secrets.env stays on the VPS.
# Stdout is the key only. The caller must mask it. Never print the value.
set -euo pipefail

root="$(cd "$(dirname "$0")/../.." && pwd)"
# shellcheck source=.github/scripts/vps-db-tunnel.sh
source "${root}/.github/scripts/vps-db-tunnel.sh"

cleanup() {
  vps_ssh_cleanup
}
trap cleanup EXIT

strip_qa_anon_key() {
  local raw="$1"
  raw="${raw//$'\r'/}"
  raw="${raw#"${raw%%[![:space:]]*}"}"
  raw="${raw%"${raw##*[![:space:]]}"}"
  if [ "${#raw}" -ge 2 ]; then
    local first="${raw:0:1}"
    local last="${raw: -1}"
    if { [ "$first" = '"' ] && [ "$last" = '"' ]; } || { [ "$first" = "'" ] && [ "$last" = "'" ]; }; then
      raw="${raw:1:${#raw}-2}"
    fi
  fi
  printf '%s' "$raw"
}

if [ "${1:-}" = "--strip" ]; then
  strip_qa_anon_key "${2:-}"
  exit 0
fi

require_hobby_ssh
vps_ssh_prepare

remote_file='apps/futbolegas-qa/.secrets.env'
if ! run_vps_ssh "test -f \"\$HOME/${remote_file}\""; then
  echo "QA secrets file is missing on the VPS. The value was not printed." >&2
  exit 1
fi

# Extract a single assignment on the VPS. Do not cat the dotenv file.
raw="$(
  run_vps_ssh "sed -n 's/^QA_SUPABASE_ANON_KEY=//p' \"\$HOME/${remote_file}\""
)"
key="$(strip_qa_anon_key "$raw")"
if [ -z "$key" ]; then
  echo "QA_SUPABASE_ANON_KEY is missing or empty on the VPS. The value was not printed." >&2
  exit 1
fi
printf '%s' "$key"
