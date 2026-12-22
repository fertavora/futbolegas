#!/usr/bin/env bash
# Cases for the QA image check. No Docker daemon: the decision script reads
# probe lines, and one case runs the probe against a stub docker.
set -euo pipefail

root="$(cd "$(dirname "$0")" && pwd)"
VERIFY="${root}/verify-qa-image-ref.sh"
PROBE="${root}/probe-qa-image.sh"

IMAGE_NAME="ghcr.io/fertavora/litoral-beach-web"
HEAD="e73357899a23660f1319f75ae0eb706b9bfec24b"
OTHER="aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
RUNNING="sha256:982b8044a6c020126cf3c8b23285618dbe0cd108755d3ae6d6bca907e8343c2f"
OTHER_ID="sha256:1111111111111111111111111111111111111111111111111111111111111111"
MANIFEST="sha256:2222222222222222222222222222222222222222222222222222222222222222"

failures=0

expect_ok() {
  local name="$1"
  local sha="$2"
  local probe="$3"
  local needle="${4:-QA is running ${IMAGE_NAME}:sha-${sha}.}"
  local out rc
  set +e
  out="$(printf '%s\n' "$probe" | IMAGE="$IMAGE_NAME" EXPECTED_SHA="$sha" bash "$VERIFY")"
  rc=$?
  set -e
  if [ "$rc" -ne 0 ]; then
    echo "FAIL ${name}: exit ${rc}"
    printf '%s\n' "$out"
    failures=$((failures + 1))
    return
  fi
  if ! printf '%s\n' "$out" | grep -F -q -- "$needle"; then
    echo "FAIL ${name}: missing [${needle}]"
    printf '%s\n' "$out"
    failures=$((failures + 1))
    return
  fi
  echo "ok ${name}"
}

expect_fail() {
  local name="$1"
  local sha="$2"
  local probe="$3"
  local needle="$4"
  local out rc
  set +e
  out="$(printf '%s\n' "$probe" | IMAGE="$IMAGE_NAME" EXPECTED_SHA="$sha" bash "$VERIFY")"
  rc=$?
  set -e
  if [ "$rc" -eq 0 ]; then
    echo "FAIL ${name}: unexpected success"
    printf '%s\n' "$out"
    failures=$((failures + 1))
    return
  fi
  if ! printf '%s\n' "$out" | grep -F -q -- "$needle"; then
    echo "FAIL ${name}: missing [${needle}]"
    printf '%s\n' "$out"
    failures=$((failures + 1))
    return
  fi
  echo "ok ${name}"
}

tag="${IMAGE_NAME}:sha-${HEAD}"
other_tag="${IMAGE_NAME}:sha-${OTHER}"

# The run #28 failure: Config.Image is the PR tag and the Compose label is the
# image ID. They are the same image, so the check must pass.
expect_ok "compose image id matches running image and PR tag" "$HEAD" \
"CONFIG_IMAGE=${tag}
COMPOSE_IMAGE=${RUNNING}
IMAGE_ID=${RUNNING}
SHA_TAG=${tag}"

expect_fail "compose image id is a different image" "$HEAD" \
"CONFIG_IMAGE=${tag}
COMPOSE_IMAGE=${OTHER_ID}
IMAGE_ID=${RUNNING}" \
"does not identify the running image"

expect_fail "matching image id does not accept another commit" "$HEAD" \
"CONFIG_IMAGE=${other_tag}
COMPOSE_IMAGE=${RUNNING}
IMAGE_ID=${RUNNING}" \
"does not match the PR head"

expect_ok "manifest digest of the running image is accepted" "$HEAD" \
"CONFIG_IMAGE=${tag}
COMPOSE_IMAGE=${MANIFEST}
IMAGE_ID=${RUNNING}
REPO_DIGEST=${IMAGE_NAME}@${MANIFEST}"

expect_fail "manifest digest does not accept another commit" "$HEAD" \
"CONFIG_IMAGE=${other_tag}
COMPOSE_IMAGE=${MANIFEST}
IMAGE_ID=${RUNNING}
REPO_DIGEST=${IMAGE_NAME}@${MANIFEST}" \
"does not match the PR head"

expect_fail "manifest digest of another image is rejected" "$HEAD" \
"CONFIG_IMAGE=${tag}
COMPOSE_IMAGE=${MANIFEST}
IMAGE_ID=${RUNNING}
REPO_DIGEST=${IMAGE_NAME}@${RUNNING}" \
"does not identify the running image"

expect_fail "digest label without an image id or repo digest" "$HEAD" \
"CONFIG_IMAGE=${tag}
COMPOSE_IMAGE=${RUNNING}" \
"does not identify the running image"

expect_ok "digest label still passes when tags cannot be listed" "$HEAD" \
"CONFIG_IMAGE=${tag}
COMPOSE_IMAGE=${RUNNING}
IMAGE_ID=${RUNNING}
SHA_TAGS_UNKNOWN=1"

expect_ok "name labels that match still pass" "$HEAD" \
"CONFIG_IMAGE=${tag}
COMPOSE_IMAGE=${tag}
IMAGE_ID=${OTHER_ID}"

