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
  sed -e "s#$REF_ROOT#<ROOT>#g" -e "s#$REPO_ROOT#<ROOT>#g" "$TMP/$name.raw" >"$TMP/$name.log"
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
