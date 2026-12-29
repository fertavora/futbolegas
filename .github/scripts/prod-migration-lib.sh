#!/usr/bin/env bash
# Helpers for .github/workflows/release.yml and the VPS migration scripts.
# Source this file from a workflow step, or run a subcommand:
#   prod-migration-lib.sh classify <log>
#   prod-migration-lib.sh show-log <log>
#   prod-migration-lib.sh trigger-hook
#   prod-migration-lib.sh post-hook
#   prod-migration-lib.sh classify-vercel-state <readyState>
#   prod-migration-lib.sh select-vercel-deployment <json> <cutoff-ms> <sha>
#
# post-hook skips the https check. The workflow calls trigger-hook only.
# Nothing in this file prints secret values.

require_main() {
  if [ "${GITHUB_REF:-}" != "refs/heads/main" ]; then
    echo "This workflow only migrates and deploys production from refs/heads/main (got ${GITHUB_REF:-<unset>})." >&2
    return 1
  fi
}

require_develop() {
  if [ "${GITHUB_REF:-}" != "refs/heads/develop" ]; then
    echo "This workflow only migrates QA from refs/heads/develop (got ${GITHUB_REF:-<unset>})." >&2
    return 1
  fi
}

require_supabase() {
  local missing=0
  if [ -z "${SUPABASE_ACCESS_TOKEN:-}" ]; then
    echo "Missing SUPABASE_ACCESS_TOKEN. It must be a repository secret. The value was not printed." >&2
    missing=1
  fi
  if [ -z "${SUPABASE_DB_PASSWORD:-}" ]; then
    echo "Missing SUPABASE_DB_PASSWORD. It must be a repository secret. The value was not printed." >&2
    missing=1
  fi
  if [ -z "${SUPABASE_PROJECT_REF:-}" ] && [ -n "${SUPABASE_PROJECT_REF_FROM_SECRET:-}" ]; then
    SUPABASE_PROJECT_REF="$SUPABASE_PROJECT_REF_FROM_SECRET"
    export SUPABASE_PROJECT_REF
  fi
  unset SUPABASE_PROJECT_REF_FROM_SECRET || true
  if [ -z "${SUPABASE_PROJECT_REF:-}" ]; then
    echo "Missing SUPABASE_PROJECT_REF. Set it as a repository variable, or as a repository secret of the same name. The value was not printed." >&2
    missing=1
  elif ! [[ "$SUPABASE_PROJECT_REF" =~ ^[a-z]{20}$ ]]; then
    echo "SUPABASE_PROJECT_REF must be exactly 20 lowercase letters (the project ref). The value was not printed." >&2
    missing=1
  fi
  if [ "$missing" -ne 0 ]; then
    return 1
  fi
}

# Session-pooler endpoint for pg_dump. The direct host db.<ref>.supabase.co is
# IPv6-only unless the project bought the IPv4 add-on, and GitHub-hosted
# runners have no IPv6. Transaction mode (port 6543) cannot take a pg_dump.
# Values are never printed.
require_pg_dump_target() {
  local missing=0 name
  for name in SUPABASE_DB_HOST SUPABASE_DB_USER SUPABASE_DB_PORT SUPABASE_DB_NAME SUPABASE_DB_PASSWORD; do
    if [ -z "${!name:-}" ]; then
      echo "Missing ${name}. The pre-migration backup uses the same session-pooler secrets as supabase-backup.yml. The value was not printed." >&2
      missing=1
    fi
  done
  if [ "$missing" -ne 0 ]; then
    return 1
  fi
  if [ "$SUPABASE_DB_PORT" != "5432" ]; then
    echo "SUPABASE_DB_PORT must be 5432 (session pooler). Port 6543 is transaction mode and cannot take a pg_dump. The value was not printed." >&2
    return 1
  fi
  case "$SUPABASE_DB_HOST" in
    *.pooler.supabase.com) ;;
    *)
      echo "SUPABASE_DB_HOST must be the session pooler (a name ending in .pooler.supabase.com), the same value as supabase-backup.yml. The direct host is IPv6-only. The value was not printed." >&2
      return 1
      ;;
  esac
  case "$SUPABASE_DB_USER" in
    *.*) ;;
    *)
      echo "SUPABASE_DB_USER must be the session-pooler role postgres.<project-ref>, not the direct role postgres. The value was not printed." >&2
      return 1
      ;;
  esac
}

# postgresql://USER:PASSWORD@HOST:PORT/NAME?sslmode=require
# Password and user are URL-encoded. The caller must not print the result.
prod_pooler_db_url() {
  local encoded_user encoded_password
  require_pg_dump_target || return 1
  encoded_user="$(python3 -c 'import urllib.parse,sys; print(urllib.parse.quote(sys.argv[1], safe=""))' "$SUPABASE_DB_USER")"
  encoded_password="$(python3 -c 'import urllib.parse,sys; print(urllib.parse.quote(sys.argv[1], safe=""))' "$SUPABASE_DB_PASSWORD")"
  printf 'postgresql://%s:%s@%s:%s/%s?sslmode=require' \
    "$encoded_user" "$encoded_password" "$SUPABASE_DB_HOST" "$SUPABASE_DB_PORT" "$SUPABASE_DB_NAME"
}

