#!/usr/bin/env bash
# The prune keeps the newest PR report, drops QA report artifacts, and does
# not fail the caller when GitHub is unreachable. No live API calls.
set -euo pipefail

root="$(cd "$(dirname "$0")/../.." && pwd)"
py="${root}/.github/scripts/prune_playwright_artifacts.py"
wrapper="${root}/.github/scripts/prune-playwright-artifacts.sh"
pr="${root}/.github/workflows/playwright-pr.yml"
qa="${root}/.github/workflows/playwright-qa.yml"
smoke="${root}/.github/workflows/playwright.yml"
backup="${root}/.github/workflows/supabase-backup.yml"
doc="${root}/docs/qa-vps.md"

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

if ! grep -q 'prune-playwright-artifacts.sh' "$pr" || ! grep -q 'prune-playwright-artifacts.sh' "$qa"; then
  fail "Playwright workflows do not prune old report artifacts"
fi
if ! grep -q 'actions: write' "$pr" || ! grep -q 'actions: write' "$qa"; then
  fail "Playwright workflows do not request actions: write for the prune"
fi
if ! grep -q 'continue-on-error: true' "$pr" || ! grep -q 'continue-on-error: true' "$qa"; then
  fail "a prune failure can fail the Playwright job"
fi
if grep -q 'upload-artifact' "$pr" "$qa" "$smoke"; then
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
if ! grep -q 'playwright-qa-report' "$doc" || ! grep -q 'qa-tests.example.com' "$doc"; then
  fail "QA docs do not explain the report artifact prune"
fi

# The QA baseline job must not receive actions: write. The test job must.
python3 - "$pr" <<'PY'
import sys
text = open(sys.argv[1], encoding="utf-8").read()
jobs = {}
current = None
buf = []
for line in text.splitlines():
    if line.startswith("  ") and not line.startswith("   ") and line.endswith(":") and line.strip() != "steps:":
        key = line.strip()[:-1]
        if key in ("test", "qa-baseline"):
            if current:
                jobs[current] = "\n".join(buf)
            current = key
            buf = [line]
            continue
    if current:
        if line.startswith("  ") and not line.startswith("   ") and line.endswith(":") and not line.strip().startswith("-"):
            jobs[current] = "\n".join(buf)
            current = None
            buf = []
        else:
            buf.append(line)
if current:
    jobs[current] = "\n".join(buf)
test = jobs.get("test", "")
baseline = jobs.get("qa-baseline", "")
if "actions: write" not in test or "prune-playwright-artifacts.sh" not in test:
    raise SystemExit("PR test job does not prune with actions: write")
if "actions: write" in baseline or "prune-playwright-artifacts.sh" in baseline:
    raise SystemExit("QA baseline job prunes or requests actions: write")
PY

python3 - "$qa" <<'PY'
import sys
text = open(sys.argv[1], encoding="utf-8").read().splitlines()

def job_body(key):
    start = None
    for index, line in enumerate(text):
        if line == f"  {key}:":
            start = index
            break
    if start is None:
        raise SystemExit(f"missing job {key}")
    body = []
    for line in text[start + 1:]:
        if (
            line.startswith("  ")
            and not line.startswith("   ")
            and line.endswith(":")
            and not line.strip().startswith("#")
        ):
            break
        body.append(line)
    return "\n".join(body)

deploy = job_body("deploy")
promotion = job_body("promotion-test")
for label, body in (("deploy", deploy), ("promotion-test", promotion)):
    if "actions: write" not in body or "prune-playwright-artifacts.sh" not in body:
        raise SystemExit(f"{label} does not prune with actions: write")
if "packages: write" not in deploy:
    raise SystemExit("deploy job lost packages: write")
if "packages: write" in promotion:
    raise SystemExit("promotion-test job requests packages: write")
PY

echo "prune-playwright-artifacts tests ok"
