#!/usr/bin/env bash
# Store the pre-migration production dump on the VPS runner, outside the
# Actions workspace. The workflow sources this file. Subcommands:
#   prod-pre-migration-backup.sh prepare
#   prod-pre-migration-backup.sh commit <partial>
# Nothing here prints dump contents, hosts, users, or passwords.

# How many prod-pre-migration-*.dump files to retain. Each custom dump is a
# few hundred KB; 10 covers repeated manual migration attempts.
PROD_BACKUP_KEEP=10

prod_backup_die() {
  echo "$* Migrations were not applied." >&2
  return 1
}

# Print the real backup directory. Create it as mode 700. Do not follow a
# symlink and do not accept a path inside the runner workspace.
prod_backup_require_dir() {
  local parent dir real ws mode probe old_umask
  if [ -z "${HOME:-}" ] || [ "$HOME" = "/" ]; then
    prod_backup_die "HOME is unset. Refusing to store the production backup in the runner workspace."
    return 1
  fi
  parent="${HOME}/backups"
  dir="${parent}/futbolegas-prod"
  if [ -L "$parent" ] || [ -L "$dir" ]; then
    prod_backup_die "Refusing to use a symlink for the production backup directory."
    return 1
  fi
  if [ -e "$dir" ] && [ ! -d "$dir" ]; then
    prod_backup_die "The production backup path exists and is not a directory."
    return 1
  fi
  old_umask="$(umask)"
  umask 077
  mkdir -p -- "$dir"
  umask "$old_umask"
  chmod 700 "$dir" || {
    prod_backup_die "Could not set the production backup directory to mode 700."
    return 1
  }
  if [ -L "$dir" ] || [ ! -d "$dir" ]; then
    prod_backup_die "Refusing to use a symlink for the production backup directory."
    return 1
  fi
  real="$(realpath "$dir")"
  if [ -n "${GITHUB_WORKSPACE:-}" ] && [ -d "$GITHUB_WORKSPACE" ]; then
    ws="$(realpath "$GITHUB_WORKSPACE")"
    case "${real}/" in
      "${ws}/"*)
        prod_backup_die "The production backup directory is inside the runner workspace."
        return 1
        ;;
    esac
  fi
  mode="$(stat -c '%a' "$dir")"
  if [ "$mode" != "700" ]; then
    prod_backup_die "The production backup directory mode is ${mode}, expected 700."
    return 1
  fi
  probe="${dir}/.write-probe"
  if ! : >"$probe"; then
    prod_backup_die "Cannot write in the production backup directory."
    return 1
  fi
  rm -f -- "$probe" || {
    prod_backup_die "Cannot remove the write probe from the production backup directory."
    return 1
  }
  printf '%s\n' "$real"
}

# Drop crashed partial dumps. Names are .prod-pre-migration-<run id>.partial.
# The current partial, when passed, is kept.
prod_backup_sweep_partials() {
  local dir="$1" keep="${2:-}" stale base
  while IFS= read -r -d '' stale; do
    base="$(basename "$stale")"
    if ! [[ "$base" =~ ^\.prod-pre-migration-[0-9]+\.partial$ ]]; then
      continue
    fi
    if [ -n "$keep" ] && [ "$stale" = "$keep" ]; then
      continue
    fi
    rm -f -- "$stale" || {
      prod_backup_die "Could not remove a partial production backup."
      return 1
    }
  done < <(find "$dir" -maxdepth 1 -type f -name '.prod-pre-migration-*.partial' -print0)
}

prod_backup_prepare() {
  local dir
  dir="$(prod_backup_require_dir)" || return 1
  prod_backup_sweep_partials "$dir" || return 1
  printf '%s\n' "$dir"
}

