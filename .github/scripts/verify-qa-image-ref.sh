#!/usr/bin/env bash
# Decide whether the QA container described on stdin is EXPECTED_SHA.
#
# probe-qa-image.sh prints the facts and does not learn the expected SHA.
# This script is the only place that accepts or refuses.
#
# Docker Compose records the image it created the container from in
# com.docker.compose.image (the image digest label). That value is the local
# image ID — the same string as the container's .Image — or, when the service
# pins a platform, a manifest digest of that image. .Config.Image stays the
# reference used to create the container (…:sha-<git sha>). Comparing those
# two strings rejects a container that is running the expected image.
#
# A bare sha256:<64 hex> label is accepted only when it identifies the image
# the container is running: equal to .Image, or the digest half of one of that
# image's RepoDigests. A name (optionally name@sha256:…) must still equal
# .Config.Image after the digest suffix is removed. The git SHA never comes
# from that label. It still has to be the :sha-<40 hex> reference, or the
# single sha- tag when the reference is floating (:qa, a name@digest, or a
# bare image id), and it has to equal EXPECTED_SHA.
set -euo pipefail

if [ -z "${IMAGE:-}" ]; then
  echo "IMAGE is not set. Refusing to test."
  exit 1
fi
if ! [[ "${EXPECTED_SHA:-}" =~ ^[0-9a-f]{40}$ ]]; then
  echo "PR head SHA is not a full 40-character hex SHA. Refusing to test."
  exit 1
fi

strip_digest() {
  local ref="$1"
  local suffix="${ref##*@}"
  if [ "$suffix" != "$ref" ]; then
    if [[ "$suffix" =~ ^sha256:[0-9a-f]{64}$ ]]; then
      printf '%s' "${ref%@sha256:*}"
      return 0
    fi
    return 1
  fi
  printf '%s' "$ref"
}

is_image_id() {
  [[ "$1" =~ ^sha256:[0-9a-f]{64}$ ]]
}

# label is a sha256:<64 hex>. True when it is the running image's ID or a
# RepoDigest of that same image. A digest of any other image is false.
compose_digest_identifies_running_image() {
  local label="$1"
  local digest
  local i

  if [ "$saw_image_id" -eq 1 ] && [ "$label" = "$image_id" ]; then
    return 0
  fi
  for ((i = 0; i < ${#repo_digests[@]}; i++)); do
    digest="${repo_digests[$i]}"
    if [ "${digest##*@}" = "$label" ]; then
      return 0
    fi
  done
  return 1
}

config_image=""
compose_image=""
image_id=""
saw_config=0
saw_compose=0
saw_image_id=0
tags_unknown=0
sha_tags=()
repo_digests=()

while IFS= read -r line || [ -n "$line" ]; do
  line="${line//$'\r'/}"
  [ -n "$line" ] || continue
  case "$line" in
    CONFIG_IMAGE=*)
      if [ "$saw_config" -eq 1 ]; then
        echo "Probe reported more than one image reference. Refusing to test."
        exit 1
      fi
      saw_config=1
      config_image="${line#CONFIG_IMAGE=}"
      ;;
    COMPOSE_IMAGE=*)
      if [ "$saw_compose" -eq 1 ]; then
        echo "Probe reported more than one Compose image label. Refusing to test."
        exit 1
      fi
      saw_compose=1
      compose_image="${line#COMPOSE_IMAGE=}"
      ;;
    IMAGE_ID=*)
      if [ "$saw_image_id" -eq 1 ]; then
        echo "Probe reported more than one image ID. Refusing to test."
        exit 1
      fi
      saw_image_id=1
      image_id="${line#IMAGE_ID=}"
      if [ "$image_id" != "-" ] && ! is_image_id "$image_id"; then
        echo "Running image ID ${image_id} is not usable. Refusing to test."
        exit 1
      fi
      ;;
    SHA_TAG=*)
      sha_tags+=("${line#SHA_TAG=}")
      ;;
    REPO_DIGEST=*)
      digest="${line#REPO_DIGEST=}"
      if [[ "$digest" =~ [[:space:]] ]] || ! [[ "$digest" =~ ^[^@[:space:]]+@sha256:[0-9a-f]{64}$ ]]; then
        echo "Repo digest ${digest} is not usable. Refusing to test."
        exit 1
      fi
      repo_digests+=("$digest")
      ;;
    SHA_TAGS_UNKNOWN=1)
      tags_unknown=1
      ;;
    *)
      echo "Unexpected probe output. Refusing to test."
      exit 1
      ;;
  esac
