#!/usr/bin/env bash
# Smoke de las imágenes: levanta docker-compose.instance.yml desechable y comprueba la instancia.
#
# Uso: smoke-instance.sh [--version vX.Y.Z] [--build]
#                        [--backend-image <ref> --frontend-image <ref> --migrate-image <ref>]
#   --build    construye las imágenes con build-images.sh (versión por defecto v0.0.0-smoke)
#   sin --build ni imágenes: usa taller-<x>:<version> del daemon local (las de build-images.sh sin prefijo)
# Comprueba, a través del proxy Caddy (HTTP_PORT y HTTPS_PORT aleatorios, modo off): migrate OK, backend healthy,
# GET / = 200 con nosniff, /api/health = 404, /api/internal/x = 404, /api/* llega al backend y que el /health
# interno informa la versión esperada (si se conoce). Para siempre con `down -v` (trap).
# Los secretos del .env desechable son aleatorios y no se imprimen.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
usage() { sed -n '2,11p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'; }
fail() { echo "ERROR: $*" >&2; exit 1; }

version=""; build=0; backend=""; frontend=""; migrate=""
while [ $# -gt 0 ]; do
  case "$1" in
    --version) version="${2:-}"; shift 2 ;;
    --build) build=1; shift ;;
    --backend-image) backend="${2:-}"; shift 2 ;;
    --frontend-image) frontend="${2:-}"; shift 2 ;;
    --migrate-image) migrate="${2:-}"; shift 2 ;;
    -h|--help) usage; exit 0 ;;
    *) usage >&2; fail "Opción desconocida: $1" ;;
  esac
done
command -v docker >/dev/null || fail "Falta docker"
command -v curl >/dev/null || fail "Falta curl"
command -v openssl >/dev/null || fail "Falta openssl"

if [ "$build" -eq 1 ]; then
  version="${version:-v0.0.0-smoke}"
  while IFS='=' read -r key value; do
    case "$key" in
      TALLER_BACKEND_IMAGE) backend="$value" ;;
      TALLER_FRONTEND_IMAGE) frontend="$value" ;;
      TALLER_MIGRATE_IMAGE) migrate="$value" ;;
    esac
  done < <("$ROOT/scripts/release/build-images.sh" --version "$version")
elif [ -n "$version" ]; then
  backend="${backend:-taller-backend:${version}}"
  frontend="${frontend:-taller-frontend:${version}}"
  migrate="${migrate:-taller-migrate:${version}}"
fi
[ -n "$backend" ] && [ -n "$frontend" ] && [ -n "$migrate" ] || { usage >&2; fail "Faltan las imágenes: usa --build, --version o las tres --*-image"; }

tmp="$(mktemp -d)"
project="tallersmoke${$}${RANDOM}"
env_file="$tmp/.env"
compose() { docker compose -p "$project" --env-file "$env_file" -f "$ROOT/docker-compose.instance.yml" "$@"; }
cleanup() {
  [ ! -f "$env_file" ] || compose down -v --remove-orphans >/dev/null 2>&1 || true
  rm -rf "$tmp"
}
trap cleanup EXIT

free_port() { node -e "const s=require('net').createServer().listen(0,'127.0.0.1',()=>{console.log(s.address().port);s.close()})"; }
port="$(free_port)"
https_port="$(free_port)"
db_password="$(openssl rand -hex 16)"
umask 077
cat > "$env_file" <<ENV
TALLER_BACKEND_IMAGE=${backend}
TALLER_FRONTEND_IMAGE=${frontend}
TALLER_MIGRATE_IMAGE=${migrate}
HTTP_PORT=${port}
HTTPS_PORT=${https_port}
POSTGRES_DB=taller
POSTGRES_USER=taller
POSTGRES_PASSWORD=${db_password}
DATABASE_URL=postgresql://taller:${db_password}@postgres:5432/taller?schema=public
JWT_SECRET=$(openssl rand -hex 32)
CORS_ALLOWED_ORIGINS=http://localhost:${port}
ENV

echo "==> Proyecto $project (puertos $port y $https_port)"
echo "==> Migraciones"
compose run --rm migrate
echo "==> Arrancando backend, frontend y proxy"
compose up -d backend frontend proxy

echo "==> Esperando a que el backend esté healthy"
backend_id="$(compose ps -q backend)"
status=""
for _ in $(seq 1 90); do
  status="$(docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}sin-healthcheck{{end}}' "$backend_id")"
  [ "$status" = "healthy" ] && break
  sleep 2
done
if [ "$status" != "healthy" ]; then
  compose logs --tail 40 backend >&2 || true
  fail "El backend no llegó a healthy (estado: $status)"
fi

check_status() { # check_status <ruta> <código esperado>
  local code
  code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 "http://127.0.0.1:${port}$1" || true)"
  [ "$code" = "$2" ] || fail "GET $1 devolvió $code (se esperaba $2)"
  echo "    GET $1 -> $code"
}
echo "==> Comprobaciones por fuera (a través del proxy)"
for _ in $(seq 1 30); do
  [ "$(curl -s -o /dev/null -w '%{http_code}' --max-time 5 "http://127.0.0.1:${port}/" || true)" = "200" ] && break
  sleep 1
done
check_status / 200
check_status /api/health 404
check_status /api/internal/x 404

headers="$(curl -s -D - -o /dev/null --max-time 10 "http://127.0.0.1:${port}/" | tr -d '\r')"
printf '%s\n' "$headers" | grep -qi '^x-content-type-options: nosniff$' || fail "El proxy no añade X-Content-Type-Options: nosniff"
echo "    cabecera nosniff presente"
# Una ruta inexistente: el 404 JSON de Nest (con statusCode) solo puede venir del backend; el frontend devolvería el HTML de la SPA.
api_body="$(curl -s --max-time 10 "http://127.0.0.1:${port}/api/ruta-inexistente-smoke" || true)"
case "$api_body" in
  *'"statusCode"'*) echo "    GET /api/<ruta inexistente> llega al backend (404 JSON de Nest)" ;;
  *) fail "GET /api/<ruta inexistente> no llega al backend (respuesta: ${api_body:0:80})" ;;
esac
proxy_status="$(docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}sin-healthcheck{{end}}' "$(compose ps -q proxy)")"
for _ in $(seq 1 30); do
  [ "$proxy_status" = "healthy" ] && break
  sleep 2
  proxy_status="$(docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}sin-healthcheck{{end}}' "$(compose ps -q proxy)")"
done
[ "$proxy_status" = "healthy" ] || fail "El proxy no llegó a healthy (estado: $proxy_status)"
echo "    proxy healthy"

echo "==> /health interno del backend"
health="$(compose exec -T backend node -e "fetch('http://127.0.0.1:3000/health').then(r=>r.text()).then(t=>process.stdout.write(t))")"
echo "    $health"
HEALTH="$health" EXPECTED="$version" node - <<'JS'
const h = JSON.parse(process.env.HEALTH);
if (h.status !== 'ok') { console.error('ERROR: /health no informa status ok'); process.exit(1); }
if (!h.version) { console.error('ERROR: /health no informa la versión'); process.exit(1); }
if (process.env.EXPECTED && h.version !== process.env.EXPECTED) {
  console.error(`ERROR: versión ${h.version}, se esperaba ${process.env.EXPECTED}`); process.exit(1);
}
JS
echo "OK: smoke correcto${version:+ (versión $version)}"