expect_ok "name@sha256 references compare by name, not by image id" "$HEAD" \
"CONFIG_IMAGE=${tag}@${RUNNING}
COMPOSE_IMAGE=${tag}@${MANIFEST}
IMAGE_ID=${OTHER_ID}"

expect_fail "different name labels still disagree" "$HEAD" \
"CONFIG_IMAGE=${tag}
COMPOSE_IMAGE=${other_tag}
IMAGE_ID=${RUNNING}" \
"disagree"

expect_fail "uppercase digest is not treated as an image id" "$HEAD" \
"CONFIG_IMAGE=${tag}
COMPOSE_IMAGE=sha256:982B8044A6C020126CF3C8B23285618DBE0CD108755D3AE6D6BCA907E8343C2F
IMAGE_ID=${RUNNING}" \
"disagree"

expect_fail "short digest is not treated as an image id" "$HEAD" \
"CONFIG_IMAGE=${tag}
COMPOSE_IMAGE=sha256:982b8044
IMAGE_ID=${RUNNING}" \
"disagree"

expect_fail "compose label with a space" "$HEAD" \
"CONFIG_IMAGE=${tag}
COMPOSE_IMAGE=${tag} extra" \
"not a single token"

expect_fail "unusable @sha256 suffix" "$HEAD" \
"CONFIG_IMAGE=${tag}
COMPOSE_IMAGE=${tag}@sha256:dead" \
"not usable"

expect_ok "missing compose label keeps the tag check" "$HEAD" \
"CONFIG_IMAGE=${tag}
COMPOSE_IMAGE=-
IMAGE_ID=${RUNNING}"

expect_ok "absent compose line keeps the tag check" "$HEAD" \
"CONFIG_IMAGE=${tag}
IMAGE_ID=${RUNNING}"

expect_fail "config tag of another commit" "$HEAD" \
"CONFIG_IMAGE=${other_tag}
COMPOSE_IMAGE=${other_tag}" \
"does not match the PR head"

expect_fail "sha- tag that is not 40 hex" "$HEAD" \
"CONFIG_IMAGE=${IMAGE_NAME}:sha-abc
COMPOSE_IMAGE=${IMAGE_NAME}:sha-abc" \
"does not record a full git SHA"

expect_ok "floating :qa tag plus the image id and one sha- tag" "$HEAD" \
"CONFIG_IMAGE=${IMAGE_NAME}:qa
COMPOSE_IMAGE=${RUNNING}
IMAGE_ID=${RUNNING}
SHA_TAG=${tag}"

expect_fail "floating :qa tag whose sha- tag is another commit" "$HEAD" \
"CONFIG_IMAGE=${IMAGE_NAME}:qa
COMPOSE_IMAGE=${RUNNING}
IMAGE_ID=${RUNNING}
SHA_TAG=${other_tag}" \
"does not match the PR head"

expect_fail "floating :qa tag with a digest of another image" "$HEAD" \
"CONFIG_IMAGE=${IMAGE_NAME}:qa
COMPOSE_IMAGE=${OTHER_ID}
IMAGE_ID=${RUNNING}
SHA_TAG=${tag}" \
"does not identify the running image"

expect_fail "floating :qa tag with two commits" "$HEAD" \
"CONFIG_IMAGE=${IMAGE_NAME}:qa
COMPOSE_IMAGE=${RUNNING}
IMAGE_ID=${RUNNING}
SHA_TAG=${tag}
SHA_TAG=${other_tag}" \
"more than one sha- tag"

expect_ok "floating :qa whose compose label repeats the tag" "$HEAD" \
"CONFIG_IMAGE=${IMAGE_NAME}:qa
COMPOSE_IMAGE=${IMAGE_NAME}:qa
SHA_TAG=${tag}"

expect_ok "repeated sha- tag of the same commit" "$HEAD" \
"CONFIG_IMAGE=${IMAGE_NAME}:qa
COMPOSE_IMAGE=${IMAGE_NAME}:qa
SHA_TAG=${tag}
SHA_TAG=${tag}"

expect_ok "bare image id reference resolved by its sha- tag" "$HEAD" \
"CONFIG_IMAGE=${RUNNING}
COMPOSE_IMAGE=${RUNNING}
IMAGE_ID=${RUNNING}
SHA_TAG=${tag}"

expect_ok "name@digest reference resolved by its sha- tag" "$HEAD" \
"CONFIG_IMAGE=${IMAGE_NAME}@${MANIFEST}
COMPOSE_IMAGE=${RUNNING}
IMAGE_ID=${RUNNING}
SHA_TAG=${tag}"

expect_fail "tags unknown on a floating reference" "$HEAD" \
"CONFIG_IMAGE=${IMAGE_NAME}:qa
COMPOSE_IMAGE=${IMAGE_NAME}:qa
SHA_TAGS_UNKNOWN=1" \
"tags could not be read"

expect_fail "duplicate image reference" "$HEAD" \
"CONFIG_IMAGE=${tag}
CONFIG_IMAGE=${tag}" \
"more than one image reference"

