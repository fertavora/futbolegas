#!/usr/bin/env bash
# Parser, hook, and doc checks for the production migration workflow.
# Does not connect to Supabase or Vercel.
set -euo pipefail

root="$(cd "$(dirname "$0")/../.." && pwd)"
lib="${root}/.github/scripts/prod-migration-lib.sh"
workflow="${root}/.github/workflows/release.yml"
qa_workflow="${root}/.github/workflows/qa-migrations.yml"
doc="${root}/docs/prod-migrations.md"
env_doc="${root}/docs/environments.md"

fail() {
  echo "FAIL: $*" >&2
  exit 1
}

assert_eq() {
  local name="$1" expected="$2" actual="$3"
  if [ "$expected" != "$actual" ]; then
    echo "FAIL: ${name}" >&2
    echo "expected: ${expected}" >&2
    echo "actual:   ${actual}" >&2
    exit 1
  fi
}

bash -n "$lib"
bash -n "${root}/.github/scripts/vercel-ignore-build.sh"
bash -n "$0"

classify() {
  bash "$lib" classify "$1"
}

tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

cat >"${tmp}/pending" <<'EOF'
Target: project Example (abcdefghijklmnopqrst) · production
DRY RUN: migrations will *not* be pushed to the database.
Would push these migrations:
 • 20261204140000_objeciones_nivel.sql
Finished supabase db push.
EOF

cat >"${tmp}/uptodate" <<'EOF'
Target: project Example (abcdefghijklmnopqrst) · production
DRY RUN: migrations will *not* be pushed to the database.
Remote database is up to date.
EOF

cat >"${tmp}/local" <<'EOF'
Target: local stack (127.0.0.1:55422)
DRY RUN: migrations will *not* be pushed to the database.
Local database is up to date.
EOF

cat >"${tmp}/seed" <<'EOF'
Target: project Example (abcdefghijklmnopqrst) · production
DRY RUN: migrations will *not* be pushed to the database.
Would push these migrations:
 • 20261204140000_objeciones_nivel.sql
Would seed these files:
 • supabase/seed.sql
EOF

cat >"${tmp}/notarget" <<'EOF'
DRY RUN: migrations will *not* be pushed to the database.
Remote database is up to date.
EOF

cat >"${tmp}/both" <<'EOF'
Target: project Example (abcdefghijklmnopqrst) · production
DRY RUN: migrations will *not* be pushed to the database.
Would push these migrations:
 • 20261204140000_objeciones_nivel.sql
Remote database is up to date.
EOF

assert_eq "pending log" "true" "$(classify "${tmp}/pending")"
assert_eq "pending file list" "20261204140000_objeciones_nivel.sql" "$(bash "$lib" list-pending "${tmp}/pending")"
assert_eq "up to date log" "false" "$(classify "${tmp}/uptodate")"

cat >"${tmp}/pooler-pending" <<'EOF'
Target: custom Postgres (aws-0-eu-west-3.pooler.supabase.com:5432)
DRY RUN: migrations will *not* be pushed to the database.
Would push these migrations:
 • 20261204140000_objeciones_nivel.sql
Finished supabase db push.
EOF
cat >"${tmp}/pooler-uptodate" <<'EOF'
Target: custom Postgres (aws-0-eu-west-3.pooler.supabase.com:5432)
DRY RUN: migrations will *not* be pushed to the database.
Remote database is up to date.
EOF
assert_eq "pooler pending log" "true" "$(classify "${tmp}/pooler-pending")"
assert_eq "pooler up to date log" "false" "$(classify "${tmp}/pooler-uptodate")"

cat >"${tmp}/vps-pending" <<'EOF'
Target: custom Postgres (127.0.0.1:15432)
DRY RUN: migrations will *not* be pushed to the database.
Would push these migrations:
 • 20261204140000_objeciones_nivel.sql
Finished supabase db push.
EOF
cat >"${tmp}/vps-uptodate" <<'EOF'
Target: custom Postgres (127.0.0.1:15432)
DRY RUN: migrations will *not* be pushed to the database.
Remote database is up to date.
EOF
assert_eq "vps pending log" "true" "$(bash "$lib" classify-vps "${tmp}/vps-pending")"
assert_eq "vps up to date log" "false" "$(bash "$lib" classify-vps "${tmp}/vps-uptodate")"
if bash "$lib" classify-vps "${tmp}/pending" >/dev/null 2>"${tmp}/vps-hosted.err"; then
  fail "classify-vps accepted a hosted project dry-run"
fi

for name in local seed notarget both; do
  if classify "${tmp}/${name}" >/dev/null 2>"${tmp}/${name}.err"; then
    fail "classify should reject ${name}"
  fi
done

secret='s3cret-db-password'
printf 'connected with %s\n' "$secret" >"${tmp}/leak"
set +e
leak_err="$(SUPABASE_DB_PASSWORD="$secret" bash "$lib" show-log "${tmp}/leak" 2>&1 >/dev/null)"
leak_code=$?
set -e
if [ "$leak_code" -eq 0 ]; then
  fail "show-log printed a log that contains the database password"
fi
if [[ "$leak_err" == *"$secret"* ]]; then
  fail "show-log error included the database password"
fi

set +e
ref_err="$(
  SUPABASE_ACCESS_TOKEN=tok \
    SUPABASE_DB_PASSWORD=pw \
    SUPABASE_PROJECT_REF='not-a-ref' \
    bash -c 'set -euo pipefail; source "$1"; require_supabase' _ "$lib" 2>&1
)"
ref_code=$?
set -e
if [ "$ref_code" -eq 0 ]; then
  fail "require_supabase accepted a ref that is not 20 lowercase letters"
fi
if [[ "$ref_err" == *'not-a-ref'* ]]; then
  fail "require_supabase printed the rejected project ref"
fi

set +e
main_err="$(
  GITHUB_REF=refs/heads/develop \
    bash -c 'set -euo pipefail; source "$1"; require_main' _ "$lib" 2>&1
)"
main_code=$?
set -e
if [ "$main_code" -eq 0 ]; then
  fail "require_main accepted develop"
fi
if [[ "$main_err" != *'refs/heads/develop'* ]]; then
  fail "require_main should name the rejected ref"
fi

set +e
hook_err="$(
  VERCEL_DEPLOY_HOOK_PROD='http://127.0.0.1/hooks/hook-secret-token' \
    bash -c 'set -euo pipefail; source "$1"; trigger_hook' _ "$lib" 2>&1
)"
hook_code=$?
set -e
if [ "$hook_code" -eq 0 ]; then
  fail "trigger_hook accepted an http URL"
fi
if [[ "$hook_err" == *'hook-secret-token'* ]]; then
  fail "trigger_hook printed the hook URL"
fi

# Started in this shell, not in a command substitution: a background job
# inside $() is waited on and the request never gets sent.
serve_one() {
  local mode="$1"
  local portfile="$2"
  python3 - "$portfile" "$mode" <<'PY' &
import sys
from http.server import BaseHTTPRequestHandler, HTTPServer
portfile, mode = sys.argv[1], sys.argv[2]
class Handler(BaseHTTPRequestHandler):
    def do_POST(self):
        length = int(self.headers.get("Content-Length", "0") or "0")
        if length:
            self.rfile.read(length)
        if mode == "ok":
            body = b'{"job":{"id":"job_test","state":"PENDING"}}'
            self.send_response(201)
        else:
            body = b'{"error":"nope"}'
            self.send_response(500)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)
    def log_message(self, fmt, *args):
        return
httpd = HTTPServer(("127.0.0.1", 0), Handler)
with open(portfile, "w", encoding="utf-8") as handle:
    handle.write(str(httpd.server_address[1]))
httpd.handle_request()
PY
  server_pid=$!
}

wait_port() {
  local portfile="$1"
  local i
  for i in $(seq 1 50); do
    if [ -s "$portfile" ]; then
      cat "$portfile"
      return 0
    fi
    sleep 0.05
  done
  fail "local hook server did not start"
}

portfile="$(mktemp)"
serve_one ok "$portfile"
pid="$server_pid"
port="$(wait_port "$portfile")"
set +e
hook_out="$(
  VERCEL_DEPLOY_HOOK_PROD="http://127.0.0.1:${port}/hooks/hook-secret-token" \
    bash -c 'set -euo pipefail; source "$1"; post_hook_url' _ "$lib" 2>"${tmp}/hook-ok.err"
)"
hook_code=$?
set -e
wait "$pid" || true
if [ "$hook_code" -ne 0 ]; then
  fail "post_hook_url rejected a 201 response"
