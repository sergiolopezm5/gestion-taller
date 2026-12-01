#!/usr/bin/env bash
# Marcadores CAMBIAR*: backend y migrate no arrancan y no filtran el valor; sin marcadores arrancan.
# También prueba docker-compose.instance.yml con el .env de ejemplo y con uno válido.
# Uso: env-check.test.sh [backend-img] [migrate-img]
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
backend="${1:-taller-backend:v0.0.0-smoke}"
migrate="${2:-taller-migrate:v0.0.0-smoke}"
fails=0
check() { if [ "$2" = "$3" ]; then echo "OK   $1"; else echo "FAIL $1 (esperado $2, obtenido $3)"; fails=$((fails + 1)); fi; }

run() { # run <imagen> <comando...> con env ya en el array ENVS; imprime el código
  local img="$1"; shift
  set +e
  OUT="$(docker run --rm --platform linux/amd64 "${ENVS[@]}" "$img" "$@" 2>&1)"
  RC=$?
  set -e
}

for img in "$backend" "$migrate"; do
  for marker in CAMBIAR_secreto_jwt cambiar_x Cambiar; do
    ENVS=(-e "DATABASE_URL=postgresql://u:p@h/db" -e "JWT_SECRET=$marker" -e "CORS_ALLOWED_ORIGINS=http://a")
    run "$img" true
    check "$img rechaza JWT_SECRET=$marker" 1 "$RC"
    case "$OUT" in *JWT_SECRET*) ;; *) echo "FAIL no nombra JWT_SECRET"; fails=$((fails + 1)) ;; esac
    case "$OUT" in *"$marker"*) echo "FAIL imprime el valor del marcador"; fails=$((fails + 1)) ;; esac
  done
  # CAMBIAR_ en mayúsculas en cualquier parte del valor (p. ej. dentro de una URL); no se imprime el valor.
  ENVS=(-e "DATABASE_URL=postgresql://u:CAMBIAR_x@h/db" -e "JWT_SECRET=ok" -e "CORS_ALLOWED_ORIGINS=http://a")
  run "$img" true
  check "$img rechaza CAMBIAR_ dentro de DATABASE_URL" 1 "$RC"
  case "$OUT" in *DATABASE_URL*) ;; *) echo "FAIL no nombra DATABASE_URL"; fails=$((fails + 1)) ;; esac
  case "$OUT" in *CAMBIAR_x*) echo "FAIL imprime el valor"; fails=$((fails + 1)) ;; esac
  ENVS=(-e "DATABASE_URL=postgresql://u:p@h/db" -e "JWT_SECRET=ok" -e "CORS_ALLOWED_ORIGINS=http://a" -e "OTRA=un cambiar_x en minúsculas dentro")
  run "$img" true
  check "$img no rechaza cambiar_ en minúsculas dentro del valor" 0 "$RC"
  ENVS=(-e "DATABASE_URL=CAMBIAR_x" -e "JWT_SECRET=ok" -e "CORS_ALLOWED_ORIGINS=CAMBIAR_y")
  run "$img" true
  check "$img rechaza varias variables" 1 "$RC"
  case "$OUT" in *DATABASE_URL*CORS_ALLOWED_ORIGINS*|*CORS_ALLOWED_ORIGINS*DATABASE_URL*) ;; *) echo "FAIL no nombra todas"; fails=$((fails + 1)) ;; esac
  ENVS=(-e "DATABASE_URL=postgresql://u:p@h/db" -e "JWT_SECRET=un-valor-real" -e "CORS_ALLOWED_ORIGINS=http://a")
  run "$img" echo arrancado
  check "$img arranca sin marcadores (ejecuta el comando)" "0 arrancado" "$RC $(printf '%s' "$OUT" | tail -n1)"
done

# Compose: falla sin imágenes (mensaje claro) y pasa con valores reales.
tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT
set +e
out="$(docker compose -f "$ROOT/docker-compose.instance.yml" --env-file "$ROOT/.env.instance.example" config 2>&1)"; rc=$?
set -e
check "compose config con .env.instance.example falla" 1 "$rc"
case "$out" in *TALLER_*_IMAGE*) echo "OK   mensaje claro: $(printf '%s' "$out" | head -n1 | cut -c1-110)" ;; *) echo "FAIL mensaje poco claro: $out"; fails=$((fails + 1)) ;; esac
sed -e 's#^TALLER_BACKEND_IMAGE=.*#TALLER_BACKEND_IMAGE=ghcr.io/o/taller-backend@sha256:'"$(printf 'a%.0s' $(seq 64))"'#' \
    -e 's#^TALLER_FRONTEND_IMAGE=.*#TALLER_FRONTEND_IMAGE=ghcr.io/o/taller-frontend@sha256:'"$(printf 'b%.0s' $(seq 64))"'#' \
    -e 's#^TALLER_MIGRATE_IMAGE=.*#TALLER_MIGRATE_IMAGE=ghcr.io/o/taller-migrate@sha256:'"$(printf 'c%.0s' $(seq 64))"'#' \
    -e 's/CAMBIAR_password_postgres/pwtest/g; s/CAMBIAR_secreto_jwt/jwttest/; s#CAMBIAR_origen_publico#http://localhost:8080#' \
    "$ROOT/.env.instance.example" > "$tmp/ok.env"
set +e; docker compose -f "$ROOT/docker-compose.instance.yml" --env-file "$tmp/ok.env" config >/dev/null 2>&1; rc=$?; set -e
check "compose config con env válido pasa" 0 "$rc"
# Cada variable obligatoria que falte debe hacer fallar config.
for var in TALLER_BACKEND_IMAGE TALLER_FRONTEND_IMAGE TALLER_MIGRATE_IMAGE JWT_SECRET DATABASE_URL CORS_ALLOWED_ORIGINS HTTP_PORT POSTGRES_PASSWORD; do
  grep -v "^${var}=" "$tmp/ok.env" > "$tmp/x.env"
  set +e; env -u "$var" docker compose -f "$ROOT/docker-compose.instance.yml" --env-file "$tmp/x.env" config >/dev/null 2>&1; rc=$?; set -e
  check "compose config falla sin $var" 1 "$rc"
done
# Endurecimiento: backend, frontend y migrate de solo lectura, sin capacidades y sin escalada de privilegios.
cfg="$(docker compose -f "$ROOT/docker-compose.instance.yml" --env-file "$tmp/ok.env" config --format json)"
hard="$(printf '%s' "$cfg" | node -e '
  const c = JSON.parse(require("fs").readFileSync(0, "utf8")).services;
  const bad = [];
  for (const n of ["backend", "frontend", "migrate"]) {
    const s = c[n];
    if (s.read_only !== true) bad.push(n + ":read_only");
    if (!(s.cap_drop || []).includes("ALL")) bad.push(n + ":cap_drop");
    if (!(s.security_opt || []).includes("no-new-privileges:true")) bad.push(n + ":no-new-privileges");
  }
  if (c.postgres.read_only) bad.push("postgres:read_only");
  console.log(bad.join(" "));
')"
check "compose endurece backend, frontend y migrate (y no postgres) [$hard]" "" "$hard"
# Sin build: ni rutas del repo.
if grep -Eq '^\s*(build|context|dockerfile):|\./|\.\./' "$ROOT/docker-compose.instance.yml"; then echo "FAIL el compose tiene build o rutas relativas"; fails=$((fails + 1)); else echo "OK   compose sin build ni rutas relativas"; fi
[ "$fails" -eq 0 ] || { echo "$fails comprobaciones fallidas" >&2; exit 1; }
echo "OK: env-check y compose de instancia"