# Print a production CLI log after replacing pooler secrets with ***.
show_prod_log() {
  local file="$1"
  local contents password_encoded user_encoded
  if [ ! -f "$file" ]; then
    echo "Command log not found. Not printing it." >&2
    return 1
  fi
  contents="$(<"$file")"
  if [ -n "${SUPABASE_DB_PASSWORD:-}" ]; then
    password_encoded="$(python3 -c 'import urllib.parse,sys; print(urllib.parse.quote(sys.argv[1], safe=""))' "$SUPABASE_DB_PASSWORD")"
    contents="${contents//"$SUPABASE_DB_PASSWORD"/***}"
    if [ -n "$password_encoded" ]; then
      contents="${contents//"$password_encoded"/***}"
    fi
  fi
  if [ -n "${SUPABASE_DB_USER:-}" ]; then
    user_encoded="$(python3 -c 'import urllib.parse,sys; print(urllib.parse.quote(sys.argv[1], safe=""))' "$SUPABASE_DB_USER")"
    contents="${contents//"$SUPABASE_DB_USER"/***}"
    if [ -n "$user_encoded" ]; then
      contents="${contents//"$user_encoded"/***}"
    fi
  fi
  if [ -n "${SUPABASE_DB_HOST:-}" ]; then
    contents="${contents//"$SUPABASE_DB_HOST"/***}"
  fi
  if [ -n "${SUPABASE_ACCESS_TOKEN:-}" ] && [[ "$contents" == *"$SUPABASE_ACCESS_TOKEN"* ]]; then
    echo "Refusing to print the command log because it contains the Supabase access token." >&2
    return 1
  fi
  printf '%s\n' "$contents"
}

require_hook() {
  if [ -z "${VERCEL_DEPLOY_HOOK_PROD:-}" ]; then
    echo "Missing VERCEL_DEPLOY_HOOK_PROD. It must be a repository secret. The value was not printed." >&2
    return 1
  fi
}

# Print origin/main. Return 2 when the tip cannot be read.
# Does not print fetch stderr: a checkout remote can embed a token.
read_origin_main_tip() {
  if ! git fetch --no-tags origin main >/dev/null 2>&1; then
    return 2
  fi
  git rev-parse origin/main
}

# Return 0 when origin/main is still this commit.
# Return 1 when main has moved (caller should skip the hook and exit 0).
# Return 2 when the tip could not be read (caller should fail and not deploy).
main_is_this_sha() {
  local tip code
  set +e
  tip="$(read_origin_main_tip)"
  code=$?
  set -e
  if [ "$code" -ne 0 ] || [ -z "$tip" ]; then
    echo "Could not read origin/main. Not calling the deploy hook." >&2
    return 2
  fi
  if [ "$tip" = "${GITHUB_SHA:-}" ]; then
    return 0
  fi
  echo "::notice::origin/main is ${tip}; this run is ${GITHUB_SHA:-<unset>}. Skipping the deploy hook so the newer push applies its migrations first."
  return 1
}

# After the hook: return 1 when main moved to another SHA.
# The caller should warn and stop waiting. The newer push deploys itself.
# Return 2 when the tip could not be read. Return 0 when it is still this commit.
main_moved_since_hook() {
  local tip code
  set +e
  tip="$(read_origin_main_tip)"
  code=$?
  set -e
  if [ "$code" -ne 0 ] || [ -z "$tip" ]; then
    return 2
  fi
  if [ "$tip" = "${GITHUB_SHA:-}" ]; then
    return 0
  fi
  echo "::warning::origin/main is ${tip}; this run is ${GITHUB_SHA:-<unset>}. The hook may have deployed the newer commit. Not waiting for a deployment of this commit. The newer push's run will deploy."
  return 1
}

assert_log_has_no_secrets() {
  local file="$1"
  local contents
  if [ ! -f "$file" ]; then
    echo "Command log not found. Not printing it." >&2
    return 1
  fi
  contents="$(<"$file")"
  if [ -n "${SUPABASE_DB_PASSWORD:-}" ] && [[ "$contents" == *"$SUPABASE_DB_PASSWORD"* ]]; then
    echo "Refusing to print the command log because it contains the database password." >&2
    return 1
  fi
  if [ "${2:-}" = "--hide-endpoint" ]; then
    if [ -n "${SUPABASE_DB_HOST:-}" ] && [[ "$contents" == *"$SUPABASE_DB_HOST"* ]]; then
      echo "Refusing to print the command log because it contains the database host." >&2
      return 1
    fi
    if [ -n "${SUPABASE_DB_USER:-}" ] && [[ "$contents" == *"$SUPABASE_DB_USER"* ]]; then
      echo "Refusing to print the command log because it contains the database user." >&2
      return 1
    fi
  fi
  if [ -n "${SUPABASE_ACCESS_TOKEN:-}" ] && [[ "$contents" == *"$SUPABASE_ACCESS_TOKEN"* ]]; then
    echo "Refusing to print the command log because it contains the Supabase access token." >&2
    return 1
  fi
  if [ -n "${VERCEL_DEPLOY_HOOK_PROD:-}" ] && [[ "$contents" == *"$VERCEL_DEPLOY_HOOK_PROD"* ]]; then
    echo "Refusing to print the command log because it contains the deploy hook URL." >&2
    return 1
  fi
  if [ -n "${VERCEL_TOKEN:-}" ] && [[ "$contents" == *"$VERCEL_TOKEN"* ]]; then
    echo "Refusing to print the command log because it contains the Vercel token." >&2
    return 1
  fi
  if [ -n "${QA_DB_PASSWORD:-}" ] && [[ "$contents" == *"$QA_DB_PASSWORD"* ]]; then
    echo "Refusing to print the command log because it contains the QA database password." >&2
    return 1
  fi
  if [ -n "${DEMO_DB_PASSWORD:-}" ] && [[ "$contents" == *"$DEMO_DB_PASSWORD"* ]]; then
    echo "Refusing to print the command log because it contains the demo database password." >&2
    return 1
  fi
}

show_log() {
  local file="$1"
  assert_log_has_no_secrets "$@"
  cat "$file"
}

