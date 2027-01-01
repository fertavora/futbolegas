#!/usr/bin/env bash
# Deploy the QA web image on the VPS over SSH.
# Uses a per-run DOCKER_CONFIG. Does not prune Docker. Does not print secrets.
set -euo pipefail

root="$(cd "$(dirname "$0")/../.." && pwd)"
# shellcheck source=.github/scripts/vps-db-tunnel.sh
source "${root}/.github/scripts/vps-db-tunnel.sh"

cleanup() {
  vps_ssh_cleanup
}
trap cleanup EXIT

require_hobby_ssh
if [ -z "${GITHUB_TOKEN:-}" ]; then
  echo "Missing GITHUB_TOKEN. The value was not printed." >&2
  exit 1
fi
if [ -z "${GITHUB_ACTOR:-}" ]; then
  echo "Missing GITHUB_ACTOR." >&2
  exit 1
fi
sha="${GITHUB_SHA:-}"
if ! [[ "$sha" =~ ^[0-9a-f]{40}$ ]]; then
  echo "GITHUB_SHA is not a 40-character hex SHA." >&2
  exit 1
fi
tag="sha-${sha}"
compose_src="${root}/deploy/qa/docker-compose.yml"
if [ ! -f "$compose_src" ]; then
  echo "deploy/qa/docker-compose.yml is missing." >&2
  exit 1
fi

vps_ssh_prepare
mapfile -t ssh_opts < <(vps_ssh_opts)
remote="${HOBBY_SSH_USER}@${HOBBY_SSH_HOST}"
app_dir='apps/futbolegas-qa-web'

run_vps_ssh "mkdir -p \"\$HOME/${app_dir}\""
scp "${ssh_opts[@]}" "$compose_src" "${remote}:${app_dir}/docker-compose.yml"

# Token travels on stdin into a 600 file, never on the remote argv.
token_file="$(mktemp "${RUNNER_TEMP:-/tmp}/qa-ghcr-token.XXXXXX")"
chmod 600 "$token_file"
printf '%s' "$GITHUB_TOKEN" >"$token_file"
remote_token=".qa-ghcr-token-${GITHUB_RUN_ID:-local}"
scp "${ssh_opts[@]}" "$token_file" "${remote}:${remote_token}"
rm -f "$token_file"
run_vps_ssh "chmod 600 \"\$HOME/${remote_token}\""

run_vps_ssh "bash -s" <<EOF
set -euo pipefail
app="\$HOME/${app_dir}"
token_path="\$HOME/${remote_token}"
cleanup_remote() {
  if [ -n "\${DOCKER_CONFIG:-}" ] && [ -d "\${DOCKER_CONFIG}" ]; then
    rm -rf "\${DOCKER_CONFIG}"
  fi
  rm -f "\$token_path"
}
trap cleanup_remote EXIT

if [ ! -f "\$token_path" ]; then
  echo "GHCR token file is missing on the VPS." >&2
  exit 1
fi

# Runtime env: public QA URLs, player test login, plus optional keys already on the VPS
# (VAPID, SUPABASE_INTERNAL_URL and the server-only SUPABASE_SERVICE_ROLE_KEY).
# PLAYER_TEST_AUTH is QA-only. Production and demo never get this file.
# Values are not printed.
runtime="\$app/.runtime.env"
umask 077
: > "\$runtime"
{
  echo "APP_PUBLIC_URL=https://qa.futbolegas.app"
  echo "NEXT_PUBLIC_APP_URL=https://qa.futbolegas.app"
  echo "PLAYER_TEST_AUTH=1"
} >> "\$runtime"

secrets="\$HOME/apps/futbolegas-qa/.secrets.env"
if [ -f "\$secrets" ]; then
  python3 - "\$secrets" "\$runtime" <<'PY'
import pathlib, sys
src, dest = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2])
wanted = (
    "VAPID_PUBLIC_KEY",
    "VAPID_PRIVATE_KEY",
    "VAPID_SUBJECT",
    "SUPABASE_INTERNAL_URL",
    # Server-only: push sending reads subscriptions with the service role.
    "SUPABASE_SERVICE_ROLE_KEY",
)
vals = {}
for raw in src.read_text(encoding="utf-8").splitlines():
    line = raw.strip()
    if not line or line.startswith("#") or "=" not in line:
        continue
    name, value = line.split("=", 1)
    vals[name.strip()] = value.strip()
with dest.open("a", encoding="utf-8") as out:
    for name in wanted:
        value = vals.get(name, "").strip()
        if value:
            out.write(f"{name}={value}\n")
PY
fi

if ! grep -q '^SUPABASE_INTERNAL_URL=' "\$runtime"; then
  kong="\$(docker ps --format '{{.Names}}' | grep -E 'supabase_kong_.*futbolegas-qa' | head -n 1 || true)"
  if [ -n "\$kong" ]; then
    echo "SUPABASE_INTERNAL_URL=http://\${kong}:8000" >> "\$runtime"
    echo "Using QA Kong container for server-side Supabase."
  else
    echo "QA Kong container was not found. Server-side Supabase will use the public URL."
  fi
fi

export DOCKER_CONFIG
DOCKER_CONFIG="\$(mktemp -d "\${TMPDIR:-/tmp}/futbolegas-qa-docker.XXXXXX")"
chmod 700 "\$DOCKER_CONFIG"
# Login uses the per-run config, never ~/.docker/config.json.
docker login ghcr.io --username $(printf '%q' "$GITHUB_ACTOR") --password-stdin < "\$token_path" >/dev/null
rm -f "\$token_path"

cd "\$app"
export QA_WEB_TAG=$(printf '%q' "$tag")
docker compose pull

# Keep the web container on hobby and on every network Kong already uses,
# so SUPABASE_INTERNAL_URL can resolve after compose recreates the container.
override="\$app/docker-compose.override.yml"
{
  echo "services:"
  echo "  web:"
  echo "    networks:"
  echo "      - hobby"
  kong="\$(docker ps --format '{{.Names}}' | grep -E 'supabase_kong_.*futbolegas-qa' | head -n 1 || true)"
  extra_nets=""
  if [ -n "\$kong" ]; then
    extra_nets="\$(docker inspect -f '{{range \$k, \$v := .NetworkSettings.Networks}}{{\$k}} {{end}}' "\$kong")"
    for net in \$extra_nets; do
      if [ "\$net" != "hobby" ]; then
        echo "      - \$net"
      fi
    done
  fi
  echo "networks:"
  echo "  hobby:"
  echo "    external: true"
  for net in \$extra_nets; do
    if [ "\$net" != "hobby" ]; then
      echo "  \$net:"
      echo "    external: true"
    fi
  done
} > "\$override"

docker compose up -d --wait

if ! curl -fsS -o /dev/null -w '' http://127.0.0.1:3210/; then
  echo "QA smoke check curl -fsS failed." >&2
  exit 1
fi
code="\$(curl -sS -o /dev/null -w '%{http_code}' http://127.0.0.1:3210/ || true)"
if [ "\$code" != "200" ] && [ "\$code" != "307" ]; then
  echo "QA smoke check failed with HTTP \$code." >&2
  exit 1
fi
echo "QA web responded with HTTP \$code on 127.0.0.1:3210."
EOF