done

if [ "$saw_config" -ne 1 ] || [ -z "$config_image" ]; then
  echo "Could not determine the deployed image. Refusing to test."
  exit 1
fi
if [[ "$config_image" =~ [[:space:]] ]]; then
  echo "Deployed image reference is not a single token. Refusing to test."
  exit 1
fi

if ! config_name="$(strip_digest "$config_image")"; then
  echo "Deployed image reference ${config_image} is not usable. Refusing to test."
  exit 1
fi

if [ "$saw_compose" -eq 1 ] && [ "$compose_image" != "-" ]; then
  if [[ "$compose_image" =~ [[:space:]] ]]; then
    echo "Compose image label is not a single token. Refusing to test."
    exit 1
  fi
  if is_image_id "$compose_image"; then
    if ! compose_digest_identifies_running_image "$compose_image"; then
      echo "Compose label (${compose_image}) does not identify the running image (${image_id:-unknown}). Refusing to test."
      exit 1
    fi
    echo "Compose label identifies the running image."
  else
    if ! compose_name="$(strip_digest "$compose_image")"; then
      echo "Compose image label ${compose_image} is not usable. Refusing to test."
      exit 1
    fi
    if [ "$compose_name" != "$config_name" ]; then
      echo "Container image (${config_name}) and Compose label (${compose_name}) disagree. Refusing to test."
      exit 1
    fi
  fi
fi

prefix="${IMAGE}:sha-"
deployed=""
if [[ "$config_name" == "$prefix"* ]]; then
  candidate="${config_name#"$prefix"}"
  if ! [[ "$candidate" =~ ^[0-9a-f]{40}$ ]]; then
    echo "Container image ${config_name} does not record a full git SHA. Refusing to test."
    exit 1
  fi
  deployed="$candidate"
else
  floating=0
  if [ "$config_name" = "${IMAGE}:qa" ]; then
    floating=1
  elif [ "$config_name" = "$IMAGE" ] && [ "$config_name" != "$config_image" ]; then
    floating=1
  elif [[ "$config_image" =~ ^sha256:[0-9a-f]{64}$ ]]; then
    floating=1
  fi
  if [ "$floating" -ne 1 ]; then
    echo "Container image ${config_image} does not record a QA SHA. Refusing to test."
    exit 1
  fi
  if [ "$tags_unknown" -eq 1 ]; then
    echo "Container image is ${config_image} and its tags could not be read. Refusing to test."
    exit 1
  fi
  if [ "${#sha_tags[@]}" -gt 0 ]; then
    for tag in "${sha_tags[@]}"; do
      if [[ "$tag" != "$prefix"* ]]; then
        echo "Unexpected sha- tag ${tag}. Refusing to test."
        exit 1
      fi
      tag_sha="${tag#"$prefix"}"
      if ! [[ "$tag_sha" =~ ^[0-9a-f]{40}$ ]]; then
        echo "Tag ${tag} is not a full git SHA. Refusing to test."
        exit 1
      fi
      if [ -z "$deployed" ]; then
        deployed="$tag_sha"
      elif [ "$deployed" != "$tag_sha" ]; then
        echo "Running image has more than one sha- tag (${deployed}, ${tag_sha}). Refusing to test."
        exit 1
      fi
    done
  fi
  if [ -z "$deployed" ]; then
    echo "Container image is ${config_image} and has no single sha-<sha> tag. Refusing to test."
    exit 1
  fi
fi

if [ "$deployed" != "$EXPECTED_SHA" ]; then
  echo "Deployed QA SHA does not match the PR head. Refusing to run Playwright."
  echo "PR head:  ${EXPECTED_SHA}"
  echo "Deployed: ${deployed}"
  echo "Image:    ${config_image}"
  exit 1
fi

echo "QA is running ${IMAGE}:sha-${EXPECTED_SHA}."
