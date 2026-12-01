#!/usr/bin/env bash
# Prueba que las migraciones actuales se aplican sobre una BD que viene de un tag anterior.
#
# Uso: test-migration-chain.sh --from <tag> [--migrate-image <imagen>]
#      test-migration-chain.sh --select <vX.Y.Z>     # imprime "N-2 anterior" (ver select-tags.mjs)
#
# 1. Levanta un Postgres desechable en una red docker temporal.
# 2. `migrate deploy` con las migraciones del tag origen (git archive del tag, montadas en /app/prisma).
# 3. `migrate deploy` con las migraciones que lleva la imagen migrate actual.
# 4. `migrate status` debe quedar al día.
# Sin --migrate-image construye docker/images/migrate.Dockerfile como taller-migrate:chain-test.
# Limpia siempre (contenedor, red, ficheros temporales). No imprime la contraseña de la BD.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
usage() { sed -n '2,12p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'; }
fail() { echo "ERROR: $*" >&2; exit 1; }

from=""; image=""; select=""
while [ $# -gt 0 ]; do
  case "$1" in
    --from) from="${2:-}"; shift 2 ;;
    --migrate-image) image="${2:-}"; shift 2 ;;
    --select) select="${2:-}"; shift 2 ;;
    -h|--help) usage; exit 0 ;;
    *) usage >&2; fail "Opción desconocida: $1" ;;
  esac
done

if [ -n "$select" ]; then
  node "$ROOT/scripts/release/select-tags.mjs" --version "$select" --print n2 | tr -d '\n'
  printf ' '
  node "$ROOT/scripts/release/select-tags.mjs" --version "$select" --print previous
  exit 0
fi

[ -n "$from" ] || { usage >&2; fail "Falta --from <tag>"; }
git -C "$ROOT" rev-parse --verify --quiet "refs/tags/${from}^{commit}" >/dev/null || fail "No existe el tag $from"
command -v docker >/dev/null || fail "Falta docker"

# Misma imagen de Postgres que el compose de instancia cuando existe; si no, la de producción actual.
pg_image="postgres:15.5"
if [ -f "$ROOT/docker-compose.instance.yml" ]; then
  candidate="$(grep -E '^[[:space:]]+image:[[:space:]]+postgres:' "$ROOT/docker-compose.instance.yml" | head -n1 | sed -E 's/^[[:space:]]+image:[[:space:]]+//; s/[[:space:]]+#.*$//' || true)"
  case "$candidate" in *'$'*|'') ;; *) pg_image="$candidate" ;; esac
fi

suffix="$$-${RANDOM}"
network="taller-chain-net-${suffix}"
pg_name="taller-chain-pg-${suffix}"
tmp="$(mktemp -d)"
built_image=0
cleanup() {
  docker rm -f "$pg_name" >/dev/null 2>&1 || true
  docker network rm "$network" >/dev/null 2>&1 || true
  [ "$built_image" -eq 0 ] || docker rmi "$image" >/dev/null 2>&1 || true
  rm -rf "$tmp"
}
trap cleanup EXIT

if [ -z "$image" ]; then
  image="taller-migrate:chain-test"
  echo "==> Construyendo $image"
  docker buildx build --platform linux/amd64 --load -f "$ROOT/docker/images/migrate.Dockerfile" -t "$image" "$ROOT" >/dev/null
  built_image=1
fi

echo "==> Extrayendo las migraciones de $from"
git -C "$ROOT" archive "$from" apps/backend/prisma | tar -x -C "$tmp"
[ -f "$tmp/apps/backend/prisma/schema.prisma" ] || fail "El tag $from no tiene apps/backend/prisma/schema.prisma"
chmod -R a+rX "$tmp"

db_password="$(openssl rand -hex 16)"
db_url="postgresql://taller:${db_password}@${pg_name}:5432/taller?schema=public"

echo "==> Levantando $pg_image desechable"
docker network create "$network" >/dev/null
docker run -d --name "$pg_name" --network "$network" \
  -e POSTGRES_USER=taller -e POSTGRES_PASSWORD="$db_password" -e POSTGRES_DB=taller \
  "$pg_image" >/dev/null
for _ in $(seq 1 60); do
  # pg_isready contesta durante el arranque inicial (antes de que acabe initdb); la consulta, no.
  if docker exec "$pg_name" psql -U taller -d taller -tAc 'select 1' >/dev/null 2>&1; then ready=1; break; fi
  ready=0; sleep 1
done
[ "$ready" -eq 1 ] || { docker logs --tail 20 "$pg_name" >&2 || true; fail "Postgres no arrancó"; }
sleep 2 # evita la ventana entre el Postgres temporal de initdb y el definitivo

migrate() { # migrate <prisma-dir|-> <comando...>
  local mount="$1"; shift
  local args=(run --rm --platform linux/amd64 --network "$network" -e "DATABASE_URL=${db_url}")
  [ "$mount" = "-" ] || args+=(-v "${mount}:/app/prisma:ro")
  docker "${args[@]}" "$image" "$@"
}

echo "==> migrate deploy con las migraciones de $from"
migrate "$tmp/apps/backend/prisma" pnpm exec prisma migrate deploy
echo "==> migrate deploy con las migraciones actuales (las de la imagen)"
migrate - pnpm exec prisma migrate deploy
echo "==> migrate status"
migrate - pnpm exec prisma migrate status
echo "OK: ${from} -> actual sin errores y con la BD al día"