fi
assert_eq "hook job id" "Vercel deploy hook accepted (HTTP 201, job job_test)." "$hook_out"
if [[ "$hook_out" == *'hook-secret-token'* ]] || [[ "$(cat "${tmp}/hook-ok.err")" == *'hook-secret-token'* ]]; then
  fail "post_hook_url printed the hook URL"
fi

: >"$portfile"
serve_one fail "$portfile"
pid="$server_pid"
port="$(wait_port "$portfile")"
set +e
hook_err="$(
  VERCEL_DEPLOY_HOOK_PROD="http://127.0.0.1:${port}/hooks/hook-secret-token" \
    bash -c 'set -euo pipefail; source "$1"; post_hook_url' _ "$lib" 2>&1
)"
hook_code=$?
set -e
wait "$pid" || true
if [ "$hook_code" -eq 0 ]; then
  fail "post_hook_url accepted HTTP 500"
fi
if [[ "$hook_err" != *'HTTP 500'* ]]; then
  fail "post_hook_url should report HTTP 500"
fi
if [[ "$hook_err" == *'hook-secret-token'* ]]; then
  fail "post_hook_url printed the hook URL on failure"
fi

extract_block() {
  local marker="$1"
  awk -v start="<!-- repair-set:${marker} -->" -v end="<!-- /repair-set:${marker} -->" '
    $0 == start { grab = 1; next }
    $0 == end { grab = 0 }
    grab { print }
  ' "$doc"
}

extract_versions() {
  grep -oE '[0-9]{14}'
}

mapfile -t repo_versions < <(find "${root}/supabase/migrations" -maxdepth 1 -type f -name '*.sql' -printf '%f\n' | sed -E 's/_.*//' | sort)
if [ "${#repo_versions[@]}" -eq 0 ]; then
  fail "no migration files found"
fi

mapfile -t doc_all < <(extract_block all | extract_versions)
mapfile -t doc_without < <(extract_block without-objeciones | extract_versions)

all_joined="$(printf '%s\n' "${doc_all[@]}")"
repo_joined="$(printf '%s\n' "${repo_versions[@]}")"
assert_eq "repair-set all matches supabase/migrations" "$repo_joined" "$all_joined"

expected_without="$(printf '%s\n' "${repo_versions[@]}" | grep -v '^20261204140000$' || true)"
without_joined="$(printf '%s\n' "${doc_without[@]}")"
assert_eq "repair-set without objeciones" "$expected_without" "$without_joined"

for marker in all without-objeciones; do
  block="$(extract_block "$marker")"
  if [[ "$block" != *'supabase migration repair'* ]] || [[ "$block" != *'--status applied'* ]] || [[ "$block" != *'--yes'* ]] || [[ "$block" != *'--remote="$SUPABASE_PROJECT_REF"'* ]]; then
    fail "repair-set ${marker} is missing repair flags"
  fi
  if [[ "$block" == *'--linked'* ]] || [[ "$block" == *'db push'* ]] || [[ "$block" == *'db reset'* ]]; then
    fail "repair-set ${marker} contains a command that would apply or reset SQL"
  fi
done

extract_command() {
  local marker="$1"
  awk -v start="# prod-migration-command: ${marker}" -v end="# /prod-migration-command" '
    $0 ~ start { grab = 1; next }
    grab && $0 ~ end { grab = 0 }
    grab { print }
  ' "$workflow"
}

dry="$(extract_command dry-run)"
apply="$(extract_command apply)"
if [[ "$dry" != *'--dry-run'* ]] || [[ "$dry" != *'--remote='* ]] || [[ "$dry" != *'--skip-vault'* ]]; then
  fail "dry-run command is missing flags"
fi
if [[ "$dry" != *'prod_pooler_db_url'* ]] || [[ "$dry" == *'--remote="$SUPABASE_PROJECT_REF"'* ]]; then
  fail "dry-run does not use the session pooler db-url"
fi
if [[ "$dry" == *'--yes'* ]] || [[ "$dry" == *'--include-seed'* ]] || [[ "$dry" == *'--include-all'* ]]; then
  fail "dry-run command has a write flag"
fi
if [[ "$apply" != *'--yes'* ]] || [[ "$apply" != *'--remote='* ]] || [[ "$apply" != *'--skip-vault'* ]]; then
  fail "apply command is missing flags"
fi
if [[ "$apply" != *'prod_pooler_db_url'* ]] || [[ "$apply" == *'--remote="$SUPABASE_PROJECT_REF"'* ]]; then
  fail "apply does not use the session pooler db-url"
fi
if [[ "$apply" == *'--dry-run'* ]] || [[ "$apply" == *'--include-seed'* ]] || [[ "$apply" == *'--include-all'* ]]; then
  fail "apply command has the wrong flags"
fi
if grep -q 'set -x' "$workflow"; then
  fail "workflow enables xtrace"
fi
if ! grep -Eq '^[[:space:]]*environment: production$' "$workflow"; then
  fail "release workflow must use the production GitHub environment"
fi
if ! grep -q 'workflow_dispatch:' "$workflow"; then
  fail "release workflow is missing workflow_dispatch"
fi
if ! grep -q 'group: production-release$' "$workflow"; then
  fail "concurrency group is not production-release"
fi
if ! grep -q 'branches: \[main\]' "$workflow"; then
  fail "workflow is not limited to pushes on main"
fi
if ! grep -q 'runs-on: ubuntu-latest' "$workflow" || grep -q 'self-hosted' "$workflow"; then
  fail "release workflow must run on GitHub-hosted ubuntu-latest"
fi
if [ ! -f "$qa_workflow" ]; then
  fail "QA migrations workflow is missing"
fi
if ! grep -q 'branches: \[develop\]' "$qa_workflow"; then
  fail "QA workflow is not limited to pushes on develop"
fi
if ! grep -q 'workflow_dispatch:' "$qa_workflow"; then
  fail "QA workflow is missing workflow_dispatch"
fi
if ! grep -Eq '^[[:space:]]*environment: qa$' "$qa_workflow"; then
  fail "QA workflow must use the qa GitHub environment"
fi
if ! grep -q 'group: qa-migrations$' "$qa_workflow"; then
  fail "QA concurrency group is not qa-migrations"
fi
if ! grep -q -- '--db-url=' "${root}/.github/scripts/apply-vps-migrations.sh"; then
  fail "VPS migrations do not use supabase db push --db-url"
fi
if grep -q 'self-hosted' "$qa_workflow"; then
  fail "QA workflow must not use a self-hosted runner"
fi
if ! grep -q 'ghcr.io/fertavora/futbolegas-qa-web' "$qa_workflow"; then
  fail "QA workflow does not publish the QA web image"
fi
if ! grep -q 'packages: write' "$qa_workflow"; then
  fail "QA workflow is missing packages: write"
fi
if grep -q 'docker system prune\|docker image prune' "$qa_workflow" "${root}/.github/scripts/deploy-qa-web.sh"; then
  fail "QA deploy must not prune Docker"
fi
if ! grep -q '127.0.0.1:3210' "${root}/deploy/qa/docker-compose.yml"; then
  fail "QA compose does not publish 127.0.0.1:3210"
fi
if ! grep -q 'PLAYER_TEST_AUTH=1' "${root}/.github/scripts/deploy-qa-web.sh"; then
  fail "QA deploy does not write PLAYER_TEST_AUTH=1 into the runtime env"
fi
if grep -q 'PLAYER_TEST_AUTH' "${root}/.github/scripts/deploy-vercel-prod.sh" "$workflow" "${root}/.github/scripts/reset-demo-db.sh"; then
  fail "production or demo deploy must not enable PLAYER_TEST_AUTH"
fi
if ! grep -q 'apply-vps-migrations.sh qa' "$qa_workflow"; then
  fail "QA workflow no longer applies QA migrations through the tunnel"
fi
if ! grep -q 'NEXT_PUBLIC_REGISTRO_CERRADO=true' "$qa_workflow"; then
  fail "QA image build does not close registration"
fi
if ! grep -q 'ARG NEXT_PUBLIC_REGISTRO_CERRADO=' "${root}/Dockerfile" \
  || ! grep -q 'NEXT_PUBLIC_REGISTRO_CERRADO=$NEXT_PUBLIC_REGISTRO_CERRADO' "${root}/Dockerfile"; then
  fail "Dockerfile does not accept NEXT_PUBLIC_REGISTRO_CERRADO at build time"
