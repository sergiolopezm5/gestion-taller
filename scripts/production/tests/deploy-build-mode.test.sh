#!/usr/bin/env bash
# Demuestra que el modo build (sin --image-tag) hace exactamente las mismas llamadas a docker y git
# que la versión de referencia (por defecto la rama `dev`, anterior al modo imagen): deploy.sh,
# rollback.sh --ref (con y sin --restore-db) y backup-db.sh.
#
# Uso: bash scripts/production/tests/deploy-build-mode.test.sh   (REFERENCE_REF=<rama|tag> para cambiar la referencia)
# Usa `docker`, `git` y `sleep` falsos en el PATH que solo registran sus argumentos.
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
# v0.3.2 = último despliegue por build anterior a T-0007 (scripts idénticos a dev antes de esta tarea).
REFERENCE_REF="${REFERENCE_REF:-v0.3.2}"
SCRIPTS=(deploy.sh lib.sh rollback.sh restore-db.sh backup-db.sh)

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

fail() { echo "FAIL: $*" >&2; exit 1; }

# Referencia: los scripts tal como están en REFERENCE_REF, en un árbol con la misma estructura.
REF_ROOT="$TMP/ref"
mkdir -p "$REF_ROOT/scripts/production"
for script in "${SCRIPTS[@]}"; do
  git -C "$REPO_ROOT" show "$REFERENCE_REF:scripts/production/$script" >"$REF_ROOT/scripts/production/$script" \
    || fail "no se puede leer scripts/production/$script en $REFERENCE_REF"
done

# Binarios falsos.
BIN="$TMP/bin"
mkdir -p "$BIN"
cat >"$BIN/docker" <<'EOF'
#!/usr/bin/env bash
echo "docker $* | DOCKER_CONFIG=${DOCKER_CONFIG-unset} PWD=$PWD" >>"$FAKE_LOG"
case "$*" in
  *" ps -q "*) echo fake-container-id ;;
  inspect*) echo healthy ;;
  *" exec "*) cat >/dev/null ;;
esac
EOF
cat >"$BIN/git" <<'EOF'
#!/usr/bin/env bash
echo "git $* | PWD=$PWD" >>"$FAKE_LOG"
EOF
printf '#!/usr/bin/env bash\nexit 0\n' >"$BIN/sleep"
chmod +x "$BIN/docker" "$BIN/git" "$BIN/sleep"

ENV_FILE="$TMP/env"
cat >"$ENV_FILE" <<'EOF'
POSTGRES_DB=db
POSTGRES_USER=user
POSTGRES_PASSWORD=pw
DATABASE_URL=postgresql://user:pw@postgres:5432/db
JWT_SECRET=secret
CORS_ALLOWED_ORIGINS=http://localhost
EOF
BACKUP="$TMP/backup.sql.gz"
printf 'select 1;\n' | gzip >"$BACKUP"

# run_case <nombre> <raíz de scripts> <script> [args...] → registra en $TMP/<nombre>.log, con rutas normalizadas.
run_case() {
  local name="$1" root="$2" script="$3"
  shift 3
  : >"$TMP/$name.raw"
  (cd "$TMP" && PATH="$BIN:$PATH" FAKE_LOG="$TMP/$name.raw" bash "$root/scripts/production/$script" "$@" >/dev/null 2>&1 </dev/null) \
    || fail "$script $* terminó con error en $name"
  # T-0021: la única llamada nueva respecto a la referencia es `caddy validate` del proxy; se separa en .validate
  # (se comprueba aparte, con su orden) y el resto debe ser idéntico.
  sed -e "s#$REF_ROOT#<ROOT>#g" -e "s#$REPO_ROOT#<ROOT>#g" "$TMP/$name.raw" >"$TMP/$name.full"
  grep -F ' caddy validate ' "$TMP/$name.full" >"$TMP/$name.validate" || true
  grep -vF ' caddy validate ' "$TMP/$name.full" >"$TMP/$name.log" || true
  [[ -s "$TMP/$name.log" ]] || fail "$name no registró ninguna llamada"
}

