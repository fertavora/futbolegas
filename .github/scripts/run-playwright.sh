#!/usr/bin/env bash
# Run this repo's Playwright suite on the runner host.
# Chromium must already be installed by install-playwright-chromium.sh.
# This script does not start a container, does not install browsers, and
# does not pass --with-deps.
#
# --script NAME
#   Yarn script to run. NAME is `test` (the full suite) or `test:smoke`
#   (Playwright --grep @smoke). The same choice can be passed as
#   PLAYWRIGHT_YARN_SCRIPT when --script is omitted. With neither, the
#   script stays `yarn test`.
# CI selects the chromium and desktop projects, and one worker. WebKit
# and Firefox projects in the config must not run here.
set -euo pipefail

if [ -z "${GITHUB_WORKSPACE:-}" ]; then
  echo "GITHUB_WORKSPACE is required." >&2
  exit 1
fi
if [ -z "${HOME:-}" ]; then
  echo "HOME is required so Playwright finds Chromium in ~/.cache/ms-playwright." >&2
  exit 1
fi

yarn_script="${PLAYWRIGHT_YARN_SCRIPT:-test}"
while [ "$#" -gt 0 ]; do
  case "$1" in
    --script)
      if [ "$#" -lt 2 ] || [ -z "${2:-}" ]; then
        echo "--script needs a value: test or test:smoke." >&2
        exit 1
      fi
      yarn_script="$2"
      shift 2
      ;;
    *)
      echo "Unexpected arguments. Usage: run-playwright.sh [--script test|test:smoke]" >&2
      exit 1
      ;;
  esac
done
case "$yarn_script" in
  test|test:smoke) ;;
  *)
    echo "Unsupported yarn script '${yarn_script}'. Use test or test:smoke." >&2
    exit 1
    ;;
esac

cd "$GITHUB_WORKSPACE"

# Ignore a container-era path such as /ms-playwright. The host cache is the
# only location this job is allowed to use.
export PLAYWRIGHT_BROWSERS_PATH="${HOME}/.cache/ms-playwright"

# Fail before Chromium starts. Production is not an allowed target.
bash "${GITHUB_WORKSPACE}/.github/scripts/assert-playwright-target.sh"

if ! compgen -G "${PLAYWRIGHT_BROWSERS_PATH}/chromium-*" > /dev/null; then
  echo "Chromium is not installed in ${PLAYWRIGHT_BROWSERS_PATH}." >&2
  echo "Run .github/scripts/install-playwright-chromium.sh first." >&2
  exit 1
fi

# The workflow starts Next itself. PR_TEST would let Playwright start
# another yarn dev, on port 6300, which is the QA app on this VPS.
if [ -n "${PR_TEST+x}" ]; then
  echo "::warning::PR_TEST is set on the runner and is ignored."
  unset PR_TEST
fi
export CI="${CI:-true}"

# shellcheck disable=SC1091
. "$(dirname "$0")/playwright-host-platform.sh"
playwright_apply_host_platform

echo "PLAYWRIGHT_BROWSERS_PATH=${PLAYWRIGHT_BROWSERS_PATH}"
echo "Running yarn ${yarn_script} --project=chromium --project=desktop --workers=1"

# CI in playwright.config.ts already limits projects and workers. Pass both
# on the command so a config change cannot launch WebKit, Firefox, or more
# than one worker on this VPS. The extra -- keeps Yarn from treating them
# as its own flags.
yarn run "$yarn_script" -- --project=chromium --project=desktop --workers=1