fi
if grep -q 'NEXT_PUBLIC_REGISTRO_CERRADO' "$workflow" "${root}/.github/scripts/deploy-vercel-prod.sh"; then
  fail "production deploy must not set the QA registration flag"
fi
if grep -q 'upload-artifact' "$workflow"; then
  fail "workflow still uploads the pre-migration backup"
fi
if grep -q 'retention-days:' "$workflow"; then
  fail "workflow still sets an artifact retention for the pre-migration backup"
fi
if grep -q 'cat prod-pre-migration' "$workflow"; then
  fail "workflow prints the database dump"
fi
if ! grep -q -- '--file=".prod-pre-migration-${GITHUB_RUN_ID}.partial"' "$workflow"; then
  fail "pg_dump does not write a file outside the workspace"
fi
if grep -q 'db\.\${SUPABASE_PROJECT_REF}\.supabase\.co' "$workflow"; then
  fail "pg_dump still targets the IPv6 direct host"
fi
if ! grep -q 'SUPABASE_DB_HOST' "$workflow"; then
  fail "pg_dump does not use the session pooler host secret"
fi
if grep -q -- '--remote="$SUPABASE_PROJECT_REF"' "$workflow"; then
  fail "release workflow still connects to production by project ref"
fi
if grep -Eq 'echo .*"\$\{?db_url|echo .*prod_pooler_db_url' "$workflow" "$lib"; then
  fail "workflow or library echoes the production db-url"
fi
pooler_url="$(
  SUPABASE_DB_HOST=aws-0-eu-west-3.pooler.supabase.com \
    SUPABASE_DB_USER=postgres.abcdefghijklmnopqrst \
    SUPABASE_DB_PORT=5432 \
    SUPABASE_DB_NAME=postgres \
    SUPABASE_DB_PASSWORD='p@ss:word/1' \
    bash -c 'set -euo pipefail; source "$1"; prod_pooler_db_url' _ "$lib"
)"
assert_eq "pooler db-url encodes the password" \
  "postgresql://postgres.abcdefghijklmnopqrst:p%40ss%3Aword%2F1@aws-0-eu-west-3.pooler.supabase.com:5432/postgres?sslmode=require" \
  "$pooler_url"
printf 'connected with %s\n' "$pooler_url" >"${tmp}/pooler-url-leak"
sanitized="$(
  SUPABASE_DB_HOST=aws-0-eu-west-3.pooler.supabase.com \
    SUPABASE_DB_USER=postgres.abcdefghijklmnopqrst \
    SUPABASE_DB_PASSWORD='p@ss:word/1' \
    bash -c 'set -euo pipefail; source "$1"; show_prod_log "$2"' _ "$lib" "${tmp}/pooler-url-leak"
)"
if [[ "$sanitized" == *'p@ss:word/1'* ]] || [[ "$sanitized" == *'p%40ss%3Aword%2F1'* ]] || [[ "$sanitized" == *'aws-0-eu-west-3.pooler.supabase.com'* ]]; then
  fail "show_prod_log printed the pooler URL or password"
fi
if ! grep -q 'postgres:15' "$workflow"; then
  fail "pg_dump client is not pinned to the postgres:15 image"
fi
if grep -q 'sudo apt-get' "$workflow"; then
  fail "workflow still uses sudo apt-get"
fi
if ! grep -q '/usr/lib/postgresql/15/bin/pg_dump' "$workflow"; then
  fail "workflow does not call the PostgreSQL 15 pg_dump binary"
fi

pooler_env=(
  SUPABASE_DB_HOST=aws-0-eu-west-1.pooler.supabase.com
  SUPABASE_DB_USER=postgres.abcdefghijklmnopqrst
  SUPABASE_DB_PORT=5432
  SUPABASE_DB_NAME=postgres
  SUPABASE_DB_PASSWORD=pw
)
if ! env "${pooler_env[@]}" bash -c 'set -euo pipefail; source "$1"; require_pg_dump_target' _ "$lib" >/dev/null; then
  fail "require_pg_dump_target rejected a session pooler"
fi
set +e
direct_err="$(
  env SUPABASE_DB_HOST=db.abcdefghijklmnopqrst.supabase.co \
    SUPABASE_DB_USER=postgres.abcdefghijklmnopqrst \
    SUPABASE_DB_PORT=5432 \
    SUPABASE_DB_NAME=postgres \
    SUPABASE_DB_PASSWORD=pw \
    bash -c 'set -euo pipefail; source "$1"; require_pg_dump_target' _ "$lib" 2>&1
)"
direct_code=$?
set -e
if [ "$direct_code" -eq 0 ]; then
  fail "require_pg_dump_target accepted the direct host"
fi
if [[ "$direct_err" == *'db.abcdefghijklmnopqrst.supabase.co'* ]]; then
  fail "require_pg_dump_target printed the direct host"
fi
set +e
port_err="$(
  env SUPABASE_DB_HOST=aws-0-eu-west-1.pooler.supabase.com \
    SUPABASE_DB_USER=postgres \
    SUPABASE_DB_PORT=6543 \
    SUPABASE_DB_NAME=postgres \
    SUPABASE_DB_PASSWORD=pw \
    bash -c 'set -euo pipefail; source "$1"; require_pg_dump_target' _ "$lib" 2>&1
)"
port_code=$?
set -e
if [ "$port_code" -eq 0 ]; then
  fail "require_pg_dump_target accepted the transaction pooler port"
fi
if [[ "$port_err" != *'6543'* ]] || [[ "$port_err" == *'aws-0-eu-west-1.pooler.supabase.com'* ]]; then
  fail "require_pg_dump_target should name port 6543 and not print the host"
fi
printf 'connected to %s\n' 'aws-0-eu-west-1.pooler.supabase.com' >"${tmp}/host-leak"
set +e
host_err="$(
  SUPABASE_DB_HOST='aws-0-eu-west-1.pooler.supabase.com' \
    bash "$lib" show-log "${tmp}/host-leak" --hide-endpoint 2>&1 >/dev/null
)"
host_code=$?
set -e
if [ "$host_code" -eq 0 ]; then
  fail "show-log printed a log that contains the database host"
fi
if [[ "$host_err" == *'aws-0-eu-west-1.pooler.supabase.com'* ]]; then
  fail "show-log error included the database host"
fi
if grep -q 'trigger_hook' "$workflow" || grep -q 'VERCEL_DEPLOY_HOOK_PROD' "$workflow"; then
  fail "release workflow still deploys through the Vercel hook"
fi
if ! grep -q 'deploy-vercel-prod.sh' "$workflow"; then
  fail "release workflow does not deploy with the Vercel CLI helper"
fi
if ! grep -q 'apply-vps-migrations.sh demo' "$workflow"; then
  fail "release workflow does not migrate the demo database"
fi
if ! grep -q 'reset-demo-db.sh' "$workflow"; then
  fail "release workflow does not reload the demo seed"
fi

python3 - "$root/vercel.json" <<'PY'
import json
import sys
doc = json.load(open(sys.argv[1]))
enabled = doc["git"]["deploymentEnabled"]
if enabled != {"main": False, "develop": False}:
    raise SystemExit(f"deploymentEnabled must disable main and develop, got {enabled!r}")
command = doc["ignoreCommand"]
if not command.startswith("bash .github/scripts/vercel-ignore-build.sh "):
    raise SystemExit(f"ignoreCommand must call vercel-ignore-build.sh, got {command!r}")
if "HEAD^" in command or "git diff" in command:
    raise SystemExit("ignoreCommand still diffs against HEAD^")
if "src/" not in command or "components.json" not in command:
    raise SystemExit("ignoreCommand changed")
if doc.get("regions") != ["cdg1"]:
    raise SystemExit("regions changed")
PY

assert_eq "READY" "ready" "$(bash "$lib" classify-vercel-state READY)"
assert_eq "ERROR" "error" "$(bash "$lib" classify-vercel-state ERROR)"
assert_eq "CANCELED" "canceled" "$(bash "$lib" classify-vercel-state CANCELED)"
assert_eq "BUILDING" "building" "$(bash "$lib" classify-vercel-state BUILDING)"
assert_eq "QUEUED keeps waiting" "building" "$(bash "$lib" classify-vercel-state QUEUED)"
assert_eq "none" "none" "$(bash "$lib" classify-vercel-state none)"
assert_eq "empty state is none" "none" "$(bash "$lib" classify-vercel-state '')"

