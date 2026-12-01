#!/usr/bin/env bash
# Una migración rota en la imagen migrate actual debe hacer fallar la cadena (código != 0).
# Fabrica una imagen derivada con una migración de SQL inválido (sin tocar tags ni el repo).
# Uso: test-migration-chain.broken.test.sh [--from <tag>] [--migrate-image <imagen-base>]
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
from="$(git -C "$ROOT" tag --list 'v*' | sort -V | tail -n1)"
base="taller-migrate:v0.0.0-smoke"
while [ $# -gt 0 ]; do
  case "$1" in
    --from) from="$2"; shift 2 ;;
    --migrate-image) base="$2"; shift 2 ;;
    *) echo "Opción desconocida: $1" >&2; exit 2 ;;
  esac
done

tmp="$(mktemp -d)"
broken="taller-migrate:qa-broken-$$"
trap 'docker rmi "$broken" >/dev/null 2>&1 || true; rm -rf "$tmp"' EXIT
mkdir -p "$tmp/m/99999999999999_rota"
echo "SELEC esto no es SQL;" > "$tmp/m/99999999999999_rota/migration.sql"
printf 'FROM %s\nUSER root\nCOPY m/ /app/prisma/migrations/\nUSER node\n' "$base" > "$tmp/Dockerfile"
docker build --platform linux/amd64 -q -t "$broken" "$tmp" >/dev/null

set +e
out="$(bash "$ROOT/scripts/release/test-migration-chain.sh" --from "$from" --migrate-image "$broken" 2>&1)"
rc=$?
set -e
if [ "$rc" -eq 0 ]; then echo "FAIL: la cadena terminó con 0 pese a una migración rota" >&2; exit 1; fi
case "$out" in *"syntax error"*) ;; *) echo "FAIL: salió con $rc pero no por el error de la migración" >&2; echo "$out" | tail -5 >&2; exit 1 ;; esac
case "$out" in *"OK: "*) echo "FAIL: imprimió OK" >&2; exit 1 ;; esac

# Un tag inexistente también debe fallar, sin levantar nada.
if bash "$ROOT/scripts/release/test-migration-chain.sh" --from v9.9.9 --migrate-image "$broken" >/dev/null 2>&1; then
  echo "FAIL: un tag inexistente no falló" >&2; exit 1
fi
leftovers="$(docker ps -a --format '{{.Names}}' | grep -c '^taller-chain-pg-' || true)"
[ "$leftovers" -eq 0 ] || { echo "FAIL: quedan contenedores taller-chain-pg-*" >&2; exit 1; }
echo "OK: migración rota -> código $rc, tag inexistente rechazado, sin restos"