classify_dry_run() {
  local file="$1"
  local clean target_lines project_lines pooler_lines local_lines dry_run up_to_date would_push would_seed would_roles
  if [ ! -f "$file" ]; then
    echo "Dry-run log not found." >&2
    return 1
  fi
  clean="$(mktemp)"
  sed -E 's/\x1b\[[0-9;]*[A-Za-z]//g' "$file" >"$clean"
  target_lines="$(grep -c -E '^Target: ' "$clean" || true)"
  project_lines="$(grep -c -E '^Target: project ' "$clean" || true)"
  pooler_lines="$(grep -c -E '^Target: custom Postgres ' "$clean" || true)"
  local_lines="$(grep -c -E '^Target: local stack' "$clean" || true)"
  dry_run="$(grep -c -F 'DRY RUN: migrations will *not* be pushed to the database.' "$clean" || true)"
  up_to_date="$(grep -c -F 'Remote database is up to date.' "$clean" || true)"
  would_push="$(grep -c -F 'Would push these migrations:' "$clean" || true)"
  would_seed="$(grep -c -F 'Would seed these files:' "$clean" || true)"
  would_roles="$(grep -c -F 'Would create custom roles' "$clean" || true)"
  rm -f "$clean"

  if [ "$target_lines" -ne 1 ] || [ "$local_lines" -ne 0 ] || [ "$dry_run" -ne 1 ]; then
    echo "Dry-run did not target production. Not deploying." >&2
    return 1
  fi
  if [ "$project_lines" -ne 1 ] && [ "$pooler_lines" -ne 1 ]; then
    echo "Dry-run did not target production. Not deploying." >&2
    return 1
  fi
  if [ "$would_seed" -ne 0 ] || [ "$would_roles" -ne 0 ]; then
    echo "Dry-run wants to seed data or create roles. Not deploying." >&2
    return 1
  fi
  if [ "$up_to_date" -eq 1 ] && [ "$would_push" -eq 0 ]; then
    echo "false"
    return 0
  fi
  if [ "$up_to_date" -eq 0 ] && [ "$would_push" -eq 1 ]; then
    echo "true"
    return 0
  fi
  echo "Could not tell whether production migrations are pending. Not deploying." >&2
  return 1
}

# Dry-run against a VPS database reached through --db-url / --remote=<url>.
# Accepts a custom Postgres target or a loopback URL. Rejects a hosted project.
classify_vps_dry_run() {
  local file="$1"
  local clean target_lines project_lines dry_run up_to_date would_push would_seed would_roles
  if [ ! -f "$file" ]; then
    echo "Dry-run log not found." >&2
    return 1
  fi
  clean="$(mktemp)"
  sed -E 's/\x1b\[[0-9;]*[A-Za-z]//g' "$file" >"$clean"
  target_lines="$(grep -c -E '^Target: ' "$clean" || true)"
  project_lines="$(grep -c -E '^Target: project ' "$clean" || true)"
  dry_run="$(grep -c -F 'DRY RUN: migrations will *not* be pushed to the database.' "$clean" || true)"
  up_to_date="$(grep -c -E '^(Remote|Local) database is up to date\.$' "$clean" || true)"
  would_push="$(grep -c -F 'Would push these migrations:' "$clean" || true)"
  would_seed="$(grep -c -F 'Would seed these files:' "$clean" || true)"
  would_roles="$(grep -c -F 'Would create custom roles' "$clean" || true)"
  rm -f "$clean"

  if [ "$project_lines" -ne 0 ] || [ "$dry_run" -ne 1 ]; then
    echo "Dry-run did not target the VPS database URL. Not migrating." >&2
    return 1
  fi
  if [ "$target_lines" -gt 0 ] && ! grep -Eq '^Target: (custom Postgres|local stack) ' <<<"$(sed -E 's/\x1b\[[0-9;]*[A-Za-z]//g' "$file")"; then
    echo "Dry-run did not target the VPS database URL. Not migrating." >&2
    return 1
  fi
  if [ "$would_seed" -ne 0 ] || [ "$would_roles" -ne 0 ]; then
    echo "Dry-run wants to seed data or create roles. Not migrating." >&2
    return 1
  fi
  if [ "$up_to_date" -eq 1 ] && [ "$would_push" -eq 0 ]; then
    echo "false"
    return 0
  fi
  if [ "$up_to_date" -eq 0 ] && [ "$would_push" -eq 1 ]; then
    echo "true"
    return 0
  fi
  echo "Could not tell whether VPS migrations are pending. Not migrating." >&2
  return 1
}

# Basenames the dry-run would apply, one per line. Empty when nothing is pending.
list_pending_migrations() {
  local file="$1"
  local clean
  if [ ! -f "$file" ]; then
    echo "Dry-run log not found." >&2
    return 1
  fi
  clean="$(mktemp)"
  sed -E 's/\x1b\[[0-9;]*[A-Za-z]//g' "$file" >"$clean"
  awk '
    $0 == "Would push these migrations:" { grab = 1; next }
    grab && ($0 == "" || $0 ~ /^Would /) { exit }
    grab && /^ • / { sub(/^ • /, ""); print }
  ' "$clean"
  rm -f "$clean"
}

assert_hook_url() {
  local url="${VERCEL_DEPLOY_HOOK_PROD:-}"
  if [ -z "$url" ]; then
    echo "Missing VERCEL_DEPLOY_HOOK_PROD. The value was not printed." >&2
    return 1
  fi
  case "$url" in
    https://*) ;;
    *)
      echo "VERCEL_DEPLOY_HOOK_PROD must be an https URL. The value was not printed." >&2
      return 1
      ;;
  esac
}

