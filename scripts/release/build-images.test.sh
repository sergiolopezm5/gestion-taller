#!/usr/bin/env bash
# Prueba build-images.sh con un `docker` falso: --iid-dir da un --iidfile por imagen y BUILD_DATE sale del commit.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT
fails=0
check() { if [ "$2" = "$3" ]; then echo "OK   $1"; else echo "FAIL $1 (esperado '$2', obtenido '$3')"; fails=$((fails + 1)); fi; }

mkdir "$tmp/bin"
cat > "$tmp/bin/docker" <<'F'
#!/bin/sh
echo "$*" >> "$FAKE_LOG"
F
chmod +x "$tmp/bin/docker"
export FAKE_LOG="$tmp/calls.log"

PATH="$tmp/bin:$PATH" bash "$ROOT/scripts/release/build-images.sh" --version v1.2.3 --iid-dir "$tmp/iid" >/dev/null
check "un --iidfile por imagen" 3 "$(grep -c -- "--iidfile $tmp/iid/" "$FAKE_LOG")"
for n in backend frontend migrate; do
  check "iidfile de $n" 1 "$(grep -c -- "--iidfile $tmp/iid/$n.iid" "$FAKE_LOG")"
done
: > "$FAKE_LOG"
PATH="$tmp/bin:$PATH" bash "$ROOT/scripts/release/build-images.sh" --version v1.2.3 >/dev/null
check "sin --iid-dir no hay --iidfile" 0 "$(grep -c -- "--iidfile" "$FAKE_LOG")"

# BUILD_DATE de SOURCE_DATE_EPOCH y estable entre ejecuciones.
: > "$FAKE_LOG"
SOURCE_DATE_EPOCH=1700000000 PATH="$tmp/bin:$PATH" bash "$ROOT/scripts/release/build-images.sh" --version v1.2.3 >/dev/null
check "BUILD_DATE de SOURCE_DATE_EPOCH" 3 "$(grep -c 'BUILD_DATE=2023-11-14T22:13:20Z' "$FAKE_LOG")"
: > "$FAKE_LOG"; sleep 1
PATH="$tmp/bin:$PATH" bash "$ROOT/scripts/release/build-images.sh" --version v1.2.3 >/dev/null
first="$(grep -o 'BUILD_DATE=[^ ]*' "$FAKE_LOG" | sort -u)"
: > "$FAKE_LOG"; sleep 1
PATH="$tmp/bin:$PATH" bash "$ROOT/scripts/release/build-images.sh" --version v1.2.3 >/dev/null
check "BUILD_DATE no depende del momento del build" "$first" "$(grep -o 'BUILD_DATE=[^ ]*' "$FAKE_LOG" | sort -u)"
set +e; SOURCE_DATE_EPOCH=abc PATH="$tmp/bin:$PATH" bash "$ROOT/scripts/release/build-images.sh" --version v1.2.3 >/dev/null 2>&1; rc=$?; set -e
check "SOURCE_DATE_EPOCH no numérico aborta" 1 "$rc"
[ "$fails" -eq 0 ] || { echo "$fails comprobaciones fallidas" >&2; exit 1; }
echo "OK: build-images"