sha="$(printf 'a%.0s' {1..40})"
other_sha="$(printf 'b%.0s' {1..40})"
cat >"${tmp}/deployments.json" <<EOF
{
  "deployments": [
    {
      "uid": "dpl_old",
      "created": 1690000000000,
      "target": "production",
      "readyState": "READY",
      "inspectorUrl": "https://vercel.com/your-vercel-team/futbolegas/dpl_old",
      "meta": {"githubCommitSha": "${sha}"}
    },
    {
      "uid": "dpl_new",
      "created": 1700000005000,
      "target": "production",
      "readyState": "BUILDING",
      "inspectorUrl": "https://vercel.com/your-vercel-team/futbolegas/dpl_new",
      "meta": {"githubCommitSha": "${sha}"}
    },
    {
      "uid": "dpl_preview",
      "created": 1700000009000,
      "target": "preview",
      "readyState": "READY",
      "inspectorUrl": "https://vercel.com/your-vercel-team/futbolegas/dpl_preview",
      "meta": {"githubCommitSha": "${sha}"}
    },
    {
      "uid": "dpl_other",
      "created": 1700000009000,
      "target": "production",
      "readyState": "READY",
      "inspectorUrl": "https://vercel.com/your-vercel-team/futbolegas/dpl_other",
      "meta": {"githubCommitSha": "${other_sha}"}
    }
  ]
}
EOF
field_sep=$'\x1f'
selected="$(bash "$lib" select-vercel-deployment "${tmp}/deployments.json" 1700000000000 "$sha")"
assert_eq "deployment created after the hook" "BUILDING${field_sep}https://vercel.com/your-vercel-team/futbolegas/dpl_new${field_sep}dpl_new${field_sep}1700000005000${field_sep}" "$selected"
selected_old="$(bash "$lib" select-vercel-deployment "${tmp}/deployments.json" 1800000000000 "$sha")"
assert_eq "older deploy of the same SHA is none" "none" "$selected_old"

cat >"${tmp}/deployments-nosha.json" <<EOF
{
  "deployments": [
    {
      "uid": "dpl_match",
      "created": 1700000005000,
      "target": "production",
      "readyState": "BUILDING",
      "inspectorUrl": "https://vercel.com/your-vercel-team/futbolegas/dpl_match",
      "gitSource": {"sha": "${sha}", "type": "github"}
    },
    {
      "uid": "dpl_nosha",
      "created": 1700000009000,
      "target": "production",
      "readyState": "READY",
      "inspectorUrl": "https://vercel.com/your-vercel-team/futbolegas/dpl_nosha"
    }
  ]
}
EOF
selected_sha="$(bash "$lib" select-vercel-deployment "${tmp}/deployments-nosha.json" 1700000000000 "$sha")"
assert_eq "matching SHA wins over a newer deployment with no SHA" "BUILDING" "${selected_sha%%"${field_sep}"*}"
if [[ "$selected_sha" != *"${field_sep}dpl_match${field_sep}"* ]]; then
  fail "matching SHA deployment was not dpl_match"
fi
jq 'del(.deployments[] | select(.uid == "dpl_match"))' "${tmp}/deployments-nosha.json" >"${tmp}/deployments-only-nosha.json"
assert_eq "deployment without a git SHA is ignored" "none" "$(bash "$lib" select-vercel-deployment "${tmp}/deployments-only-nosha.json" 1700000000000 "$sha")"

jq --arg sha "$sha" '
  .deployments = [
    .deployments[]
    | select(.uid == "dpl_new")
    | .readyState = "ERROR"
    | .errorMessage = "build failed"
  ]
' "${tmp}/deployments.json" >"${tmp}/deployments-error.json"
selected_err="$(bash "$lib" select-vercel-deployment "${tmp}/deployments-error.json" 1700000000000 "$sha")"
assert_eq "ERROR deployment is visible" "error" "$(bash "$lib" classify-vercel-state "${selected_err%%"${field_sep}"*}")"

cat >"${tmp}/deployments-null-url.json" <<EOF
{
  "deployments": [
    {
      "uid": "dpl_nullurl",
      "created": 1700000005000,
      "target": "production",
      "readyState": "READY",
      "inspectorUrl": null,
      "meta": {"githubCommitSha": "${sha}"}
    }
  ]
}
EOF
selected_null="$(bash "$lib" select-vercel-deployment "${tmp}/deployments-null-url.json" 1700000000000 "$sha")"
assert_eq "null inspectorUrl keeps the created time" "READY${field_sep}${field_sep}dpl_nullurl${field_sep}1700000005000${field_sep}" "$selected_null"

token='vercel-token-not-a-real-one-xyz'
printf 'Authorization: Bearer %s\n' "$token" >"${tmp}/token-leak"
set +e
token_err="$(VERCEL_TOKEN="$token" bash "$lib" show-log "${tmp}/token-leak" 2>&1 >/dev/null)"
token_code=$?
set -e
if [ "$token_code" -eq 0 ]; then
  fail "show-log printed a log that contains the Vercel token"
fi
if [[ "$token_err" == *"$token"* ]]; then
  fail "show-log error included the Vercel token"
fi

set +e
missing_token_err="$(
  env -u VERCEL_TOKEN bash -c 'set -euo pipefail; source "$1"; require_vercel_token' _ "$lib" 2>&1
)"
missing_token_code=$?
set -e
if [ "$missing_token_code" -eq 0 ]; then
  fail "require_vercel_token succeeded without VERCEL_TOKEN"
fi
if [[ "$missing_token_err" != *'Missing VERCEL_TOKEN'* ]]; then
  fail "require_vercel_token should say the secret is missing"
fi

default_project="$(
  env -u VERCEL_PROJECT_ID bash -c 'set -euo pipefail; source "$1"; require_vercel_project; printf %s "$VERCEL_PROJECT_ID"' _ "$lib"
)"
assert_eq "default Vercel project" "prj_yourvercelprojectid" "$default_project"

set +e
bad_project_err="$(
  VERCEL_PROJECT_ID='not-a-project' \
    bash -c 'set -euo pipefail; source "$1"; require_vercel_project' _ "$lib" 2>&1
)"
bad_project_code=$?
set -e
if [ "$bad_project_code" -eq 0 ]; then
  fail "require_vercel_project accepted a bad id"
fi
if [[ "$bad_project_err" == *'not-a-project'* ]]; then
  fail "require_vercel_project printed the rejected project id"
fi

vercel_pids=()
stop_vercel() {
  local pid
  if [ "${#vercel_pids[@]}" -eq 0 ]; then
    return 0
  fi
  for pid in "${vercel_pids[@]}"; do
    kill "$pid" 2>/dev/null || true
    wait "$pid" 2>/dev/null || true
  done
}
trap 'stop_vercel; rm -rf "$tmp"' EXIT

serve_vercel() {
  local portfile="$1"
  local seqfile="$2"
  python3 - "$portfile" "$seqfile" <<'PY' &
import json, sys
from http.server import BaseHTTPRequestHandler, HTTPServer
portfile, seqfile = sys.argv[1], sys.argv[2]
lines = [json.loads(line) for line in open(seqfile, encoding="utf-8") if line.strip()]
state = {"i": 0}
class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        idx = min(state["i"], len(lines) - 1)
        state["i"] += 1
        item = lines[idx]
        code = int(item.get("code", 200))
        body = json.dumps(item["body"]).encode()
        auth = self.headers.get("Authorization", "")
        with open(seqfile + ".seen", "a", encoding="utf-8") as handle:
            handle.write("bearer\n" if auth.startswith("Bearer ") and len(auth) > 7 else "missing\n")
            handle.write(self.path + "\n")
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)
    def log_message(self, fmt, *args):
        return
httpd = HTTPServer(("127.0.0.1", 0), Handler)
with open(portfile, "w", encoding="utf-8") as handle:
    handle.write(str(httpd.server_address[1]))
httpd.serve_forever()
PY
  server_pid=$!
  vercel_pids+=("$server_pid")
}

hook='https://api.vercel.com/v1/integrations/deploy/hook-secret-token/should-not-leak'
inspector='https://vercel.com/your-vercel-team/futbolegas/dpl_new'

