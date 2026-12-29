#!/usr/bin/env bash
# Production deploy of one Vercel project with pull / build / deploy --prebuilt.
# Usage: deploy-vercel-prod.sh <project-id> <label>
# Does not print tokens.
set -euo pipefail

project_id="${1:-}"
label="${2:-project}"

if [ -z "${VERCEL_TOKEN:-}" ]; then
  echo "Missing VERCEL_TOKEN. The value was not printed." >&2
  exit 1
fi
if [ -z "${VERCEL_ORG_ID:-}" ]; then
  echo "Missing VERCEL_ORG_ID. The value was not printed." >&2
  exit 1
fi
if [ -z "$project_id" ]; then
  echo "Missing Vercel project id for ${label}. The value was not printed." >&2
  exit 1
fi
if ! [[ "$project_id" =~ ^prj_[A-Za-z0-9]+$ ]]; then
  echo "Vercel project id for ${label} must look like prj_…. The value was not printed." >&2
  exit 1
fi
if ! command -v vercel >/dev/null 2>&1; then
  echo "vercel CLI is required to deploy ${label}." >&2
  exit 1
fi

export VERCEL_ORG_ID
export VERCEL_PROJECT_ID="$project_id"

rm -rf .vercel
echo "Pulling production settings for ${label}."
vercel pull --yes --environment=production --token="$VERCEL_TOKEN"
echo "Building ${label}."
vercel build --prod --token="$VERCEL_TOKEN"
echo "Deploying ${label} to production."
url="$(vercel deploy --prebuilt --prod --token="$VERCEL_TOKEN")"
echo "${label} production deployment: ${url}"
if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then
  {
    echo "## ${label}"
    echo
    echo "${url}"
    echo
  } >> "$GITHUB_STEP_SUMMARY"
fi
