#!/bin/bash
set -e

echo "🚀 Setting up local test environment..."

# Test user credentials. Use env vars if set (CI uses GitHub Actions vars/secrets),
# otherwise fall back to local-dev defaults.
TEST_USER_EMAIL="${TEST_USER_EMAIL:-admin@futbolegas.com}"
TEST_USER_PASSWORD="${TEST_USER_PASSWORD:-password123}"
TEST_USER2_EMAIL="${TEST_USER2_EMAIL:-user@futbolegas.com}"
TEST_USER2_PASSWORD="${TEST_USER2_PASSWORD:-password123}"
# Cuentas de jugador solo para local y QA. No son el login de producción.
TEST_PLAYER_EMAIL="${TEST_PLAYER_EMAIL:-jugador1@futbolegas.com}"
TEST_PLAYER_PASSWORD="${TEST_PLAYER_PASSWORD:-password123}"
TEST_PLAYER2_EMAIL="${TEST_PLAYER2_EMAIL:-jugador2@futbolegas.com}"
TEST_PLAYER2_PASSWORD="${TEST_PLAYER2_PASSWORD:-password123}"
TEST_PLAYER_NUEVO_EMAIL="${TEST_PLAYER_NUEVO_EMAIL:-jugador-nuevo@futbolegas.com}"
TEST_PLAYER_NUEVO_PASSWORD="${TEST_PLAYER_NUEVO_PASSWORD:-password123}"
TEST_PLAYER_NUEVO_NAME="${TEST_PLAYER_NUEVO_NAME:-Cuenta de prueba}"
TEST_SUPERADMIN_EMAIL="${TEST_SUPERADMIN_EMAIL:-superadmin@futbolegas.com}"
TEST_SUPERADMIN_PASSWORD="${TEST_SUPERADMIN_PASSWORD:-password123}"

# Check if Supabase is installed
if ! command -v supabase &> /dev/null; then
    echo "❌ Supabase CLI not found. Installing..."
    brew install supabase/tap/supabase
fi

# Check if Docker is running
if ! docker info &> /dev/null; then
    echo "❌ Docker is not running. Please start Docker and try again."
    exit 1
fi

# Every supabase CLI call in this process (init, start, db reset, status, stop)
# must see the docker shim. Postgres 15 `db reset` removes the db container and
# `docker create`s it again; a PATH set only inside start-local-supabase.sh does
# not survive into that command. CLI 3.1.0 has no flag to skip the recreate.
repo_root="$(cd "$(dirname "$0")/.." && pwd)"
bash "${repo_root}/.github/scripts/install-docker-loopback-shim.sh"
shim_dir="${FUTBOLEGAS_DOCKER_SHIM_DIR:-${RUNNER_TEMP:-${XDG_CACHE_HOME:-$HOME/.cache}}/futbolegas-docker-shim}"
# shellcheck disable=SC1091
source "${shim_dir}/env.sh"

guard_pid=""
stop_port_guard() {
    if [ -n "${guard_pid}" ] && kill -0 "$guard_pid" 2>/dev/null; then
        kill "$guard_pid" 2>/dev/null || true
        wait "$guard_pid" 2>/dev/null || true
    fi
}
trap stop_port_guard EXIT

if command -v ss >/dev/null 2>&1; then
    bash "${repo_root}/.github/scripts/watch-supabase-ports.sh" "$$" &
    guard_pid=$!
fi

assert_supabase_loopback() {
    if ! command -v ss >/dev/null 2>&1; then
        if [ -n "${GITHUB_ACTIONS:-}" ]; then
            echo "ss is required to check Supabase port bindings." >&2
            exit 1
        fi
        return 0
    fi
    if ! bash "${repo_root}/.github/scripts/assert-supabase-loopback.sh"; then
        supabase stop --no-backup || true
        exit 1
    fi
}

# Initialize Supabase if not already initialized
if [ ! -f "supabase/config.toml" ]; then
    echo "📦 Initializing Supabase project..."
    supabase init
fi

# This script never links or pushes. Production db push is only
# .github/workflows/prod-migrations.yml (docs/prod-migrations.md).
./scripts/assert-supabase-local.sh

