#!/usr/bin/env bash

set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
COMPOSE_FILE="$REPO_ROOT/docker-compose.prod.yml"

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
