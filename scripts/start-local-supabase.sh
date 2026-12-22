#!/usr/bin/env bash
# Start local Supabase with every published port on 127.0.0.1.
#
# `supabase start` runs `docker create -p <host>:<container>`. On Docker 29
# that form listens on 0.0.0.0 and [::]. The docker shim
# (install-docker-loopback-shim.sh) rewrites those publishes to 127.0.0.1
# before create. Do not pass a custom --network-id: Postgres 15 `db reset`
# recreates the database container on the project network, and a different
# network leaves storage unable to resolve it. This script installs the shim
# when the caller has not already put it on PATH.
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
if ! command -v supabase >/dev/null 2>&1; then
  echo "supabase CLI is not on PATH." >&2
  exit 1
fi

bash "${root}/.github/scripts/install-docker-loopback-shim.sh"
shim_dir="${FUTBOLEGAS_DOCKER_SHIM_DIR:-${RUNNER_TEMP:-${XDG_CACHE_HOME:-$HOME/.cache}}/futbolegas-docker-shim}"
# shellcheck disable=SC1091
source "${shim_dir}/env.sh"

export SUPABASE_AUTH_SITE_URL="${SUPABASE_AUTH_SITE_URL:-http://localhost:6300}"
export SUPABASE_AUTH_REDIRECT_WILDCARD="${SUPABASE_AUTH_REDIRECT_WILDCARD:-${SUPABASE_AUTH_SITE_URL}/**}"

# The PR job drops Studio, analytics, imgproxy, edge runtime, realtime and
# mailpit. `db reset` tolerates those containers being absent. A laptop
# leaves SUPABASE_START_EXCLUDE empty and starts the full stack.
start_args=()
if [ -n "${SUPABASE_START_EXCLUDE:-}" ]; then
  start_args+=(--exclude "$SUPABASE_START_EXCLUDE")
fi
# Bash 3.2 (macOS /bin/bash) with `set -u` treats "${array[@]}" as unbound
# when the array is empty. Bash 4.4+ expands it to nothing. ${#array[@]} is
# safe on both, so only expand the array when it has elements.
if [ "${#start_args[@]}" -gt 0 ]; then
  supabase start "${start_args[@]}"
else
  supabase start
fi

if [ -n "${GITHUB_ACTIONS:-}" ] || command -v ss >/dev/null 2>&1; then
  if ! bash "${root}/.github/scripts/assert-supabase-loopback.sh"; then
    supabase stop --no-backup || true
    exit 1
  fi
fi
