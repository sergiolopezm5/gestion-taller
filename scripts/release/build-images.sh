#!/usr/bin/env bash
# Construye taller-backend, taller-frontend y taller-migrate (linux/amd64) en el daemon local (--load).
#
# Uso: build-images.sh --version vX.Y.Z [--tag-prefix <prefijo>] [--source-url <url>] [--iid-dir <dir>]
#   --tag-prefix  prefijo del nombre, p. ej. ghcr.io/<owner> (sin él: taller-backend:vX.Y.Z)
#   --source-url  etiqueta org.opencontainers.image.source (también por la variable SOURCE_URL; no hay literales)
#   --iid-dir     escribe <dir>/<nombre>.iid con el ID de cada imagen (docker build --iidfile): `publish` lo compara
# BUILD_DATE sale de la fecha del commit (o de SOURCE_DATE_EPOCH), no del momento del build.
# Salida (stdout): TALLER_BACKEND_IMAGE=…, TALLER_FRONTEND_IMAGE=… y TALLER_MIGRATE_IMAGE=… (el progreso va a stderr).
# APP_VERSION es la versión tal cual (con la "v"), la misma que informa /health.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
usage() { sed -n '2,10p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'; }
fail() { echo "ERROR: $*" >&2; exit 1; }

version=""; prefix=""; source_url="${SOURCE_URL:-}"; iid_dir=""
while [ $# -gt 0 ]; do
  case "$1" in
    --version) version="${2:-}"; shift 2 ;;
    --tag-prefix) prefix="${2:-}"; shift 2 ;;
    --source-url) source_url="${2:-}"; shift 2 ;;
    --iid-dir) iid_dir="${2:-}"; shift 2 ;;
    -h|--help) usage; exit 0 ;;
    *) usage >&2; fail "Opción desconocida: $1" ;;
  esac
done
[[ "$version" =~ ^v[0-9]+\.[0-9]+\.[0-9]+(-[A-Za-z0-9.]+)?$ ]] || fail "Falta --version vX.Y.Z (o no es válida): '$version'"
[ -z "$prefix" ] || prefix="${prefix%/}/"
command -v docker >/dev/null || fail "Falta docker"

revision="$(git -C "$ROOT" rev-parse HEAD)"
epoch="${SOURCE_DATE_EPOCH:-$(git -C "$ROOT" log -1 --format=%ct)}"
[[ "$epoch" =~ ^[0-9]+$ ]] || fail "SOURCE_DATE_EPOCH no es un número: '$epoch'"
build_date="$(date -u -d "@$epoch" +%Y-%m-%dT%H:%M:%SZ 2>/dev/null || date -u -r "$epoch" +%Y-%m-%dT%H:%M:%SZ)"
[ -z "$iid_dir" ] || mkdir -p "$iid_dir"

for name in backend frontend migrate; do
  ref="${prefix}taller-${name}:${version}"
  echo "==> Construyendo $ref" >&2
  iid_args=()
  [ -z "$iid_dir" ] || iid_args=(--iidfile "${iid_dir%/}/${name}.iid")
  docker buildx build --platform linux/amd64 --load ${iid_args[@]+"${iid_args[@]}"} \
    -f "$ROOT/docker/images/${name}.Dockerfile" \
    --build-arg "APP_VERSION=${version}" \
    --build-arg "GIT_REVISION=${revision}" \
    --build-arg "BUILD_DATE=${build_date}" \
    --build-arg "SOURCE_URL=${source_url}" \
    -t "$ref" "$ROOT" >&2
  echo "TALLER_$(echo "$name" | tr '[:lower:]' '[:upper:]')_IMAGE=${ref}"
done
