#!/usr/bin/env bash
# The prune keeps the newest PR report, drops QA report artifacts, and does
# not fail the caller when GitHub is unreachable. No live API calls.
set -euo pipefail

root="$(cd "$(dirname "$0")/../.." && pwd)"
py="${root}/.github/scripts/prune_playwright_artifacts.py"
wrapper="${root}/.github/scripts/prune-playwright-artifacts.sh"
pr="${root}/.github/workflows/playwright-pr.yml"
backup="${root}/.github/workflows/supabase-backup.yml"

fail() {
  echo "FAIL: $*" >&2
  exit 1
}

bash -n "$wrapper"
python3 "$py" --self-test

token='ghs_wrapper_token_should_not_appear'
set +e
wrap_out="$(env -u GH_TOKEN -u GITHUB_REPOSITORY bash "$wrapper" 2>&1)"
wrap_code=$?
set -e
if [ "$wrap_code" -ne 0 ]; then
  printf '%s\n' "$wrap_out" >&2
  fail "wrapper failed closed when the token was missing"
fi
if [[ "$wrap_out" != *'::warning::'* ]]; then
  fail "wrapper did not warn when the prune could not run"
fi
if [[ "$wrap_out" == *"$token"* ]]; then
  fail "wrapper printed a token"
fi

if ! grep -q 'prune-playwright-artifacts.sh' "$pr"; then
  fail "Playwright workflow does not prune old report artifacts"
fi
if ! grep -q 'actions: write' "$pr"; then
  fail "Playwright workflow does not request actions: write for the prune"
fi
if ! grep -q 'continue-on-error: true' "$pr"; then
  fail "a prune failure can fail the Playwright job"
fi
if grep -q 'upload-artifact' "$pr"; then
  fail "a Playwright workflow uploads an artifact"
fi
if ! grep -q 'name: supabase-backup' "$backup"; then
  fail "supabase-backup artifact upload is missing"
fi
if grep -q '"supabase-backup":' "$py"; then
  fail "prune allowlist mentions supabase-backup"
fi
if ! grep -q '"playwright-report": 1' "$py" || ! grep -q '"playwright-qa-report": 0' "$py"; then
  fail "prune keep counts are not 1 PR report and 0 QA reports"
fi

python3 - "$pr" <<'PY'
import sys
text = open(sys.argv[1], encoding="utf-8").read()
if "actions: write" not in text or "prune-playwright-artifacts.sh" not in text:
    raise SystemExit("PR test job does not prune with actions: write")
PY

echo "prune-playwright-artifacts tests ok"