# Placeholders para [auth.external.google] env(). No son credenciales reales.
export SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID="${SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID:-local-dev-google-client}"
export SUPABASE_AUTH_EXTERNAL_GOOGLE_SECRET="${SUPABASE_AUTH_EXTERNAL_GOOGLE_SECRET:-local-dev-google-secret}"

# Start Supabase on 127.0.0.1 only. A bare `supabase start` publishes 0.0.0.0.
echo "🐳 Starting Supabase local instance..."
bash ./scripts/start-local-supabase.sh
assert_supabase_loopback

# Run database migrations and seed data (explicit --local; never --linked).
# The reset recreates the db container. Re-check ports before the API is used.
echo "🌱 Running database migrations and seeding test data..."
# Local is the default. CLI v3 removed the --local flag.
supabase db reset --debug
assert_supabase_loopback

# Create test users via Supabase admin API (GoTrue handles all required fields).
# Inserting directly into auth.users breaks GoTrue with "Database error querying schema".
echo "👤 Creating test users..."
# `status -o env` es estable. La tabla de `supabase status` no: en macOS el awk
# de la fila Secret sale vacío y GoTrue responde 401. El JWT lleva '=' al final;
# no partir el valor por '='.
status_env=$(supabase status -o env 2>/dev/null || true)
valor_env() {
    local nombre="$1"
    local linea valor
    linea=$(printf '%s\n' "$status_env" | grep -E "^${nombre}=" | head -n 1 || true)
    valor=${linea#*=}
    valor=${valor#\"}
    valor=${valor%\"}
    valor=${valor#\'}
    valor=${valor%\'}
    printf '%s' "$valor"
}
SERVICE_KEY=$(valor_env SERVICE_ROLE_KEY)
ANON_KEY=$(valor_env ANON_KEY)
if [ -z "$SERVICE_KEY" ]; then
    echo "❌ Falta SERVICE_ROLE_KEY en la salida de 'supabase status -o env'."
    exit 1
fi
if [ -z "$ANON_KEY" ]; then
    echo "❌ Falta ANON_KEY en la salida de 'supabase status -o env'."
    exit 1
fi
# Kong local de develop escucha en 55421 (54321 lo usa un túnel SSH).
SUPABASE_URL="http://localhost:55421"

create_user() {
    local email="$1"
    local password="$2"
    local app_metadata="$3"
    local user_metadata="$4"
    local body respuesta
    # ${4:-{}} no vale: Bash cierra la expansión en la primera } y sobra otra.
    if [ -z "$user_metadata" ]; then
        user_metadata='{}'
    fi
    body=$(python3 -c 'import json,sys; print(json.dumps({"email":sys.argv[1],"password":sys.argv[2],"email_confirm":True,"app_metadata":json.loads(sys.argv[3]),"user_metadata":json.loads(sys.argv[4])}))' \
        "$email" "$password" "$app_metadata" "$user_metadata")
    respuesta=$(curl -sS -X POST "$SUPABASE_URL/auth/v1/admin/users" \
        -H "apikey: $SERVICE_KEY" \
        -H "Authorization: Bearer $SERVICE_KEY" \
        -H "Content-Type: application/json" \
        -d "$body")
    if printf '%s' "$respuesta" | grep -q '"id"'; then
        printf '%s' "$respuesta" | python3 -c 'import json,sys; print(json.load(sys.stdin)["id"])'
        return 0
    fi
    # El seed ya deja jugador1@ … jugador20@. Si el alta choca con ese correo,
    # se reutiliza la fila en lugar de abortar el setup.
    local existente
    existente=$(curl -sS "$SUPABASE_URL/auth/v1/admin/users?page=1&per_page=200" \
        -H "apikey: $SERVICE_KEY" \
        -H "Authorization: Bearer $SERVICE_KEY" \
        | python3 -c 'import json,sys; email=sys.argv[1]; data=json.load(sys.stdin); users=data.get("users", data if isinstance(data, list) else []);
print(next((u.get("id","") for u in users if u.get("email")==email), ""))' "$email")
    if [ -n "$existente" ]; then
        printf '%s' "$existente"
        return 0
    fi
    echo "❌ No se pudo crear el usuario $email" >&2
    printf '%s\n' "$respuesta" >&2
    exit 1
}

link_jugador_por_orden() {
    local user_id="$1"
    local offset="$2"
    local jugador_id http
    jugador_id=$(curl -sS "$SUPABASE_URL/rest/v1/jugadores?select=id&order=id.asc&limit=1&offset=${offset}" \
        -H "apikey: $SERVICE_KEY" \
        -H "Authorization: Bearer $SERVICE_KEY" \
        | python3 -c 'import json,sys; rows=json.load(sys.stdin); print(rows[0]["id"] if rows else "")')
    if [ -z "$jugador_id" ]; then
        echo "❌ No hay jugador en el orden $offset"
        exit 1
    fi
    http=$(curl -sS -o /dev/null -w '%{http_code}' -X PATCH "$SUPABASE_URL/rest/v1/jugadores?id=eq.${jugador_id}" \
        -H "apikey: $SERVICE_KEY" \
        -H "Authorization: Bearer $SERVICE_KEY" \
        -H "Content-Type: application/json" \
        -H "Prefer: return=minimal" \
        -d "{\"user_id\":\"$user_id\"}")
    if [ "$http" != "204" ] && [ "$http" != "200" ]; then
        echo "❌ No se pudo vincular el jugador $jugador_id (HTTP $http)"
        exit 1
    fi
}

# El administrador se reconoce por app_metadata.role. El segundo usuario tiene
# sesión y no es admin, así que las escrituras protegidas responden 403.
# El seed ya crea y vincula jugador1@ … jugador20@ a los 20 jugadores.
# Si CI pisa TEST_PLAYER_EMAIL / TEST_PLAYER2_EMAIL, se crea esa cuenta y se
# vuelve a vincular el primero o el segundo jugador. jugador-nuevo no tiene
# ficha: sirve para el rechazo y para consumir una invitación.
create_user "$TEST_USER_EMAIL" "$TEST_USER_PASSWORD" '{"role":"admin"}' >/dev/null
create_user "$TEST_USER2_EMAIL" "$TEST_USER2_PASSWORD" '{}' >/dev/null
# El seed ya inserta superadmin@ con el mismo patrón que jugadorN@. Si el
# reset no llegó a esa fila, o el hash no coincide, la Admin API deja la
# cuenta usable con password123 y la marca en public.superadmins.
SUPERADMIN_ID=$(create_user "$TEST_SUPERADMIN_EMAIL" "$TEST_SUPERADMIN_PASSWORD" '{}')
curl -sS -X PUT "$SUPABASE_URL/auth/v1/admin/users/${SUPERADMIN_ID}" \
    -H "apikey: $SERVICE_KEY" \
    -H "Authorization: Bearer $SERVICE_KEY" \
    -H "Content-Type: application/json" \
    -d "{\"password\":\"$TEST_SUPERADMIN_PASSWORD\",\"email_confirm\":true}" >/dev/null
curl -sS -X POST "$SUPABASE_URL/rest/v1/superadmins" \
    -H "apikey: $SERVICE_KEY" \
    -H "Authorization: Bearer $SERVICE_KEY" \
    -H "Content-Type: application/json" \
    -H "Prefer: resolution=merge-duplicates,return=minimal" \
    -d "{\"user_id\":\"$SUPERADMIN_ID\"}" >/dev/null
PLAYER1_ID=$(create_user "$TEST_PLAYER_EMAIL" "$TEST_PLAYER_PASSWORD" '{}')
PLAYER2_ID=$(create_user "$TEST_PLAYER2_EMAIL" "$TEST_PLAYER2_PASSWORD" '{}')
nuevo_meta=$(python3 -c 'import json,sys; print(json.dumps({"full_name": sys.argv[1]}))' "$TEST_PLAYER_NUEVO_NAME")
create_user "$TEST_PLAYER_NUEVO_EMAIL" "$TEST_PLAYER_NUEVO_PASSWORD" '{}' "$nuevo_meta" >/dev/null
link_jugador_por_orden "$PLAYER1_ID" 0
link_jugador_por_orden "$PLAYER2_ID" 1

echo "🔑 Claves leídas de supabase status"

# Receptor loopback del test de notificaciones. No es un destino real.
# El secreto se genera aquí y solo vive en .env.local (no se versiona).
if command -v openssl >/dev/null 2>&1; then
    NOTIFY_WEBHOOK_SECRET="$(openssl rand -hex 32)"
else
    NOTIFY_WEBHOOK_SECRET="$(python3 -c 'import secrets; print(secrets.token_hex(32))')"
fi
NOTIFY_WEBHOOK_URL="http://127.0.0.1:18765/notificaciones"
# The PR job sets both to http://127.0.0.1:6310 so they match site_url.
# A laptop keeps the yarn dev default on 6300.
APP_PUBLIC_URL="${APP_PUBLIC_URL:-http://localhost:6300}"
BASE_URL="${BASE_URL:-http://localhost:6300}"

# Create .env.local file
echo "📝 Creating .env.local file..."
cat > .env.local <<EOF
NEXT_PUBLIC_SUPABASE_URL=http://localhost:55421
NEXT_PUBLIC_SUPABASE_ANON_KEY=$ANON_KEY
SUPABASE_SERVICE_ROLE_KEY=$SERVICE_KEY
BASE_URL=$BASE_URL
NOTIFY_WEBHOOK_URL=$NOTIFY_WEBHOOK_URL
NOTIFY_WEBHOOK_SECRET=$NOTIFY_WEBHOOK_SECRET
APP_PUBLIC_URL=$APP_PUBLIC_URL
TEST_USER_EMAIL=$TEST_USER_EMAIL
TEST_USER_PASSWORD=$TEST_USER_PASSWORD
TEST_USER2_EMAIL=$TEST_USER2_EMAIL
TEST_USER2_PASSWORD=$TEST_USER2_PASSWORD
PLAYER_TEST_AUTH=1
TEST_PLAYER_EMAIL=$TEST_PLAYER_EMAIL
TEST_PLAYER_PASSWORD=$TEST_PLAYER_PASSWORD
TEST_PLAYER2_EMAIL=$TEST_PLAYER2_EMAIL
TEST_PLAYER2_PASSWORD=$TEST_PLAYER2_PASSWORD
TEST_PLAYER_NUEVO_EMAIL=$TEST_PLAYER_NUEVO_EMAIL
TEST_PLAYER_NUEVO_PASSWORD=$TEST_PLAYER_NUEVO_PASSWORD
TEST_PLAYER_NUEVO_NAME=$TEST_PLAYER_NUEVO_NAME
TEST_SUPERADMIN_EMAIL=$TEST_SUPERADMIN_EMAIL
TEST_SUPERADMIN_PASSWORD=$TEST_SUPERADMIN_PASSWORD
EOF

echo "✅ Test environment setup complete!"
echo ""
echo "📊 Database seeded with test data:"
echo "   - 2 temporadas"
echo "   - 4 equipos"
echo "   - 20 jugadores"
echo "   - 5 partidos with 8 players per team"
echo "   - admin, usuario sin rol y cuentas de los 20 jugadores del seed"
echo "   - 20 jugadores vinculados (jugador1@ … jugador20@) y uno sin ficha ($TEST_PLAYER_NUEVO_EMAIL)"
echo "   - webhook de prueba solo en 127.0.0.1 (el secreto no se imprime)"
echo ""
echo "👤 Test User Credentials:"
echo "   Admin: $TEST_USER_EMAIL"
echo "   User:  $TEST_USER2_EMAIL"
echo ""
echo "📋 Next steps:"
echo "   1. Run 'yarn dev' to start the Next.js server"
echo "   2. Login at http://localhost:6300/login with test credentials"
echo "   3. Run 'yarn test' to execute Playwright tests"
echo "   4. Visit http://localhost:55423 for Supabase Studio"
echo ""
echo "🔑 Supabase Status:"
supabase status
assert_supabase_loopback