# POST the hook URL. Does not check the scheme. Does not print the URL or the body.
post_hook_url() {
  local url="${VERCEL_DEPLOY_HOOK_PROD:-}"
  local body status_file status job_id
  if [ -z "$url" ]; then
    echo "Missing VERCEL_DEPLOY_HOOK_PROD. The value was not printed." >&2
    return 1
  fi
  body="$(mktemp)"
  status_file="$(mktemp)"
  if ! curl --silent --output "$body" --write-out '%{http_code}' \
    --request POST \
    --max-time 60 \
    "$url" >"$status_file"; then
    rm -f "$body" "$status_file"
    echo "Vercel deploy hook request failed before an HTTP status. The hook URL was not printed." >&2
    return 1
  fi
  status="$(tr -d '[:space:]' <"$status_file")"
  case "$status" in
    2[0-9][0-9]) ;;
    *)
      rm -f "$body" "$status_file"
      echo "Vercel deploy hook rejected the request (HTTP ${status}). The hook URL was not printed." >&2
      return 1
      ;;
  esac
  job_id="$(
    python3 -c 'import json,sys
try:
    data=json.load(open(sys.argv[1]))
except Exception:
    data={}
job=data.get("job") if isinstance(data, dict) else None
print(job.get("id", "") if isinstance(job, dict) else "")
' "$body"
  )"
  rm -f "$body" "$status_file"
  if [ -n "$job_id" ]; then
    echo "Vercel deploy hook accepted (HTTP ${status}, job ${job_id})."
  else
    echo "Vercel deploy hook accepted (HTTP ${status})."
  fi
}

trigger_hook() {
  assert_hook_url
  post_hook_url
}

# Default project for futbolegas. A repository variable overrides it.
default_vercel_project_id=prj_yourvercelprojectid

require_vercel_token() {
  if [ -z "${VERCEL_TOKEN:-}" ]; then
    echo "Missing VERCEL_TOKEN. It must be a repository secret: a Vercel access token that can read this project's deployments. The value was not printed." >&2
    return 1
  fi
  if [ "${#VERCEL_TOKEN}" -lt 20 ]; then
    echo "VERCEL_TOKEN is too short to be a Vercel access token. The value was not printed." >&2
    return 1
  fi
  if [[ "$VERCEL_TOKEN" == *[[:space:]]* || "$VERCEL_TOKEN" == *\\* || "$VERCEL_TOKEN" == *\"* || "$VERCEL_TOKEN" == *\'* ]]; then
    echo "VERCEL_TOKEN has a character this workflow will not put in a request header. The value was not printed." >&2
    return 1
  fi
}

require_vercel_project() {
  if [ -z "${VERCEL_PROJECT_ID:-}" ]; then
    VERCEL_PROJECT_ID="$default_vercel_project_id"
    export VERCEL_PROJECT_ID
  fi
  if ! [[ "$VERCEL_PROJECT_ID" =~ ^prj_[A-Za-z0-9]+$ ]]; then
    echo "VERCEL_PROJECT_ID must look like prj_…. The value was not printed." >&2
    return 1
  fi
}

# teamId and slug are optional. Pass them only when the repository variable is set.
# This project lives on team your-vercel-team, so the deploy job needs one of them.
require_vercel_team() {
  if [ -n "${VERCEL_TEAM_ID:-}" ] && ! [[ "$VERCEL_TEAM_ID" =~ ^team_[A-Za-z0-9]+$ ]]; then
    echo "VERCEL_TEAM_ID must look like team_…. The value was not printed." >&2
    return 1
  fi
  if [ -n "${VERCEL_TEAM_SLUG:-}" ] && ! [[ "$VERCEL_TEAM_SLUG" =~ ^[a-z0-9]+(-[a-z0-9]+)*$ ]]; then
    echo "VERCEL_TEAM_SLUG must be a team slug (lowercase letters, digits, hyphens). The value was not printed." >&2
    return 1
  fi
}

require_vercel() {
  require_vercel_token
  require_vercel_project
  require_vercel_team
  if ! command -v jq >/dev/null 2>&1; then
    echo "jq is required to read the Vercel deployment list." >&2
    return 1
  fi
}

# Millisecond clock sampled before the hook POST. Deployments created earlier
# are an older deploy of the same SHA and must not count.
mark_vercel_hook_start() {
  local now
  now="$(date +%s%3N)"
  if ! [[ "$now" =~ ^[0-9]{13}$ ]]; then
    echo "Could not read a millisecond clock before the deploy hook. Not calling the hook." >&2
    return 1
  fi
  VERCEL_HOOK_STARTED_MS="$now"
  export VERCEL_HOOK_STARTED_MS
  echo "Recorded the deploy-hook start time so an older production deployment of this commit is ignored."
}

# ready | error | canceled | building | none
# READY is the only success. ERROR and CANCELED fail the job.
# BUILDING (and the other in-progress states) keep polling.
# none means the deployment has not shown up yet.
classify_vercel_ready_state() {
  local state
  state="$(printf '%s' "${1:-}" | tr -d '[:space:]')"
  case "$state" in
    READY) printf 'ready\n' ;;
    ERROR|DELETED) printf 'error\n' ;;
    CANCELED) printf 'canceled\n' ;;
    BUILDING|QUEUED|INITIALIZING|BLOCKED) printf 'building\n' ;;
    none|"") printf 'none\n' ;;
    *) printf 'building\n' ;;
  esac
}

# Unit separator. Tab is IFS whitespace, so an empty inspectorUrl would
# collapse the fields of a tab-separated line.
vercel_field_sep=$'\x1f'

# Paths after the script name in vercel.json ignoreCommand. One per line.
# That command line is the only copy of the list.
vercel_ignore_path_list() {
  local out
  if [ ! -f vercel.json ]; then
    echo "vercel.json not found." >&2
    return 2
  fi
  if ! out="$(jq -er '
    .ignoreCommand // empty
    | capture("^bash \\.github/scripts/vercel-ignore-build\\.sh (?<paths>.+)$")
    | .paths
    | split(" ")
    | .[]
    | select(length > 0)
  ' vercel.json 2>/dev/null)"; then
    echo "vercel.json ignoreCommand is not 'bash .github/scripts/vercel-ignore-build.sh <paths>'." >&2
    return 2
  fi
  printf '%s\n' "$out"
}

