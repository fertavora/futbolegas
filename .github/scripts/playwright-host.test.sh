#!/usr/bin/env bash
# Guards for Playwright on the runner host. No browsers, no network, no sudo.
set -euo pipefail

root="$(cd "$(dirname "$0")" && pwd)"
REPO="$(cd "${root}/../.." && pwd)"
install="${root}/install-playwright-chromium.sh"
run="${root}/run-playwright.sh"

failures=0
ok() { echo "ok $*"; }
fail() { echo "FAIL $*"; failures=$((failures + 1)); }

assert_eq() {
  local name="$1" got="$2" want="$3"
  if [[ "$got" != "$want" ]]; then
    fail "${name}: got [${got}] want [${want}]"
    return
  fi
  ok "$name"
}

assert_contains() {
  local name="$1" haystack="$2" needle="$3"
  if ! grep -F -q -- "$needle" <<< "$haystack"; then
    fail "${name}: missing [${needle}]"
    return
  fi
  ok "$name"
}

assert_not_contains() {
  local name="$1" haystack="$2" needle="$3"
  if grep -F -q -- "$needle" <<< "$haystack"; then
    fail "${name}: unexpectedly found [${needle}]"
    return
  fi
  ok "$name"
}

image_ref='mcr.microsoft.com/playwright'
if grep -R -n -F --exclude 'playwright-host.test.sh' "$image_ref" \
  "${REPO}/.github/workflows" "${REPO}/.github/scripts" >/dev/null; then
  fail "queda la imagen de Playwright en workflows o scripts"
else
  ok "ni workflows ni scripts usan la imagen de Playwright"
fi
if grep -R -n -E '^[[:space:]]*container:' "${REPO}/.github/workflows" >/dev/null; then
  fail "algún workflow declara container:"
else
  ok "ningún workflow declara container"
fi

for wf in playwright-pr.yml playwright-qa.yml playwright.yml; do
  text="$(cat "${REPO}/.github/workflows/${wf}")"
  assert_contains "${wf} instala Chromium" "$text" "install-playwright-chromium.sh"
  assert_contains "${wf} corre Playwright en el host" "$text" "run-playwright.sh"
  assert_not_contains "${wf} no llama al contenedor" "$text" "run-playwright-docker.sh"
  assert_contains "${wf} usa Node 20" "$text" "node-version: 20"
  assert_contains "${wf} reutiliza la caché de Yarn" "$text" '.cache/futbolegas-yarn'
  assert_contains "${wf} no baja navegadores en yarn install" "$text" 'PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD: "1"'
done

qa_deploy="$(cat "${REPO}/.github/workflows/qa-deploy.yml")"
assert_not_contains "qa-deploy no instala Playwright" "$qa_deploy" "playwright install"
assert_not_contains "qa-deploy no llama al script de Chromium" "$qa_deploy" "install-playwright-chromium.sh"

install_src="$(cat "$install")"
run_src="$(cat "$run")"
install_cmd="$(grep -E '^[[:space:]]*yarn playwright' "$install" || true)"
assert_eq "el instalador solo ejecuta chromium, sin --with-deps" "$install_cmd" "yarn playwright install chromium"
# The needles are source text. They must stay quoted so the shell does not expand them.
# shellcheck disable=SC2016
assert_contains "el instalador fija la caché de Chromium" "$install_src" 'PLAYWRIGHT_BROWSERS_PATH="$browsers"'
# shellcheck disable=SC2016
assert_contains "la caché es la del home" "$install_src" '${HOME}/.cache/ms-playwright'
# shellcheck disable=SC2016
assert_contains "la corrida fija la misma caché" "$run_src" 'PLAYWRIGHT_BROWSERS_PATH="${HOME}/.cache/ms-playwright"'
assert_contains "la corrida solo lanza chromium" "$run_src" "--project=chromium"
assert_contains "la corrida deja un worker" "$run_src" "--workers=1"
assert_contains "la corrida rechaza otro destino" "$run_src" "assert-playwright-target.sh"
assert_contains "la corrida ignora PR_TEST" "$run_src" "unset PR_TEST"

cfg="$(cat "${REPO}/playwright.config.ts")"
assert_contains "la config nombra el proyecto chromium" "$cfg" "name: 'chromium'"
assert_contains "la config fuerza Chromium" "$cfg" "browserName: 'chromium'"
assert_contains "el proyecto WebKit local queda fuera de CI" "$cfg" "process.env.CI"

