#!/usr/bin/env bash
# Fetch the QA anon key from the VPS over SSH. Stdout is the key only.
# The caller must mask it. This script never prints the value.
set -euo pipefail

root="$(cd "$(dirname "$0")/../.." && pwd)"
# shellcheck source=.github/scripts/vps-db-tunnel.sh
source "${root}/.github/scripts/vps-db-tunnel.sh"
# shellcheck source=.github/scripts/qa-anon-key.sh
source "${root}/.github/scripts/qa-anon-key.sh"

cleanup() {
  vps_ssh_cleanup
}
trap cleanup EXIT

require_hobby_ssh
vps_ssh_prepare

remote_file='apps/futbolegas-qa/.secrets.env'
tmp="$(mktemp "${RUNNER_TEMP:-/tmp}/qa-anon.XXXXXX")"
chmod 600 "$tmp"
# Copy the dotenv file, parse locally, then delete both copies' contents from disk.
if ! run_vps_ssh "test -f \"\$HOME/${remote_file}\""; then
  rm -f "$tmp"
  echo "QA secrets file is missing on the VPS. The value was not printed." >&2
  exit 1
fi
run_vps_ssh "cat \"\$HOME/${remote_file}\"" >"$tmp"
key="$(qa_anon_key_from_file "$tmp")"
rm -f "$tmp"
printf '%s' "$key"
