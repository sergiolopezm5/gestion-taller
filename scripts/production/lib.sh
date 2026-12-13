#!/usr/bin/env bash

set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
COMPOSE_FILE="$REPO_ROOT/docker-compose.prod.yml"
# Modo imagen (T-0007): compose de instancia + un segundo env file con TALLER_*_IMAGE.
# Vacío = modo build (docker-compose.prod.yml), sin ningún cambio de comportamiento.
INSTANCE_COMPOSE_FILE="$REPO_ROOT/docker-compose.instance.yml"
# No se reasignan nunca: un REPO_ROOT= o INSTANCE_COMPOSE_FILE= en el env file aborta en vez de desviar rutas.
readonly REPO_ROOT INSTANCE_COMPOSE_FILE
IMAGES_ENV_FILE=""

log() {
  printf '[%s] %s\n' "$(date -u +'%Y-%m-%dT%H:%M:%SZ')" "$*"
}

die() {
  printf 'Error: %s\n' "$*" >&2
  exit 1
}

require_commands() {
  local command_name

  for command_name in "$@"; do
    command -v "$command_name" >/dev/null 2>&1 || die "Required command not found: $command_name"
  done
}

resolve_path() {
  local candidate="$1"

  if [[ "$candidate" = /* ]]; then
    printf '%s\n' "$candidate"
    return
  fi

  printf '%s/%s\n' "$REPO_ROOT" "$candidate"
}

load_env_file() {
  local env_file="$1"

  [[ -f "$env_file" ]] || die "Environment file not found: $env_file"

  set -a
  # shellcheck disable=SC1090
  source "$env_file"
  set +a
}

require_env_vars() {
  local variable_name

  for variable_name in "$@"; do
    [[ -n "${!variable_name:-}" ]] || die "Required env var not set: $variable_name"
  done
}

# En modo imagen el segundo --env-file (el último gana) aporta TALLER_*_IMAGE.
# shellcheck disable=SC2153  # ENV_FILE lo define cada script que hace source de este fichero
compose() {
  if [[ -n "$IMAGES_ENV_FILE" ]]; then
    docker compose --env-file "$ENV_FILE" --env-file "$IMAGES_ENV_FILE" -f "$COMPOSE_FILE" "$@"
    return
  fi
  docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" "$@"
}

default_images_env_file() {
  printf '%s/.env.images\n' "$(dirname "$ENV_FILE")"
}

# Activa el modo imagen solo si se pasa el .env.images (explícito: un .env.images olvidado junto al
# env file no debe cambiar el compose de un despliegue por build). Vacío = modo build.
enable_instance_mode() {
  local images_file="${1:-}"

  [[ -n "$images_file" ]] || return 0
  [[ -f "$images_file" ]] || die "Images env file not found: $images_file (deploy once with --image-tag first)"

  COMPOSE_FILE="$INSTANCE_COMPOSE_FILE"
  IMAGES_ENV_FILE="$images_file"
}

# Un TALLER_*_IMAGE vacío exportado por el env file ganaría al .env.images (el entorno del shell
# tiene prioridad sobre --env-file), así que se carga también en el shell.
load_images_env_if_enabled() {
  [[ -z "$IMAGES_ENV_FILE" ]] || load_env_file "$IMAGES_ENV_FILE"
}

# Aborta si el env file conserva marcadores: un valor que empieza por "cambiar" (sin distinguir mayúsculas) o que
# CONTIENE "CAMBIAR_" en mayúsculas (p. ej. postgresql://u:CAMBIAR_x@h/db). Solo imprime los nombres, nunca los valores.
reject_placeholder_values() {
  local env_file="$1"
  local names

  names="$(sed -n -E \
    -e "s/^[[:space:]]*(export[[:space:]]+)?([A-Za-z_][A-Za-z0-9_]*)=[\"']?[Cc][Aa][Mm][Bb][Ii][Aa][Rr].*/\2/p" \
    -e "t" \
    -e "s/^[[:space:]]*(export[[:space:]]+)?([A-Za-z_][A-Za-z0-9_]*)=.*CAMBIAR_.*/\2/p" \
    "$env_file" | tr '\n' ' ')"
  [[ -z "$names" ]] || die "These variables in $env_file still hold a CAMBIAR* placeholder: ${names% }"
}

wait_for_container_health() {
  local service_name="$1"
  local timeout_seconds="${2:-120}"
  local container_id=""
  local status=""
  local started_at

  started_at="$(date +%s)"

  while [[ -z "$container_id" ]]; do
    container_id="$(compose ps -q "$service_name")"
    if (( $(date +%s) - started_at >= timeout_seconds )); then
      die "Timed out waiting for service container: $service_name"
    fi
    sleep 2
  done

  while true; do
    status="$(docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' "$container_id" 2>/dev/null || true)"

    case "$status" in
      healthy|running)
        return
        ;;
      unhealthy|exited|dead)
        compose logs "$service_name" >&2 || true
        die "Service $service_name failed with status: $status"
        ;;
    esac

    if (( $(date +%s) - started_at >= timeout_seconds )); then
      compose logs "$service_name" >&2 || true
      die "Timed out waiting for service health: $service_name"
    fi

    sleep 3
  done
}

