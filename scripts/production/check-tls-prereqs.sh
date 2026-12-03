#!/usr/bin/env bash
# Comprobaciones previas a activar el HTTPS (TALLER_TLS_MODE=auto) en el VPS. No modifica nada.
# Uso: bash scripts/production/check-tls-prereqs.sh [--env-file .env.prod] [--public-ip IP]
# Sale con 1 si algún punto es FAIL. WARN = revisar; INFO = solo informativo.
# Desde el VPS no se puede comprobar el firewall del proveedor: al final se imprimen los comandos para hacerlo desde fuera.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=./lib.sh
source "$SCRIPT_DIR/lib.sh"

ENV_FILE="$REPO_ROOT/.env.prod"
PUBLIC_IP=""
FAILS=0
WARNS=0

usage() {
  cat <<'USAGE'
Usage: bash scripts/production/check-tls-prereqs.sh [--env-file /path/to/.env.prod] [--public-ip IP]
Checks, without changing anything: env (APP_DOMAIN, TALLER_TLS_MODE, https origin in CORS), DNS (A, AAAA, CAA),
ports 80/443 (nobody else listening), ufw (if readable) and Docker Compose version for image mode.
--public-ip: public IPv4 of this server (needed behind NAT; otherwise the host's global addresses are used).
Run it with sudo to let `ss` show the process that owns each port.
USAGE
}

pass() { printf 'OK    %s\n' "$*"; }
warn() { printf 'WARN  %s\n' "$*"; WARNS=$((WARNS + 1)); }
fail_check() { printf 'FAIL  %s\n' "$*"; FAILS=$((FAILS + 1)); }
info() { printf 'INFO  %s\n' "$*"; }

while [[ $# -gt 0 ]]; do
  case "$1" in
    --env-file)
      [[ $# -ge 2 ]] || die "Missing value for --env-file"
      ENV_FILE="$(resolve_path "$2")"
      shift 2
      ;;
    --public-ip)
      [[ $# -ge 2 ]] || die "Missing value for --public-ip"
      PUBLIC_IP="$2"
      shift 2
      ;;
    -h|--help) usage; exit 0 ;;
    *) die "Unknown argument: $1" ;;
  esac
done

load_env_file "$ENV_FILE"

domain="${APP_DOMAIN:-}"
mode="${TALLER_TLS_MODE:-off}"
http_port="${HTTP_PORT:-80}"
https_port="${HTTPS_PORT:-443}"
project="${COMPOSE_PROJECT_NAME:-$(basename "$REPO_ROOT")}"

is_ipv4() { [[ "$1" =~ ^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$ ]]; }
is_private_ipv4() {
  [[ "$1" =~ ^(10\.|127\.|192\.168\.|169\.254\.|172\.(1[6-9]|2[0-9]|3[01])\.|100\.(6[4-9]|[7-9][0-9]|1[01][0-9]|12[0-7])\.) ]]
}

echo "== Entorno ($ENV_FILE)"
if [[ -z "$domain" ]]; then
  fail_check "APP_DOMAIN no está definido"
elif is_ipv4 "$domain" || [[ "$domain" == *:* ]]; then
  fail_check "APP_DOMAIN es una IP ($domain): el certificado automático necesita un nombre de dominio"
else
  pass "APP_DOMAIN=$domain"
fi
case "$mode" in
  auto) pass "TALLER_TLS_MODE=auto" ;;
  off) info "TALLER_TLS_MODE=off: el HTTPS aún no está activado (este script comprueba lo previo a pasar a auto)" ;;
  internal|external) info "TALLER_TLS_MODE=$mode: el certificado automático (DNS y puertos de abajo) no aplica a este modo" ;;
  *) fail_check "TALLER_TLS_MODE=$mode no es válido (off, auto, internal o external)" ;;
