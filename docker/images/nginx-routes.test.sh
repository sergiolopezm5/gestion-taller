#!/usr/bin/env bash
# Test de las rutas del nginx de taller-frontend contra un contenedor vivo y un backend falso.
# Uso: nginx-routes.test.sh [imagen-frontend]   (por defecto taller-frontend:v0.0.0-smoke)
# El backend falso (node) responde 200 "BACKEND <url>" a todo; así se ve qué llega al backend.
set -euo pipefail

image="${1:-taller-frontend:v0.0.0-smoke}"
node_image="${NODE_IMAGE:-node:20-bookworm-slim}"
suffix="$$-${RANDOM}"
net="taller-nginx-test-net-${suffix}"
fe="taller-nginx-test-fe-${suffix}"
be="taller-nginx-test-be-${suffix}"
tmp="$(mktemp -d)"
cleanup() {
  docker rm -f "$fe" "$be" >/dev/null 2>&1 || true
  docker network rm "$net" >/dev/null 2>&1 || true
  rm -rf "$tmp"
}
trap cleanup EXIT

fails=0
check() { # check <descripción> <esperado> <obtenido>
  if [ "$2" = "$3" ]; then echo "OK   $1 -> $3"; else echo "FAIL $1 -> esperado $2, obtenido $3"; fails=$((fails + 1)); fi
}

docker network create "$net" >/dev/null
docker run -d --name "$be" --network "$net" --network-alias backend "$node_image" node -e \
  "require('http').createServer((q,r)=>{let n=0;q.on('data',c=>n+=c.length);q.on('end',()=>{r.end('BACKEND '+q.url+' '+n)})}).listen(3000)" >/dev/null
docker run -d --name "$fe" --network "$net" -p 127.0.0.1::8080 "$image" >/dev/null
port="$(docker port "$fe" 8080/tcp | head -n1 | sed 's/.*://')"
for _ in $(seq 1 30); do
  curl -s -o /dev/null "http://127.0.0.1:${port}/" && break
  sleep 1
done

code() { curl -s --path-as-is -o /dev/null -w '%{http_code}' "http://127.0.0.1:${port}$1"; }
body() { curl -s --path-as-is "http://127.0.0.1:${port}$1"; }

for p in /api/health /api/HEALTH /api//health /api/%68ealth /api/internal/x /api/Internal /api/health%2F \
  /%61pi/health /api/./internal/x /api/health/ /api/internal /api/INTERNAL/x /api/%69nternal/x \
  /api/foo/../health /api/foo/../internal/x /api/health/x; do
  check "404 en $p" 404 "$(code "$p")"
done

check "GET / (SPA)" 200 "$(code /)"
check "fallback SPA /clientes/123" 200 "$(code /clientes/123)"
check "/api/auth/login llega al backend" "BACKEND /auth/login 0" "$(body /api/auth/login)"
check "/api/healthcheck (prefijo distinto) llega al backend" "BACKEND /healthcheck 0" "$(body /api/healthcheck)"
check "/api/internals (prefijo distinto) llega al backend" "BACKEND /internals 0" "$(body /api/internals)"
check "/api redirige" 301 "$(code /api)"

# Caché del front (T-0036). sw.js y offline.html los añade el build del front: solo se comprueban si existen.
cache() { curl -s --path-as-is -o /dev/null -D - "http://127.0.0.1:${port}$1" | tr -d '\r' | awk -F': ' 'tolower($1)=="cache-control"{print $2}'; }
check "Cache-Control de / " "no-cache" "$(cache /)"
check "Cache-Control de /index.html" "no-cache" "$(cache /index.html)"
check "Cache-Control del fallback /clientes/123" "no-cache" "$(cache /clientes/123)"
for f in /sw.js /offline.html; do
  if [ "$(code "$f")" = 200 ]; then check "Cache-Control de $f" "no-cache" "$(cache "$f")"; else echo "SKIP $f (no está en la imagen)"; fi
done
asset="$(docker exec "$fe" sh -c 'ls /usr/share/nginx/html/assets 2>/dev/null | head -n1' || true)"
if [ -n "$asset" ]; then
  check "/assets/$asset inmutable" "public, max-age=31536000, immutable" "$(cache "/assets/$asset")"
else echo "SKIP /assets/* existente (la imagen no trae assets)"; fi
check "/assets/inexistente-abc.js -> 404" 404 "$(code /assets/inexistente-abc.js)"
check "/assets/inexistente-abc.js no devuelve index.html" "" "$(body /assets/inexistente-abc.js | grep -o '<div id="root"' || true)"
check "/assets/ -> 404" 404 "$(code /assets/)"

head -c $((17 * 1024 * 1024)) /dev/zero > "$tmp/big.bin"
big="$(curl -s -o /dev/null -w '%{http_code}' -X POST --data-binary @"$tmp/big.bin" -H 'Content-Type: application/json' "http://127.0.0.1:${port}/api/auth/login")"
check "cuerpo 17 MB" 413 "$big"
head -c $((15 * 1024 * 1024)) /dev/zero > "$tmp/ok.bin"
ok="$(curl -s -o /dev/null -w '%{http_code}' -X POST --data-binary @"$tmp/ok.bin" -H 'Content-Type: application/json' "http://127.0.0.1:${port}/api/auth/login")"
check "cuerpo 15 MB" 200 "$ok"

[ "$fails" -eq 0 ] || { echo "$fails comprobaciones fallidas" >&2; exit 1; }
echo "OK: rutas de nginx correctas"
