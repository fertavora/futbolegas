#!/bin/bash
# Copia de referencia de ~/apps/litoral-qa/create-test-users.sh
# Actions y el CI no ejecutan este archivo. El que corre es el del VPS.
# No lo copies encima del script real sin comparar.
# Crea en el Supabase local de QA los usuarios de test que usa Playwright
# (TEST_USER_EMAIL / TEST_USER_PASSWORD, y el user2 si está definido).
# Llamar DESPUÉS de restore-backup.sh, en el server, contra localhost (sin basic auth).
# No inserta en auth.users a mano: usa la Admin API de GoTrue.
#
# Uso (exporta las mismas credenciales que tienes en GitHub Actions):
#   export TEST_USER_EMAIL=...
#   export TEST_USER_PASSWORD=...
#   export TEST_USER2_EMAIL=...        # opcional
#   export TEST_USER2_PASSWORD=...     # opcional
#   ~/apps/litoral-qa/create-test-users.sh
set -euo pipefail

cd "${HOME}/apps/litoral-qa/supabase-project"

if [[ -z "${TEST_USER_EMAIL:-}" || -z "${TEST_USER_PASSWORD:-}" ]]; then
  echo "Define TEST_USER_EMAIL y TEST_USER_PASSWORD (las mismas que en los secrets/vars del repo)." >&2
  exit 1
fi

if ! ss -ltn | grep -q '127.0.0.1:54321'; then
  echo "Supabase no está en 127.0.0.1:54321. Arráncalo antes con supabase start." >&2
  exit 1
fi

SERVICE_KEY=$(supabase status -o env 2>/dev/null | sed -n 's/^SERVICE_ROLE_KEY=//p' | tr -d '"')
if [[ -z "$SERVICE_KEY" ]]; then
  SERVICE_KEY=$(supabase status | awk -F'│' '{gsub(/^[[:space:]]+|[[:space:]]+$/,"",$2); if($2=="Secret"){gsub(/[[:space:]]/,"",$3); print $3; exit}}')
fi
if [[ -z "$SERVICE_KEY" ]]; then
  echo "No pude leer la service role key de supabase status." >&2
  exit 1
fi

SUPABASE_URL="http://127.0.0.1:54321"

