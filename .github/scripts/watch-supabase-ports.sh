#!/usr/bin/env bash
# Poll while a Supabase command runs. Wildcard publishes are closed immediately.
# `--wildcards-only` does not require the stack to be up, so this can run during
# start and during the Postgres 15 container recreate inside `db reset`.
set -euo pipefail

parent="${1:?parent pid}"
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
assert="${here}/assert-supabase-loopback.sh"
interval="${SUPABASE_PORT_GUARD_INTERVAL:-0.2}"

close_published_stack() {
  if ! command -v docker >/dev/null 2>&1; then
    return 0
  fi
  local ids
  ids="$(docker ps -aq --filter name=futbolegas || true)"
  if [ -n "$ids" ]; then
    # shellcheck disable=SC2086
    docker rm -f $ids >/dev/null 2>&1 || true
  fi
}

# Stop the CLI without signalling the shell. A SIGTERM to the step shell makes
# Actions mark the step cancelled, which hides a port-guard failure.
stop_cli_children() {
  local pid
  while read -r pid; do
    [ -n "$pid" ] || continue
    [ "$pid" = "$$" ] && continue
    kill -TERM "$pid" 2>/dev/null || true
  done < <(pgrep -P "$parent" || true)
}

while kill -0 "$parent" 2>/dev/null; do
  err="$(mktemp)"
  if ! bash "$assert" --wildcards-only >"$err" 2>&1; then
    echo "Supabase published a port on 0.0.0.0 or [::]. Stopping those containers." >&2
    cat "$err" >&2
    rm -f "$err"
    close_published_stack
    stop_cli_children
    sleep 0.2
    close_published_stack
    exit 1
  fi
  rm -f "$err"
  sleep "$interval"
done
