#!/bin/bash
# Copia de referencia de ~/apps/litoral-qa/restore-baseline.sh
# Actions no lo ejecuta: el job manda qa-baseline.sh cleanup, que restaura
# qa-run.dump o, si no sirve, repite el setup desde qa-seed.dump.
# Este archivo restaura solo datos (public, auth, storage) en una transacción.
# No escribe la semilla. No apaga los triggers con pg_restore.
#
# Uso:
#   ./restore-baseline.sh
#   ./restore-baseline.sh /ruta/a/qa-run.dump
set -euo pipefail

cd "$(dirname "$0")"

DUMP="${1:-$PWD/backups/qa-run.dump}"
if [[ ! -f "$DUMP" ]]; then
  echo "No encuentro $DUMP. Si falta el backup de la corrida, el job repite el setup desde qa-seed.dump." >&2
  exit 1
fi

if ! ss -ltn | grep -q '127.0.0.1:54322'; then
  echo "Supabase local no está escuchando en 127.0.0.1:54322. Arranca antes con supabase start." >&2
  exit 1
fi

export PGHOST=127.0.0.1
export PGPORT=54322
export PGUSER=postgres
export PGPASSWORD=postgres
export PGDATABASE=postgres

echo "Restaurando solo datos desde $DUMP (una transacción; un error deshace el truncado)..."
sql="$(mktemp)"
{
  printf '%s\n' 'SET session_replication_role = replica;'
  cat <<'SQL'
DO $$
DECLARE
  stmt text;
BEGIN
  SELECT 'TRUNCATE TABLE ' || string_agg(format('%I.%I', schemaname, tablename), ', ')
         || ' RESTART IDENTITY CASCADE'
    INTO stmt
  FROM pg_tables
  WHERE schemaname IN ('public', 'auth', 'storage');
  IF stmt IS NOT NULL THEN
    EXECUTE stmt;
  END IF;
END
$$;
SQL
  pg_restore --data-only --no-owner --no-acl --schema=auth -f - "$DUMP"
  pg_restore --data-only --no-owner --no-acl --schema=public -f - "$DUMP"
  pg_restore --data-only --no-owner --no-acl --schema=storage -f - "$DUMP"
} | sed -E \
    -e '/^SET[[:space:]]+transaction_timeout[[:space:]]*=/d' \
    -e "/set_config\\('transaction_timeout'/d" \
    -e '/^\\restrict/d' \
    -e '/^\\unrestrict/d' \
    -e '/^BEGIN;[[:space:]]*$/d' \
    -e '/^COMMIT;[[:space:]]*$/d' > "$sql"
# The SET replica was before sed; sed does not remove it. Good.
set +e
out="$(psql -v ON_ERROR_STOP=1 -1 -f "$sql" 2>&1)"
rc=$?
set -e
rm -f "$sql"
printf '%s\n' "$out"
if [[ "$rc" -ne 0 ]] || grep -E -q 'ERROR:|COPY failed|violates foreign key|errors ignored on restore' <<< "$out"; then
  echo "El restore falló y la transacción se deshizo." >&2
  exit 1
fi
echo "Datos restaurados."