# Marca admin en app_metadata. GoTrue no deja que el propio usuario escriba esa clave.
mark_admin() {
  local email="$1"
  local list id
  list=$(curl -sS "$SUPABASE_URL/auth/v1/admin/users?per_page=1000" \
    -H "apikey: $SERVICE_KEY" \
    -H "Authorization: Bearer $SERVICE_KEY")
  id=$(printf '%s' "$list" | python3 -c '
import json, sys
email = sys.argv[1].lower()
payload = json.load(sys.stdin)
users = payload.get("users") if isinstance(payload, dict) else payload
for user in users or []:
    if (user.get("email") or "").lower() == email:
        meta = user.get("app_metadata") or {}
        meta["role"] = "admin"
        print(user["id"])
        print(json.dumps(meta))
        break
' "$email")
  if [[ -z "$id" ]]; then
    echo "No encontré el id de $email para marcar admin" >&2
    exit 1
  fi
  local user_id meta code
  user_id=$(printf '%s' "$id" | sed -n '1p')
  meta=$(printf '%s' "$id" | sed -n '2p')
  code=$(curl -sS -o /dev/null -w '%{http_code}' -X PUT "$SUPABASE_URL/auth/v1/admin/users/$user_id" \
    -H "apikey: $SERVICE_KEY" \
    -H "Authorization: Bearer $SERVICE_KEY" \
    -H "Content-Type: application/json" \
    -d "{\"app_metadata\":$meta}")
  if [[ "$code" != "200" ]]; then
    echo "No pude marcar admin a $email (HTTP $code)" >&2
    exit 1
  fi
}

create_user() {
  local email="$1"
  local password="$2"
  local body http code
  body=$(curl -sS -w '\n%{http_code}' -X POST "$SUPABASE_URL/auth/v1/admin/users" \
    -H "apikey: $SERVICE_KEY" \
    -H "Authorization: Bearer $SERVICE_KEY" \
    -H "Content-Type: application/json" \
    -d "{\"email\":\"$email\",\"password\":\"$password\",\"email_confirm\":true,\"app_metadata\":{\"role\":\"admin\"}}")
  code=$(printf '%s' "$body" | tail -n1)
  body=$(printf '%s' "$body" | sed '$d')
  if [[ "$code" == "200" || "$code" == "201" ]]; then
    echo "Creado: $email"
  elif [[ "$code" == "422" || "$code" == "409" ]] && printf '%s' "$body" | grep -qi 'already\|registered\|exists'; then
    echo "Ya existía: $email (se actualiza el rol admin; la contraseña no se toca)"
    mark_admin "$email"
  else
    echo "Falló crear $email (HTTP $code): $body" >&2
    exit 1
  fi
}

# Cuentas de jugador para Playwright. No son admin. Si el esquema aún no tiene
# user_id, avisa y sigue: el login de administración no depende de esto.
create_player() {
  local email="$1"
  local password="$2"
  local full_name="${3:-}"
  local metadata='{}'
  if [[ -n "$full_name" ]]; then
    metadata=$(python3 -c 'import json,sys; print(json.dumps({"full_name": sys.argv[1]}))' "$full_name")
  fi
  local body http code
  body=$(curl -sS -w '\n%{http_code}' -X POST "$SUPABASE_URL/auth/v1/admin/users" \
    -H "apikey: $SERVICE_KEY" \
    -H "Authorization: Bearer $SERVICE_KEY" \
    -H "Content-Type: application/json" \
    -d "{\"email\":\"$email\",\"password\":\"$password\",\"email_confirm\":true,\"app_metadata\":{},\"user_metadata\":$metadata}")
  code=$(printf '%s' "$body" | tail -n1)
  body=$(printf '%s' "$body" | sed '$d')
  if [[ "$code" == "200" || "$code" == "201" ]]; then
    echo "Creado: $email" >&2
    printf '%s' "$body" | python3 -c 'import json,sys; print(json.load(sys.stdin)["id"])'
    return
  fi
  if [[ "$code" == "422" || "$code" == "409" ]] && printf '%s' "$body" | grep -qi 'already\|registered\|exists'; then
    echo "Ya existía: $email" >&2
    curl -sS "$SUPABASE_URL/auth/v1/admin/users?per_page=1000" \
      -H "apikey: $SERVICE_KEY" \
      -H "Authorization: Bearer $SERVICE_KEY" \
      | python3 -c 'import json,sys; email=sys.argv[1].lower(); payload=json.load(sys.stdin); users=payload.get("users") if isinstance(payload, dict) else payload
for user in users or []:
    if (user.get("email") or "").lower()==email:
        print(user["id"]); break' "$email"
    return
  fi
  echo "Falló crear $email (HTTP $code): $body" >&2
  exit 1
}

link_players() {
  local id_a="$1"
  local id_b="$2"
  python3 - "$id_a" "$id_b" "$SUPABASE_URL" "$SERVICE_KEY" <<'PY'
import json, sys, urllib.error, urllib.request
id_a, id_b, base, key = sys.argv[1:5]
headers = {"apikey": key, "Authorization": f"Bearer {key}", "Content-Type": "application/json", "Prefer": "return=minimal"}
req = urllib.request.Request(f"{base}/rest/v1/jugadores?select=id&order=id.asc&limit=2", headers={"apikey": key, "Authorization": f"Bearer {key}"})
try:
    with urllib.request.urlopen(req) as res:
        rows = json.load(res)
except Exception as exc:
    print(f"No pude leer jugadores para vincular las cuentas de prueba: {exc}", file=sys.stderr)
    sys.exit(0)
for row, user_id in zip(rows, (id_a, id_b)):
    if not user_id:
        continue
    patch = urllib.request.Request(
        f"{base}/rest/v1/jugadores?id=eq.{row['id']}",
        data=json.dumps({"user_id": user_id}).encode(),
        method="PATCH",
        headers=headers,
    )
    try:
        with urllib.request.urlopen(patch) as res:
            print(f"Jugador {row['id']} vinculado a la cuenta de prueba ({res.status})")
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", "replace")
        print(f"No se vinculó el jugador de prueba (¿falta la migración?): HTTP {exc.code} {detail}", file=sys.stderr)
PY
}

create_user "$TEST_USER_EMAIL" "$TEST_USER_PASSWORD"
if [[ -n "${TEST_USER2_EMAIL:-}" && -n "${TEST_USER2_PASSWORD:-}" ]]; then
  create_user "$TEST_USER2_EMAIL" "$TEST_USER2_PASSWORD"
fi

TEST_PLAYER_EMAIL="${TEST_PLAYER_EMAIL:-jugador1@litoralbeach.com}"
TEST_PLAYER_PASSWORD="${TEST_PLAYER_PASSWORD:-password123}"
TEST_PLAYER2_EMAIL="${TEST_PLAYER2_EMAIL:-jugador2@litoralbeach.com}"
TEST_PLAYER2_PASSWORD="${TEST_PLAYER2_PASSWORD:-password123}"
TEST_PLAYER_NUEVO_EMAIL="${TEST_PLAYER_NUEVO_EMAIL:-jugador-nuevo@litoralbeach.com}"
TEST_PLAYER_NUEVO_PASSWORD="${TEST_PLAYER_NUEVO_PASSWORD:-password123}"
TEST_PLAYER_NUEVO_NAME="${TEST_PLAYER_NUEVO_NAME:-Cuenta de prueba}"

PLAYER1_ID=$(create_player "$TEST_PLAYER_EMAIL" "$TEST_PLAYER_PASSWORD" | tail -n1)
PLAYER2_ID=$(create_player "$TEST_PLAYER2_EMAIL" "$TEST_PLAYER2_PASSWORD" | tail -n1)
create_player "$TEST_PLAYER_NUEVO_EMAIL" "$TEST_PLAYER_NUEVO_PASSWORD" "$TEST_PLAYER_NUEVO_NAME" >/dev/null
link_players "$PLAYER1_ID" "$PLAYER2_ID"
