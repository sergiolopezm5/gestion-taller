#!/usr/bin/env bash
# Aborta si el daemon de Docker del runner puede ser compartido con otras cuentas del equipo.
#
# Con un daemon de sistema (Linux o WSL2), cualquier cuenta del grupo `docker` puede leer la clave de cosign
# del runner con `docker run -v` y sustituir imágenes entre `gate` y `publish`. El runner tiene que usar un
# daemon exclusivo suyo:
#   - Docker rootless de la cuenta del runner (SecurityOptions contiene `rootless`), o
#   - una VM o un daemon dedicados, que el usuario declara con TALLER_RUNNER_DOCKER_ISOLATED=1 en el `.env`
#     del runner (declaración explícita: este script no puede comprobarlo).
# En macOS (Darwin) solo avisa: Docker Desktop corre en la sesión del usuario del runner.
# Ver docs/architecture/release-chain.md pasos 1 y 2.
set -euo pipefail

fail() { echo "::error::$*" >&2; exit 1; }

if [ "$(uname -s)" = "Darwin" ]; then
  echo "::warning::macOS: usa el Docker Desktop de la sesión del usuario del runner y ninguna otra cuenta con acceso a él (release-chain.md, paso 1)"
  exit 0
fi

if [ "${TALLER_RUNNER_DOCKER_ISOLATED:-}" = "1" ]; then
  echo "TALLER_RUNNER_DOCKER_ISOLATED=1: el usuario declara un daemon de Docker dedicado a este runner"
  exit 0
fi

options="$(docker info --format '{{json .SecurityOptions}}' 2>/dev/null)" || fail "No se pudo consultar el daemon de Docker (docker info)"
case "$options" in
  *rootless*) ;;
  *) fail "El daemon de Docker no es rootless. Instala Docker rootless para el usuario del runner o, si usas una VM o un daemon dedicado, define TALLER_RUNNER_DOCKER_ISOLATED=1 en el .env del runner (release-chain.md, paso 1)" ;;
esac

# Rootless no basta si sigue habiendo un daemon de sistema al que entran otras cuentas: cualquier miembro del
# grupo `docker` sería root en el equipo y leería la clave del runner con `docker run -v` (security, vuelta 2).
# Se exige que el grupo `docker` no tenga miembros, ni secundarios ni con él como grupo primario.
command -v getent >/dev/null 2>&1 || fail "Falta getent: no se puede comprobar el grupo docker de sistema"
if docker_group="$(getent group docker 2>/dev/null)"; then
  members="$(printf '%s' "$docker_group" | cut -d: -f4)"
  gid="$(printf '%s' "$docker_group" | cut -d: -f3)"
  primary="$(getent passwd 2>/dev/null | awk -F: -v g="$gid" '$4 == g { printf "%s,", $1 }')"
  if [ -n "$members$primary" ]; then
    fail "El grupo docker de sistema tiene miembros (${members}${primary:+ ${primary%,}}): equivalen a root y leerían la clave del runner. Sácalos del grupo y desactiva el daemon de sistema (sudo systemctl disable --now docker.service docker.socket), o usa una VM dedicada con TALLER_RUNNER_DOCKER_ISOLATED=1 (release-chain.md, paso 1)"
  fi
fi
echo "Docker rootless: daemon propio del usuario del runner y grupo docker de sistema sin miembros"
