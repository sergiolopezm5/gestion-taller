#!/usr/bin/env bash
# Utilidades comunes de los scripts de la plataforma (mismo patrón que scripts/production).

set -euo pipefail
# Los backups contienen datos sensibles: solo el propietario puede leerlos.
umask 077

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
COMPOSE_FILE="$REPO_ROOT/docker-compose.platform.yml"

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

compose() {
  docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" "$@"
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
    [[ -n "$container_id" ]] || sleep 2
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

# Copia opcional fuera del host a PLATFORM_BACKUP_REMOTE (rsync o scp). No falla el backup local.
copy_offsite() {
  local file="$1"
  [[ -n "${PLATFORM_BACKUP_REMOTE:-}" ]] || return 0
  if command -v rsync >/dev/null 2>&1; then
    rsync -a -- "$file" "$PLATFORM_BACKUP_REMOTE" || die "La copia remota (rsync) ha fallado; el backup local está en $file"
  elif command -v scp >/dev/null 2>&1; then
    scp -q -- "$file" "$PLATFORM_BACKUP_REMOTE" || die "La copia remota (scp) ha fallado; el backup local está en $file"
  else
    die "PLATFORM_BACKUP_REMOTE definido pero no hay rsync ni scp"
  fi
  log "Copia remota realizada en $PLATFORM_BACKUP_REMOTE"
}

# Crea BACKUP_DIR (modo 700) y lo deja en la variable `backup_dir`.
ensure_backup_dir() {
  backup_dir="$(resolve_path "${BACKUP_DIR:-backups}")"
  mkdir -p -m 700 "$backup_dir"
}

# Cifra con age si PLATFORM_BACKUP_AGE_RECIPIENT está definido. Deja en FINAL_FILE el fichero resultante.
# Sin age, la copia (también la remota) va SIN CIFRAR: usa solo destinos de confianza.
# Para descifrar: age -d -i clave.txt -o fichero fichero.age
finalize_backup() {
  local file="$1"
  chmod 600 "$file"
  FINAL_FILE="$file"
  [[ -n "${PLATFORM_BACKUP_AGE_RECIPIENT:-}" ]] || return 0
  require_commands age
  age -r "$PLATFORM_BACKUP_AGE_RECIPIENT" -o "$file.age" "$file" || die "Fallo al cifrar con age"
  rm -f -- "$file"
  FINAL_FILE="$file.age"
  log "Backup cifrado con age: $FINAL_FILE"
}