doc="$(cat "${REPO}/docs/qa-vps.md")"
assert_contains "la doc pide libnss3" "$doc" "libnss3"
assert_contains "la doc pide libatk" "$doc" "libatk1.0-0t64"
assert_contains "la doc deja install-deps fuera del workflow" "$doc" "yarn playwright install-deps chromium"
readme="$(cat "${REPO}/README.md")"
assert_contains "el README pide las librerías del sistema" "$readme" "libnss3"

tmp="$(mktemp -d)"
cleanup() { rm -rf "$tmp"; }
trap cleanup EXIT

bin="${tmp}/bin"
ws="${tmp}/ws"
home="${tmp}/home"
mkdir -p "$bin" "$ws" "$home"
cat > "${bin}/node" <<'EOF'
#!/bin/sh
echo "1.54.2"
EOF
cat > "${bin}/yarn" <<'EOF'
#!/bin/sh
printf '%s\n' "$*" > "$YARN_ARGS"
printf '%s\n' "${PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD-unset}" > "$YARN_SKIP"
printf 'CI=%s\n' "${CI-unset}" > "$YARN_ENV"
printf 'PR_TEST=%s\n' "${PR_TEST-unset}" >> "$YARN_ENV"
printf 'BROWSERS=%s\n' "${PLAYWRIGHT_BROWSERS_PATH-unset}" >> "$YARN_ENV"
printf 'PLATFORM=%s\n' "${PLAYWRIGHT_HOST_PLATFORM_OVERRIDE-unset}" >> "$YARN_ENV"
exit 0
EOF
chmod 755 "${bin}/node" "${bin}/yarn"

set +e
bad_out="$(GITHUB_WORKSPACE="$ws" HOME="$home" bash "$install" --with-deps 2>&1)"
bad_rc=$?
set -e
assert_eq "el instalador rechaza argumentos" "$bad_rc" "1"
assert_contains "el rechazo nombra --with-deps" "$bad_out" "--with-deps"

set +e
bad_out="$(HOME="$home" bash "$install" 2>&1)"
bad_rc=$?
set -e
assert_eq "el instalador exige GITHUB_WORKSPACE" "$bad_rc" "1"
assert_contains "nombra GITHUB_WORKSPACE" "$bad_out" "GITHUB_WORKSPACE"

rm -f "${tmp}/yarn.args"
set +e
bad_out="$(PATH="${bin}:${PATH}" \
  GITHUB_WORKSPACE="$ws" \
  HOME="$home" \
  YARN_ARGS="${tmp}/yarn.args" \
  YARN_SKIP="${tmp}/yarn.skip" \
  YARN_ENV="${tmp}/yarn.env" \
  bash "$install" 2>&1)"
bad_rc=$?
set -e
assert_eq "sin node_modules no llama a yarn" "$bad_rc" "1"
assert_contains "pide yarn install antes" "$bad_out" "node_modules/playwright is missing"
if [ -f "${tmp}/yarn.args" ]; then
  fail "yarn se ejecutó sin node_modules"
else
  ok "yarn no se ejecutó sin node_modules"
fi

mkdir -p "${ws}/node_modules/playwright"
printf '%s\n' '{"version":"1.54.2"}' > "${ws}/node_modules/playwright/package.json"
envfile="${tmp}/github.env"
: > "$envfile"
set +e
good_out="$(PATH="${bin}:${PATH}" \
  GITHUB_WORKSPACE="$ws" \
  HOME="$home" \
  GITHUB_ENV="$envfile" \
  PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 \
  YARN_ARGS="${tmp}/yarn.args" \
  YARN_SKIP="${tmp}/yarn.skip" \
  YARN_ENV="${tmp}/yarn.env" \
  bash "$install" 2>&1)"
good_rc=$?
set -e
assert_eq "el instalador termina" "$good_rc" "0"
assert_eq "yarn solo instala chromium" "$(cat "${tmp}/yarn.args")" "playwright install chromium"
assert_eq "no hereda SKIP_BROWSER_DOWNLOAD" "$(cat "${tmp}/yarn.skip")" "unset"
assert_eq "exporta la caché al paso siguiente" "$(cat "$envfile")" "PLAYWRIGHT_BROWSERS_PATH=${home}/.cache/ms-playwright"
case "$(uname -m)" in
  x86_64|amd64) expect_platform=ubuntu24.04-x64 ;;
  aarch64|arm64) expect_platform=ubuntu24.04-arm64 ;;
  *) expect_platform="" ;;