prod_backup_rotate() {
  local dir="$1" current="$2" keep path base limit index
  keep="${PROD_BACKUP_KEEP}"
  if ! [[ "$keep" =~ ^[0-9]+$ ]] || [ "$keep" -lt 1 ]; then
    prod_backup_die "The production backup retention count is invalid."
    return 1
  fi
  local -a older=()
  while IFS= read -r path; do
    [ -n "$path" ] || continue
    base="$(basename "$path")"
    if ! [[ "$base" =~ ^prod-pre-migration-[0-9]{8}T[0-9]{6}Z-[0-9]+\.dump$ ]]; then
      echo "Leaving a file that is not a production backup out of rotation." >&2
      continue
    fi
    if [ "$path" = "$current" ]; then
      continue
    fi
    older+=("$path")
  done < <(find "$dir" -maxdepth 1 -type f -name 'prod-pre-migration-*.dump' -printf '%T@\t%p\n' | sort -nr | cut -f2-)
  # The file just written always stays. The rest of the slots are the newest
  # older dumps, so a clock tie cannot delete the new backup.
  limit=$((keep - 1))
  index=0
  if [ "${#older[@]}" -gt 0 ]; then
    for path in "${older[@]}"; do
      index=$((index + 1))
      if [ "$index" -le "$limit" ]; then
        continue
      fi
      rm -f -- "$path" || {
        prod_backup_die "Could not delete an old production backup."
        return 1
      }
    done
  fi
  if [ ! -s "$current" ] || [ -L "$current" ]; then
    prod_backup_die "The new production backup is missing after rotation."
    return 1
  fi
  echo "Keeping at most ${keep} production backups in ~/backups/futbolegas-prod."
}

# Move a non-empty partial dump to its final name, mode 600, then rotate.
prod_backup_commit() {
  local partial="${1:-}" dir real_file base stamp name final mode size
  if [ -z "$partial" ]; then
    prod_backup_die "The production backup path is missing."
    return 1
  fi
  if [ -z "${GITHUB_RUN_ID:-}" ] || ! [[ "$GITHUB_RUN_ID" =~ ^[0-9]+$ ]]; then
    prod_backup_die "GITHUB_RUN_ID is not numeric."
    return 1
  fi
  if [ -L "$partial" ] || [ ! -f "$partial" ]; then
    prod_backup_die "The production backup is missing or is not a regular file."
    return 1
  fi
  if [ ! -s "$partial" ]; then
    rm -f -- "$partial"
    prod_backup_die "The production backup is empty."
    return 1
  fi
  base="$(basename "$partial")"
  if [ "$base" != ".prod-pre-migration-${GITHUB_RUN_ID}.partial" ]; then
    prod_backup_die "The production backup has an unexpected name."
    return 1
  fi
  dir="$(prod_backup_require_dir)" || return 1
  real_file="$(realpath "$partial")"
  if [ "$(dirname "$real_file")" != "$dir" ]; then
    prod_backup_die "The production backup is not directly inside ~/backups/futbolegas-prod."
    return 1
  fi
  stamp="$(date -u +%Y%m%dT%H%M%SZ)"
  if ! [[ "$stamp" =~ ^[0-9]{8}T[0-9]{6}Z$ ]]; then
    prod_backup_die "Could not build a UTC timestamp for the production backup."
    return 1
  fi
  name="prod-pre-migration-${stamp}-${GITHUB_RUN_ID}.dump"
  final="${dir}/${name}"
  chmod 600 "$partial" || {
    prod_backup_die "Could not restrict the production backup to mode 600."
    return 1
  }
  mv -f -- "$partial" "$final"
  mode="$(stat -c '%a' "$final")"
  if [ "$mode" != "600" ] || [ ! -s "$final" ] || [ -L "$final" ]; then
    prod_backup_die "The production backup was not stored as a non-empty mode 600 file."
    return 1
  fi
  size="$(wc -c <"$final" | tr -d ' ')"
  echo "Stored production backup ${name} (${size} bytes) in ~/backups/futbolegas-prod. Contents were not logged."
  prod_backup_rotate "$dir" "$final"
}

prod_backup_require_ssh() {
  local name missing=0
  for name in HOBBY_SSH_HOST HOBBY_SSH_USER HOBBY_SSH_KEY HOBBY_SSH_KNOWN_HOSTS; do
    if [ -z "${!name:-}" ]; then
      echo "Missing ${name}. Migrations were not applied." >&2
      missing=1
    fi
  done
  if [ "$missing" -ne 0 ]; then
    return 1
  fi
}

