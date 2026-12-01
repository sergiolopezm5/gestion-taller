#!/usr/bin/env bash
# Pruebas de seguridad de deploy.sh / rollback.sh en modo imagen, con docker, oras, cosign y sleep falsos:
#   - ALLOW_TEST_KEY / PLAIN_HTTP en el env file no activan los flags (readonly)
#   - la clave pública dentro del checkout, o escribible por grupo/otros, aborta
#   - --verify-only no toca compose, .env.images ni deployments.log
#   - rollback --image-tag --restore-db verifica la release ANTES de restaurar la BD
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
fails=0
check() { if [ "$2" = "$3" ]; then echo "OK   $1"; else echo "FAIL $1 (esperado '$2', obtenido '$3')"; fails=$((fails + 1)); fi; }

BIN="$TMP/bin"; mkdir -p "$BIN"
cat >"$BIN/docker" <<'F'
#!/usr/bin/env bash
echo "docker $*" >>"$FAKE_LOG"
case "$*" in
  *" ps -q "*) echo fake-container-id ;;
  inspect*) echo healthy ;;
  *" exec "*|login*) cat >/dev/null ;;
esac
exit 0
F
cat >"$BIN/oras" <<'F'
#!/usr/bin/env bash
echo "oras $1" >>"$FAKE_LOG"
case "$1" in
  login) cat >/dev/null ;;
  pull)
    out=""; prev=""
    for a in "$@"; do [ "$prev" = "-o" ] && out="$a"; prev="$a"; done
    cp "$FAKE_RELEASE_DIR/release.json" "$FAKE_RELEASE_DIR/release.json.sig" "$out/"
    ;;
