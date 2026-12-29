#!/usr/bin/env bash
# Guard: local scripts never run against a linked remote.
# Remote db push is only the QA and release workflows.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
REF_FILE="$ROOT/supabase/.temp/project-ref"

if [[ -f "$REF_FILE" ]] && [[ -s "$REF_FILE" ]]; then
  echo "❌ Refusing to continue: this repo is linked to a remote Supabase project ($(tr -d '[:space:]' < "$REF_FILE"))."
  echo "   Local scripts stay on the Docker database. QA is .github/workflows/qa-migrations.yml on develop. Production is .github/workflows/release.yml on main."
  echo "   Unlink first: supabase unlink"
  exit 1
fi
