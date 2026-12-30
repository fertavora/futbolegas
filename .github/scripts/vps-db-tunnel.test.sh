#!/usr/bin/env bash
# Unit checks for the VPS tunnel helpers. No SSH and no database.
set -euo pipefail

root="$(cd "$(dirname "$0")/../.." && pwd)"
script="${root}/.github/scripts/vps-db-tunnel.sh"
apply="${root}/.github/scripts/apply-vps-migrations.sh"
reset="${root}/.github/scripts/reset-demo-db.sh"
deploy="${root}/.github/scripts/deploy-vercel-prod.sh"

fail() {
  echo "FAIL: $*" >&2
  exit 1
}

bash -n "$script"
bash -n "$apply"
bash -n "$reset"
bash -n "$deploy"
bash -n "${root}/.github/scripts/qa-anon-key.sh"
bash -n "${root}/.github/scripts/read-qa-anon-key.sh"
bash -n "${root}/.github/scripts/deploy-qa-web.sh"

# shellcheck source=.github/scripts/vps-db-tunnel.sh
source "$script"

set +e
missing_err="$(
  env -u QA_DB_PORT -u QA_DB_PASSWORD \
    bash -c 'set -euo pipefail; source "$1"; require_vps_db QA_DB_PORT QA_DB_PASSWORD' _ "$script" 2>&1
)"
missing_code=$?
set -e
if [ "$missing_code" -eq 0 ]; then
  fail "require_vps_db accepted missing QA secrets"
fi
if [[ "$missing_err" != *'QA_DB_PORT'* ]]; then
  fail "require_vps_db should name the missing port secret"
fi

set +e
bad_port_err="$(
  QA_DB_PORT='not-a-port' QA_DB_PASSWORD='pw' \
    bash -c 'set -euo pipefail; source "$1"; require_vps_db QA_DB_PORT QA_DB_PASSWORD' _ "$script" 2>&1
)"
bad_port_code=$?
set -e
if [ "$bad_port_code" -eq 0 ]; then
  fail "require_vps_db accepted a non-numeric port"
fi
if [[ "$bad_port_err" == *'not-a-port'* ]]; then
  fail "require_vps_db printed the rejected port"
fi

encoded="$(urlencode 'p@ss:word/1')"
if [ "$encoded" != 'p%40ss%3Aword%2F1' ]; then
  fail "urlencode did not escape the password"
fi
url="$(vps_db_url 'p@ss:word/1' 15432)"
if [ "$url" != 'postgresql://postgres:p%40ss%3Aword%2F1@127.0.0.1:15432/postgres' ]; then
  fail "vps_db_url did not build the localhost URL"
fi

if grep -q 'echo .*QA_DB_PASSWORD\|echo .*DEMO_DB_PASSWORD\|echo .*db_url\|echo .*HOBBY_SSH_KEY' "$script" "$apply" "$reset" "$deploy"; then
  fail "a helper echoes a secret"
fi
if ! grep -q 'reset-demo.sh' "$reset"; then
  fail "demo reset helper does not call reset-demo.sh"
fi
if ! grep -q -- '--prebuilt --prod' "$deploy"; then
  fail "Vercel helper does not deploy --prebuilt --prod"
fi

anon_file="$(mktemp)"
printf '%s\n' 'ANON_KEY=qa-anon-test-value' 'OTHER=1' >"$anon_file"
parsed="$(bash "${root}/.github/scripts/qa-anon-key.sh" --from-file "$anon_file")"
rm -f "$anon_file"
if [ "$parsed" != 'qa-anon-test-value' ]; then
  fail "qa anon key parser did not read ANON_KEY"
fi

echo "vps-db-tunnel tests ok"
