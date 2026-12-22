#!/usr/bin/env bash
# Guard: local scripts never run against a linked remote.
# Production db push is only .github/workflows/prod-migrations.yml.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
REF_FILE="$ROOT/supabase/.temp/project-ref"

if [[ -f "$REF_FILE" ]] && [[ -s "$REF_FILE" ]]; then
  echo "❌ Refusing to continue: this repo is linked to a remote Supabase project ($(tr -d '[:space:]' < "$REF_FILE"))."
  echo "   Local scripts stay on the Docker database. Production is .github/workflows/prod-migrations.yml on main."
  echo "   Unlink first: supabase unlink"
  exit 1
fi