vercel_ignore_script_path() {
  local here
  here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
  printf '%s\n' "${here}/vercel-ignore-build.sh"
}

# Return 0 when this commit would be ignored (no diff in those paths).
# Return 1 when a listed path changed. Return 2 when the check cannot be run.
# Same comparison as ignoreCommand: VERCEL_GIT_PREVIOUS_SHA versus this commit.
# An unset or unfetchable previous SHA returns 2. The caller must build.
vercel_ignore_would_skip() {
  local raw script
  local -a path_arr=()
  script="$(vercel_ignore_script_path)"
  if [ ! -f "$script" ]; then
    echo "vercel ignore script not found. Building." >&2
    return 2
  fi
  # shellcheck source=.github/scripts/vercel-ignore-build.sh
  source "$script"
  if ! raw="$(vercel_ignore_path_list)"; then
    return 2
  fi
  mapfile -t path_arr <<<"$raw"
  if [ "${#path_arr[@]}" -eq 0 ]; then
    echo "vercel.json ignoreCommand lists no paths." >&2
    return 2
  fi
  ignore_build_decision "${path_arr[@]}"
}

# Return 0 when the deploy hook must not be called.
# Return 1 when the hook must be called.
# workflow_dispatch always returns 1 and does not run vercel_ignore_would_skip.
# A push uses that check. "Cannot tell" still calls the hook.
decide_deploy_hook() {
  local ignore_code msg errexit=0
  if [ "${GITHUB_EVENT_NAME:-}" = "workflow_dispatch" ]; then
    msg="Manual workflow run (workflow_dispatch). Calling the production deploy hook and waiting until the deployment is READY. Not checking vercel.json ignoreCommand."
    echo "$msg"
    note_summary "$msg"
    return 1
  fi
  # set is global. The workflow captures this function's status under set +e,
  # so a non-zero return must not turn errexit back on.
  case $- in *e*) errexit=1 ;; esac
  set +e
  vercel_ignore_would_skip
  ignore_code=$?
  if [ "$errexit" -eq 1 ]; then
    set -e
  fi
  case "$ignore_code" in
    0)
      msg="No changes in the vercel.json ignoreCommand paths since the last successful production deployment. Skipping the deploy hook and the Vercel wait. Production stays on that build."
      echo "::warning::${msg}"
      note_summary "$msg"
      return 0
      ;;
    1)
      return 1
      ;;
    *)
      echo "::warning::Could not tell whether vercel.json ignoreCommand would skip this commit. Calling the deploy hook."
      return 1
      ;;
  esac
}

