#!/bin/bash
# Arranca la CLI contra el stack local. Los env(SUPABASE_AUTH_EXTERNAL_GOOGLE_*)
# de config.toml tienen que existir. Si no hay credenciales reales, estos
# valores solo dejan que GoTrue arranque: no autentican contra Google.
set -euo pipefail
cd "$(dirname "$0")/.."
export SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID="${SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID:-local-dev-google-client}"
export SUPABASE_AUTH_EXTERNAL_GOOGLE_SECRET="${SUPABASE_AUTH_EXTERNAL_GOOGLE_SECRET:-local-dev-google-secret}"
export SUPABASE_AUTH_SITE_URL="${SUPABASE_AUTH_SITE_URL:-http://localhost:6300}"
export SUPABASE_AUTH_REDIRECT_WILDCARD="${SUPABASE_AUTH_REDIRECT_WILDCARD:-${SUPABASE_AUTH_SITE_URL}/**}"
root="$(cd "$(dirname "$0")/.." && pwd)"
bash "${root}/.github/scripts/install-docker-loopback-shim.sh"
shim_dir="${FUTBOLEGAS_DOCKER_SHIM_DIR:-${RUNNER_TEMP:-${XDG_CACHE_HOME:-$HOME/.cache}}/futbolegas-docker-shim}"
# shellcheck disable=SC1091
source "${shim_dir}/env.sh"
exec supabase "$@"
