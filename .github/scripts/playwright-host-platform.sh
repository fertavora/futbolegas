#!/usr/bin/env bash
# Playwright 1.54.2 names the host from /etc/os-release. Ubuntu 26.04 becomes
# ubuntu26.04-x64, which is not in that release's download table, so
# `yarn playwright install chromium` exits with "does not support chromium".
# The linux Chromium zip is the same file for Ubuntu 20.04, 22.04 and 24.04.
# On Ubuntu 26 or newer this exports PLAYWRIGHT_HOST_PLATFORM_OVERRIDE so
# the install and the test process both ask for the 24.04 build.
#
# PLAYWRIGHT_OS_RELEASE is the os-release file to read. Workflows leave it
# unset, so the file is /etc/os-release. Tests point it at a fixture.
playwright_apply_host_platform() {
  if [ -n "${PLAYWRIGHT_HOST_PLATFORM_OVERRIDE:-}" ]; then
    return 0
  fi
  local os_release="${PLAYWRIGHT_OS_RELEASE:-/etc/os-release}"
  if [ ! -r "$os_release" ]; then
    return 0
  fi
  local id="" version_id="" major="" arch="" machine=""
  id="$(sed -n 's/^ID=//p' "$os_release" | tr -d '"')"
  version_id="$(sed -n 's/^VERSION_ID=//p' "$os_release" | tr -d '"')"
  major="${version_id%%.*}"
  machine="$(uname -m)"
  case "$machine" in
    x86_64|amd64) arch=x64 ;;
    aarch64|arm64) arch=arm64 ;;
    *) return 0 ;;
  esac
  if [ "$id" = "ubuntu" ] && [ -n "$major" ] && [ "$major" -ge 26 ] 2>/dev/null; then
    export PLAYWRIGHT_HOST_PLATFORM_OVERRIDE="ubuntu24.04-${arch}"
    echo "Playwright 1.54.2 has no Chromium build for Ubuntu ${version_id}. Using ${PLAYWRIGHT_HOST_PLATFORM_OVERRIDE}."
  fi
}