esac
host_platform='unset'
if [ -r /etc/os-release ]; then
  host_id="$(sed -n 's/^ID=//p' /etc/os-release | tr -d '"')"
  host_ver="$(sed -n 's/^VERSION_ID=//p' /etc/os-release | tr -d '"')"
  host_major="${host_ver%%.*}"
  if [ "$host_id" = "ubuntu" ] && [ -n "$host_major" ] && [ "$host_major" -ge 26 ] 2>/dev/null; then
    host_platform="$expect_platform"
  fi
fi
assert_eq "la plataforma sigue al sistema real" "$(sed -n 's/^PLATFORM=//p' "${tmp}/yarn.env")" "$host_platform"
if [ -d "${home}/.cache/ms-playwright" ]; then
  ok "crea la caché de Chromium"
else
  fail "no crea la caché de Chromium"
fi
assert_contains "anuncia la versión del repo" "$good_out" "Playwright 1.54.2"

os26="${tmp}/os-release-26"
printf '%s\n' 'ID=ubuntu' 'VERSION_ID=26.04' > "$os26"
env26="${tmp}/github-26.env"
: > "$env26"
rm -f "${tmp}/yarn.args" "${tmp}/yarn.env"
set +e
good_out="$(env -u PLAYWRIGHT_HOST_PLATFORM_OVERRIDE \
  PATH="${bin}:${PATH}" \
  GITHUB_WORKSPACE="$ws" \
  HOME="$home" \
  GITHUB_ENV="$env26" \
  PLAYWRIGHT_OS_RELEASE="$os26" \
  YARN_ARGS="${tmp}/yarn.args" \
  YARN_SKIP="${tmp}/yarn.skip" \
  YARN_ENV="${tmp}/yarn.env" \
  bash "$install" 2>&1)"
good_rc=$?
set -e
case "$(uname -m)" in
  x86_64|amd64) expect_platform=ubuntu24.04-x64 ;;
  aarch64|arm64) expect_platform=ubuntu24.04-arm64 ;;
  *) expect_platform="" ;;
esac
assert_eq "Ubuntu 26 instala igual" "$good_rc" "0"
assert_eq "Ubuntu 26 pide la build de 24.04" "$(sed -n 's/^PLATFORM=//p' "${tmp}/yarn.env")" "$expect_platform"
assert_contains "GITHUB_ENV guarda el override" "$(cat "$env26")" "PLAYWRIGHT_HOST_PLATFORM_OVERRIDE=${expect_platform}"
assert_contains "explica por qué usa la build de 24.04" "$good_out" "Ubuntu 26.04"

os24="${tmp}/os-release-24"
printf '%s\n' 'ID=ubuntu' 'VERSION_ID=24.04' > "$os24"
# shellcheck disable=SC1091
. "${root}/playwright-host-platform.sh"
unset PLAYWRIGHT_HOST_PLATFORM_OVERRIDE
PLAYWRIGHT_OS_RELEASE="$os24" playwright_apply_host_platform
if [ -z "${PLAYWRIGHT_HOST_PLATFORM_OVERRIDE:-}" ]; then
  ok "Ubuntu 24.04 no fuerza la plataforma"
else
  fail "Ubuntu 24.04 no fuerza la plataforma: got [${PLAYWRIGHT_HOST_PLATFORM_OVERRIDE}]"
fi
unset PLAYWRIGHT_HOST_PLATFORM_OVERRIDE
PLAYWRIGHT_OS_RELEASE="$os26" playwright_apply_host_platform
assert_eq "la función deja el override de 24.04" "${PLAYWRIGHT_HOST_PLATFORM_OVERRIDE:-}" "$expect_platform"
unset PLAYWRIGHT_HOST_PLATFORM_OVERRIDE

set +e
bad_out="$(HOME="$home" BASE_URL=http://127.0.0.1:6310 NEXT_PUBLIC_SUPABASE_URL=http://localhost:55421 bash "$run" --script test:smoke 2>&1)"
bad_rc=$?
set -e
assert_eq "la corrida exige GITHUB_WORKSPACE" "$bad_rc" "1"

set +e
bad_out="$(GITHUB_WORKSPACE="$ws" HOME="$home" bash "$run" --script deploy 2>&1)"
bad_rc=$?
set -e
assert_eq "rechaza un script que no es la suite" "$bad_rc" "1"
assert_contains "nombra los scripts permitidos" "$bad_out" "test or test:smoke"

