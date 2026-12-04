#!/usr/bin/env bash
# Test de check-tls-prereqs.sh con dig, ss, ip y docker falsos en el PATH.
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
fails=0
check() { if [ "$2" = "$3" ]; then echo "OK   $1"; else echo "FAIL $1 (esperado '$2', obtenido '$3')"; fails=$((fails + 1)); fi; }
contains() { # contains <descripción> <fragmento>
  if grep -qF -- "$2" "$TMP/out"; then echo "OK   $1"; else echo "FAIL $1 (falta '$2')"; sed 's/^/     | /' "$TMP/out"; fails=$((fails + 1)); fi
}

BIN="$TMP/bin"; mkdir -p "$BIN"
cat >"$BIN/dig" <<'F'
#!/usr/bin/env bash
# dig +short <TIPO> <nombre>
type="$2"; name="$3"
case "$type" in
  A) printf '%s' "${FAKE_DIG_A:-}" ;;
  AAAA) printf '%s' "${FAKE_DIG_AAAA:-}" ;;
  CAA) [ "$name" = "${FAKE_DIG_CAA_NAME:-}" ] && printf '%s' "${FAKE_DIG_CAA:-}" ;;
esac
exit 0
F
cat >"$BIN/ip" <<'F'
#!/usr/bin/env bash
case "$*" in
  *"-4"*) echo "2: eth0    inet ${FAKE_HOST_V4:-203.0.113.10}/24 brd 203.0.113.255 scope global eth0" ;;
  *"-6"*) [ -z "${FAKE_HOST_V6:-}" ] || echo "2: eth0    inet6 ${FAKE_HOST_V6}/64 scope global" ;;
esac
F
cat >"$BIN/ss" <<'F'
#!/usr/bin/env bash
printf '%s' "${FAKE_SS:-}"
F
cat >"$BIN/docker" <<'F'
#!/usr/bin/env bash
case "$*" in
  "ps --filter publish="*) printf '%s\n' "${FAKE_PUBLISHER:-}" ;;
  "compose version --short") echo "${FAKE_COMPOSE_VERSION:-2.30.0}" ;;
