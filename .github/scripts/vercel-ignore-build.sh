#!/usr/bin/env bash
# Ignored Build Step for vercel.json ignoreCommand.
# Exit 0 skips the build. Any other exit builds.
#
# Compares the commit being deployed with VERCEL_GIT_PREVIOUS_SHA, the SHA
# of the last successful deployment of this project and branch. It does not
# compare with HEAD^. A docs-only tip still builds when app paths changed
# in an earlier commit that never reached READY.
#
# If VERCEL_GIT_PREVIOUS_SHA is missing, is not a full SHA, or that commit
# cannot be fetched into this clone (Vercel often clones shallow), the build
# runs. Fetch stderr is discarded: a remote URL can embed a token.
#
# prod-migration-lib.sh sources this file. Executing it maps "cannot
# compare" to exit 1 so Vercel builds.

vercel_ignore_commit_exists() {
  git cat-file -e "${1}^{commit}" 2>/dev/null
}

# Return 0 when the commit is present after the fetch attempts.
vercel_ignore_fetch_commit() {
  local sha="$1"
  GIT_TERMINAL_PROMPT=0 git fetch --no-tags --depth=1 origin "$sha" >/dev/null 2>&1 || true
  if vercel_ignore_commit_exists "$sha"; then
    return 0
  fi
  GIT_TERMINAL_PROMPT=0 git fetch --no-tags origin "$sha" >/dev/null 2>&1 || true
  if vercel_ignore_commit_exists "$sha"; then
    return 0
  fi
  if [ "$(GIT_TERMINAL_PROMPT=0 git rev-parse --is-shallow-repository 2>/dev/null || true)" = "true" ]; then
    GIT_TERMINAL_PROMPT=0 git fetch --no-tags --unshallow origin >/dev/null 2>&1 \
      || GIT_TERMINAL_PROMPT=0 git fetch --no-tags --deepen=1000 origin >/dev/null 2>&1 \
      || true
  fi
  vercel_ignore_commit_exists "$sha"
}

# Return 0 when every listed path is unchanged since the previous deployment.
# Return 1 when a listed path changed.
# Return 2 when the previous deployment cannot be compared; the build must run.
ignore_build_decision() {
  local prev current diff_code
  local -a paths=("$@")
  if [ "${#paths[@]}" -eq 0 ]; then
    echo "ignoreCommand listed no paths. Building." >&2
    return 2
  fi
  prev="${VERCEL_GIT_PREVIOUS_SHA:-}"
  if [ -z "$prev" ]; then
    echo "VERCEL_GIT_PREVIOUS_SHA is unset. Building." >&2
    return 2
  fi
  if ! [[ "$prev" =~ ^[0-9a-fA-F]{40}$ ]]; then
    echo "VERCEL_GIT_PREVIOUS_SHA is not a 40-character git SHA. Building." >&2
    return 2
  fi
  prev="$(printf '%s' "$prev" | tr '[:upper:]' '[:lower:]')"
  current="${VERCEL_GIT_COMMIT_SHA:-${GITHUB_SHA:-}}"
  if ! [[ "$current" =~ ^[0-9a-fA-F]{40}$ ]]; then
    current="$(git rev-parse HEAD 2>/dev/null || true)"
  fi
  current="$(printf '%s' "$current" | tr '[:upper:]' '[:lower:]')"
  if ! [[ "$current" =~ ^[0-9a-f]{40}$ ]]; then
    echo "Could not read the commit being deployed. Building." >&2
    return 2
  fi
  if ! vercel_ignore_commit_exists "$current"; then
    echo "Commit ${current} is not in this clone. Building." >&2
    return 2
  fi
  if ! vercel_ignore_commit_exists "$prev"; then
    echo "Previous deployment ${prev} is not in this clone. Fetching it." >&2
    vercel_ignore_fetch_commit "$prev" || true
  fi
  if ! vercel_ignore_commit_exists "$prev"; then
    echo "Previous deployment ${prev} is still not available. Building." >&2
    return 2
  fi
  diff_code=0
  git diff --quiet "$prev" "$current" -- "${paths[@]}" || diff_code=$?
  case "$diff_code" in
    0)
      echo "No changes in ignoreCommand paths since ${prev}. Skipping the build." >&2
      return 0
      ;;
    1)
      echo "ignoreCommand paths changed since ${prev}. Building." >&2
      return 1
      ;;
    *)
      echo "git diff failed (exit ${diff_code}) while evaluating ignoreCommand. Building." >&2
      return 2
      ;;
  esac
}

if [[ "${BASH_SOURCE[0]}" == "$0" ]]; then
  ignore_build_decision "$@"
  code=$?
  if [ "$code" -eq 0 ]; then
    exit 0
  fi
  exit 1
fi