# Copy a committed dump to the owner's VPS. The GitHub-hosted runner disk is
# discarded when the job ends, so this copy is the durable backup. A failed
# copy must stop the migration.
prod_backup_ship_to_vps() {
  local local_file="${1:-}" ssh_dir key_file known_file remote_name local_size remote_size
  if [ -z "$local_file" ] || [ ! -s "$local_file" ] || [ -L "$local_file" ]; then
    prod_backup_die "The production backup to copy is missing or empty."
    return 1
  fi
  prod_backup_require_ssh || return 1
  remote_name="$(basename "$local_file")"
  if ! [[ "$remote_name" =~ ^prod-pre-migration-[0-9]{8}T[0-9]{6}Z-[0-9]+\.dump$ ]]; then
    prod_backup_die "The production backup name is not safe to copy."
    return 1
  fi
  ssh_dir="$(mktemp -d "${RUNNER_TEMP:-/tmp}/prod-backup-ssh.XXXXXX")"
  key_file="${ssh_dir}/id"
  known_file="${ssh_dir}/known_hosts"
  umask 077
  printf '%s\n' "$HOBBY_SSH_KEY" >"$key_file"
  printf '%s\n' "$HOBBY_SSH_KNOWN_HOSTS" >"$known_file"
  chmod 600 "$key_file" "$known_file"
  local ssh_opts=(
    -i "$key_file"
    -o IdentitiesOnly=yes
    -o BatchMode=yes
    -o StrictHostKeyChecking=yes
    -o UserKnownHostsFile="$known_file"
    -o ConnectTimeout=20
  )
  if ! ssh "${ssh_opts[@]}" "${HOBBY_SSH_USER}@${HOBBY_SSH_HOST}" \
    'umask 077; mkdir -p "$HOME/backups/futbolegas-prod"; chmod 700 "$HOME/backups/futbolegas-prod"'; then
    rm -rf "$ssh_dir"
    prod_backup_die "Could not prepare the VPS backup directory."
    return 1
  fi
  if ! scp "${ssh_opts[@]}" "$local_file" \
    "${HOBBY_SSH_USER}@${HOBBY_SSH_HOST}:backups/futbolegas-prod/${remote_name}"; then
    rm -rf "$ssh_dir"
    prod_backup_die "Could not copy the production backup to the VPS."
    return 1
  fi
  local_size="$(wc -c <"$local_file" | tr -d ' ')"
  remote_size="$(
    ssh "${ssh_opts[@]}" "${HOBBY_SSH_USER}@${HOBBY_SSH_HOST}" \
      "chmod 600 \"\$HOME/backups/futbolegas-prod/${remote_name}\" && wc -c < \"\$HOME/backups/futbolegas-prod/${remote_name}\""
  )" || {
    rm -rf "$ssh_dir"
    prod_backup_die "Could not verify the production backup on the VPS."
    return 1
  }
  remote_size="$(printf '%s' "$remote_size" | tr -d '[:space:]')"
  if [ "$remote_size" != "$local_size" ]; then
    rm -rf "$ssh_dir"
    prod_backup_die "The VPS backup size does not match the dump."
    return 1
  fi
  if ! ssh "${ssh_opts[@]}" "${HOBBY_SSH_USER}@${HOBBY_SSH_HOST}" \
    "KEEP=${PROD_BACKUP_KEEP} bash -s" <<'EOF'
set -euo pipefail
dir="${HOME}/backups/futbolegas-prod"
mapfile -t dumps < <(find "$dir" -maxdepth 1 -type f -name 'prod-pre-migration-*.dump' -printf '%T@\t%p\n' | sort -nr | cut -f2-)
index=0
for path in "${dumps[@]}"; do
  index=$((index + 1))
  if [ "$index" -le "$KEEP" ]; then
    continue
  fi
  rm -f -- "$path"
done
EOF
  then
    rm -rf "$ssh_dir"
    prod_backup_die "Could not rotate production backups on the VPS."
    return 1
  fi
  rm -rf "$ssh_dir"
  echo "Copied production backup ${remote_name} (${local_size} bytes) to the VPS. Contents were not logged."
}

if [ "${BASH_SOURCE[0]}" = "$0" ]; then
  set -euo pipefail
  case "${1:-}" in
    prepare) prod_backup_prepare ;;
    commit)
      if [ "$#" -ne 2 ]; then
        echo "usage: prod-pre-migration-backup.sh commit <partial>" >&2
        exit 2
      fi
      prod_backup_commit "$2"
      ;;
    ship)
      if [ "$#" -ne 2 ]; then
        echo "usage: prod-pre-migration-backup.sh ship <dump>" >&2
        exit 2
      fi
      prod_backup_ship_to_vps "$2"
      ;;
    *)
      echo "usage: prod-pre-migration-backup.sh prepare|commit|ship" >&2
      exit 2
      ;;
  esac
fi