esac
if [[ -n "$domain" ]]; then
  has_https=0
  has_http=0
  IFS=',' read -r -a origins <<<"${CORS_ALLOWED_ORIGINS:-}"
  for origin in ${origins[@]+"${origins[@]}"}; do
    origin="${origin#"${origin%%[![:space:]]*}"}"
    origin="${origin%"${origin##*[![:space:]]}"}"
    origin="${origin%/}"
    [[ "$origin" != "https://$domain" ]] || has_https=1
    [[ "$origin" != "http://$domain" ]] || has_http=1
  done
  if [[ "$has_https" -eq 1 ]]; then
    pass "CORS_ALLOWED_ORIGINS incluye https://$domain"
    [[ "$has_http" -eq 0 ]] || info "CORS_ALLOWED_ORIGINS conserva http://$domain: quítalo cuando termine la transición a HTTPS"
  else
    fail_check "CORS_ALLOWED_ORIGINS no incluye https://$domain: con HTTPS el backend rechazaría los POST/PATCH/PUT/DELETE"
  fi
fi

echo "== DNS"
host_v4=()
host_v6=()
if command -v ip >/dev/null 2>&1; then
  while IFS= read -r addr; do
    [[ -n "$addr" ]] && host_v4+=("$addr")
  done < <(ip -4 -o addr show scope global 2>/dev/null | awk '{print $4}' | cut -d/ -f1)
  while IFS= read -r addr; do
    [[ -n "$addr" ]] && host_v6+=("$addr")
  done < <(ip -6 -o addr show scope global 2>/dev/null | awk '{print $4}' | cut -d/ -f1)
fi
in_list() { # in_list <valor> <elementos...>
  local needle="$1" item
  shift
  for item in "$@"; do [[ "$item" != "$needle" ]] || return 0; done
  return 1
}
if [[ -z "$domain" ]] || is_ipv4 "$domain"; then
  info "Sin dominio válido: se omiten las comprobaciones de DNS"
elif ! command -v dig >/dev/null 2>&1; then
  warn "No está instalado dig (paquete dnsutils/bind-utils): no se puede comprobar el DNS"
else
  a_records="$(dig +short A "$domain" 2>/dev/null | grep -E '^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$' || true)"
  if [[ -z "$a_records" ]]; then
    fail_check "$domain no tiene registro A: apunta el dominio a la IP pública del servidor"
  else
    while IFS= read -r a; do
      if [[ -n "$PUBLIC_IP" ]]; then
        if [[ "$a" == "$PUBLIC_IP" ]]; then
          pass "A $domain = $a (la IP pública indicada)"
        else
          fail_check "A $domain = $a, pero la IP pública indicada es $PUBLIC_IP"
        fi
      elif in_list "$a" ${host_v4[@]+"${host_v4[@]}"}; then
        pass "A $domain = $a (una IP de este servidor)"
      else
        warn "A $domain = $a no coincide con ninguna IP de este servidor (${host_v4[*]:-ninguna detectada}). Si el servidor está detrás de NAT es normal: repite con --public-ip <IP pública>"
      fi
    done <<<"$a_records"
  fi
  aaaa_records="$(dig +short AAAA "$domain" 2>/dev/null | grep ':' || true)"
  if [[ -z "$aaaa_records" ]]; then
    info "$domain no tiene AAAA: Let's Encrypt validará por IPv4"
  else
    while IFS= read -r a; do
      if in_list "$a" ${host_v6[@]+"${host_v6[@]}"}; then
        pass "AAAA $domain = $a (una IPv6 de este servidor)"
      else
        fail_check "AAAA $domain = $a no es una IPv6 de este servidor (Let's Encrypt prefiere IPv6 si existe). Corrígela o bórrala"
      fi
    done <<<"$aaaa_records"
  fi
  # CAA: el primero que exista subiendo hacia el dominio padre manda.
  name="$domain"
  caa=""
  caa_name=""
  while [[ "$name" == *.* ]]; do
    caa="$(dig +short CAA "$name" 2>/dev/null || true)"
    if [[ -n "$caa" ]]; then
      caa_name="$name"
      break
    fi
    name="${name#*.}"
  done
  if [[ -z "$caa" ]]; then
    pass "Sin registros CAA: cualquier CA puede emitir"
  elif printf '%s' "$caa" | grep -qi 'letsencrypt.org'; then
    pass "CAA de $caa_name permite letsencrypt.org"
  else
    fail_check "CAA de $caa_name no incluye letsencrypt.org: añade '0 issue \"letsencrypt.org\"'"
  fi
fi

echo "== Puertos del servidor"
if ! command -v ss >/dev/null 2>&1; then
  warn "No está instalado ss: no se puede comprobar quién escucha en $http_port y $https_port"
else
  listeners="$(ss -ltnpH 2>/dev/null || true)"
  for port in "$http_port" "$https_port"; do
    lines="$(printf '%s\n' "$listeners" | awk -v p=":$port" '{n=split($4, a, ":"); if (":" a[n] == p) print}')"
    if [[ -z "$lines" ]]; then
      pass "Puerto $port libre"
      continue
    fi
    if ! printf '%s' "$lines" | grep -q 'users:'; then
      warn "Algo escucha en el $port pero no se ve el proceso (ejecuta el script con sudo)"
      continue
    fi
    procs="$(printf '%s' "$lines" | grep -o '(("[^"]*"' | sed 's/(("//; s/"//' | sort -u | tr '\n' ' ')"
    if [[ "$procs" != "docker-proxy " ]]; then
      fail_check "El puerto $port lo usa otro proceso (${procs% }): páralo antes de activar el proxy"
      continue
    fi
    publisher=""
    if command -v docker >/dev/null 2>&1; then
      publisher="$(docker ps --filter "publish=$port" --format '{{.Names}}' 2>/dev/null | head -n1 || true)"
    fi
    if [[ -z "$publisher" ]]; then
      warn "El puerto $port lo publica docker-proxy pero no se pudo ver qué contenedor"
    elif [[ "$publisher" == "$project-proxy-1" ]]; then
      pass "El puerto $port lo publica $publisher (el proxy de este despliegue; se sustituirá al desplegar)"
    else
      fail_check "El puerto $port lo publica el contenedor $publisher, no $project-proxy-1: otro stack ocupa el puerto"
    fi
  done
fi

echo "== Firewall del servidor (ufw)"
if command -v ufw >/dev/null 2>&1 && ufw_status="$(ufw status 2>/dev/null)" && [[ -n "$ufw_status" ]]; then
  if printf '%s' "$ufw_status" | grep -qi 'inactive'; then
    info "ufw está inactivo"
  else
    for port in "$http_port" "$https_port"; do
      if printf '%s' "$ufw_status" | grep -E "^$port(/tcp)?[[:space:]]+ALLOW" >/dev/null; then
        pass "ufw permite $port/tcp"
      else
        warn "ufw no muestra una regla ALLOW para $port/tcp: sudo ufw allow $port/tcp"
      fi
    done
  fi
else
  info "No se puede leer ufw sin sudo (sudo ufw status): comprueba que $http_port/tcp y $https_port/tcp están permitidos"
fi

if [[ -f "$(default_images_env_file)" ]]; then
  echo "== Docker Compose (modo imagen)"
  compose_version="$(docker compose version --short 2>/dev/null || true)"
  compose_version="${compose_version#v}"
  if [[ -z "$compose_version" ]]; then
    warn "No se pudo leer la versión de Docker Compose"
  else
    IFS=. read -r c_major c_minor c_patch <<<"${compose_version%%-*}"
    c_major="${c_major:-0}"; c_minor="${c_minor:-0}"; c_patch="${c_patch:-0}"
    if (( c_major > 2 || (c_major == 2 && (c_minor > 23 || (c_minor == 23 && c_patch >= 1))) )); then
      pass "Docker Compose $compose_version (>= 2.23.1, necesario para los configs del proxy de instancia)"
    else
      fail_check "Docker Compose $compose_version es anterior a 2.23.1: el compose de instancia no arrancará"
    fi
  fi
fi

target="${domain:-<dominio>}"
cat <<EOF

== Comprobaciones desde FUERA del servidor (otro equipo o el móvil con datos)
  nc -vz $target $http_port        # succeeded = llega; "Connection refused" = llega pero nada escucha; timeout = firewall que descarta
  nc -vz $target $https_port
  curl -sI http://$target/ | head -n 3
  curl -sI https://$target/ | head -n 3      # tras activar el HTTPS
Si el $https_port da timeout, abre el puerto en el firewall del panel del proveedor (Arsys) además de ufw.
Para probar que el $https_port llega al servidor SIN el proxy (hace falta que esté libre; en el VPS). Sirve un
directorio temporal vacío: NUNCA lo lances sin --directory (publicaría el directorio actual, p. ej. .env.prod y backups/):
  sudo timeout 60 python3 -m http.server $https_port --directory "\$(mktemp -d)"
y mientras tanto, desde fuera: nc -vz $target $https_port   (debe decir succeeded)
EOF

echo
if [[ "$FAILS" -gt 0 ]]; then
  echo "Resultado: $FAILS FAIL, $WARNS WARN. Corrige los FAIL antes de activar TALLER_TLS_MODE=auto."
  exit 1
fi
echo "Resultado: 0 FAIL, $WARNS WARN."
