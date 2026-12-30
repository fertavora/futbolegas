#!/usr/bin/env bash
# Read the QA anon key from a dotenv file. Prints the key on stdout only.
# Callers must mask it. Never echo the value from this script's messages.
set -euo pipefail

qa_anon_key_from_file() {
  local file="$1" key
  if [ ! -f "$file" ]; then
    echo "QA secrets file is missing. The path was not printed with a value." >&2
    return 1
  fi
  key="$(
    python3 - "$file" <<'PY'
import pathlib, sys
path = pathlib.Path(sys.argv[1])
vals = {}
for raw in path.read_text(encoding="utf-8").splitlines():
    line = raw.strip()
    if not line or line.startswith("#") or "=" not in line:
        continue
    name, value = line.split("=", 1)
    name = name.strip()
    value = value.strip()
    if len(value) >= 2 and value[0] == value[-1] and value[0] in "\"'":
        value = value[1:-1]
    vals[name] = value
for name in (
    "NEXT_PUBLIC_SUPABASE_ANON_KEY",
    "ANON_KEY",
    "SUPABASE_ANON_KEY",
):
    candidate = (vals.get(name) or "").strip()
    if candidate:
        sys.stdout.write(candidate)
        raise SystemExit(0)
raise SystemExit("QA anon key was not found under a known name.")
PY
  )"
  if [ -z "$key" ]; then
    echo "QA anon key is empty. The value was not printed." >&2
    return 1
  fi
  printf '%s' "$key"
}

if [ "${1:-}" = "--from-file" ]; then
  qa_anon_key_from_file "${2:-}"
fi
