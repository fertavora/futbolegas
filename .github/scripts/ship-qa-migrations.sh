#!/usr/bin/env bash
# Apply supabase/migrations that are not yet recorded on QA.
#
# QA_LOCAL=1 runs apply-qa-migrations.sh on this machine. The self-hosted
# runner is the VPS, so SSH is unnecessary. Without QA_LOCAL the script
# still copies the files over SSH (SSH_HOST, SSH_USER, ~/.ssh/vps-host,
# ~/.ssh/known_hosts). Does not print the key, the database password, or
# the SSH endpoint.
set -euo pipefail

if [[ "${QA_LOCAL:-}" != "1" ]]; then
  if [[ -z "${SSH_HOST:-}" || -z "${SSH_USER:-}" ]]; then
    echo "SSH_HOST and SSH_USER are required to apply QA migrations." >&2
    exit 1
  fi
  if [[ ! -f "$HOME/.ssh/vps-host" || ! -f "$HOME/.ssh/known_hosts" ]]; then
    echo "SSH key or known_hosts is missing. Refusing to continue without applying migrations." >&2
    exit 1
  fi
fi

script_dir="$(cd "$(dirname "$0")" && pwd)"
repo_root="$(cd "$script_dir/../.." && pwd)"
migrations="${repo_root}/supabase/migrations"
apply="${script_dir}/apply-qa-migrations.sh"
if [[ ! -d "$migrations" || ! -f "$apply" ]]; then
  echo "Migration files or apply-qa-migrations.sh are missing from the checkout." >&2
  exit 1
fi

stage="$(mktemp -d)"
log="$(mktemp)"
cleanup() {
  rm -rf "$stage"
  rm -f "$log"
}
trap cleanup EXIT

mkdir -p "$stage/migrations"
cp -a "$migrations"/. "$stage/migrations"/
cp "$apply" "$stage/apply-qa-migrations.sh"

remote_script=$(cat <<'EOF'
set -euo pipefail
if [ ! -d "${HOME}/apps/litoral-qa" ]; then
  echo "QA app directory is missing (${HOME}/apps/litoral-qa})." >&2
  exit 1
fi
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
tar -xzf - -C "$work"
if [ ! -f "$work/apply-qa-migrations.sh" ] || [ ! -d "$work/migrations" ]; then
  echo "Migration payload is incomplete." >&2
  exit 1
fi
bash "$work/apply-qa-migrations.sh" "$work/migrations"
EOF
)
encoded="$(printf '%s\n' "$remote_script" | base64 -w 0)"

ssh_opts=(
  -i "$HOME/.ssh/vps-host"
  -o IdentitiesOnly=yes
  -o BatchMode=yes
  -o StrictHostKeyChecking=yes
  -o UserKnownHostsFile="$HOME/.ssh/known_hosts"
  -o ConnectTimeout=20
  -o ServerAliveInterval=15
  -o ServerAliveCountMax=4
)

if [[ "${QA_LOCAL:-}" == "1" ]]; then
  echo "Applying QA migrations on this machine."
  set +e
  bash "$apply" "$migrations" | tee "$log"
  rcs=("${PIPESTATUS[@]}")
  set -e
  tar_rc=0
  ssh_rc="${rcs[0]}"
  tee_rc="${rcs[1]}"
else
  echo "Applying QA migrations on the VPS."
  set +e
  # ${encoded} is expanded on the runner on purpose: the remote command receives
  # the base64 payload, not a remote variable.
  # shellcheck disable=SC2029
  tar -C "$stage" -czf - . | ssh "${ssh_opts[@]}" "${SSH_USER}@${SSH_HOST}" \
    "bash -c \"\$(printf '%s' '${encoded}' | base64 -d)\"" | tee "$log"
  rcs=("${PIPESTATUS[@]}")
  set -e
  tar_rc="${rcs[0]}"
  ssh_rc="${rcs[1]}"
  tee_rc="${rcs[2]}"
fi

applied_line="$(grep '^QA_MIGRATIONS_APPLIED=' "$log" | tail -n 1 || true)"
applied="${applied_line#QA_MIGRATIONS_APPLIED=}"

warn_if_applied() {
  if [[ "${applied}" =~ ^[1-9][0-9]*$ ]]; then
    echo "::warning::Applied ${applied} QA migration(s). This path does not rewrite qa-baseline.dump. A push to develop does, after the QA fixups. Until that snapshot exists, a data-only restore can fail if a migration dropped or renamed a column. See docs/qa-vps.md."
    if [[ -n "${GITHUB_STEP_SUMMARY:-}" ]]; then
      {
        echo "### QA migrations"
        echo "Applied ${applied} migration(s). This path does not rewrite \`qa-baseline.dump\`. A push to develop rewrites it after the QA fixups. A hand refresh is \`./snapshot-baseline.sh\` on the VPS, and it must not point at production."
      } >> "$GITHUB_STEP_SUMMARY"
    fi
  fi
}

if [[ "$tar_rc" -ne 0 || "$ssh_rc" -ne 0 || "$tee_rc" -ne 0 ]]; then
  echo "::error::QA migrations failed. The new image was not deployed and Playwright did not run. The failing file is rolled back. Earlier files in the same run stay applied."
  warn_if_applied
  exit 1
fi

if [[ ! "$applied" =~ ^[0-9]+$ ]]; then
  echo "Migration script finished without QA_MIGRATIONS_APPLIED." >&2
  exit 1
fi

warn_if_applied
if [[ "$applied" == "0" ]]; then
  echo "QA migrations: nothing pending."
fi
