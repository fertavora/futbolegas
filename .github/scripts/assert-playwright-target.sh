#!/usr/bin/env bash
# CI Playwright may target only the QA app or the PR dev server on this VPS.
# Any other BASE_URL, including production and Vercel, is refused.
# This script does not print URLs or secret values.
set -euo pipefail

case "${BASE_URL:-}" in
  http://127.0.0.1:6310|http://localhost:6310|https://qa.example.com)
    ;;
  *)
    echo "Refusing to run Playwright. BASE_URL must be the QA app or the local PR dev server." >&2
    exit 1
    ;;
esac

case "${NEXT_PUBLIC_SUPABASE_URL:-}" in
  http://127.0.0.1:54421|http://localhost:54421|https://supabase-qa.example.com)
    ;;
  *)
    echo "Refusing to run Playwright. Supabase must be the QA API or the local API." >&2
    exit 1
    ;;
esac

if [ -n "${VERCEL_AUTOMATION_BYPASS_SECRET+x}" ]; then
  echo "Refusing to run Playwright while VERCEL_AUTOMATION_BYPASS_SECRET is set." >&2
  exit 1
fi