compare_case() {
  local label="$1"
  shift
  run_case "ref-$label" "$REF_ROOT" "$@"
  run_case "new-$label" "$REPO_ROOT" "$@"
  if ! diff -u "$TMP/ref-$label.log" "$TMP/new-$label.log"; then
    fail "$label: las llamadas difieren de $REFERENCE_REF"
  fi
  echo "OK: $label ($(wc -l <"$TMP/new-$label.log" | tr -d ' ') llamadas idénticas a $REFERENCE_REF)"
}

compare_case deploy deploy.sh --env-file "$ENV_FILE"

# El proxy (T-0021) se valida DESPUÉS de bajar su imagen y ANTES de sustituirlo.
pull_line="$(grep -n 'pull postgres proxy' "$TMP/new-deploy.full" | head -n1 | cut -d: -f1)"
validate_line="$(grep -n 'run --rm --no-deps proxy caddy validate --config /etc/caddy/off.Caddyfile --adapter caddyfile' "$TMP/new-deploy.full" | head -n1 | cut -d: -f1)"
recreate_line="$(grep -n 'up -d --no-deps --force-recreate proxy' "$TMP/new-deploy.full" | head -n1 | cut -d: -f1)"
[[ -n "$pull_line" && -n "$validate_line" && -n "$recreate_line" && "$pull_line" -lt "$validate_line" && "$validate_line" -lt "$recreate_line" ]] \
  || fail "caddy validate debe ir entre el pull del proxy y su recreación (pull=$pull_line validate=$validate_line recreate=$recreate_line)"
echo "OK: caddy validate (modo off) entre el pull y el force-recreate del proxy"
compare_case rollback-ref rollback.sh --ref v0.0.1 --env-file "$ENV_FILE"
compare_case rollback-ref-restore rollback.sh --ref v0.0.1 --env-file "$ENV_FILE" --restore-db "$BACKUP"
compare_case backup backup-db.sh --env-file "$ENV_FILE" --output "$TMP/out/backup.sql.gz"
compare_case restore restore-db.sh --env-file "$ENV_FILE" --backup "$BACKUP"

# Los flags nuevos no se aceptan en modo build (y --ref con --image-tag son excluyentes).
if (cd "$TMP" && PATH="$BIN:$PATH" FAKE_LOG="$TMP/x.raw" bash "$REPO_ROOT/scripts/production/deploy.sh" --env-file "$ENV_FILE" --allow-test-key >/dev/null 2>&1); then
  fail "deploy.sh debería rechazar --allow-test-key sin --image-tag"
fi
if (cd "$TMP" && PATH="$BIN:$PATH" FAKE_LOG="$TMP/x.raw" bash "$REPO_ROOT/scripts/production/rollback.sh" --ref v0.0.1 --image-tag v0.0.2 >/dev/null 2>&1); then
  fail "rollback.sh debería rechazar --ref junto a --image-tag"
fi
echo "OK: flags de modo imagen rechazados en modo build y --ref/--image-tag excluyentes"

