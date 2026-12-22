#!/usr/bin/env bash
# Publish playwright-report/ to the QA VPS.
#
# Extracts playwright-report/ into /var/www/litoral-qa-report/.release-* and
# points `current` at that directory. Caddy follows the relative link.
#
# QA_LOCAL=1 publishes on this machine (the self-hosted runner is the VPS).
# Without it, the same extract runs over SSH. A missing report is not a
# failure. A missing or unwritable web root is a failure.
#
# SSH mode needs SSH_HOST, SSH_USER, QA_REPORT_URL, ~/.ssh/vps-host and
# ~/.ssh/known_hosts. Local mode needs QA_REPORT_URL only.
set -euo pipefail

remote_script=$(cat <<'EOF'
set -euo pipefail
dest=/var/www/litoral-qa-report
if [ ! -d "$dest" ] || [ ! -w "$dest" ]; then
  echo "Cannot publish the Playwright report: ${dest} does not exist or is not writable." >&2
  exit 1
fi
dest="$(readlink -f "$dest")"
new_dir="$(mktemp -d "${dest}/.release-XXXXXX")"
keep=0
cleanup() {
  status=$?
  trap - EXIT
  if [ "$keep" -eq 0 ]; then
    rm -f "${dest}/.current.tmp" || true
    case "$new_dir" in
      "${dest}/.release-"*)
        rm -rf "$new_dir" || true
        ;;
    esac
  fi
  exit "$status"
}
trap cleanup EXIT
tar --no-same-owner -xzf - -C "$new_dir"
if [ ! -f "${new_dir}/index.html" ]; then
  echo "Extracted Playwright report has no index.html. Refusing to publish." >&2
  exit 1
fi
chmod -R a+rX "$new_dir"
rm -f "${dest}/.current.tmp"
# Relative link: `current` stays valid when this directory is bind-mounted
# somewhere other than /var/www/litoral-qa-report.
ln -s "$(basename "$new_dir")" "${dest}/.current.tmp" && mv -Tf "${dest}/.current.tmp" "${dest}/current"
keep=1
active_name="$(basename "$(readlink "${dest}/current")")"
new_name="$(basename "$new_dir")"
if [ -z "$active_name" ] || [ "$active_name" != "$new_name" ]; then
  echo "Cannot publish the Playwright report: current does not point at ${new_name}." >&2
  exit 1
fi
shopt -s nullglob
for dir in "${dest}"/.release-*; do
  if [ ! -d "$dir" ] || [ -L "$dir" ]; then
    continue
  fi
  name="$(basename "$dir")"
  if [ "$name" = "$active_name" ] || [ "$name" = "$new_name" ]; then
    continue
  fi
  case "$name" in
    .release-*)
      rm -rf "$dir"
      ;;
  esac
done
EOF
)

# The runner is the VPS, so publish into /var/www directly. QA_LOCAL is set
# by the workflow. Missing report is not a failure: Playwright may not have run.
if [ "${QA_LOCAL:-}" = "1" ]; then
  if [ ! -f playwright-report/index.html ]; then
    echo "playwright-report/index.html does not exist. Nothing to publish."
    exit 0
  fi
  if [ -z "${QA_REPORT_URL:-}" ]; then
    echo "QA_REPORT_URL is required to publish the Playwright report." >&2
    exit 1
  fi
  tar -C playwright-report -czf - . | bash -c "$remote_script"
  echo "Published Playwright report: ${QA_REPORT_URL}/"
  if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then
    printf '%s\n' "[Playwright HTML report](${QA_REPORT_URL}/)" >> "$GITHUB_STEP_SUMMARY"
  fi
  exit 0
fi

if [ ! -f "$HOME/.ssh/vps-host" ] || [ ! -f "$HOME/.ssh/known_hosts" ]; then
  echo "SSH was not configured, so the Playwright report was not published."
  exit 0
fi
if [ ! -f playwright-report/index.html ]; then
  echo "playwright-report/index.html does not exist. Nothing to publish."
  exit 0
fi
if [ -z "${SSH_HOST:-}" ] || [ -z "${SSH_USER:-}" ]; then
  echo "SSH_HOST and SSH_USER are required to publish the Playwright report." >&2
  exit 1
fi
if [ -z "${QA_REPORT_URL:-}" ]; then
  echo "QA_REPORT_URL is required to publish the Playwright report." >&2
  exit 1
fi

encoded="$(printf '%s\n' "$remote_script" | base64 -w 0)"
tar -C playwright-report -czf - . | ssh \
  -i "$HOME/.ssh/vps-host" \
  -o IdentitiesOnly=yes \
  -o BatchMode=yes \
  -o StrictHostKeyChecking=yes \
  -o UserKnownHostsFile="$HOME/.ssh/known_hosts" \
  -o ConnectTimeout=20 \
  -o ServerAliveInterval=15 \
  -o ServerAliveCountMax=4 \
  "${SSH_USER}@${SSH_HOST}" \
  "bash -c \"\$(printf '%s' '${encoded}' | base64 -d)\""

echo "Published Playwright report: ${QA_REPORT_URL}/"
printf '%s\n' "[Playwright HTML report](${QA_REPORT_URL}/)" >> "$GITHUB_STEP_SUMMARY"