# ---------------------------------------------------------------------------------------------
# Proxy (T-0021): modo de TLS, avisos de CORS y validación del Caddyfile antes de sustituir el proxy.
# ---------------------------------------------------------------------------------------------

# Valida las variables del proxy ya cargadas en el entorno (bash puro, sin llamadas a docker). Aborta con un error si
# la configuración es inválida y solo avisa (WARNING/INFO) de lo que es probable pero no seguro.
check_proxy_settings() {
  local mode="${TALLER_TLS_MODE:-off}"
  local redirect="${TALLER_HTTPS_REDIRECT:-on}"
  local domain="${APP_DOMAIN:-}"
  local origin trimmed has_https=0 has_http=0

  case "$mode" in
    off|auto|internal|external) ;;
    *) die "TALLER_TLS_MODE must be one of off, auto, internal, external (got: $mode)" ;;
  esac
  case "$redirect" in
    on|off) ;;
    *) die "TALLER_HTTPS_REDIRECT must be on or off (got: $redirect)" ;;
  esac
  if [[ "$mode" == "auto" || "$mode" == "internal" ]]; then
    [[ -n "$domain" ]] || die "APP_DOMAIN is required when TALLER_TLS_MODE=$mode"
  fi
  # Las variables se sustituyen tal cual en el Caddyfile: solo caracteres seguros (sin espacios, llaves ni ';').
  if [[ -n "$domain" && ! "$domain" =~ ^[A-Za-z0-9.-]+$ ]]; then
    die "APP_DOMAIN must be a bare host name or IPv4 address (letters, digits, '.' and '-'), got: $domain"
  fi
  if [[ -n "${TALLER_HSTS_MAX_AGE:-}" && ! "${TALLER_HSTS_MAX_AGE}" =~ ^[0-9]+$ ]]; then
    die "TALLER_HSTS_MAX_AGE must be a number of seconds, got: $TALLER_HSTS_MAX_AGE"
  fi
  if [[ -n "${TALLER_ACME_CA:-}" && ! "${TALLER_ACME_CA}" =~ ^https://[A-Za-z0-9._:/-]+$ ]]; then
    die "TALLER_ACME_CA must be an https:// ACME directory URL, got: $TALLER_ACME_CA"
  fi
  if [[ "$mode" == "external" && "${TALLER_TRUSTED_PROXIES:-private_ranges}" == "private_ranges" ]]; then
    log "WARNING: TALLER_TLS_MODE=external trusts X-Forwarded-* from every private network (private_ranges): any LAN device can spoof X-Forwarded-For and dodge the per-IP login limit (the per-account limit still applies). Set TALLER_TRUSTED_PROXIES to the IP of the customer's TLS proxy."
  fi
  if [[ "$mode" == "auto" ]]; then
    # Let's Encrypt no emite certificados para IP en este flujo: hace falta un nombre de dominio.
    if [[ "$domain" =~ ^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$ || "$domain" == *:* ]]; then
      die "APP_DOMAIN must be a domain name, not an IP address, when TALLER_TLS_MODE=auto (got: $domain)"
    fi
  fi
  if [[ -n "${TRUST_PROXY:-}" && ! "${TRUST_PROXY}" =~ ^[0-9]+$ ]]; then
    die "TRUST_PROXY must be a non-negative integer (number of trusted proxy hops), got: $TRUST_PROXY"
  fi
  case "${CORS_ALLOW_PRIVATE_NETWORKS:-false}" in
    true|false) ;;
    *) die "CORS_ALLOW_PRIVATE_NETWORKS must be true or false (got: ${CORS_ALLOW_PRIVATE_NETWORKS})" ;;
  esac

  if [[ -n "$domain" ]]; then
    local -a origins=()
    IFS=',' read -r -a origins <<<"${CORS_ALLOWED_ORIGINS:-}"
    for origin in ${origins[@]+"${origins[@]}"}; do
      trimmed="${origin#"${origin%%[![:space:]]*}"}"
      trimmed="${trimmed%"${trimmed##*[![:space:]]}"}"
      trimmed="${trimmed%/}"
      [[ "$trimmed" != "https://$domain" ]] || has_https=1
      [[ "$trimmed" != "http://$domain" ]] || has_http=1
    done
    if [[ "$has_https" -eq 0 ]]; then
      log "WARNING: CORS_ALLOWED_ORIGINS does not include https://$domain. Once the site is served over HTTPS the browser sends that origin and the backend will reject POST/PATCH/PUT/DELETE. Add it (keep the http one during the transition)."
    elif [[ "$mode" == "auto" && "$has_http" -eq 1 ]]; then
      log "INFO: CORS_ALLOWED_ORIGINS still includes http://$domain. Remove it when the transition to HTTPS is finished."
    fi
  fi
}

# Comprueba el Caddyfile del modo elegido con la imagen del proxy, sin publicar puertos y ANTES de sustituir el proxy
# en marcha: un Caddyfile inválido aborta el despliegue sin tumbar el proxy actual.
validate_proxy_config() {
  local mode="${TALLER_TLS_MODE:-off}"

  log "Validating proxy configuration ($mode)"
  compose run --rm --no-deps proxy caddy validate --config "/etc/caddy/$mode.Caddyfile" --adapter caddyfile >/dev/null \
    || die "The proxy configuration for TALLER_TLS_MODE=$mode is invalid (caddy validate failed). Nothing was replaced."
}
