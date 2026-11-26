#!/usr/bin/env bash
# Suite de integración de platform-api contra un Postgres REAL.
#
#   pnpm test:e2e:db                                   # levanta un contenedor desechable
#   TEST_DATABASE_URL=postgresql://u:p@localhost:5432/t pnpm test:e2e:db   # usa tu BD (SE BORRA)
#
# Con contenedor: postgres:15.5 en el puerto 55433 (cambia con TEST_PG_PORT), se
# elimina al terminar aunque falle. Cualquier argumento extra va a jest.
set -euo pipefail
cd "$(dirname "$0")/../.."

CONTAINER=""
cleanup() {
  if [ -n "$CONTAINER" ]; then docker stop "$CONTAINER" >/dev/null 2>&1 || true; fi
}
trap cleanup EXIT

if [ -z "${TEST_DATABASE_URL:-}" ]; then
  PORT="${TEST_PG_PORT:-55433}"
  PASSWORD="test-owner-$$-$RANDOM"
  CONTAINER="platform-api-test-pg-$$"
  docker run -d --rm --name "$CONTAINER" -p "127.0.0.1:${PORT}:5432" \
    -e POSTGRES_PASSWORD="$PASSWORD" -e POSTGRES_DB=platform_test postgres:15.5 >/dev/null
  for _ in $(seq 1 60); do
    if docker exec "$CONTAINER" pg_isready -U postgres -d platform_test >/dev/null 2>&1; then
      READY=1
      break
    fi
    sleep 1
  done
  [ "${READY:-0}" = 1 ] || { echo "Postgres no arrancó a tiempo" >&2; exit 1; }
  # pg_isready responde antes de que termine el arranque definitivo: confirma con una consulta real.
  for _ in $(seq 1 30); do
    docker exec "$CONTAINER" psql -U postgres -d platform_test -tAc 'select 1' >/dev/null 2>&1 && break
    sleep 1
  done
  export TEST_DATABASE_URL="postgresql://postgres:${PASSWORD}@127.0.0.1:${PORT}/platform_test"
fi

node_modules/.bin/jest --config ./test/jest-e2e-db.json --runInBand "$@"
