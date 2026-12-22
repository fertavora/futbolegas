#!/bin/bash
# Copia de referencia de ~/apps/litoral-qa/deploy.sh
# Actions y el CI no ejecutan este archivo. El que corre es el del VPS.
# No lo copies encima del script real sin comparar.
# Actualiza solo el contenedor de la app. No reinicia Supabase ni toca la base
# salvo que se llame con REFRESH_DB=1 (y un dump en backups/supabase-backup.dump).
# Las migraciones de QA no van aquí. El push a develop parte de qa-seed.dump
# con .github/scripts/qa-baseline.sh. Este script solo toca la base si
# REFRESH_DB=1: restaura el dump de prod, recrea los usuarios de test y
# reescribe qa-seed.dump (la semilla que el pipeline solo lee).
set -euo pipefail

cd "$(dirname "$0")"

IMAGE="${LITORAL_QA_IMAGE:-ghcr.io/fertavora/litoral-beach-web:qa}"
export LITORAL_QA_IMAGE="$IMAGE"

if [[ ! -f .env ]]; then
  echo "Falta $PWD/.env (copia env.example y pon la anon key)." >&2
  exit 1
fi

echo "Desplegando $IMAGE"
docker compose pull
docker compose up -d --remove-orphans --force-recreate
docker image prune -f >/dev/null

if [[ "${REFRESH_DB:-0}" == "1" ]]; then
  ./restore-backup.sh
  if [[ -z "${TEST_USER_EMAIL:-}" || -z "${TEST_USER_PASSWORD:-}" ]]; then
    echo "REFRESH_DB=1 necesita TEST_USER_EMAIL y TEST_USER_PASSWORD para recrear la instantánea con usuarios de test." >&2
    exit 1
  fi
  ./create-test-users.sh
  ./snapshot-qa-seed.sh
fi

echo "Listo. App en 127.0.0.1:6300 → https://qa.example.com"
