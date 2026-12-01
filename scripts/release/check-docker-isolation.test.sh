#!/usr/bin/env bash
# Prueba check-docker-isolation.sh con `docker` y `uname` falsos en el PATH.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
SCRIPT="$ROOT/scripts/release/check-docker-isolation.sh"
tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT
fails=0
check() { if [ "$2" = "$3" ]; then echo "OK   $1"; else echo "FAIL $1 (esperado $2, obtenido $3)"; fails=$((fails + 1)); fi; }

mkdir "$tmp/bin"
cat > "$tmp/bin/uname" <<'F'
#!/bin/sh
echo "${FAKE_UNAME:-Linux}"
F
cat > "$tmp/bin/docker" <<'F'
#!/bin/sh
[ "${FAKE_DOCKER_FAIL:-0}" = 1 ] && exit 1
echo "${FAKE_SECURITY_OPTIONS:-[\"name=seccomp,profile=builtin\"]}"
F
cat > "$tmp/bin/getent" <<'F'
#!/bin/sh
case "$1" in
  group) [ -n "${FAKE_GROUP:-}" ] || exit 2; echo "$FAKE_GROUP" ;;
  passwd) printf '%s\n' "root:x:0:0::/root:/bin/sh" "ghrunner:x:1001:1001::/home/ghrunner:/bin/bash" ${FAKE_PASSWD_EXTRA:+"$FAKE_PASSWD_EXTRA"} ;;
esac
F
chmod +x "$tmp/bin/uname" "$tmp/bin/docker" "$tmp/bin/getent"

run() { env -u TALLER_RUNNER_DOCKER_ISOLATED PATH="$tmp/bin:$PATH" "$@" bash "$SCRIPT" >"$tmp/out" 2>&1 && echo 0 || echo $?; }

check "Linux con daemon de sistema aborta" 1 "$(run FAKE_UNAME=Linux)"
check "el mensaje explica la salida" 1 "$(grep -c TALLER_RUNNER_DOCKER_ISOLATED "$tmp/out")"
check "Linux rootless pasa" 0 "$(run FAKE_UNAME=Linux 'FAKE_SECURITY_OPTIONS=["name=seccomp,profile=builtin","name=rootless"]')"
check "Linux con TALLER_RUNNER_DOCKER_ISOLATED=1 pasa" 0 "$(run FAKE_UNAME=Linux TALLER_RUNNER_DOCKER_ISOLATED=1)"
check "ISOLATED=0 no cuenta" 1 "$(run FAKE_UNAME=Linux TALLER_RUNNER_DOCKER_ISOLATED=0)"
check "macOS avisa y no aborta" 0 "$(run FAKE_UNAME=Darwin)"
check "macOS imprime un aviso" 1 "$(grep -c '::warning::' "$tmp/out")"
ROOTLESS='FAKE_SECURITY_OPTIONS=["name=rootless"]'
check "rootless sin grupo docker pasa" 0 "$(run FAKE_UNAME=Linux "$ROOTLESS")"
check "rootless con grupo docker vacío pasa" 0 "$(run FAKE_UNAME=Linux "$ROOTLESS" FAKE_GROUP=docker:x:999:)"
check "rootless con miembros en el grupo docker aborta" 1 "$(run FAKE_UNAME=Linux "$ROOTLESS" FAKE_GROUP=docker:x:999:sergio)"
check "el mensaje pide desactivar el daemon de sistema" 1 "$(grep -c 'disable --now docker.service' "$tmp/out")"
check "rootless con una cuenta de grupo primario docker aborta" 1 "$(run FAKE_UNAME=Linux "$ROOTLESS" FAKE_GROUP=docker:x:999: FAKE_PASSWD_EXTRA=dev:x:1002:999::/home/dev:/bin/bash)"
check "ISOLATED=1 no mira el grupo (VM dedicada)" 0 "$(run FAKE_UNAME=Linux TALLER_RUNNER_DOCKER_ISOLATED=1 FAKE_GROUP=docker:x:999:sergio)"
check "docker info falla: aborta" 1 "$(run FAKE_UNAME=Linux FAKE_DOCKER_FAIL=1)"
[ "$fails" -eq 0 ] || { echo "$fails comprobaciones fallidas" >&2; exit 1; }
echo "OK: check-docker-isolation"
