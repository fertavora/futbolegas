#!/usr/bin/env bash
# Reload the demo seed on the VPS after demo migrations. Fails loudly.
set -euo pipefail

root="$(cd "$(dirname "$0")/../.." && pwd)"
# shellcheck source=.github/scripts/vps-db-tunnel.sh
source "${root}/.github/scripts/vps-db-tunnel.sh"

cleanup() {
  vps_ssh_cleanup
}
trap cleanup EXIT

require_hobby_ssh
echo "Running ~/apps/futbolegas-demo/reset-demo.sh on the VPS."
if ! run_vps_ssh 'bash "$HOME/apps/futbolegas-demo/reset-demo.sh"'; then
  echo "reset-demo.sh failed. The demo seed was not reloaded." >&2
  exit 1
fi
echo "Demo seed reloaded."