expect_fail "duplicate image id" "$HEAD" \
"CONFIG_IMAGE=${tag}
IMAGE_ID=${RUNNING}
IMAGE_ID=${RUNNING}" \
"more than one image ID"

expect_fail "unexpected probe line" "$HEAD" \
"CONFIG_IMAGE=${tag}
NOTE=hello" \
"Unexpected probe output"

expect_fail "invalid repo digest" "$HEAD" \
"CONFIG_IMAGE=${tag}
REPO_DIGEST=not-a-digest" \
"not usable"

expect_fail "invalid image id" "$HEAD" \
"CONFIG_IMAGE=${tag}
IMAGE_ID=latest" \
"not usable"

expect_fail "image reference with a space" "$HEAD" \
"CONFIG_IMAGE=${tag} extra
COMPOSE_IMAGE=${tag}" \
"not a single token"

# A name match does not consult sha- tags. An extra tag must not flip the result.
expect_ok "name match ignores an extra sha- tag" "$HEAD" \
"CONFIG_IMAGE=${tag}
COMPOSE_IMAGE=${tag}
SHA_TAG=${other_tag}"

out="$(printf '%s\n' "CONFIG_IMAGE=${tag}" | EXPECTED_SHA="$HEAD" bash "$VERIFY" 2>&1 || true)"
if ! printf '%s\n' "$out" | grep -F -q -- "IMAGE is not set"; then
  echo "FAIL missing IMAGE"
  printf '%s\n' "$out"
  failures=$((failures + 1))
else
  echo "ok missing IMAGE"
fi

out="$(printf '%s\n' "CONFIG_IMAGE=${tag}" | IMAGE="$IMAGE_NAME" EXPECTED_SHA="e733578" bash "$VERIFY" 2>&1 || true)"
if ! printf '%s\n' "$out" | grep -F -q -- "not a full 40-character hex SHA"; then
  echo "FAIL short SHA"
  printf '%s\n' "$out"
  failures=$((failures + 1))
else
  echo "ok short SHA"
fi

# Probe and verify together, with a stub docker standing in for the VPS.
integration() {
  local name="$1"
  local compose_id="$2"
  local want_ok="$3"
  local tmp stub home workdir out rc
  tmp="$(mktemp -d)"
  stub="${tmp}/docker"
  home="${tmp}/home"
  workdir="${home}/apps/litoral-qa"
  mkdir -p "$workdir"
  cat > "$stub" <<'EOF'
#!/bin/bash
set -euo pipefail
if [ "$1" = "ps" ]; then
  printf '%s\n' "${STUB_CID}"
  exit 0
fi
if [ "$1" = "image" ]; then
  printf '%s\n' "${STUB_IMAGE_INSPECT}"
  exit 0
fi
if [ "$1" = "inspect" ]; then
  format="$3"
  case "$format" in
    '{{.Config.Image}}')
      printf '%s\n' "${STUB_CONFIG}"
      ;;
    '{{.Image}}')
      printf '%s\n' "${STUB_IMAGE_ID}"
      ;;
    *com.docker.compose.image*)
      printf '%s\n' "${STUB_COMPOSE}"
      ;;
    *working_dir*)
      printf '%s\n' "${STUB_WORKDIR}"
      ;;
    *PortBindings*)
      printf '%s\n' "6300"
      ;;
    *)
      echo "stub docker: unknown inspect format: ${format}" >&2
      exit 1
      ;;
  esac
  exit 0
fi
echo "stub docker: unexpected: $*" >&2
exit 1
EOF
  chmod +x "$stub"
  set +e
  out="$(
    PATH="${tmp}:${PATH}" \
    HOME="$home" \
    STUB_CID="abc123" \
    STUB_CONFIG="${IMAGE_NAME}:sha-${HEAD}" \
    STUB_COMPOSE="$compose_id" \
    STUB_IMAGE_ID="$RUNNING" \
    STUB_WORKDIR="$(cd "$workdir" && pwd -P)" \
    STUB_IMAGE_INSPECT="$(printf '%s\n' "TAG=${IMAGE_NAME}:qa" "TAG=${IMAGE_NAME}:sha-${HEAD}" "DIGEST=${IMAGE_NAME}@${RUNNING}")" \
    bash "$PROBE" | IMAGE="$IMAGE_NAME" EXPECTED_SHA="$HEAD" bash "$VERIFY"
  )"
  rc=$?
  set -e
  rm -rf "$tmp"
  if [ "$want_ok" -eq 1 ] && [ "$rc" -ne 0 ]; then
    echo "FAIL ${name}: exit ${rc}"
    printf '%s\n' "$out"
    failures=$((failures + 1))
    return
  fi
  if [ "$want_ok" -eq 0 ] && [ "$rc" -eq 0 ]; then
    echo "FAIL ${name}: unexpected success"
    printf '%s\n' "$out"
    failures=$((failures + 1))
    return
  fi
  echo "ok ${name}"
}

integration "probe plus verify accepts the image id label" "$RUNNING" 1
integration "probe plus verify rejects a different image id" "$OTHER_ID" 0

if [ "$failures" -ne 0 ]; then
  echo "${failures} failed"
  exit 1
fi
echo "all passed"
