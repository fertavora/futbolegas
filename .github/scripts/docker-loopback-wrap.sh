#!/usr/bin/env bash
# PATH shim for the docker CLI. `supabase start` and Postgres 15 `supabase db reset`
# publish with `docker create -p host:container`, which Docker 29 binds on
# 0.0.0.0 and [::]. Rewrite those publishes to 127.0.0.1 before `docker create`
# runs, so nothing is reachable on a public address. DOCKER_REAL is the real
# binary; this file is copied to a directory that is placed on PATH as `docker`.
set -euo pipefail

real="${DOCKER_REAL:-/usr/bin/docker}"

rewrite_publish() {
  local spec="$1"
  case "$spec" in
    127.0.0.1:*)
      printf '%s' "$spec"
      ;;
    0.0.0.0:*)
      printf '127.0.0.1:%s' "${spec#0.0.0.0:}"
      ;;
    \[::\]:*)
      printf '127.0.0.1:%s' "${spec#\[::\]:}"
      ;;
    *)
      if [[ "$spec" =~ ^[0-9]+:[0-9]+(/tcp|/udp)?$ ]]; then
        printf '127.0.0.1:%s' "$spec"
      else
        printf '%s' "$spec"
      fi
      ;;
  esac
}

args=()
while [ "$#" -gt 0 ]; do
  case "$1" in
    -p|--publish)
      if [ "$#" -lt 2 ]; then
        echo "docker publish flag is missing a value." >&2
        exit 1
      fi
      args+=("$1" "$(rewrite_publish "$2")")
      shift 2
      ;;
    -p=*|--publish=*)
      flag="${1%%=*}"
      spec="${1#*=}"
      args+=("${flag}=$(rewrite_publish "$spec")")
      shift
      ;;
    *)
      args+=("$1")
      shift
      ;;
  esac
done

# Same Bash 3.2 `set -u` rule as start-local-supabase.sh: an empty array
# must not be expanded as "${args[@]}".
if [ "${#args[@]}" -gt 0 ]; then
  exec "$real" "${args[@]}"
else
  exec "$real"
fi