deployment_body() {
  local state="$1"
  local message="${2:-}"
  local url="${3-$inspector}"
  jq -nc \
    --arg sha "$sha" \
    --arg state "$state" \
    --arg message "$message" \
    --arg inspector "$url" \
    '{
      deployments: [
        {
          uid: "dpl_old",
          created: 1690000000000,
          target: "production",
          readyState: "READY",
          inspectorUrl: "https://vercel.com/your-vercel-team/futbolegas/dpl_old",
          meta: {githubCommitSha: $sha}
        },
        {
          uid: "dpl_new",
          created: 1700000005000,
          target: "production",
          readyState: $state,
          inspectorUrl: (if $inspector == "" then null else $inspector end),
          errorMessage: (if $message == "" then null else $message end),
          meta: {githubCommitSha: $sha}
        }
      ],
      pagination: {count: 2, next: null, prev: null}
    }'
}

run_wait() {
  local port="$1"
  local appear_s="$2"
  local total_s="$3"
  set +e
  wait_out="$(
    env -u VERCEL_PROJECT_ID -u VERCEL_TEAM_ID \
      VERCEL_TOKEN="$token" \
      VERCEL_DEPLOY_HOOK_PROD="$hook" \
      VERCEL_API_BASE="http://127.0.0.1:${port}" \
      VERCEL_HOOK_STARTED_MS=1700000000000 \
      VERCEL_CREATED_SKEW_MS=0 \
      VERCEL_POLL_INTERVAL_SEC=0 \
      VERCEL_APPEAR_TIMEOUT_SEC="$appear_s" \
      VERCEL_TOTAL_TIMEOUT_SEC="$total_s" \
      VERCEL_TEAM_SLUG=your-vercel-team \
      VERCEL_RECHECK_MAIN=0 \
      GITHUB_SHA="$sha" \
      bash -c 'set -euo pipefail; source "$1"; wait_for_production_deployment' _ "$lib" \
      2>"${tmp}/wait.err"
  )"
  wait_code=$?
  set -e
}

assert_no_secrets() {
  local where="$1"
  local text="$2"
  if [[ "$text" == *"$token"* ]]; then
    fail "${where} included the Vercel token"
  fi
  if [[ "$text" == *'hook-secret-token'* ]]; then
    fail "${where} included the deploy hook URL"
  fi
}

seqfile="${tmp}/vercel-seq"
portfile="${tmp}/vercel-port"
: >"$seqfile"
jq -nc --argjson body "$(deployment_body READY)" '{code:200, body:$body}' >"$seqfile"
: >"$portfile"
serve_vercel "$portfile" "$seqfile"
vercel_port="$(wait_port "$portfile")"
run_wait "$vercel_port" 5 10
if [ "$wait_code" -ne 0 ]; then
  cat "${tmp}/wait.err" >&2 || true
  fail "wait should succeed when readyState is READY"
fi
if [[ "$wait_out" != *'is READY.'* ]] || [[ "$wait_out" != *"$inspector"* ]]; then
  fail "READY wait did not report the inspector URL"
fi
assert_no_secrets "READY stdout" "$wait_out"
assert_no_secrets "READY stderr" "$(cat "${tmp}/wait.err")"
if [[ "$(cat "${seqfile}.seen")" != *'target=production'* ]] || [[ "$(cat "${seqfile}.seen")" != *'slug=your-vercel-team'* ]]; then
  fail "deployment poll did not ask for production on the team slug"
fi
if [[ "$(cat "${seqfile}.seen")" != *'prj_yourvercelprojectid'* ]]; then
  fail "deployment poll did not use the default project id"
fi
assert_no_secrets "poll request" "$(cat "${seqfile}.seen")"
stop_vercel
vercel_pids=()

: >"$seqfile"
jq -nc --argjson body "$(deployment_body READY "" "")" '{code:200, body:$body}' >"$seqfile"
: >"$portfile"
serve_vercel "$portfile" "$seqfile"
vercel_port="$(wait_port "$portfile")"
run_wait "$vercel_port" 5 10
if [ "$wait_code" -ne 0 ]; then
  cat "${tmp}/wait.err" >&2 || true
  fail "null inspectorUrl should not fail the READY wait"
fi
if [[ "$wait_out" != *'is READY.'* ]] || [[ "$wait_out" != *'did not return a Vercel inspector URL'* ]]; then
  fail "null inspectorUrl should still report READY without an inspector URL"
fi
if [[ "$(cat "${tmp}/wait.err")" == *'had no created time'* ]]; then
  fail "null inspectorUrl collapsed the deployment fields"
fi
stop_vercel
vercel_pids=()

: >"$seqfile"
: >"${seqfile}.seen"
jq -nc --argjson body "$(deployment_body CANCELED 'The Deployment has been canceled because this project was not affected')" '{code:200, body:$body}' >"$seqfile"
: >"$portfile"
serve_vercel "$portfile" "$seqfile"
vercel_port="$(wait_port "$portfile")"
run_wait "$vercel_port" 5 10
if [ "$wait_code" -eq 0 ]; then
  fail "wait succeeded on CANCELED"
fi
if [[ "$(cat "${tmp}/wait.err")" != *'CANCELED'* ]] || [[ "$(cat "${tmp}/wait.err")" != *'ignoreCommand'* ]] || [[ "$(cat "${tmp}/wait.err")" != *"$inspector"* ]]; then
  fail "CANCELED wait should name ignoreCommand and the inspector URL"
fi
assert_no_secrets "CANCELED stderr" "$(cat "${tmp}/wait.err")"
stop_vercel
vercel_pids=()

: >"$seqfile"
jq -nc --argjson body "$(deployment_body ERROR 'build failed')" '{code:200, body:$body}' >"$seqfile"
: >"$portfile"
serve_vercel "$portfile" "$seqfile"
vercel_port="$(wait_port "$portfile")"
run_wait "$vercel_port" 5 10
if [ "$wait_code" -eq 0 ]; then
  fail "wait succeeded on ERROR"
fi
if [[ "$(cat "${tmp}/wait.err")" != *'ended in ERROR'* ]] || [[ "$(cat "${tmp}/wait.err")" != *"$inspector"* ]]; then
  fail "ERROR wait should include the inspector URL"
fi
assert_no_secrets "ERROR stderr" "$(cat "${tmp}/wait.err")"
stop_vercel
vercel_pids=()

: >"$seqfile"
jq -nc '{code:200, body:{deployments:[], pagination:{count:0, next:null, prev:null}}}' >"$seqfile"
: >"$portfile"
serve_vercel "$portfile" "$seqfile"
vercel_port="$(wait_port "$portfile")"
run_wait "$vercel_port" 1 5
if [ "$wait_code" -eq 0 ]; then
  fail "wait succeeded when no deployment appeared"
fi
if [[ "$(cat "${tmp}/wait.err")" != *'appeared within'* ]]; then
  fail "missing deployment should fail because it did not appear"
fi
assert_no_secrets "missing stderr" "$(cat "${tmp}/wait.err")"
stop_vercel
vercel_pids=()

: >"$seqfile"
jq -nc --argjson body "$(deployment_body BUILDING)" '{code:200, body:$body}' >"$seqfile"
: >"$portfile"
serve_vercel "$portfile" "$seqfile"
vercel_port="$(wait_port "$portfile")"
run_wait "$vercel_port" 30 1
if [ "$wait_code" -eq 0 ]; then
  fail "wait succeeded while the deployment was still BUILDING"
fi
if [[ "$(cat "${tmp}/wait.err")" != *'still BUILDING'* ]]; then
  fail "BUILDING past the deadline should time out"
fi
assert_no_secrets "BUILDING stderr" "$(cat "${tmp}/wait.err")"
stop_vercel
vercel_pids=()

deploy_job="$(awk '
  /^  deploy:/ { grab=1 }
  grab && /^  [a-z]/ && !/^  deploy:/ { grab=0 }
  grab { print }
' "$workflow")"
if [[ "$deploy_job" != *'timeout-minutes: 40'* ]]; then
  fail "deploy job timeout is not 40 minutes"
fi
if [[ "$deploy_job" != *'always()'* ]] || [[ "$deploy_job" != *"needs.migrate.result == 'skipped'"* ]]; then
  fail "a release with nothing pending would skip the deploy job"
fi
if [[ "$deploy_job" != *"needs.demo.result == 'success'"* ]]; then
  fail "deploy does not wait for the demo seed"
fi
if [[ "$deploy_job" != *'VERCEL_TOKEN: ${{ secrets.VERCEL_TOKEN }}'* ]]; then
  fail "deploy job does not pass VERCEL_TOKEN"
