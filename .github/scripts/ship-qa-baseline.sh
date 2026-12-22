#!/usr/bin/env bash
# Prepara o limpia la base de QA.
#
# QA_LOCAL=1 ejecuta qa-baseline.sh en esta máquina. El runner self-hosted
# es el VPS, así que no hace falta SSH. Sin QA_LOCAL sigue el camino SSH
# (SSH_HOST, SSH_USER, ~/.ssh/vps-host, ~/.ssh/known_hosts).
# No imprime la clave, la contraseña de la base ni el destino SSH.
#
# setup manda migraciones, fixups y los scripts. cleanup manda lo mismo:
# si no hay backup de la corrida, repite el setup desde la semilla.
#
# Uso:
#   ship-qa-baseline.sh setup
#   ship-qa-baseline.sh cleanup
set -euo pipefail

mode="${1:-}"
if [[ "$mode" != "setup" && "$mode" != "cleanup" ]]; then
  echo "Uso: ship-qa-baseline.sh setup|cleanup" >&2
  exit 1
fi

# The self-hosted runner is the QA VPS. QA_LOCAL=1 runs qa-baseline.sh here
# instead of copying it over SSH. SSH remains the default for any other host.
if [[ "${QA_LOCAL:-}" == "1" ]]; then
  script_dir="$(cd "$(dirname "$0")" && pwd)"
  repo_root="$(cd "$script_dir/../.." && pwd)"
  baseline="${script_dir}/qa-baseline.sh"
  migrations="${repo_root}/supabase/migrations"
  fixups="${repo_root}/supabase/qa-fixups"
  if [[ ! -f "$baseline" || ! -d "$migrations" || ! -d "$fixups" ]]; then
    echo "Faltan qa-baseline.sh, migraciones o fixups en el checkout." >&2
    exit 1
  fi
  shrink_value=""
  allow_file="${repo_root}/supabase/qa-allow-shrink"
  if [[ -f "$allow_file" ]]; then
    allow_line=""
    while IFS= read -r allow_line || [[ -n "$allow_line" ]]; do
      allow_line="${allow_line%%#*}"
      allow_line="${allow_line//[[:space:]]/}"
      [[ -n "$allow_line" ]] || continue
      shrink_value+="${allow_line} "
    done < "$allow_file"
  fi
  if [[ -n "${QA_ALLOW_SHRINK:-}" ]]; then
    shrink_value+="${QA_ALLOW_SHRINK}"
  fi
  if [[ -n "$shrink_value" ]]; then
    export QA_ALLOW_SHRINK="$shrink_value"
  fi
  log="$(mktemp)"
  cleanup_log() { rm -f "$log"; }
  trap cleanup_log EXIT
  if [[ "$mode" == "setup" ]]; then
    echo "Preparando QA desde la semilla en esta máquina."
  else
    echo "Limpiando QA en esta máquina."
  fi
  set +e
  bash "$baseline" "$mode" "$migrations" "$fixups" | tee "$log"
  rcs=("${PIPESTATUS[@]}")
  set -e
  if [[ "${rcs[0]}" -ne 0 || "${rcs[1]}" -ne 0 ]]; then
    if [[ "$mode" == "setup" ]]; then
      echo "::error::El setup de QA desde la semilla falló. No se despliega ni corre Playwright. qa-seed.dump no se reescribe."
      exit 1
    fi
    echo "::error::La limpieza de QA falló. Si no había qa-run.dump, el setup desde la semilla tampoco terminó."
    exit 1
  fi
  if [[ "$mode" == "cleanup" ]]; then
    if ! grep -q 'QA_CLEANUP=' "$log" && ! grep -q 'QA_SETUP_OK=1' "$log"; then
      echo "La limpieza terminó sin QA_CLEANUP ni QA_SETUP_OK." >&2
      echo "::error::La limpieza de QA falló. Si no había qa-run.dump, el setup desde la semilla tampoco terminó."
      exit 1
    fi
    exit 0
  fi
  if ! grep -q 'QA_SETUP_OK=1' "$log"; then
    echo "El setup terminó sin QA_SETUP_OK=1." >&2
    echo "::error::El setup de QA desde la semilla falló. No se despliega ni corre Playwright. qa-seed.dump no se reescribe."
    exit 1
  fi
  applied_line="$(grep '^QA_MIGRATIONS_APPLIED=' "$log" | tail -n 1 || true)"
  applied="${applied_line#QA_MIGRATIONS_APPLIED=}"
  fixup_line="$(grep '^QA_FIXUPS_CHANGED=' "$log" | tail -n 1 || true)"
  fixups_n="${fixup_line#QA_FIXUPS_CHANGED=}"
  if [[ -n "${GITHUB_STEP_SUMMARY:-}" ]]; then
    {
      echo "### Base de QA"
      echo "Semilla leída (\`qa-seed.dump\` no se reescribe)."
      echo "Migraciones aplicadas sobre la semilla: ${applied:-?}."
      echo "Filas tocadas por fixups: ${fixups_n:-?}."
      echo "Backup de la corrida: \`qa-run.dump\`."
    } >> "$GITHUB_STEP_SUMMARY"
  fi
  echo "Setup de QA listo desde la semilla."
  exit 0
