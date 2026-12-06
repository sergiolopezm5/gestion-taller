#!/usr/bin/env bash
# Test del proxy Caddy del taller (docker/proxy/caddy) contra un backend y un frontend falsos (node).
# Uso: proxy-tls.test.sh        (CADDY_IMAGE y NODE_IMAGE para cambiar las imágenes)
# Cubre: caddy validate de los 4 modos, rutas y bloqueos, límite de cuerpo, cabeceras, redirección HTTP->HTTPS con la
# excepción de la TV, HTTP/2, X-Forwarded-Proto, raíz de la CA interna, modo external y un fallo de ACME que no tumba el proxy.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
# La imagen se toma del compose de producción (fijada por digest) para probar exactamente lo que se despliega.
default_caddy="$(sed -n -E 's/^[[:space:]]*image:[[:space:]]*"?(caddy:[^"[:space:]]+)"?[[:space:]]*$/\1/p' "$ROOT/docker-compose.prod.yml" | head -n1)"
CADDY_IMAGE="${CADDY_IMAGE:-$default_caddy}"
NODE_IMAGE="${NODE_IMAGE:-node:20-bookworm-slim}"
CADDY_DIR="$ROOT/docker/proxy/caddy"
suffix="$$-${RANDOM}"
net="taller-proxy-test-net-${suffix}"
be="taller-proxy-test-be-${suffix}"
fe="taller-proxy-test-fe-${suffix}"
tmp="$(mktemp -d)"
proxies=()
cleanup() {
  docker rm -f "$be" "$fe" ${proxies[@]+"${proxies[@]}"} >/dev/null 2>&1 || true
  docker network rm "$net" >/dev/null 2>&1 || true
  rm -rf "$tmp"
}
trap cleanup EXIT

[ -n "$CADDY_IMAGE" ] || { echo "No se pudo leer la imagen de Caddy de docker-compose.prod.yml" >&2; exit 1; }

fails=0
check() { # check <descripción> <esperado> <obtenido>
  if [ "$2" = "$3" ]; then echo "OK   $1 -> $3"; else echo "FAIL $1 -> esperado '$2', obtenido '$3'"; fails=$((fails + 1)); fi
}
check_contains() { # check_contains <descripción> <fragmento> <texto>
  if printf '%s' "$3" | grep -qiF -- "$2"; then echo "OK   $1"; else echo "FAIL $1 -> no contiene '$2'"; fails=$((fails + 1)); fi
}

docker network create "$net" >/dev/null
docker run -d --name "$be" --network "$net" --network-alias backend "$NODE_IMAGE" node -e "
require('http').createServer((q,r)=>{let n=0;q.on('data',c=>n+=c.length);q.on('end',()=>{
  r.setHeader('X-Powered-By','Express');
  r.end('BACKEND '+q.url+' '+n+' '+(q.headers['x-forwarded-proto']||'-'));
})}).listen(3000)" >/dev/null
docker run -d --name "$fe" --network "$net" --network-alias frontend "$NODE_IMAGE" node -e "
require('http').createServer((q,r)=>{q.resume();q.on('end',()=>r.end('FRONTEND '+q.url+(q.url==='/long'?' '+'x'.repeat(2000):'')))}).listen(80)" >/dev/null

# validate <modo> [VAR=valor...]: caddy validate con los mismos ficheros que se montan en producción.
validate() {
  local mode="$1"; shift
  local -a envs=()
  local e
  for e in "$@"; do envs+=(-e "$e"); done
  docker run --rm -v "$CADDY_DIR:/etc/caddy:ro" -e APP_DOMAIN=taller.test ${envs[@]+"${envs[@]}"} "$CADDY_IMAGE" \
    caddy validate --config "/etc/caddy/$mode.Caddyfile" --adapter caddyfile >"$tmp/validate.out" 2>&1 && echo 0 || echo 1
}

# start_proxy <nombre> <modo> [VAR=valor...] -> deja $name, $http_port y $https_port
start_proxy() {
  name="$1"; local mode="$2"; shift 2
  local -a envs=()
  local e
  for e in "$@"; do envs+=(-e "$e"); done
  local cname="taller-proxy-test-${name}-${suffix}"
  proxies+=("$cname")
  docker run -d --name "$cname" --network "$net" --read-only --tmpfs /tmp --cap-drop ALL --cap-add NET_BIND_SERVICE \
    --security-opt no-new-privileges:true -p 127.0.0.1::80 -p 127.0.0.1::443 \
    -v "$CADDY_DIR:/etc/caddy:ro" -v "taller-proxy-test-data-${name}-${suffix}:/data" -v "taller-proxy-test-conf-${name}-${suffix}:/config" \
    -e APP_DOMAIN=taller.test -e TALLER_WEB_UPSTREAM=frontend:80 ${envs[@]+"${envs[@]}"} "$CADDY_IMAGE" \
    caddy run --config "/etc/caddy/$mode.Caddyfile" --adapter caddyfile >/dev/null
  cname_current="$cname"
  http_port="$(docker port "$cname" 80/tcp | head -n1 | sed 's/.*://')"
  https_port="$(docker port "$cname" 443/tcp | head -n1 | sed 's/.*://')"
  local _
  for _ in $(seq 1 30); do
    curl -s -o /dev/null "http://127.0.0.1:${http_port}/" && return 0
    sleep 1
  done
  docker logs "$cname" >&2 || true
  return 1
}
stop_proxy() {
  docker rm -f "$cname_current" >/dev/null 2>&1 || true
  docker volume rm "taller-proxy-test-data-${name}-${suffix}" "taller-proxy-test-conf-${name}-${suffix}" >/dev/null 2>&1 || true
}
cname_current=""; name=""; http_port=""; https_port=""

hcode() { curl -s --path-as-is -o /dev/null -w '%{http_code}' "http://127.0.0.1:${http_port}$1"; }
hbody() { curl -s --path-as-is "http://127.0.0.1:${http_port}$1"; }
hhead() { curl -s --path-as-is -D - -o /dev/null "http://127.0.0.1:${http_port}$1"; }
hloc() { hhead "$1" | tr -d '\r' | sed -n 's/^[Ll]ocation: //p'; }
scurl() { curl -s --path-as-is --resolve "taller.test:${https_port}:127.0.0.1" "$@"; }
surl() { printf 'https://taller.test:%s%s' "$https_port" "$1"; }

echo "== caddy validate"
for mode in off auto internal external; do
  check "validate $mode" 0 "$(validate "$mode")"
done
check "validate auto con redirección off" 0 "$(validate auto TALLER_HTTPS_REDIRECT=off)"
check "validate internal con redirección off" 0 "$(validate internal TALLER_HTTPS_REDIRECT=off)"
check "validate external con proxies de confianza" 0 "$(validate external TALLER_TRUSTED_PROXIES=10.0.0.0/8)"
check "caddy-instance-configs --check" 0 "$(node "$ROOT/scripts/production/caddy-instance-configs.mjs" --check >"$tmp/gen.out" 2>&1 && echo 0 || echo 1)"

echo "== off"
start_proxy off off
blocked=(/api/health /api/HEALTH /api//health /api/%68ealth /api/internal/x /api/Internal /api/health%2F
  /api/./internal/x /api/health/ /api/internal /api/INTERNAL/x /api/%69nternal/x /api/foo/../health
  /api/foo/../internal/x /api/health/x /api/Health/x)
for p in "${blocked[@]}"; do
  check "404 en $p" 404 "$(hcode "$p")"
done
check "GET / llega al frontend" "FRONTEND /" "$(hbody /)"
check "fallback SPA /clientes/1" "FRONTEND /clientes/1" "$(hbody /clientes/1)"
check "/api/auth/login llega al backend sin prefijo" "BACKEND /auth/login 0 http" "$(hbody /api/auth/login)"
check "/api/healthcheck (prefijo distinto) llega al backend" "BACKEND /healthcheck 0 http" "$(hbody /api/healthcheck)"
check "/api/internals (prefijo distinto) llega al backend" "BACKEND /internals 0 http" "$(hbody /api/internals)"
check "/api redirige 301" 301 "$(hcode /api)"
check "/api redirige a /api/" "/api/" "$(hloc /api)"
head -c $((17 * 1024 * 1024)) /dev/zero >"$tmp/big.bin"
head -c $((15 * 1024 * 1024)) /dev/zero >"$tmp/ok.bin"
post() { curl -s -o /dev/null -w '%{http_code}' -X POST --data-binary @"$1" -H 'Content-Type: application/json' "http://127.0.0.1:${http_port}/api/auth/login"; }
check "cuerpo de 15 MiB" 200 "$(post "$tmp/ok.bin")"
check "cuerpo de 17 MiB" 413 "$(post "$tmp/big.bin")"
h="$(hhead /)"
check_contains "nosniff" "x-content-type-options: nosniff" "$h"
check_contains "Permissions-Policy con micrófono" "microphone=(self)" "$h"
check_contains "CSP mínima" "content-security-policy: frame-ancestors 'none'" "$h"
check_contains "CSP completa en Report-Only" "content-security-policy-report-only: default-src 'self'" "$h"
check "sin cabecera Server" 0 "$(printf '%s' "$h" | grep -ci '^server:' || true)"
check "sin HSTS en off" 0 "$(printf '%s' "$h" | grep -ci '^strict-transport-security:' || true)"
check "sin X-Powered-By del backend" 0 "$(hhead /api/auth/login | grep -ci '^x-powered-by:' || true)"
check "gzip en el frontend" "gzip" "$(curl -s -H 'Accept-Encoding: gzip' -D - -o /dev/null "http://127.0.0.1:${http_port}/long" | tr -d '\r' | sed -n 's/^[Cc]ontent-[Ee]ncoding: //p')"
check "sin compresión en /api" "" "$(curl -s -H 'Accept-Encoding: gzip' -D - -o /dev/null "http://127.0.0.1:${http_port}/api/auth/login" | tr -d '\r' | sed -n 's/^[Cc]ontent-[Ee]ncoding: //p')"
check "off no escucha TLS" 0 "$(curl -sk -o /dev/null --max-time 3 "https://127.0.0.1:${https_port}/" && echo 1 || echo 0)"
stop_proxy

echo "== internal (redirección activa)"
start_proxy internal internal
for p in / /login /clientes/1?x=1; do
  check "HTTP $p -> 302" 302 "$(hcode "$p")"
  check "HTTP $p -> https://taller.test$p" "https://taller.test$p" "$(hloc "$p")"
done
check "HTTP /tv/abc llega al frontend" "FRONTEND /tv/abc" "$(hbody /tv/abc)"
check "HTTP /assets/x.js llega al frontend" "FRONTEND /assets/x.js" "$(hbody /assets/x.js)"
check "HTTP /icons/default-32.png llega al frontend" "FRONTEND /icons/default-32.png" "$(hbody /icons/default-32.png)"
check "HTTP GET /api/display/t/today llega al backend" "BACKEND /display/t/today 0 http" "$(hbody /api/display/t/today)"
check "HEAD /tv/abc sin redirección" 200 "$(curl -s -I -o /dev/null -w '%{http_code}' "http://127.0.0.1:${http_port}/tv/abc")"
check "POST /tv/abc redirige" 302 "$(curl -s -X POST -o /dev/null -w '%{http_code}' "http://127.0.0.1:${http_port}/tv/abc")"
check "POST /api/display/t/today redirige" 302 "$(curl -s -X POST -o /dev/null -w '%{http_code}' "http://127.0.0.1:${http_port}/api/display/t/today")"
check "POST /api/auth/login redirige" 302 "$(curl -s -X POST -o /dev/null -w '%{http_code}' "http://127.0.0.1:${http_port}/api/auth/login")"
check "GET /api/auth/login redirige" 302 "$(hcode /api/auth/login)"
check "/api/display/../auth/login (path-as-is) no llega al backend" 302 "$(hcode /api/display/../auth/login)"
check "/api/display/%2e%2e/auth/login no llega al backend" 302 "$(hcode '/api/display/%2e%2e/auth/login')"
check "/tv/../login no llega al frontend" 302 "$(hcode /tv/../login)"
check "/assets/../api/auth/login no llega al backend" 302 "$(hcode /assets/../api/auth/login)"
check "/api/display/../health no llega al backend" 302 "$(hcode /api/display/../health)"

# Certificado: el de la CA interna lo emite al primer handshake.
code=""
for _ in $(seq 1 20); do
  code="$(scurl -k -o /dev/null -w '%{http_code}' "$(surl /)" || true)"
  [ "$code" = "200" ] && break
  sleep 1
done
check "HTTPS (-k) GET /" 200 "$code"
check "HTTPS GET / llega al frontend" "FRONTEND /" "$(scurl -k "$(surl /)")"
sh="$(scurl -k -D - -o /dev/null "$(surl /)" | tr -d '\r')"
check_contains "HSTS max-age=300" "strict-transport-security: max-age=300" "$sh"
check "HSTS sin includeSubDomains ni preload" 0 "$(printf '%s' "$sh" | grep -ci 'includesubdomains\|preload' || true)"
check_contains "nosniff en HTTPS" "x-content-type-options: nosniff" "$sh"
check "HTTP/2" 2 "$(scurl -k -o /dev/null -w '%{http_version}' "$(surl /)")"
check "HTTP/3 desactivado (sin alt-svc)" 0 "$(printf '%s' "$sh" | grep -ci '^alt-svc:' || true)"
check "x-forwarded-proto https al backend" "BACKEND /auth/login 0 https" "$(scurl -k "$(surl /api/auth/login)")"
check "HTTPS /api/health 404" 404 "$(scurl -k -o /dev/null -w '%{http_code}' "$(surl /api/health)")"
check "HTTPS 17 MiB" 413 "$(scurl -k -o /dev/null -w '%{http_code}' -X POST --data-binary @"$tmp/big.bin" -H 'Content-Type: application/json' "$(surl /api/auth/login)")"
check "HTTPS /tv/abc (SPA)" "FRONTEND /tv/abc" "$(scurl -k "$(surl /tv/abc)")"
check "HTTPS GET /api/display/t/today" "BACKEND /display/t/today 0 https" "$(scurl -k "$(surl /api/display/t/today)")"

docker cp "$cname_current:/data/caddy/pki/authorities/local/root.crt" "$tmp/root.crt" >/dev/null 2>&1 || true
check "raíz de la CA interna extraída" yes "$([ -s "$tmp/root.crt" ] && echo yes || echo no)"
check "HTTPS con --cacert (sin -k)" "FRONTEND /" "$(scurl --cacert "$tmp/root.crt" "$(surl /)")"
check "sin la CA, curl rechaza el certificado" 60 "$(scurl -o /dev/null "$(surl /)" >/dev/null 2>&1; echo $?)"
stop_proxy

echo "== internal con TALLER_HTTPS_REDIRECT=off"
start_proxy internal-noredir internal TALLER_HTTPS_REDIRECT=off TALLER_HSTS_MAX_AGE=600
check "HTTP /login llega al frontend" "FRONTEND /login" "$(hbody /login)"
check "HTTP /api/auth/login llega al backend" "BACKEND /auth/login 0 http" "$(hbody /api/auth/login)"
for _ in $(seq 1 20); do
  [ "$(scurl -k -o /dev/null -w '%{http_code}' "$(surl /)" || true)" = "200" ] && break
  sleep 1
done
check_contains "HSTS con max-age de la variable" "strict-transport-security: max-age=600" "$(scurl -k -D - -o /dev/null "$(surl /)")"
stop_proxy

echo "== internal con una IP fija en APP_DOMAIN (dedicada en LAN, sin SNI)"
# Un cliente que entra por IP no manda SNI, y dentro de Docker Caddy ve la IP del contenedor, no
# la de la LAN: sin `default_sni` no encontraba certificado y cortaba el handshake (T-0039).
start_proxy internal-ip internal APP_DOMAIN=192.0.2.10
code=""
for _ in $(seq 1 20); do
  code="$(curl -sk -o /dev/null -w '%{http_code}' "https://127.0.0.1:${https_port}/" || true)"
  [ "$code" = "200" ] && break
  sleep 1
done
check "HTTPS por IP sin SNI (-k) GET /" 200 "$code"
check_contains "el certificado lleva la IP en el SAN" "IP Address:192.0.2.10" \
  "$(echo | openssl s_client -connect "127.0.0.1:${https_port}" 2>/dev/null | openssl x509 -noout -text 2>/dev/null)"
stop_proxy

echo "== external"
start_proxy external external
check_contains "HSTS presente en external" "strict-transport-security: max-age=300" "$(hhead /)"
check "external no redirige" "FRONTEND /login" "$(hbody /login)"
check "X-Forwarded-Proto https de un proxy de confianza llega al backend" "BACKEND /auth/login 0 https" \
  "$(curl -s -H 'X-Forwarded-Proto: https' "http://127.0.0.1:${http_port}/api/auth/login")"
stop_proxy
start_proxy external-untrusted external TALLER_TRUSTED_PROXIES=203.0.113.0/24
check "X-Forwarded-Proto de un cliente no confiable se ignora" "BACKEND /auth/login 0 http" \
  "$(curl -s -H 'X-Forwarded-Proto: https' "http://127.0.0.1:${http_port}/api/auth/login")"
stop_proxy

echo "== auto con ACME roto"
start_proxy auto-broken auto APP_DOMAIN=nope.invalid TALLER_ACME_CA=https://127.0.0.1:9/directory
sleep 5
check "el contenedor sigue vivo" true "$(docker inspect -f '{{.State.Running}}' "$cname_current")"
check "la API de administración responde" 200 "$(docker exec "$cname_current" wget -q -O /dev/null -S http://127.0.0.1:2019/config/ 2>&1 | grep -c 'HTTP/1.1 200' | sed 's/^1$/200/')"
check "HTTP /tv/x se sirve" "FRONTEND /tv/x" "$(hbody /tv/x)"
check "HTTP /login redirige (aunque no haya certificado)" 302 "$(hcode /login)"
stop_proxy

[ "$fails" -eq 0 ] || { echo "$fails comprobaciones fallidas" >&2; exit 1; }
echo "OK: proxy Caddy correcto en todos los modos"
