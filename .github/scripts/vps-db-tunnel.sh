#!/usr/bin/env bash
# SSH tunnel helpers for the self-hosted QA and demo Postgres ports on the VPS.
# Source this file from a workflow step. Nothing here prints hosts, passwords,
# or database URLs.

vps_tunnel_die() {
  echo "$*" >&2
  return 1
}

require_hobby_ssh() {
  local name missing=0
  for name in HOBBY_SSH_HOST HOBBY_SSH_USER HOBBY_SSH_KEY HOBBY_SSH_KNOWN_HOSTS; do
    if [ -z "${!name:-}" ]; then
      echo "Missing ${name}. The value was not printed." >&2
      missing=1
    fi
  done
  if [ "$missing" -ne 0 ]; then
    return 1
  fi
}

require_vps_db() {
  local port_name="$1" password_name="$2" port
  if [ -z "${!port_name:-}" ]; then
    echo "Missing ${port_name}. The value was not printed." >&2
    return 1
  fi
  if [ -z "${!password_name:-}" ]; then
    echo "Missing ${password_name}. The value was not printed." >&2
    return 1
  fi
  port="${!port_name}"
  if ! [[ "$port" =~ ^[0-9]+$ ]] || [ "$port" -lt 1 ] || [ "$port" -gt 65535 ]; then
    echo "${port_name} must be a TCP port. The value was not printed." >&2
    return 1
  fi
}

urlencode() {
  python3 -c 'import urllib.parse,sys; print(urllib.parse.quote(sys.argv[1], safe=""))' "$1"
}

# postgresql://postgres:<password>@127.0.0.1:<port>/postgres
# The caller must not print the result.
vps_db_url() {
  local password="$1" local_port="$2" encoded
  encoded="$(urlencode "$password")"
  printf 'postgresql://postgres:%s@127.0.0.1:%s/postgres' "$encoded" "$local_port"
}

vps_ssh_prepare() {
  local ssh_dir
  require_hobby_ssh || return 1
  ssh_dir="$(mktemp -d "${RUNNER_TEMP:-/tmp}/vps-db-ssh.XXXXXX")"
  umask 077
  printf '%s\n' "$HOBBY_SSH_KEY" >"${ssh_dir}/id"
  printf '%s\n' "$HOBBY_SSH_KNOWN_HOSTS" >"${ssh_dir}/known_hosts"
  chmod 600 "${ssh_dir}/id" "${ssh_dir}/known_hosts"
  VPS_SSH_DIR="$ssh_dir"
  export VPS_SSH_DIR
}

vps_ssh_cleanup() {
  if [ -n "${VPS_TUNNEL_PID:-}" ]; then
    kill "$VPS_TUNNEL_PID" >/dev/null 2>&1 || true
    wait "$VPS_TUNNEL_PID" >/dev/null 2>&1 || true
    unset VPS_TUNNEL_PID || true
  fi
  if [ -n "${VPS_SSH_DIR:-}" ]; then
    rm -rf "$VPS_SSH_DIR"
    unset VPS_SSH_DIR || true
  fi
}

vps_ssh_opts() {
  if [ -z "${VPS_SSH_DIR:-}" ]; then
    vps_tunnel_die "SSH files are not prepared."
    return 1
  fi
  printf '%s\n' \
    -i "${VPS_SSH_DIR}/id" \
    -o IdentitiesOnly=yes \
    -o BatchMode=yes \
    -o StrictHostKeyChecking=yes \
    -o UserKnownHostsFile="${VPS_SSH_DIR}/known_hosts" \
    -o ConnectTimeout=20
}

# Open a local forward: 127.0.0.1:local_port -> VPS 127.0.0.1:remote_port
open_vps_db_tunnel() {
  local local_port="$1" remote_port="$2" i
  local -a ssh_opts=()
  if ! [[ "$local_port" =~ ^[0-9]+$ ]] || ! [[ "$remote_port" =~ ^[0-9]+$ ]]; then
    vps_tunnel_die "Tunnel ports must be numeric. The values were not printed."
    return 1
  fi
  vps_ssh_prepare || return 1
  mapfile -t ssh_opts < <(vps_ssh_opts)
  ssh "${ssh_opts[@]}" \
    -o ExitOnForwardFailure=yes \
    -o ServerAliveInterval=30 \
    -N \
    -L "127.0.0.1:${local_port}:127.0.0.1:${remote_port}" \
    "${HOBBY_SSH_USER}@${HOBBY_SSH_HOST}" &
  VPS_TUNNEL_PID=$!
  export VPS_TUNNEL_PID
  for i in $(seq 1 40); do
    if python3 - "$local_port" <<'PY'
import socket, sys
port = int(sys.argv[1])
s = socket.socket()
s.settimeout(0.25)
try:
    s.connect(("127.0.0.1", port))
except OSError:
    sys.exit(1)
finally:
    s.close()
PY
    then
      echo "SSH tunnel is listening on 127.0.0.1:${local_port}."
      return 0
    fi
    if ! kill -0 "$VPS_TUNNEL_PID" >/dev/null 2>&1; then
      vps_ssh_cleanup
      vps_tunnel_die "SSH tunnel exited before the local port opened. Migrations were not applied."
      return 1
    fi
    sleep 0.25
  done
  vps_ssh_cleanup
  vps_tunnel_die "SSH tunnel did not open the local port. Migrations were not applied."
  return 1
}

run_vps_ssh() {
  local -a ssh_opts=()
  if [ -z "${VPS_SSH_DIR:-}" ]; then
    vps_ssh_prepare || return 1
  fi
  mapfile -t ssh_opts < <(vps_ssh_opts)
  ssh "${ssh_opts[@]}" "${HOBBY_SSH_USER}@${HOBBY_SSH_HOST}" "$@"
}