fi

if [[ "$mode" == "cleanup" ]]; then
  if [[ ! -f "$HOME/.ssh/vps-host" || ! -f "$HOME/.ssh/known_hosts" ]]; then
    echo "SSH no está configurado. Esta corrida no tocó QA. No hay nada que restaurar."
    exit 0
  fi
  if [[ -z "${SSH_HOST:-}" || -z "${SSH_USER:-}" ]]; then
    echo "SSH_HOST y SSH_USER no están. No se llama al VPS."
    exit 0
  fi
else
  if [[ -z "${SSH_HOST:-}" || -z "${SSH_USER:-}" ]]; then
    echo "SSH_HOST y SSH_USER hacen falta para preparar QA desde la semilla." >&2
    exit 1
  fi
  if [[ ! -f "$HOME/.ssh/vps-host" || ! -f "$HOME/.ssh/known_hosts" ]]; then
    echo "Falta la clave SSH o known_hosts. No se prepara QA sin poder llegar al VPS." >&2
    exit 1
  fi
fi

script_dir="$(cd "$(dirname "$0")" && pwd)"
repo_root="$(cd "$script_dir/../.." && pwd)"
baseline="${script_dir}/qa-baseline.sh"
apply="${script_dir}/apply-qa-migrations.sh"
migrations="${repo_root}/supabase/migrations"
fixups="${repo_root}/supabase/qa-fixups"

if [[ ! -f "$baseline" ]]; then
  echo "No está qa-baseline.sh en el checkout." >&2
  exit 1
fi

stage="$(mktemp -d)"
log="$(mktemp)"
cleanup() {
  rm -rf "$stage"
  rm -f "$log"
}
trap cleanup EXIT

if [[ ! -d "$migrations" || ! -d "$fixups" || ! -f "$apply" ]]; then
  echo "Faltan migraciones, fixups o apply-qa-migrations.sh en el checkout." >&2
  exit 1
fi
fixup_sql=()
fixup_path=""
while IFS= read -r fixup_path || [[ -n "$fixup_path" ]]; do
  [[ -n "$fixup_path" ]] || continue
  fixup_sql+=("$fixup_path")