fi
if [[ "$deploy_job" != *'secrets.VERCEL_ORG_ID'* ]] || [[ "$deploy_job" != *'secrets.VERCEL_PROJECT_ID_APP'* ]] || [[ "$deploy_job" != *'secrets.VERCEL_PROJECT_ID_DEMO'* ]]; then
  fail "deploy job does not pass the Vercel org and per-project ids"
fi
if [[ "$deploy_job" != *'vercel pull'* ]] && ! grep -q 'vercel pull --yes --environment=production' "${root}/.github/scripts/deploy-vercel-prod.sh"; then
  fail "production deploy does not run vercel pull"
fi
if ! grep -q 'vercel build --prod' "${root}/.github/scripts/deploy-vercel-prod.sh"; then
  fail "production deploy does not run vercel build --prod"
fi
if ! grep -q 'vercel deploy --prebuilt --prod' "${root}/.github/scripts/deploy-vercel-prod.sh"; then
  fail "production deploy does not run vercel deploy --prebuilt --prod"
fi
if [[ "$deploy_job" != *'node-version: 26'* ]]; then
  fail "production deploy does not set up Node 26"
fi
if [[ "$deploy_job" == *'vercel@48.'* ]] || [[ "$deploy_job" != *'vercel@69.10.0'* ]]; then
  fail "production deploy does not install Vercel CLI 69.10.0"
fi
if grep -Eq 'echo .*"\$\{?VERCEL_TOKEN|echo .*"\$\{?VERCEL_DEPLOY_HOOK_PROD' "$lib" "$workflow"; then
  fail "workflow or library echoes the Vercel token or hook URL"
fi
if grep -A 25 'curl_args=(' "$lib" | grep -Eq -- '--trace|--verbose|(^|[[:space:]])-v([[:space:]]|$)'; then
  fail "Vercel client may print request headers"
fi

if ! grep -q 'VERCEL_TOKEN' "$doc"; then
  fail "docs do not mention VERCEL_TOKEN"
fi
if ! grep -q -- '--status reverted' "$doc"; then
  fail "docs do not tell the bootstrap to revert remote-only versions"
fi
if ! grep -q '20261203' "$doc"; then
  fail "docs do not mention the 20261203 history rows"
fi
if ! grep -q 'vercel deploy --prebuilt --prod' "$doc"; then
  fail "docs do not say production deploys with vercel deploy --prebuilt --prod"
fi

header="$(sed -n '1,6p' "${root}/supabase/migrations/20261204140000_objeciones_nivel.sql")"
if [[ "$header" == *'no lo aplican solos'* ]]; then
  fail "objeciones migration still says QA and production are manual only"
fi
if [[ "$header" != *'qa-migrations.yml'* ]] || [[ "$header" != *'release.yml'* ]]; then
  fail "objeciones migration header does not name the QA and production appliers"
fi
if ! grep -q 'workflow_dispatch' "$doc"; then
  fail "docs do not keep a manual re-run of the release workflow"
fi
if [ ! -f "$env_doc" ]; then
  fail "docs/environments.md is missing"
fi
if ! grep -q 'qa.futbolegas.app' "$env_doc" || ! grep -q 'inicio.futbolegas.app' "$env_doc"; then
  fail "environments docs do not name the QA and production URLs"
fi
if ! grep -q 'PLAYER_TEST_AUTH=1' "$env_doc"; then
  fail "environments docs do not mention the QA player test login"
fi
if ! grep -q 'NEXT_PUBLIC_REGISTRO_CERRADO=true' "$env_doc" || ! grep -q 'enable_signup=false' "$env_doc"; then
  fail "environments docs do not mention closed registration on QA"
fi
if grep -q 'HEAD\^' "$root/vercel.json"; then
  fail "vercel.json ignoreCommand still diffs against HEAD^"
fi
if grep -E -q 'git diff.*HEAD\^' "${root}/.github/scripts/vercel-ignore-build.sh"; then
  fail "the ignore script still diffs against HEAD^"
fi

script_ci="${root}/.github/workflows/prod-migration-script.yml"
if [ ! -f "$script_ci" ]; then
  fail "PR CI does not run prod-migration-lib.test.sh"
fi
if ! grep -q 'prod-migration-lib.test.sh' "$script_ci"; then
  fail "script CI workflow does not run the shell tests"
fi
if ! grep -q '.github/scripts/\*\*' "$script_ci"; then
  fail "script CI is not limited to .github/scripts changes"
fi

ignore_repo="${tmp}/ignore-repo"
mkdir -p "$ignore_repo"
git -C "$ignore_repo" init -q -b main
git -C "$ignore_repo" config user.email test@example.com
git -C "$ignore_repo" config user.name test
mkdir -p "$ignore_repo/src" "$ignore_repo/docs"
printf 'app\n' >"$ignore_repo/src/app.txt"
printf 'docs\n' >"$ignore_repo/docs/a.md"
cp "$root/vercel.json" "$ignore_repo/vercel.json"
git -C "$ignore_repo" add .
git -C "$ignore_repo" -c commit.gpgsign=false commit -q -m base
printf 'more docs\n' >"$ignore_repo/docs/a.md"
git -C "$ignore_repo" add docs
git -C "$ignore_repo" -c commit.gpgsign=false commit -q -m docs
docs_sha="$(git -C "$ignore_repo" rev-parse HEAD)"
printf 'code\n' >"$ignore_repo/src/app.txt"
git -C "$ignore_repo" add src
git -C "$ignore_repo" -c commit.gpgsign=false commit -q -m src
src_sha="$(git -C "$ignore_repo" rev-parse HEAD)"
docs_parent="$(git -C "$ignore_repo" rev-parse "${docs_sha}^")"
src_parent="$(git -C "$ignore_repo" rev-parse "${src_sha}^")"

set +e
docs_skip="$(
  cd "$ignore_repo" && GITHUB_SHA="$docs_sha" VERCEL_GIT_PREVIOUS_SHA="$docs_parent" \
    bash -c 'set -euo pipefail; source "$1"; vercel_ignore_would_skip' _ "$lib" 2>"${tmp}/ignore-docs.err"
)"
docs_skip_code=$?
src_skip_code=0
(
  cd "$ignore_repo" && GITHUB_SHA="$src_sha" VERCEL_GIT_PREVIOUS_SHA="$src_parent" \
    bash -c 'set -euo pipefail; source "$1"; vercel_ignore_would_skip' _ "$lib" 2>"${tmp}/ignore-src.err"
) || src_skip_code=$?
set -e
if [ "$docs_skip_code" -ne 0 ]; then
  cat "${tmp}/ignore-docs.err" >&2 || true
  fail "ignoreCommand should skip a commit that only changes docs since the previous deployment"
fi
if [ "$src_skip_code" -ne 1 ]; then
  cat "${tmp}/ignore-src.err" >&2 || true
  fail "ignoreCommand should not skip a commit that changes src since the previous deployment"
