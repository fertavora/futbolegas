#!/usr/bin/env bash
# Fail unless every local Supabase publish is loopback.
# Covers 54400-54499 (API, DB, shadow, Studio, Mailpit) and the analytics
# and pooler ports even when they stay on the CLI defaults (54327, 54329).
# 0.0.0.0 and [::] are never accepted. Does not print passwords.
#
# --wildcards-only  fail only on a public bind. Used while the stack is still
#                   coming up, and after `supabase stop`, when 54421/54422 are
#                   not supposed to be listening yet.
set -euo pipefail

require_up=1
if [ "${1:-}" = "--wildcards-only" ]; then
  require_up=0
elif [ -n "${1:-}" ]; then
  echo "Unknown argument: $1" >&2
  exit 1
fi

if ! command -v ss >/dev/null 2>&1; then
  echo "ss is required to check Supabase port bindings." >&2
  exit 1
fi

bad=0
note() {
  echo "$*" >&2
  bad=1
}

while IFS= read -r line; do
  [ -n "$line" ] || continue
  note "Supabase port is not loopback-only: ${line}"
done < <(ss -ltnH | awk '
  {
    addrport = $4
    n = split(addrport, parts, ":")
    port = parts[n] + 0
    host = addrport
    sub(/:[0-9]+$/, "", host)
    gsub(/\[|\]/, "", host)
    in_range = (port >= 54400 && port <= 54499) || port == 54327 || port == 54329 || port == 54320
    if (!in_range) next
    if (host != "127.0.0.1" && host != "::1") print addrport
  }
')

if command -v docker >/dev/null 2>&1; then
  while IFS= read -r line; do
    [ -n "$line" ] || continue
    case "$line" in
      *0.0.0.0:*|*'[::]:'*)
        note "Docker published a Supabase port on a wildcard address: ${line}"
        ;;
    esac
  done < <(docker ps --filter name=supabase_ --format '{{.Names}} {{.Ports}}')
fi

if [ "$require_up" -eq 1 ]; then
  if ! ss -ltnH | grep -q '127\.0\.0\.1:54422'; then
    note "Postgres is not listening on 127.0.0.1:54422."
  fi
  if ! ss -ltnH | grep -q '127\.0\.0\.1:54421'; then
    note "Kong is not listening on 127.0.0.1:54421."
  fi
fi

if [ "$bad" -ne 0 ]; then
  exit 1
fi
if [ "$require_up" -eq 1 ]; then
  echo "Supabase publishes are bound to loopback."
else
  echo "No wildcard Supabase publish."
fi
