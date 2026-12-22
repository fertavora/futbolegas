#!/usr/bin/env bash
# Print facts about the QA container that publishes port 6300.
# Runs on the VPS over SSH (stdin to `bash -s`). It does not receive the
# expected git SHA and does not decide whether the image is acceptable.
# stdout is only KEY=value lines. docker inspect uses --format so the
# container environment is never printed.
set -euo pipefail

if ! command -v docker >/dev/null 2>&1; then
  echo "docker is not available; cannot determine the deployed image." >&2
  exit 1
fi

app_dir="${HOME}/apps/litoral-qa"
if [ ! -d "$app_dir" ]; then
  echo "QA app directory is missing; cannot determine the deployed image." >&2
  exit 1
fi
app_dir_physical="$(cd "$app_dir" && pwd -P)"
app_dir_logical="$(cd "$app_dir" && pwd)"

trim_slash() {
  local p="$1"
  while [ "$p" != "/" ] && [ "${p%/}" != "$p" ]; do
    p="${p%/}"
  done
  printf '%s' "$p"
}
app_dir_physical="$(trim_slash "$app_dir_physical")"
app_dir_logical="$(trim_slash "$app_dir_logical")"

if ! id_list="$(docker ps --filter status=running --filter publish=6300 -q)"; then
  echo "docker ps failed; cannot determine the deployed image." >&2
  exit 1
fi

ids=()
while IFS= read -r id || [ -n "$id" ]; do
  id="${id//$'\r'/}"
  [ -n "$id" ] || continue
  ids+=("$id")
done <<< "$id_list"

if [ "${#ids[@]}" -ne 1 ]; then
  echo "Expected exactly one running container publishing port 6300, found ${#ids[@]}." >&2
  if [ "${#ids[@]}" -gt 0 ]; then
    for id in "${ids[@]}"; do
      printf '  %s %s\n' "$id" "$(docker inspect --format '{{.Config.Image}}' "$id")" >&2
    done
  fi
  exit 1
fi

cid="${ids[0]}"
ports="$(docker inspect --format '{{range $k, $v := .HostConfig.PortBindings}}{{range $v}}{{.HostPort}}{{"\n"}}{{end}}{{end}}' "$cid")"
if ! printf '%s\n' "$ports" | grep -qx '6300'; then
  echo "Container ${cid} does not bind host port 6300." >&2
  exit 1
fi

workdir="$(docker inspect --format '{{index .Config.Labels "com.docker.compose.project.working_dir"}}' "$cid")"
workdir="$(trim_slash "$workdir")"
if [ -n "$workdir" ] && [ "$workdir" != "$app_dir_physical" ] && [ "$workdir" != "$app_dir_logical" ]; then
  echo "Container publishing port 6300 belongs to ${workdir}, not ${app_dir_physical}." >&2
  exit 1
fi

config_image="$(docker inspect --format '{{.Config.Image}}' "$cid")"
compose_image="$(docker inspect --format '{{index .Config.Labels "com.docker.compose.image"}}' "$cid")"
image_id="$(docker inspect --format '{{.Image}}' "$cid")"

if [ -z "$config_image" ] || [ "$config_image" = "<no value>" ]; then
  echo "Container ${cid} has no image reference." >&2
  exit 1
fi

printf 'CONFIG_IMAGE=%s\n' "$config_image"
if [ -n "$compose_image" ] && [ "$compose_image" != "<no value>" ]; then
  printf 'COMPOSE_IMAGE=%s\n' "$compose_image"
else
  printf 'COMPOSE_IMAGE=-\n'
fi

if [ -z "$image_id" ] || [ "$image_id" = "<no value>" ]; then
  printf 'IMAGE_ID=-\n'
  image_id=""
else
  printf 'IMAGE_ID=%s\n' "$image_id"
fi

# RepoTags whose name is sha-<git sha>, plus RepoDigests of this image id.
# Compose may store either the image id or a manifest digest of this same image.
inspect_format='{{range .RepoTags}}TAG={{.}}{{"\n"}}{{end}}{{range .RepoDigests}}DIGEST={{.}}{{"\n"}}{{end}}'
if [ -z "$image_id" ] || ! details="$(docker image inspect --format "$inspect_format" "$image_id" 2>/dev/null)"; then
  echo "Could not list tags for the running image." >&2
  printf 'SHA_TAGS_UNKNOWN=1\n'
  exit 0
fi

while IFS= read -r line || [ -n "$line" ]; do
  line="${line//$'\r'/}"
  [ -n "$line" ] || continue
  case "$line" in
    TAG=ghcr.io/fertavora/litoral-beach-web:sha-*)
      printf 'SHA_TAG=%s\n' "${line#TAG=}"
      ;;
    DIGEST=*)
      digest="${line#DIGEST=}"
      if [[ "$digest" =~ ^[^@[:space:]]+@sha256:[0-9a-f]{64}$ ]]; then
        printf 'REPO_DIGEST=%s\n' "$digest"
      fi
      ;;
  esac
done <<< "$details"