fi
paths="$(cd "$root" && bash -c 'set -euo pipefail; source "$1"; vercel_ignore_path_list' _ "$lib")"
if [[ "$paths" != src/* ]] || [[ "$paths" != *components.json* ]]; then
  fail "ignore paths are not read from vercel.json"
fi

: >"$seqfile"
jq -nc --arg sha "$docs_sha" --arg inspector "$inspector" '{
  code: 200,
  body: {
    deployments: [{
      uid: "dpl_skip",
      created: 1700000005000,
      target: "production",
      readyState: "CANCELED",
      inspectorUrl: $inspector,
      errorMessage: "The Deployment has been canceled because this project was not affected",
      meta: {githubCommitSha: $sha}
    }],
    pagination: {count: 1, next: null, prev: null}
  }
}' >"$seqfile"
: >"$portfile"
serve_vercel "$portfile" "$seqfile"
vercel_port="$(wait_port "$portfile")"
set +e
skip_out="$(
  env -u VERCEL_PROJECT_ID -u VERCEL_TEAM_ID \
    VERCEL_TOKEN="$token" \
    VERCEL_DEPLOY_HOOK_PROD="$hook" \
    VERCEL_API_BASE="http://127.0.0.1:${vercel_port}" \
    VERCEL_HOOK_STARTED_MS=1700000000000 \
    VERCEL_CREATED_SKEW_MS=0 \
    VERCEL_POLL_INTERVAL_SEC=0 \
    VERCEL_APPEAR_TIMEOUT_SEC=5 \
    VERCEL_TOTAL_TIMEOUT_SEC=10 \
    VERCEL_RECHECK_MAIN=0 \
    VERCEL_GIT_PREVIOUS_SHA="$docs_parent" \
    GITHUB_SHA="$docs_sha" \
    bash -c 'cd "$2" && set -euo pipefail && source "$1" && wait_for_production_deployment' _ "$lib" "$ignore_repo" \
    2>"${tmp}/wait-skip.err"
)"
skip_wait_code=$?
set -e
if [ "$skip_wait_code" -ne 0 ]; then
  cat "${tmp}/wait-skip.err" >&2 || true
  fail "CANCELED ignoreCommand deploy should succeed"
fi
if [[ "$(cat "${tmp}/wait-skip.err")" != *'::warning::'* ]] || [[ "$(cat "${tmp}/wait-skip.err")" != *'ignoreCommand'* ]]; then
  fail "CANCELED ignoreCommand deploy should warn and name ignoreCommand"
fi
assert_no_secrets "ignore skip stderr" "$(cat "${tmp}/wait-skip.err")"
stop_vercel
vercel_pids=()

: >"$seqfile"
jq -nc --arg sha "$src_sha" --arg inspector "$inspector" '{
  code: 200,
  body: {
    deployments: [{
      uid: "dpl_real_cancel",
      created: 1700000005000,
      target: "production",
      readyState: "CANCELED",
      inspectorUrl: $inspector,
      meta: {githubCommitSha: $sha}
    }],
    pagination: {count: 1, next: null, prev: null}
  }
}' >"$seqfile"
: >"$portfile"
serve_vercel "$portfile" "$seqfile"
vercel_port="$(wait_port "$portfile")"
set +e
src_cancel_code=0
src_cancel_out="$(
  env -u VERCEL_PROJECT_ID -u VERCEL_TEAM_ID \
    VERCEL_TOKEN="$token" \
    VERCEL_DEPLOY_HOOK_PROD="$hook" \
    VERCEL_API_BASE="http://127.0.0.1:${vercel_port}" \
    VERCEL_HOOK_STARTED_MS=1700000000000 \
    VERCEL_CREATED_SKEW_MS=0 \
    VERCEL_POLL_INTERVAL_SEC=0 \
    VERCEL_APPEAR_TIMEOUT_SEC=5 \
    VERCEL_TOTAL_TIMEOUT_SEC=10 \
    VERCEL_RECHECK_MAIN=0 \
    VERCEL_GIT_PREVIOUS_SHA="$src_parent" \
    GITHUB_SHA="$src_sha" \
    bash -c 'cd "$2" && set -euo pipefail && source "$1" && wait_for_production_deployment' _ "$lib" "$ignore_repo" \
    2>"${tmp}/wait-src-cancel.err"
)" || src_cancel_code=$?
set -e
if [ "$src_cancel_code" -eq 0 ]; then
  fail "CANCELED after an app change should fail"
fi
if [[ "$(cat "${tmp}/wait-src-cancel.err")" != *'CANCELED'* ]] || [[ "$(cat "${tmp}/wait-src-cancel.err")" != *"$inspector"* ]]; then
  fail "CANCELED after an app change should include the inspector URL"
fi
assert_no_secrets "app cancel stderr" "$(cat "${tmp}/wait-src-cancel.err")"
stop_vercel
vercel_pids=()

# App commit never deployed, then a docs-only tip. HEAD^ has no app diff.
# The last READY deployment is older, so ignoreCommand must build.
gap_repo="${tmp}/gap-repo"
mkdir -p "$gap_repo"
git -C "$gap_repo" init -q -b main
git -C "$gap_repo" config user.email test@example.com
git -C "$gap_repo" config user.name test
mkdir -p "$gap_repo/src" "$gap_repo/docs"
printf 'app\n' >"$gap_repo/src/app.txt"
printf 'docs\n' >"$gap_repo/docs/a.md"
cp "$root/vercel.json" "$gap_repo/vercel.json"
git -C "$gap_repo" add .
git -C "$gap_repo" -c commit.gpgsign=false commit -q -m base
gap_base="$(git -C "$gap_repo" rev-parse HEAD)"
printf 'code\n' >"$gap_repo/src/app.txt"
git -C "$gap_repo" add src
git -C "$gap_repo" -c commit.gpgsign=false commit -q -m app
gap_app="$(git -C "$gap_repo" rev-parse HEAD)"
printf 'more docs\n' >"$gap_repo/docs/a.md"
git -C "$gap_repo" add docs
git -C "$gap_repo" -c commit.gpgsign=false commit -q -m docs
gap_docs="$(git -C "$gap_repo" rev-parse HEAD)"
if git -C "$gap_repo" diff --quiet "${gap_docs}^" "$gap_docs" -- src/ public/ next.config.ts package.json yarn.lock tailwind.config.ts postcss.config.mjs tsconfig.json components.json; then
  :
else
  fail "the docs-only tip should have an empty app diff against its parent"
fi

gap_code=0
(
  cd "$gap_repo" && GITHUB_SHA="$gap_docs" VERCEL_GIT_PREVIOUS_SHA="$gap_base" \
    bash -c 'set -euo pipefail; source "$1"; vercel_ignore_would_skip' _ "$lib" 2>"${tmp}/gap.err"
) || gap_code=$?
if [ "$gap_code" -ne 1 ]; then
  cat "${tmp}/gap.err" >&2 || true
  fail "ignoreCommand should build when app paths changed since the last successful deployment"
fi
gap_skip=0
(
  cd "$gap_repo" && GITHUB_SHA="$gap_docs" VERCEL_GIT_PREVIOUS_SHA="$gap_app" \
    bash -c 'set -euo pipefail; source "$1"; vercel_ignore_would_skip' _ "$lib" 2>"${tmp}/gap-skip.err"
) || gap_skip=$?
if [ "$gap_skip" -ne 0 ]; then
  cat "${tmp}/gap-skip.err" >&2 || true
  fail "ignoreCommand should skip a docs-only tip whose previous deployment already has the app change"
fi

unset_code=0
(
  cd "$gap_repo" && env -u VERCEL_GIT_PREVIOUS_SHA GITHUB_SHA="$gap_docs" \
    bash -c 'set -euo pipefail; source "$1"; vercel_ignore_would_skip' _ "$lib" 2>"${tmp}/gap-unset.err"
) || unset_code=$?
if [ "$unset_code" -ne 2 ]; then
  cat "${tmp}/gap-unset.err" >&2 || true
  fail "a missing VERCEL_GIT_PREVIOUS_SHA should build (return 2), not skip"
fi
if [[ "$(cat "${tmp}/gap-unset.err")" != *'VERCEL_GIT_PREVIOUS_SHA is unset'* ]]; then
  fail "a missing previous SHA should say why the build runs"
fi

ignore_script="${root}/.github/scripts/vercel-ignore-build.sh"
script_exit=0
(
  cd "$gap_repo" && env -u VERCEL_GIT_PREVIOUS_SHA GITHUB_SHA="$gap_docs" \
    bash "$ignore_script" src/ public/ next.config.ts package.json yarn.lock tailwind.config.ts postcss.config.mjs tsconfig.json components.json \
    2>"${tmp}/script-unset.err"
) || script_exit=$?
if [ "$script_exit" -ne 1 ]; then
  cat "${tmp}/script-unset.err" >&2 || true
  fail "the ignore script must exit 1 when VERCEL_GIT_PREVIOUS_SHA is unset so Vercel builds"
fi
script_skip=0
(
  cd "$gap_repo" && VERCEL_GIT_PREVIOUS_SHA="$gap_app" GITHUB_SHA="$gap_docs" \
    bash "$ignore_script" src/ public/ next.config.ts package.json yarn.lock tailwind.config.ts postcss.config.mjs tsconfig.json components.json \
    2>"${tmp}/script-skip.err"
) || script_skip=$?
if [ "$script_skip" -ne 0 ]; then
  cat "${tmp}/script-skip.err" >&2 || true
  fail "the ignore script must exit 0 only when app paths did not change"
fi
bad_sha_exit=0
(
  cd "$gap_repo" && VERCEL_GIT_PREVIOUS_SHA='not-a-sha' GITHUB_SHA="$gap_docs" \
    bash "$ignore_script" src/ \
    2>"${tmp}/script-bad.err"
) || bad_sha_exit=$?
if [ "$bad_sha_exit" -ne 1 ] || [[ "$(cat "${tmp}/script-bad.err")" != *'not a 40-character'* ]]; then
  fail "a previous SHA that is not 40 hex characters must build"
fi

missing_sha="$(printf 'c%.0s' {1..40})"
missing_code=0
(
  cd "$gap_repo" && VERCEL_GIT_PREVIOUS_SHA="$missing_sha" GITHUB_SHA="$gap_docs" \
    bash -c 'set -euo pipefail; source "$1"; vercel_ignore_would_skip' _ "$lib" 2>"${tmp}/missing-sha.err"
) || missing_code=$?
if [ "$missing_code" -ne 2 ] || [[ "$(cat "${tmp}/missing-sha.err")" != *'still not available'* ]]; then
  cat "${tmp}/missing-sha.err" >&2 || true
  fail "an unfetchable previous deployment must build"
fi
if [[ "$(cat "${tmp}/missing-sha.err")" == *'https://'* ]] || [[ "$(cat "${tmp}/missing-sha.err")" == *'git@'* ]]; then
  fail "the fetch failure printed a remote URL"
fi

shallow="${tmp}/shallow"
git clone --quiet --depth 1 "file://${gap_repo}" "$shallow"
if git -C "$shallow" cat-file -e "${gap_base}^{commit}" 2>/dev/null; then
  fail "the shallow clone should not contain the last successful deployment"
fi
shallow_exit=0
(
  cd "$shallow" && VERCEL_GIT_PREVIOUS_SHA="$gap_base" GITHUB_SHA="$gap_docs" \
    bash "$ignore_script" src/ public/ next.config.ts package.json yarn.lock tailwind.config.ts postcss.config.mjs tsconfig.json components.json \
    2>"${tmp}/shallow.err"
) || shallow_exit=$?
if [ "$shallow_exit" -ne 1 ]; then
  cat "${tmp}/shallow.err" >&2 || true
  fail "a shallow clone must fetch the previous deployment and build when app paths changed"
fi
if ! git -C "$shallow" cat-file -e "${gap_base}^{commit}" 2>/dev/null; then
  cat "${tmp}/shallow.err" >&2 || true
  fail "the ignore script did not fetch the missing previous deployment"
fi
if [[ "$(cat "${tmp}/shallow.err")" == *'file://'* ]]; then
  fail "the shallow fetch printed the remote URL"
fi

: >"${tmp}/hook-summary.txt"
dispatch_code=0
dispatch_out="$(
  cd "$gap_repo" && env -u VERCEL_GIT_PREVIOUS_SHA \
    GITHUB_EVENT_NAME=workflow_dispatch \
    GITHUB_SHA="$gap_docs" \
    GITHUB_STEP_SUMMARY="${tmp}/hook-summary.txt" \
    bash -c 'set -euo pipefail; source "$1"; decide_deploy_hook' _ "$lib" \
    2>"${tmp}/dispatch.err"
)" || dispatch_code=$?
if [ "$dispatch_code" -ne 1 ]; then
  cat "${tmp}/dispatch.err" >&2 || true
  fail "workflow_dispatch should call the deploy hook"
fi
if [[ "$dispatch_out" != *'workflow_dispatch'* ]] || [[ "$dispatch_out" != *'Calling the production deploy hook'* ]]; then
  fail "workflow_dispatch should log why the hook is called"
fi
if [[ "$(cat "${tmp}/hook-summary.txt")" != *'workflow_dispatch'* ]]; then
  fail "workflow_dispatch should record the hook call in the step summary"
fi
if [[ "$(cat "${tmp}/dispatch.err")" == *'VERCEL_GIT_PREVIOUS_SHA'* ]]; then
  fail "workflow_dispatch consulted vercel_ignore_would_skip"
fi

push_skip_code=0
push_skip_out="$(
  cd "$gap_repo" && GITHUB_EVENT_NAME=push \
    GITHUB_SHA="$gap_docs" \
    VERCEL_GIT_PREVIOUS_SHA="$gap_app" \
    GITHUB_STEP_SUMMARY="${tmp}/hook-summary.txt" \
    bash -c 'set -euo pipefail; source "$1"; decide_deploy_hook' _ "$lib" \
    2>"${tmp}/push-skip.err"
)" || push_skip_code=$?
if [ "$push_skip_code" -ne 0 ] || [[ "$push_skip_out" != *'Skipping the deploy hook'* ]]; then
  cat "${tmp}/push-skip.err" >&2 || true
  printf '%s\n' "$push_skip_out" >&2
  fail "a push should still skip the hook when ignoreCommand would skip"
fi
push_build_code=0
push_build_out="$(
  cd "$gap_repo" && GITHUB_EVENT_NAME=push \
    GITHUB_SHA="$gap_docs" \
    VERCEL_GIT_PREVIOUS_SHA="$gap_base" \
    bash -c 'set -euo pipefail; source "$1"; decide_deploy_hook' _ "$lib" \
    2>"${tmp}/push-build.err"
)" || push_build_code=$?
if [ "$push_build_code" -ne 1 ]; then
  cat "${tmp}/push-build.err" >&2 || true
  fail "a push should call the hook when app paths changed since the last successful deployment"
fi
if [[ "$push_build_out" == *'Could not tell'* ]] || [[ "$(cat "${tmp}/push-build.err")" == *'Could not tell'* ]]; then
  fail "a known app diff should not be reported as an unknown ignoreCommand result"
fi

older_sha="$(printf 'a%.0s' {1..40})"
newer_sha="$(printf 'b%.0s' {1..40})"
cat >"${tmp}/ready-deployments.json" <<EOF
{
  "deployments": [
    {"uid": "dpl_old", "created": 100, "target": "production", "readyState": "READY", "meta": {"githubCommitSha": "${older_sha}"}},
    {"uid": "dpl_err", "created": 300, "target": "production", "readyState": "ERROR", "meta": {"githubCommitSha": "${newer_sha}"}},
    {"uid": "dpl_preview", "created": 400, "target": "preview", "readyState": "READY", "meta": {"githubCommitSha": "${newer_sha}"}},
    {"uid": "dpl_nosha", "created": 500, "target": "production", "readyState": "READY"},
    {"uid": "dpl_mid", "created": 200, "target": "production", "readyState": "READY", "meta": {"githubCommitSha": "${newer_sha}"}}
  ]
}
EOF
assert_eq "latest READY production SHA" "$newer_sha" "$(
  bash -c 'set -euo pipefail; source "$1"; select_latest_ready_production_sha "$2"' _ "$lib" "${tmp}/ready-deployments.json"
)"

: >"$seqfile"
jq -nc --arg sha "$older_sha" '{
  code: 200,
  body: {
    deployments: [{
      uid: "dpl_ready",
      created: 1700000005000,
      target: "production",
      readyState: "READY",
      meta: {githubCommitSha: $sha}
    }],
    pagination: {count: 1, next: null, prev: null}
  }
}' >"$seqfile"
: >"${seqfile}.seen"
: >"$portfile"
serve_vercel "$portfile" "$seqfile"
vercel_port="$(wait_port "$portfile")"
resolved="$(
  env -u VERCEL_PROJECT_ID -u VERCEL_TEAM_ID -u VERCEL_GIT_PREVIOUS_SHA \
    VERCEL_TOKEN="$token" \
    VERCEL_API_BASE="http://127.0.0.1:${vercel_port}" \
    VERCEL_TEAM_SLUG=your-vercel-team \
    bash -c 'set -euo pipefail; source "$1"; resolve_vercel_git_previous_sha; printf %s "$VERCEL_GIT_PREVIOUS_SHA"' _ "$lib" \
    2>"${tmp}/resolve.err"
)"
if [ "$resolved" != "$older_sha" ]; then
  cat "${tmp}/resolve.err" >&2 || true
  fail "resolve_vercel_git_previous_sha should export the latest READY production SHA"
fi
if [[ "$(cat "${seqfile}.seen")" != *'state=READY'* ]] || [[ "$(cat "${seqfile}.seen")" != *'target=production'* ]]; then
  fail "the previous-SHA lookup should ask for READY production deployments"
fi
assert_no_secrets "previous SHA lookup" "$(cat "${seqfile}.seen")"
assert_no_secrets "previous SHA stderr" "$(cat "${tmp}/resolve.err")"
stop_vercel
vercel_pids=()

bash "${root}/.github/scripts/prod-pre-migration-backup.test.sh"
bash "${root}/.github/scripts/prune-playwright-artifacts.test.sh"
bash "${root}/.github/scripts/vps-db-tunnel.test.sh"

echo "prod-migration-lib tests ok"
