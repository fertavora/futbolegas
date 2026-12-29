#!/usr/bin/env bash
# Install only the Chromium build that matches node_modules Playwright.
# The runner user has no sudo, so this must not pass --with-deps and must
# not run `playwright install-deps`. System libraries are installed once
# on the VPS, outside CI. The PR workflow installs them with install-deps.
#
# Browsers persist in $HOME/.cache/ms-playwright. The path is exported for
# later steps via GITHUB_ENV and does not rely on a pre-set environment.
set -euo pipefail

if [ "$#" -ne 0 ]; then
  echo "install-playwright-chromium.sh takes no arguments." >&2
  echo "It runs: yarn playwright install chromium" >&2
  echo "Do not pass --with-deps. The runner user has no sudo." >&2
  exit 1
fi

if [ -z "${GITHUB_WORKSPACE:-}" ]; then
  echo "GITHUB_WORKSPACE is required." >&2
  exit 1
fi
if [ -z "${HOME:-}" ]; then
  echo "HOME is required so Chromium persists in ~/.cache/ms-playwright." >&2
  exit 1
fi

cd "$GITHUB_WORKSPACE"

if [ ! -f node_modules/playwright/package.json ]; then
  echo "node_modules/playwright is missing. Run yarn install --frozen-lockfile first." >&2
  exit 1
fi

browsers="${HOME}/.cache/ms-playwright"
mkdir -p "$browsers"
export PLAYWRIGHT_BROWSERS_PATH="$browsers"
if [ -n "${GITHUB_ENV:-}" ]; then
  printf 'PLAYWRIGHT_BROWSERS_PATH=%s\n' "$browsers" >> "$GITHUB_ENV"
fi

# yarn install sets this so Firefox and WebKit are not downloaded.
# The explicit install command must still be allowed to fetch Chromium.
unset PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD

# shellcheck disable=SC1091
. "$(dirname "$0")/playwright-host-platform.sh"
playwright_apply_host_platform
if [ -n "${PLAYWRIGHT_HOST_PLATFORM_OVERRIDE:-}" ] && [ -n "${GITHUB_ENV:-}" ]; then
  printf 'PLAYWRIGHT_HOST_PLATFORM_OVERRIDE=%s\n' "$PLAYWRIGHT_HOST_PLATFORM_OVERRIDE" >> "$GITHUB_ENV"
fi

installed="$(node -p "require('./node_modules/playwright/package.json').version")"
echo "Playwright ${installed}: installing Chromium into ${PLAYWRIGHT_BROWSERS_PATH}"
yarn playwright install chromium