esac
exit 0
F
cat >"$BIN/cosign" <<'F'
#!/usr/bin/env bash
echo "cosign $1" >>"$FAKE_LOG"
exit "${FAKE_COSIGN_RC:-0}"
F
printf '#!/usr/bin/env bash\nexit 0\n' >"$BIN/sleep"
chmod +x "$BIN"/*
export FAKE_LOG="$TMP/calls.log" FAKE_RELEASE_DIR="$TMP/release"

# Release firmada con una clave NO de pruebas (fuera del repo).
mkdir -p "$TMP/keys" "$TMP/release"
openssl ecparam -name prime256v1 -genkey -noout -out "$TMP/keys/priv.pem" 2>/dev/null
openssl ec -in "$TMP/keys/priv.pem" -pubout -out "$TMP/keys/cosign.pub" 2>/dev/null
chmod 644 "$TMP/keys/cosign.pub"
cp "$REPO_ROOT/contracts/platform/release/release.example.json" "$TMP/release/release.json"
openssl dgst -sha256 -sign "$TMP/keys/priv.pem" "$TMP/release/release.json" | openssl base64 -A >"$TMP/release/release.json.sig"

echo -n tok >"$TMP/token"; chmod 600 "$TMP/token"
write_env() { # write_env <fichero> [líneas extra...]
  local f="$1"; shift
  cat >"$f" <<E
POSTGRES_DB=db
POSTGRES_USER=user
POSTGRES_PASSWORD=pw
DATABASE_URL=postgresql://user:pw@postgres:5432/db
JWT_SECRET=secret
CORS_ALLOWED_ORIGINS=http://localhost
COMPOSE_PROJECT_NAME=t
HTTP_PORT=18080
TALLER_REGISTRY=ghcr.io/example-owner
TALLER_REGISTRY_USER=bot
TALLER_REGISTRY_TOKEN_FILE=$TMP/token
TALLER_COSIGN_PUB_FILE=$TMP/keys/cosign.pub
E
  for line in "$@"; do echo "$line" >>"$f"; done
}
write_env "$TMP/env"
printf 'TALLER_BACKEND_IMAGE=x@sha256:%s\nTALLER_FRONTEND_IMAGE=x@sha256:%s\nTALLER_MIGRATE_IMAGE=x@sha256:%s\n' \
  "$(printf 'a%.0s' $(seq 64))" "$(printf 'b%.0s' $(seq 64))" "$(printf 'c%.0s' $(seq 64))" >"$TMP/.env.images"
printf 'select 1;\n' | gzip >"$TMP/backup.sql.gz"

# run <script> <args...>: código de salida; el log queda en $FAKE_LOG; la salida en $TMP/out
run() {
  : >"$FAKE_LOG"; rm -f "$TMP/deployments.log"
  local script="$1"; shift
  (cd "$TMP" && PATH="$BIN:$PATH" bash "$REPO_ROOT/scripts/production/$script" "$@" >"$TMP/out" 2>&1 </dev/null) && echo 0 || echo $?
}
compose_calls() { grep -c '^docker compose' "$FAKE_LOG" || true; }

# --- camino feliz con --verify-only
mv "$TMP/.env.images" "$TMP/.env.images.keep"
check "--verify-only con la clave fuera del repo pasa" 0 "$(run deploy.sh --env-file "$TMP/env" --image-tag v0.4.0 --verify-only)"
check "--verify-only no llama a compose" 0 "$(compose_calls)"
check "--verify-only baja las tres imágenes" 3 "$(grep -c '^docker pull' "$FAKE_LOG")"
check "--verify-only verifica tres firmas" 3 "$(grep -c '^cosign verify' "$FAKE_LOG")"
check "--verify-only no escribe deployments.log" no "$([ -f "$TMP/deployments.log" ] && echo si || echo no)"
check "--verify-only no crea el .env.images por defecto" no "$([ -f "$TMP/.env.images" ] && echo si || echo no)"
mv "$TMP/.env.images.keep" "$TMP/.env.images"
check "--verify-only sin --image-tag se rechaza" 1 "$(run deploy.sh --env-file "$TMP/env" --verify-only)"
check "despliegue completo con la misma clave pasa" 0 "$(run deploy.sh --env-file "$TMP/env" --image-tag v0.4.0 --images-env-file "$TMP/out.images")"
check "el despliegue sí llama a compose" yes "$([ "$(compose_calls)" -gt 0 ] && echo yes || echo no)"

# --- flags en el env file
for line in ALLOW_TEST_KEY=1 PLAIN_HTTP=1 GT_DEPLOY_ALLOW_TEST_KEY=1 GT_DEPLOY_PLAIN_HTTP=1 GT_DEPLOY_VERIFY_ONLY=1 GT_DEPLOY_IMAGE_TAG=v9.9.9 "export GT_DEPLOY_PLAIN_HTTP=1"; do
  write_env "$TMP/env.flag" "$line"
  rc="$(run deploy.sh --env-file "$TMP/env.flag" --image-tag v0.4.0 --verify-only)"
  if [[ "$line" == ALLOW_TEST_KEY=1 || "$line" == PLAIN_HTTP=1 ]]; then
    # Nombres sin el prefijo: los flags internos se llaman GT_DEPLOY_*, así que estas líneas no tienen efecto.
    check "$line en el env file no tiene efecto (sigue pasando solo con la clave real)" 0 "$rc"
  else
    check "$line en el env file aborta" 1 "$rc"
  fi
done
# Con la clave de pruebas, un env file con ALLOW_TEST_KEY=1 no la admite sin el flag de la CLI.
write_env "$TMP/env.testkey" "ALLOW_TEST_KEY=1" "TALLER_COSIGN_PUB_FILE=$REPO_ROOT/contracts/platform/release/test-keys/cosign-test.pub"
check "clave de pruebas sin --allow-test-key y ALLOW_TEST_KEY=1 en el env: aborta" 1 "$(run deploy.sh --env-file "$TMP/env.testkey" --image-tag v0.4.0 --verify-only)"
write_env "$TMP/env.plain" "PLAIN_HTTP=1"
check "PLAIN_HTTP=1 en el env no relaja nada" 0 "$(run deploy.sh --env-file "$TMP/env.plain" --image-tag v0.4.0 --verify-only)"
check "plain-http sin --allow-test-key aborta" 1 "$(run deploy.sh --env-file "$TMP/env" --image-tag v0.4.0 --registry-plain-http --verify-only)"

# --- marcadores CAMBIAR_ dentro del valor
write_env "$TMP/env.placeholder" "REDIS_URL=postgresql://u:CAMBIAR_x@h/db"
check "un CAMBIAR_ dentro de un valor aborta" 1 "$(run deploy.sh --env-file "$TMP/env.placeholder" --image-tag v0.4.0 --verify-only)"
check "y nombra la variable, no el valor" 1 "$(grep -c 'REDIS_URL' "$TMP/out")$(grep -c 'CAMBIAR_x' "$TMP/out" | sed 's/^0$//;s/^[1-9].*$/LEAK/')"

# --- ubicación de la clave pública
mkdir -p "$REPO_ROOT/.tmp-deploy-test"
cp "$TMP/keys/cosign.pub" "$REPO_ROOT/.tmp-deploy-test/cosign.pub"
trap 'rm -rf "$TMP" "$REPO_ROOT/.tmp-deploy-test"' EXIT
check "clave pública dentro del checkout aborta" 1 "$(run deploy.sh --env-file "$TMP/env" --image-tag v0.4.0 --verify-only --cosign-pub "$REPO_ROOT/.tmp-deploy-test/cosign.pub")"
check "el mensaje explica por qué" 1 "$(grep -c 'inside the repository checkout' "$TMP/out")"
ln -sf "$REPO_ROOT/.tmp-deploy-test/cosign.pub" "$TMP/keys/link.pub"
check "un symlink hacia el checkout también aborta" 1 "$(run deploy.sh --env-file "$TMP/env" --image-tag v0.4.0 --verify-only --cosign-pub "$TMP/keys/link.pub")"
check "dentro del checkout con --allow-test-key se admite (ensayo)" 0 "$(run deploy.sh --env-file "$TMP/env" --image-tag v0.4.0 --verify-only --cosign-pub "$REPO_ROOT/.tmp-deploy-test/cosign.pub" --allow-test-key)"
chmod 664 "$TMP/keys/cosign.pub"
check "clave escribible por el grupo aborta" 1 "$(run deploy.sh --env-file "$TMP/env" --image-tag v0.4.0 --verify-only)"
chmod 646 "$TMP/keys/cosign.pub"
check "clave escribible por otros aborta" 1 "$(run deploy.sh --env-file "$TMP/env" --image-tag v0.4.0 --verify-only)"
chmod 644 "$TMP/keys/cosign.pub"

# --- rollback: verify-only antes de restaurar
check "rollback --image-tag --restore-db pasa" 0 "$(run rollback.sh --env-file "$TMP/env" --image-tag v0.4.0 --restore-db "$TMP/backup.sql.gz" --images-env-file "$TMP/.env.images")"
first_cosign="$(grep -n '^cosign verify' "$FAKE_LOG" | head -n1 | cut -d: -f1)"
first_restore="$(grep -n 'docker compose.* exec ' "$FAKE_LOG" | head -n1 | cut -d: -f1)"
check "la verificación va antes de la restauración (cosign línea $first_cosign < compose exec línea $first_restore)" yes "$([ -n "$first_cosign" ] && [ -n "$first_restore" ] && [ "$first_cosign" -lt "$first_restore" ] && echo yes || echo no)"
export FAKE_COSIGN_RC=1
check "con una firma inválida, rollback aborta" 1 "$(run rollback.sh --env-file "$TMP/env" --image-tag v0.4.0 --restore-db "$TMP/backup.sql.gz" --images-env-file "$TMP/.env.images")"
check "y no restaura ni toca compose" 0 "$(compose_calls)"
unset FAKE_COSIGN_RC

[ "$fails" -eq 0 ] || { echo "$fails comprobaciones fallidas" >&2; exit 1; }
echo "OK: deploy.sh y rollback.sh en modo imagen"