# --- ajustes del proxy (T-0021): los errores abortan antes de llamar a docker.
proxy_env() { # proxy_env <fichero> [líneas extra...]
  local f="$1"; shift
  cp "$ENV_FILE" "$f"
  local line
  for line in "$@"; do echo "$line" >>"$f"; done
}
deploy_with() { # deploy_with <env file> -> código de salida; salida en $TMP/deploy.out, llamadas en $TMP/proxy.raw
  : >"$TMP/proxy.raw"
  (cd "$TMP" && PATH="$BIN:$PATH" FAKE_LOG="$TMP/proxy.raw" bash "$REPO_ROOT/scripts/production/deploy.sh" --env-file "$1" >"$TMP/deploy.out" 2>&1 </dev/null) && echo 0 || echo $?
}
expect_abort() { # expect_abort <descripción> <env file>
  local rc
  rc="$(deploy_with "$2")"
  [[ "$rc" = "1" ]] || fail "$1: se esperaba exit 1 y salió $rc"
  [[ ! -s "$TMP/proxy.raw" ]] || fail "$1: no debería haber llamadas a docker ($(head -n1 "$TMP/proxy.raw"))"
  echo "OK: $1 aborta sin llamar a docker"
}
proxy_env "$TMP/env.badmode" TALLER_TLS_MODE=https
expect_abort "TALLER_TLS_MODE inválido" "$TMP/env.badmode"
proxy_env "$TMP/env.badredirect" TALLER_HTTPS_REDIRECT=maybe
expect_abort "TALLER_HTTPS_REDIRECT inválido" "$TMP/env.badredirect"
proxy_env "$TMP/env.autonodomain" TALLER_TLS_MODE=auto
expect_abort "auto sin APP_DOMAIN" "$TMP/env.autonodomain"
proxy_env "$TMP/env.autoip" TALLER_TLS_MODE=auto APP_DOMAIN=203.0.113.7
expect_abort "auto con una IP como APP_DOMAIN" "$TMP/env.autoip"
proxy_env "$TMP/env.internalnodomain" TALLER_TLS_MODE=internal
expect_abort "internal sin APP_DOMAIN" "$TMP/env.internalnodomain"
proxy_env "$TMP/env.badtrust" TRUST_PROXY=uno
expect_abort "TRUST_PROXY no numérico" "$TMP/env.badtrust"
proxy_env "$TMP/env.badcors" CORS_ALLOW_PRIVATE_NETWORKS=si
expect_abort "CORS_ALLOW_PRIVATE_NETWORKS inválido" "$TMP/env.badcors"
proxy_env "$TMP/env.baddomain" TALLER_TLS_MODE=auto "APP_DOMAIN=\"taller.example.com {\""
expect_abort "APP_DOMAIN con espacios o llaves (inyección en el Caddyfile)" "$TMP/env.baddomain"
proxy_env "$TMP/env.badhsts" "TALLER_HSTS_MAX_AGE=\"31536000; preload\""
expect_abort "TALLER_HSTS_MAX_AGE no numérico" "$TMP/env.badhsts"
proxy_env "$TMP/env.badacme" TALLER_ACME_CA=http://acme.example/directory
expect_abort "TALLER_ACME_CA sin https" "$TMP/env.badacme"

proxy_env "$TMP/env.external" TALLER_TLS_MODE=external
[[ "$(deploy_with "$TMP/env.external")" = "0" ]] || fail "external con valores por defecto debería desplegar (con aviso)"
grep -q 'WARNING: TALLER_TLS_MODE=external trusts X-Forwarded-\* from every private network' "$TMP/deploy.out" || fail "falta el aviso de private_ranges en external"
proxy_env "$TMP/env.externalip" TALLER_TLS_MODE=external TALLER_TRUSTED_PROXIES=192.0.2.10
[[ "$(deploy_with "$TMP/env.externalip")" = "0" ]] || fail "external con proxy de confianza debería desplegar"
! grep -q 'private_ranges' "$TMP/deploy.out" || fail "no debería avisar con TALLER_TRUSTED_PROXIES fijado"
echo "OK: external avisa con private_ranges y no con una IP fijada"

proxy_env "$TMP/env.warn" TALLER_TLS_MODE=auto APP_DOMAIN=taller.example.com "CORS_ALLOWED_ORIGINS=http://taller.example.com"
[[ "$(deploy_with "$TMP/env.warn")" = "0" ]] || fail "auto con dominio y CORS solo http debería desplegar (con aviso)"
grep -q 'WARNING: CORS_ALLOWED_ORIGINS does not include https://taller.example.com' "$TMP/deploy.out" || fail "falta el aviso de origen https"
grep -q 'caddy validate --config /etc/caddy/auto.Caddyfile' "$TMP/proxy.raw" || fail "auto debe validar auto.Caddyfile"
echo "OK: aviso de origen https ausente (no bloquea) y validación de auto.Caddyfile"

proxy_env "$TMP/env.ok" TALLER_TLS_MODE=auto APP_DOMAIN=taller.example.com "CORS_ALLOWED_ORIGINS=\"http://x.test, https://taller.example.com/ ,http://taller.example.com\""
[[ "$(deploy_with "$TMP/env.ok")" = "0" ]] || fail "auto con https en CORS debería desplegar"
! grep -q 'WARNING' "$TMP/deploy.out" || fail "no debería avisar si el origen https está (con espacios y barra final)"
grep -q 'INFO: CORS_ALLOWED_ORIGINS still includes http://taller.example.com' "$TMP/deploy.out" || fail "falta el INFO de origen http en transición"
echo "OK: origen https presente (con espacios y barra final) sin aviso, con INFO de transición"
