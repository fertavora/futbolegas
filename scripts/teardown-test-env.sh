#!/bin/bash
set -e

echo "🧹 Tearing down test environment..."

# Stop Supabase. The same docker shim used for start/reset has to stay on PATH:
# stop removes containers the CLI created, and a later recreate must not publish
# 0.0.0.0 if stop is followed by another CLI command in this process.
if command -v supabase &> /dev/null; then
    echo "🛑 Stopping Supabase..."
    repo_root="$(cd "$(dirname "$0")/.." && pwd)"
    bash "${repo_root}/.github/scripts/install-docker-loopback-shim.sh"
    shim_dir="${FUTBOLEGAS_DOCKER_SHIM_DIR:-${RUNNER_TEMP:-${XDG_CACHE_HOME:-$HOME/.cache}}/futbolegas-docker-shim}"
    # shellcheck disable=SC1091
    source "${shim_dir}/env.sh"
    supabase stop --no-backup
fi

# Clean up .env.local
if [ -f ".env.local" ]; then
    echo "🗑️  Removing .env.local..."
    rm .env.local
fi

echo "✅ Test environment teardown complete!"