# Newest production deployment of this SHA created at or after cutoff_ms.
# Prints "none", or a unit-separator line:
# readyState, inspectorUrl, uid, created, errorMessage.
# A deployment with no git SHA is ignored.
select_production_deployment() {
  local file="$1"
  local cutoff="$2"
  local sha="$3"
  if [ ! -f "$file" ]; then
    echo "Deployment list not found." >&2
    return 1
  fi
  if ! [[ "$cutoff" =~ ^[0-9]+$ ]]; then
    echo "Deployment cutoff must be a millisecond timestamp." >&2
    return 1
  fi
  if ! [[ "$sha" =~ ^[0-9a-fA-F]{40}$ ]]; then
    echo "Deployment SHA must be 40 hex characters. The value was not printed." >&2
    return 1
  fi
  jq -r \
    --argjson cutoff "$cutoff" \
    --arg sha "$sha" \
    '
    (
      [
        (.deployments // [])[]
        | select((.target // "") == "production")
        | select(((.created | tonumber?) // -1) >= $cutoff)
        | . as $d
        | (
            [
              $d.meta.githubCommitSha,
              $d.meta.gitCommitSha,
              $d.meta.gitlabCommitSha,
              $d.meta.bitbucketCommitSha,
              $d.meta.cursorOriginCommitSha,
              $d.gitSource.sha
            ]
            | map(select(type == "string" and . != ""))
            | .[0] // ""
          ) as $found
        | select(($found | ascii_downcase) == ($sha | ascii_downcase))
      ]
      | sort_by((.created | tonumber))
      | .[-1]
    ) as $d
    | if $d == null then
        "none"
      else
        [
          (if (($d.readyState // "") | tostring) == "" then "BUILDING" else ($d.readyState | tostring) end),
          ($d.inspectorUrl // ""),
          ($d.uid // $d.id // ""),
          (($d.created | tonumber) | tostring),
          (if ($d.errorMessage | type) == "string" then $d.errorMessage else "" end | gsub("[\n\t\u001f]"; " ") | .[0:300])
        ]
        | join("\u001f")
      end
    ' "$file"
}

text_has_secret() {
  local text="$1"
  if [ -n "${VERCEL_TOKEN:-}" ] && [[ "$text" == *"$VERCEL_TOKEN"* ]]; then
    return 0
  fi
  if [ -n "${VERCEL_DEPLOY_HOOK_PROD:-}" ] && [[ "$text" == *"$VERCEL_DEPLOY_HOOK_PROD"* ]]; then
    return 0
  fi
  if [ -n "${SUPABASE_DB_PASSWORD:-}" ] && [[ "$text" == *"$SUPABASE_DB_PASSWORD"* ]]; then
    return 0
  fi
  if [ -n "${SUPABASE_ACCESS_TOKEN:-}" ] && [[ "$text" == *"$SUPABASE_ACCESS_TOKEN"* ]]; then
    return 0
  fi
  return 1
}

file_has_secret() {
  local file="$1"
  if [ ! -f "$file" ]; then
    return 1
  fi
  text_has_secret "$(<"$file")"
}

# Print a safe inspector line. Never prints a non-vercel URL (it could be a secret).
inspector_line() {
  local url="$1"
  if text_has_secret "$url"; then
    printf '%s\n' "The API returned an inspector URL that contained a secret, so it was not printed."
    return 0
  fi
  case "$url" in
    https://vercel.com/*)
      printf 'Inspector: %s\n' "$url"
      ;;
    *)
      printf '%s\n' "The API did not return a Vercel inspector URL."
      ;;
  esac
}

note_summary() {
  if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then
    printf '%s\n' "$1" >>"$GITHUB_STEP_SUMMARY"
  fi
}

# GET /v7/deployments. Writes the body to the given file.
# stdout: HTTP status on 200. return 1 to retry, 2 to fail the job.
# VERCEL_API_BASE is a test seam. The workflow does not set it.
# The token is written to a header file so it is not on the curl command line.
vercel_fetch_deployments() {
  local since_ms="$1"
  local body_file="$2"
  local sha="$3"
  local hdr err_file code
  hdr="$(mktemp)"
  err_file="$(mktemp)"
  chmod 600 "$hdr" "$err_file"
  set +e
  vercel_fetch_deployments_curl "$since_ms" "$body_file" "$sha" "$hdr" "$err_file"
  code=$?
  set -e
  rm -f "$hdr" "$err_file"
  return "$code"
}

vercel_fetch_deployments_curl() {
  local since_ms="$1"
  local body_file="$2"
  local sha="$3"
  local hdr="$4"
  local err_file="$5"
  local mode="${6:-sha}"
  local base url status curl_code
  local -a curl_args query
  printf 'Authorization: Bearer %s\n' "$VERCEL_TOKEN" >"$hdr"
  base="${VERCEL_API_BASE:-https://api.vercel.com}"
  base="${base%/}"
  case "$base" in
    https://api.vercel.com|http://127.0.0.1:[0-9]*|http://localhost:[0-9]*) ;;
    *)
      echo "Refusing to send VERCEL_TOKEN to an unexpected host. The token was not printed." >&2
      return 2
      ;;
  esac
  url="${base}/v7/deployments"
  query=(
    --data-urlencode "projectId=${VERCEL_PROJECT_ID}"
    --data-urlencode "target=production"
  )
  if [ "$mode" = "ready" ]; then
    # Last READY production deployments, any SHA. Stand-in for
    # VERCEL_GIT_PREVIOUS_SHA, which Vercel only sets inside the build.
    query+=(
      --data-urlencode "state=READY"
      --data-urlencode "limit=20"
    )
  else
    query+=(
      --data-urlencode "sha=${sha}"
      --data-urlencode "limit=20"
      --data-urlencode "since=${since_ms}"
    )
  fi
  curl_args=(
    --silent
    --show-error
    --get
    --max-time 30
    --max-redirs 0
    --header "@${hdr}"
    --output "$body_file"
    --write-out '%{http_code}'
    "${query[@]}"
  )
  if [ -n "${VERCEL_TEAM_ID:-}" ]; then
    curl_args+=(--data-urlencode "teamId=${VERCEL_TEAM_ID}")
  fi
  if [ -n "${VERCEL_TEAM_SLUG:-}" ]; then
    curl_args+=(--data-urlencode "slug=${VERCEL_TEAM_SLUG}")
  fi
  set +e
  status="$(curl "${curl_args[@]}" "$url" 2>"$err_file")"
  curl_code=$?
  set -e
  if [ "$curl_code" -ne 0 ]; then
    if file_has_secret "$err_file" || file_has_secret "$body_file"; then
      echo "Vercel API request failed. The error text contained a secret and was not printed." >&2
    else
      echo "Vercel API request failed before an HTTP status (curl exit ${curl_code}). The token was not printed." >&2
    fi
    return 1
  fi
  status="$(printf '%s' "$status" | tr -d '[:space:]')"
  if file_has_secret "$body_file"; then
    echo "Vercel API response contained a secret and was not printed." >&2
    return 2
  fi
  case "$status" in
    200)
      printf '%s\n' "$status"
      return 0
      ;;
    401)
      echo "Vercel API rejected VERCEL_TOKEN (HTTP 401). The token was not printed." >&2
      return 2
      ;;
    403)
      echo "Vercel API forbidden (HTTP 403). This project is on team your-vercel-team: set the repository variable VERCEL_TEAM_SLUG or VERCEL_TEAM_ID. The token was not printed." >&2
      return 2
      ;;
    404)
      echo "Vercel API could not find the project (HTTP 404). Check VERCEL_PROJECT_ID. The token was not printed." >&2
      return 2
      ;;
    408|429|5[0-9][0-9])
      echo "Vercel API returned HTTP ${status}. Retrying. The token was not printed." >&2
      return 1
      ;;
    *)
      echo "Vercel API returned HTTP ${status}. The token was not printed." >&2
      return 2
      ;;
  esac
}

# GET the newest READY production deployments, without filtering by SHA.
# stdout: HTTP status on 200. return 1 to retry, 2 to fail the caller.
vercel_fetch_ready_production() {
  local body_file="$1"
  local hdr err_file code
  hdr="$(mktemp)"
  err_file="$(mktemp)"
  chmod 600 "$hdr" "$err_file"
  set +e
  vercel_fetch_deployments_curl 0 "$body_file" "" "$hdr" "$err_file" ready
  code=$?
  set -e
  rm -f "$hdr" "$err_file"
  return "$code"
}

# SHA of the newest READY production deployment in a list payload.
# Prints an empty line when none of them has a git SHA.
select_latest_ready_production_sha() {
  local file="$1"
  if [ ! -f "$file" ]; then
    echo "Deployment list not found." >&2
    return 1
  fi
  jq -er '
    [
      (.deployments // [])[]
      | select((.target // "") == "production")
      | select((.readyState // "") == "READY")
      | . as $d
      | (
          [
            $d.meta.githubCommitSha,
            $d.meta.gitCommitSha,
            $d.meta.gitlabCommitSha,
            $d.meta.bitbucketCommitSha,
            $d.meta.cursorOriginCommitSha,
            $d.gitSource.sha
          ]
          | map(select(type == "string" and test("^[0-9a-fA-F]{40}$")))
          | .[0] // ""
        ) as $found
      | select($found != "")
      | {created: (($d.created | tonumber?) // -1), sha: ($found | ascii_downcase)}
    ]
    | sort_by(.created)
    | if length == 0 then "" else .[-1].sha end
  ' "$file"
}

# Export VERCEL_GIT_PREVIOUS_SHA from the latest READY production deployment.
# Vercel sets that variable only inside the Ignored Build Step. A read failure
# leaves it unset and returns 0: the caller calls the hook instead of skipping.
resolve_vercel_git_previous_sha() {
  local body http code sha
  if [[ "${VERCEL_GIT_PREVIOUS_SHA:-}" =~ ^[0-9a-fA-F]{40}$ ]]; then
    VERCEL_GIT_PREVIOUS_SHA="$(printf '%s' "$VERCEL_GIT_PREVIOUS_SHA" | tr '[:upper:]' '[:lower:]')"
    export VERCEL_GIT_PREVIOUS_SHA
    return 0
  fi
  unset VERCEL_GIT_PREVIOUS_SHA || true
  if ! require_vercel; then
    echo "Could not read the last successful production deployment. The deploy hook will not be skipped for ignoreCommand." >&2
    return 0
  fi
  body="$(mktemp)"
  chmod 600 "$body"
  set +e
  http="$(vercel_fetch_ready_production "$body")"
  code=$?
  set -e
  if [ "$code" -ne 0 ] || [ "$http" != "200" ]; then
    rm -f "$body"
    echo "Could not read the last successful production deployment. The deploy hook will not be skipped for ignoreCommand." >&2
    return 0
  fi
  if ! sha="$(select_latest_ready_production_sha "$body")"; then
    rm -f "$body"
    echo "Could not read the last successful production deployment. The deploy hook will not be skipped for ignoreCommand." >&2
    return 0
  fi
  rm -f "$body"
  sha="$(printf '%s' "$sha" | tr -d '[:space:]')"
  if [[ "$sha" =~ ^[0-9a-f]{40}$ ]]; then
    VERCEL_GIT_PREVIOUS_SHA="$sha"
    export VERCEL_GIT_PREVIOUS_SHA
    echo "Last successful production deployment is ${VERCEL_GIT_PREVIOUS_SHA}." >&2
    return 0
  fi
  echo "No successful production deployment with a git SHA. The deploy hook will not be skipped for ignoreCommand."
  return 0
}

# Poll until the production deployment created after the hook is READY.
# Defaults: every 12s, it must appear within 240s, and it must finish within 900s.
wait_for_production_deployment() {
  local sha started_ms skew interval appear total cutoff start
  local elapsed body http fetch_code selected class state url uid created_ms err_msg line
  local saw_uid="" saw_url="" saw_state="" recheck_warned=0 moved skip_code
  require_vercel
  sha="$(printf '%s' "${GITHUB_SHA:-}" | tr '[:upper:]' '[:lower:]')"
  if ! [[ "$sha" =~ ^[0-9a-f]{40}$ ]]; then
    echo "GITHUB_SHA must be 40 hex characters. Not polling. The value was not printed." >&2
    return 1
  fi
  started_ms="${VERCEL_HOOK_STARTED_MS:-}"
  if ! [[ "$started_ms" =~ ^[0-9]{13}$ ]]; then
    echo "VERCEL_HOOK_STARTED_MS must be the millisecond timestamp taken before the deploy hook. Not polling." >&2
    return 1
  fi
  skew="${VERCEL_CREATED_SKEW_MS:-15000}"
  interval="${VERCEL_POLL_INTERVAL_SEC:-12}"
  appear="${VERCEL_APPEAR_TIMEOUT_SEC:-240}"
  total="${VERCEL_TOTAL_TIMEOUT_SEC:-900}"
  if ! [[ "$skew" =~ ^[0-9]+$ && "$interval" =~ ^[0-9]+$ && "$appear" =~ ^[0-9]+$ && "$total" =~ ^[0-9]+$ ]]; then
    echo "Vercel wait timings must be non-negative integers." >&2
    return 1
  fi
  cutoff=$((started_ms - skew))
  if [ "$cutoff" -lt 0 ]; then
    cutoff=0
  fi
  start=$SECONDS
  while true; do
    elapsed=$((SECONDS - start))
    if [ "$elapsed" -ge "$total" ]; then
      if [ -n "$saw_uid" ]; then
        echo "Vercel production deployment ${saw_uid} for ${sha} was still ${saw_state} after ${total}s." >&2
        inspector_line "$saw_url" >&2
        note_summary "Vercel production deployment ${saw_uid} was still ${saw_state} after ${total}s."
      else
        echo "No production deployment for ${sha} finished within ${total}s of the deploy hook (project ${VERCEL_PROJECT_ID})." >&2
        note_summary "No Vercel production deployment for ${sha} finished within ${total}s."
      fi
      echo "The token was not printed." >&2
      return 1
    fi
    body="$(mktemp)"
    chmod 600 "$body"
    set +e
    http="$(vercel_fetch_deployments "$cutoff" "$body" "$sha")"
    fetch_code=$?
    set -e
    if [ "$fetch_code" -eq 0 ] && [ "$http" != "200" ]; then
      rm -f "$body"
      echo "Vercel API status was not 200. The token was not printed." >&2
      return 1
    fi
    if [ "$fetch_code" -eq 2 ]; then
      rm -f "$body"
      return 1
    fi
    if [ "$fetch_code" -ne 0 ]; then
      rm -f "$body"
      if [ "$interval" -gt 0 ]; then
        sleep "$interval"
      fi
      continue
    fi
    if ! selected="$(select_production_deployment "$body" "$cutoff" "$sha")"; then
      rm -f "$body"
      echo "Could not read the Vercel deployment list. The token was not printed." >&2
      if [ "$interval" -gt 0 ]; then
        sleep "$interval"
      fi
      continue
    fi
    rm -f "$body"
    if [ "$selected" = "none" ]; then
      class="none"
      state=""
      url=""
      uid=""
      err_msg=""
    else
      IFS="$vercel_field_sep" read -r state url uid created_ms err_msg <<<"$selected"
      if ! [[ "$created_ms" =~ ^[0-9]+$ ]]; then
        echo "Vercel deployment ${uid} had no created time. The token was not printed." >&2
        return 1
      fi
      class="$(classify_vercel_ready_state "$state")"
    fi
    elapsed=$((SECONDS - start))
    case "$class" in
      ready)
        line="$(inspector_line "$url")"
        echo "Vercel production deployment ${uid} for ${sha} is READY."
        printf '%s\n' "$line"
        note_summary "Vercel production deployment ${uid} is READY."
        note_summary "$line"
        return 0
        ;;
      error)
        echo "Vercel production deployment ${uid:-<unknown>} for ${sha} ended in ERROR." >&2
        inspector_line "$url" >&2
        if [ -n "$err_msg" ] && ! text_has_secret "$err_msg"; then
          echo "Vercel said: ${err_msg}" >&2
        fi
        note_summary "Vercel production deployment ${uid:-unknown} ended in ERROR."
        return 1
        ;;
      canceled)
        set +e
        vercel_ignore_would_skip
        skip_code=$?
        set -e
        if [ "$skip_code" -eq 0 ]; then
          echo "::warning::Vercel canceled production deployment ${uid:-<unknown>} for ${sha}. The paths in vercel.json ignoreCommand did not change since the last successful deployment, so that cancel is not a failure. Production stays on that build." >&2
          inspector_line "$url" >&2
          note_summary "Vercel canceled the deployment because vercel.json ignoreCommand skipped this commit. Production was not changed."
          return 0
        fi
        echo "Vercel production deployment ${uid:-<unknown>} for ${sha} was CANCELED." >&2
        inspector_line "$url" >&2
        if [ "$skip_code" -eq 1 ]; then
          echo "This commit changes the paths in vercel.json ignoreCommand since the last successful deployment, so this CANCELED deployment is not that skip." >&2
        else
          echo "Could not tell whether this commit changes the paths in vercel.json ignoreCommand, so this CANCELED deployment is a failure." >&2
        fi
        if [ -n "$err_msg" ] && ! text_has_secret "$err_msg"; then
          echo "Vercel said: ${err_msg}" >&2
        fi
        note_summary "Vercel production deployment ${uid:-unknown} was CANCELED."
        return 1
        ;;
      none)
        if [ "${VERCEL_RECHECK_MAIN:-1}" != "0" ]; then
          set +e
          main_moved_since_hook
          moved=$?
          set -e
          if [ "$moved" -eq 1 ]; then
            note_summary "origin/main moved after the deploy hook. This run stopped waiting."
            return 0
          fi
          if [ "$moved" -eq 2 ] && [ "$recheck_warned" -eq 0 ]; then
            echo "::warning::Could not re-read origin/main after the deploy hook. Still waiting for this commit." >&2
            recheck_warned=1
          fi
        fi
        if [ "$elapsed" -ge "$appear" ]; then
          echo "No production deployment for ${sha} appeared within ${appear}s of the deploy hook (project ${VERCEL_PROJECT_ID})." >&2
          echo "Polled GET /v7/deployments for a production deployment of this commit created after the hook. The token was not printed." >&2
          note_summary "No Vercel production deployment for ${sha} appeared within ${appear}s of the deploy hook."
          return 1
        fi
        echo "No production deployment for ${sha} yet (${elapsed}s)." >&2
        ;;
      building)
        saw_uid="$uid"
        saw_url="$url"
        saw_state="$state"
        echo "Vercel production deployment ${uid} for ${sha} is ${state} (${elapsed}s)." >&2
        ;;
      *)
        echo "Unexpected deployment class ${class}. The token was not printed." >&2
        return 1
        ;;
    esac
    if [ "$elapsed" -ge "$total" ]; then
      continue
    fi
    if [ "$interval" -gt 0 ]; then
      sleep "$interval"
    fi
  done
}

if [[ "${BASH_SOURCE[0]}" == "$0" ]]; then
  set -euo pipefail
  cmd="${1:-}"
  shift || true
  case "$cmd" in
    classify) classify_dry_run "$@" ;;
    classify-vps) classify_vps_dry_run "$@" ;;
    list-pending) list_pending_migrations "$@" ;;
    show-log) show_log "$@" ;;
    trigger-hook) trigger_hook ;;
    post-hook) post_hook_url ;;
    classify-vercel-state) classify_vercel_ready_state "${1:-}" ;;
    select-vercel-deployment) select_production_deployment "$@" ;;
    *)
      echo "usage: prod-migration-lib.sh classify|classify-vps|show-log|trigger-hook|post-hook|classify-vercel-state|select-vercel-deployment" >&2
      exit 2
      ;;
  esac
fi