done < <(find "$fixups" -maxdepth 1 -type f -name '*.sql')
if [[ ${#fixup_sql[@]} -eq 0 ]]; then
  echo "supabase/qa-fixups no tiene SQL." >&2
  exit 1
fi
mkdir -p "$stage/migrations" "$stage/qa-fixups"
cp -a "$migrations"/. "$stage/migrations"/
cp -a "$fixups"/. "$stage/qa-fixups"/
cp "$apply" "$stage/apply-qa-migrations.sh"
cp "$baseline" "$stage/qa-baseline.sh"
remote_script=$(cat <<EOF
set -euo pipefail
if [ ! -d "\${HOME}/apps/litoral-qa" ]; then
  echo "No está el directorio de QA (\${HOME}/apps/litoral-qa)." >&2
  exit 1
fi
work="\$(mktemp -d)"
trap 'rm -rf "\$work"' EXIT
tar -xzf - -C "\$work"
if [ ! -f "\$work/qa-baseline.sh" ] || [ ! -f "\$work/apply-qa-migrations.sh" ] || [ ! -d "\$work/migrations" ] || [ ! -d "\$work/qa-fixups" ]; then
  echo "El paquete de QA está incompleto." >&2
  exit 1
fi
bash "\$work/qa-baseline.sh" ${mode} "\$work/migrations" "\$work/qa-fixups"
EOF
)
if [[ "$mode" == "setup" ]]; then
  echo "Preparando QA desde la semilla (migraciones, fixups, backup de la corrida)."
else
  echo "Limpiando QA con el backup de la corrida, o desde la semilla si no sirve."
fi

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

shrink_value=""
allow_file="${repo_root}/supabase/qa-allow-shrink"
if [[ -f "$allow_file" ]]; then
  allow_line=""
  while IFS= read -r allow_line || [[ -n "$allow_line" ]]; do
    allow_line="${allow_line%%#*}"
    allow_line="${allow_line//[[:space:]]/}"
    [[ -n "$allow_line" ]] || continue
    shrink_value+="${allow_line} "
  done < "$allow_file"
fi
if [[ -n "${QA_ALLOW_SHRINK:-}" ]]; then
  shrink_value+="${QA_ALLOW_SHRINK}"
fi
remote_env=""
if [[ -n "$shrink_value" ]]; then
  remote_env+="QA_ALLOW_SHRINK=$(printf '%q' "$shrink_value") "
fi
if [[ -n "${TEST_USER_EMAIL:-}" && -n "${TEST_USER_PASSWORD:-}" ]]; then
  remote_env+="TEST_USER_EMAIL=$(printf '%q' "$TEST_USER_EMAIL") "
  remote_env+="TEST_USER_PASSWORD=$(printf '%q' "$TEST_USER_PASSWORD") "
fi
if [[ -n "${TEST_USER2_EMAIL:-}" && -n "${TEST_USER2_PASSWORD:-}" ]]; then
  remote_env+="TEST_USER2_EMAIL=$(printf '%q' "$TEST_USER2_EMAIL") "
  remote_env+="TEST_USER2_PASSWORD=$(printf '%q' "$TEST_USER2_PASSWORD") "
fi

set +e
# ${encoded} y ${remote_env} se expanden en el runner a propósito.
# shellcheck disable=SC2029
tar -C "$stage" -czf - . | ssh "${ssh_opts[@]}" "${SSH_USER}@${SSH_HOST}" \
  "${remote_env}bash -c \"\$(printf '%s' '${encoded}' | base64 -d)\"" | tee "$log"
rcs=("${PIPESTATUS[@]}")
set -e
tar_rc="${rcs[0]}"
ssh_rc="${rcs[1]}"
tee_rc="${rcs[2]}"

fail_setup() {
  echo "::error::El setup de QA desde la semilla falló. No se despliega ni corre Playwright. qa-seed.dump no se reescribe."
  exit 1
}

fail_cleanup() {
  echo "::error::La limpieza de QA falló. Si no había qa-run.dump, el setup desde la semilla tampoco terminó."
  exit 1
}

if [[ "$tar_rc" -ne 0 || "$ssh_rc" -ne 0 || "$tee_rc" -ne 0 ]]; then
  if [[ "$mode" == "setup" ]]; then
    fail_setup
  fi
  fail_cleanup
fi

if [[ "$mode" == "cleanup" ]]; then
  if ! grep -q 'QA_CLEANUP=' "$log" && ! grep -q 'QA_SETUP_OK=1' "$log"; then
    echo "La limpieza terminó sin QA_CLEANUP ni QA_SETUP_OK." >&2
    fail_cleanup
  fi
  exit 0
fi

if ! grep -q 'QA_SETUP_OK=1' "$log"; then
  echo "El setup terminó sin QA_SETUP_OK=1." >&2
  fail_setup
fi

applied_line="$(grep '^QA_MIGRATIONS_APPLIED=' "$log" | tail -n 1 || true)"
applied="${applied_line#QA_MIGRATIONS_APPLIED=}"
fixup_line="$(grep '^QA_FIXUPS_CHANGED=' "$log" | tail -n 1 || true)"
fixups="${fixup_line#QA_FIXUPS_CHANGED=}"

if [[ -n "${GITHUB_STEP_SUMMARY:-}" ]]; then
  {
    echo "### Base de QA"
    echo "Semilla leída (\`qa-seed.dump\` no se reescribe)."
    echo "Migraciones aplicadas sobre la semilla: ${applied:-?}."
    echo "Filas tocadas por fixups: ${fixups:-?}."
    echo "Backup de la corrida: \`qa-run.dump\`."
  } >> "$GITHUB_STEP_SUMMARY"
fi
echo "Setup de QA listo desde la semilla."
