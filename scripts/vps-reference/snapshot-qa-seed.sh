#!/bin/bash
# Copia de referencia de ~/apps/litoral-qa/snapshot-qa-seed.sh
# El CI no lo ejecuta y no reescribe la semilla. Solo un paso manual,
# o REFRESH_DB=1 en deploy.sh, cuando la base YA es la que quieres conservar
# (esquema public, datos, historial supabase_migrations, auth y storage,
# usuarios de test ya creados).
#
# Uso:
#   ./snapshot-qa-seed.sh
#   ./snapshot-qa-seed.sh /ruta/a/qa-seed.dump
set -euo pipefail

cd "$(dirname "$0")"

OUT="${1:-$PWD/backups/qa-seed.dump}"
mkdir -p "$(dirname "$OUT")"

if ! ss -ltn | grep -q '127.0.0.1:54322'; then
  echo "Supabase local no está escuchando en 127.0.0.1:54322. Arranca antes con supabase start." >&2
  exit 1
fi

export PGHOST=127.0.0.1
export PGPORT=54322
export PGUSER=postgres
export PGPASSWORD=postgres
export PGDATABASE=postgres

tmp="${OUT}.tmp"
rm -f "$tmp"
echo "Escribiendo la semilla en $OUT (public, supabase_migrations, auth, storage)..."
pg_dump -F c --no-owner \
  --schema=public \
  --schema=supabase_migrations \
  --schema=auth \
  --schema=storage \
  --file="$tmp"
if ! pg_restore --list "$tmp" >/dev/null; then
  rm -f "$tmp"
  echo "pg_restore --list rechazó la semilla. No se ha sustituido ${OUT}." >&2
  exit 1
fi
mv -f "$tmp" "$OUT"
chmod 600 "$OUT"
echo "Semilla lista: $OUT. El pipeline solo la lee."
