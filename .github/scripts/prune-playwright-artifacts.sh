#!/usr/bin/env bash
# Best-effort prune of Playwright Actions artifacts.
# Exits 0 even when the API call fails, so a test job is not marked red.
# Does not print GH_TOKEN. Does not delete supabase-backup or production dumps.
set -u

root="$(cd "$(dirname "$0")" && pwd)"
if ! command -v python3 >/dev/null 2>&1; then
  echo "::warning::python3 is missing. Old Playwright artifacts were not deleted. Tests were not failed for this."
  exit 0
fi

set +e
python3 "${root}/prune_playwright_artifacts.py"
status=$?
set -e
if [ "$status" -ne 0 ]; then
  echo "::warning::Could not delete old Playwright artifacts (exit ${status}). Tests were not failed for this."
  exit 0
fi