rm -f "${tmp}/yarn.args"
set +e
bad_out="$(PATH="${bin}:${PATH}" \
  GITHUB_WORKSPACE="$REPO" \
  HOME="$home" \
  BASE_URL=https://example.com \
  NEXT_PUBLIC_SUPABASE_URL=http://localhost:55421 \
  YARN_ARGS="${tmp}/yarn.args" \
  YARN_SKIP="${tmp}/yarn.skip" \
  YARN_ENV="${tmp}/yarn.env" \
  bash "$run" --script test:smoke 2>&1)"
bad_rc=$?
set -e
assert_eq "rechaza un BASE_URL que no es QA ni el PR" "$bad_rc" "1"
assert_contains "el guard de destino habla" "$bad_out" "Refusing to run Playwright"
if [ -f "${tmp}/yarn.args" ]; then
  fail "yarn se ejecutó contra un destino rechazado"
else
  ok "yarn no se ejecutó contra un destino rechazado"
fi

rm -f "${tmp}/yarn.args"
set +e
bad_out="$(PATH="${bin}:${PATH}" \
  GITHUB_WORKSPACE="$REPO" \
  HOME="$home" \
  BASE_URL=https://qa.example.com \
  NEXT_PUBLIC_SUPABASE_URL=https://supabase-qa.example.com \
  VERCEL_AUTOMATION_BYPASS_SECRET=x \
  YARN_ARGS="${tmp}/yarn.args" \
  YARN_SKIP="${tmp}/yarn.skip" \
  YARN_ENV="${tmp}/yarn.env" \
  bash "$run" --script test 2>&1)"
bad_rc=$?
set -e
assert_eq "rechaza el bypass de Vercel" "$bad_rc" "1"
assert_contains "el guard nombra el bypass" "$bad_out" "VERCEL_AUTOMATION_BYPASS_SECRET"

rm -f "${tmp}/yarn.args"
set +e
bad_out="$(PATH="${bin}:${PATH}" \
  GITHUB_WORKSPACE="$REPO" \
  HOME="$home" \
  BASE_URL=http://localhost:6310 \
  NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:55421 \
  YARN_ARGS="${tmp}/yarn.args" \
  YARN_SKIP="${tmp}/yarn.skip" \
  YARN_ENV="${tmp}/yarn.env" \
  bash "$run" --script test 2>&1)"
bad_rc=$?
set -e
assert_eq "sin Chromium no corre la suite" "$bad_rc" "1"
assert_contains "pide el script de instalación" "$bad_out" "install-playwright-chromium.sh"
if [ -f "${tmp}/yarn.args" ]; then
  fail "yarn se ejecutó sin Chromium"
else
  ok "yarn no se ejecutó sin Chromium"
fi

mkdir -p "${home}/.cache/ms-playwright/chromium-1181"
rm -f "${tmp}/yarn.args" "${tmp}/yarn.env"
set +e
good_out="$(PATH="${bin}:${PATH}" \
  GITHUB_WORKSPACE="$REPO" \
  HOME="$home" \
  BASE_URL=http://127.0.0.1:6310 \
  NEXT_PUBLIC_SUPABASE_URL=http://localhost:55421 \
  PLAYWRIGHT_BROWSERS_PATH=/ms-playwright \
  PR_TEST=1 \
  YARN_ARGS="${tmp}/yarn.args" \
  YARN_SKIP="${tmp}/yarn.skip" \
  YARN_ENV="${tmp}/yarn.env" \
  bash "$run" --script test:smoke 2>&1)"
good_rc=$?
set -e
assert_eq "la corrida de smoke termina" "$good_rc" "0"
assert_eq "yarn recibe los proyectos chromium y desktop" "$(cat "${tmp}/yarn.args")" "run test:smoke -- --project=chromium --project=desktop --workers=1"
assert_eq "ignora una ruta de navegadores heredada" "$(sed -n 's/^BROWSERS=//p' "${tmp}/yarn.env")" "${home}/.cache/ms-playwright"
assert_eq "no reenvía PR_TEST" "$(sed -n 's/^PR_TEST=//p' "${tmp}/yarn.env")" "unset"
assert_eq "deja CI encendido" "$(sed -n 's/^CI=//p' "${tmp}/yarn.env")" "true"
assert_contains "avisa de que ignora PR_TEST" "$good_out" "PR_TEST is set"

if [ "$failures" -ne 0 ]; then
  echo "${failures} fallo(s) en playwright-host.test.sh" >&2
  exit 1
fi
echo "playwright-host.test.sh ok"