esac
F
chmod +x "$BIN"/*

mkdir -p "$TMP/work"
write_env() { # write_env <fichero> <CORS>
  cat >"$1" <<E
COMPOSE_PROJECT_NAME=gestion-taller
APP_DOMAIN=taller.example.com
TALLER_TLS_MODE=auto
CORS_ALLOWED_ORIGINS=$2
E
}
write_env "$TMP/work/env.ok" "http://taller.example.com,https://taller.example.com"
write_env "$TMP/work/env.nohttps" "http://taller.example.com"

SS_FREE=""
SS_PROXY='LISTEN 0 4096 0.0.0.0:80 0.0.0.0:* users:(("docker-proxy",pid=10,fd=4))
LISTEN 0 4096 [::]:80 [::]:* users:(("docker-proxy",pid=11,fd=4))'
SS_NGINX='LISTEN 0 511 0.0.0.0:443 0.0.0.0:* users:(("nginx",pid=99,fd=6))'

run() { # run <env file> [args...] -> código de salida; salida en $TMP/out; resto de entorno por variables FAKE_*
  local envfile="$1"; shift
  (cd "$TMP/work" && PATH="$BIN:$PATH" bash "$REPO_ROOT/scripts/production/check-tls-prereqs.sh" --env-file "$envfile" "$@" >"$TMP/out" 2>&1 </dev/null) && echo 0 || echo $?
}

export FAKE_HOST_V4=203.0.113.10
export FAKE_DIG_A=203.0.113.10
export FAKE_SS="$SS_FREE"
echo "-- caso OK"
check "todo correcto: exit 0" 0 "$(run "$TMP/work/env.ok")"
contains "A coincide con la IP del servidor" "OK    A taller.example.com = 203.0.113.10"
contains "puertos libres" "OK    Puerto 443 libre"
contains "imprime los comandos desde fuera" "nc -vz taller.example.com 443"
contains "imprime el truco del listener temporal" "python3 -m http.server 443"
contains "el listener temporal sirve un directorio vacío, nunca el actual" 'python3 -m http.server 443 --directory "$(mktemp -d)"'

echo "-- DNS distinto"
FAKE_DIG_A=198.51.100.9 check "A distinto sin --public-ip: WARN (puede ser NAT), exit 0" 0 "$(FAKE_DIG_A=198.51.100.9 run "$TMP/work/env.ok")"
contains "avisa de NAT" "WARN  A taller.example.com = 198.51.100.9"
check "A distinto de --public-ip: FAIL" 1 "$(FAKE_DIG_A=198.51.100.9 run "$TMP/work/env.ok" --public-ip 203.0.113.10)"
contains "FAIL con la IP indicada" "FAIL  A taller.example.com = 198.51.100.9, pero la IP pública indicada es 203.0.113.10"
check "A = --public-ip detrás de NAT: OK" 0 "$(FAKE_DIG_A=198.51.100.9 run "$TMP/work/env.ok" --public-ip 198.51.100.9)"
check "sin registro A: FAIL" 1 "$(FAKE_DIG_A='' run "$TMP/work/env.ok")"
check "AAAA que no es del servidor: FAIL" 1 "$(FAKE_DIG_AAAA=2001:db8::1 FAKE_HOST_V6=2001:db8::2 run "$TMP/work/env.ok")"
check "AAAA del servidor: OK" 0 "$(FAKE_DIG_AAAA=2001:db8::2 FAKE_HOST_V6=2001:db8::2 run "$TMP/work/env.ok")"
check "CAA del padre sin letsencrypt: FAIL" 1 "$(FAKE_DIG_CAA_NAME=example.com FAKE_DIG_CAA='0 issue "digicert.com"' run "$TMP/work/env.ok")"
contains "indica en qué nombre está el CAA" "CAA de example.com no incluye letsencrypt.org"
check "CAA del padre con letsencrypt: OK" 0 "$(FAKE_DIG_CAA_NAME=example.com FAKE_DIG_CAA='0 issue "letsencrypt.org"' run "$TMP/work/env.ok")"

echo "-- puertos"
check "proceso ajeno en el 443: FAIL" 1 "$(FAKE_SS="$SS_NGINX" run "$TMP/work/env.ok")"
contains "nombra el proceso" "El puerto 443 lo usa otro proceso (nginx)"
check "docker-proxy del proxy del proyecto en el 80: OK" 0 "$(FAKE_SS="$SS_PROXY" FAKE_PUBLISHER=gestion-taller-proxy-1 run "$TMP/work/env.ok")"
check "docker-proxy de otro contenedor en el 80: FAIL" 1 "$(FAKE_SS="$SS_PROXY" FAKE_PUBLISHER=otro-stack-proxy-1 run "$TMP/work/env.ok")"
contains "nombra el contenedor" "lo publica el contenedor otro-stack-proxy-1"
check "sin ver el proceso: WARN, exit 0" 0 "$(FAKE_SS='LISTEN 0 511 0.0.0.0:80 0.0.0.0:*' run "$TMP/work/env.ok")"

echo "-- entorno"
check "falta el origen https en CORS: FAIL" 1 "$(run "$TMP/work/env.nohttps")"
contains "lo dice" "FAIL  CORS_ALLOWED_ORIGINS no incluye https://taller.example.com"
write_env "$TMP/work/env.ip" "https://203.0.113.10"
sed -i.bak 's/^APP_DOMAIN=.*/APP_DOMAIN=203.0.113.10/' "$TMP/work/env.ip"
check "APP_DOMAIN con IP: FAIL" 1 "$(run "$TMP/work/env.ip")"
write_env "$TMP/work/env.badmode" "https://taller.example.com"
echo "TALLER_TLS_MODE=quic" >>"$TMP/work/env.badmode"
check "modo inválido: FAIL" 1 "$(run "$TMP/work/env.badmode")"
echo "-- Compose en modo imagen"
touch "$TMP/work/.env.images"
check "Compose 2.30 con .env.images: OK" 0 "$(run "$TMP/work/env.ok")"
check "Compose 2.22.9 con .env.images: FAIL" 1 "$(FAKE_COMPOSE_VERSION=2.22.9 run "$TMP/work/env.ok")"
check "Compose 2.23.1 con .env.images: OK" 0 "$(FAKE_COMPOSE_VERSION=2.23.1 run "$TMP/work/env.ok")"
check "Compose v5.1.4 con .env.images: OK" 0 "$(FAKE_COMPOSE_VERSION=v5.1.4 run "$TMP/work/env.ok")"
rm -f "$TMP/work/.env.images"

[ "$fails" -eq 0 ] || { echo "$fails comprobaciones fallidas" >&2; exit 1; }
echo "OK: check-tls-prereqs.sh"
