#!/usr/bin/env bash

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=./lib.sh
source "$SCRIPT_DIR/lib.sh"

ENV_FILE="$REPO_ROOT/.env.prod"
BACKUP_FILE=""
NO_START=0
IMAGES_ENV_ARG=""

usage() {
  cat <<'EOF'
Usage: bash scripts/production/restore-db.sh --backup /path/to/backup.sql.gz [--env-file /path/to/.env.prod] [--no-start] [--images-env-file /path/to/.env.images]
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --env-file)
      [[ $# -ge 2 ]] || die "Missing value for --env-file"
      ENV_FILE="$(resolve_path "$2")"
      shift 2
      ;;
    --backup)
      [[ $# -ge 2 ]] || die "Missing value for --backup"
      BACKUP_FILE="$(resolve_path "$2")"
      shift 2
      ;;
    --no-start)
      NO_START=1
      shift
      ;;
    --images-env-file)
      [[ $# -ge 2 ]] || die "Missing value for --images-env-file"
      IMAGES_ENV_ARG="$(resolve_path "$2")"
      shift 2
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      die "Unknown argument: $1"
      ;;
  esac
done

[[ -n "$BACKUP_FILE" ]] || die "Backup file is required. Use --backup /path/to/file.sql.gz"
[[ -f "$BACKUP_FILE" ]] || die "Backup file not found: $BACKUP_FILE"

require_commands docker
load_env_file "$ENV_FILE"
require_env_vars POSTGRES_DB POSTGRES_USER
# Modo imagen (compose de instancia): solo con --images-env-file.
enable_instance_mode "$IMAGES_ENV_ARG"
load_images_env_if_enabled

log "Ensuring PostgreSQL is running"
compose up -d postgres
wait_for_container_health postgres 120

# El compose de instancia no tiene proxy: el frontend publica el puerto.
APP_SERVICES=(backend frontend proxy)
[[ -z "$IMAGES_ENV_FILE" ]] || APP_SERVICES=(backend frontend)

log "Stopping application services before restore"
compose stop "${APP_SERVICES[@]}" || true

log "Dropping and recreating database $POSTGRES_DB"
compose exec -T postgres psql -U "$POSTGRES_USER" -d postgres \
  -c "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '$POSTGRES_DB' AND pid <> pg_backend_pid();" >/dev/null
compose exec -T postgres dropdb -U "$POSTGRES_USER" --if-exists "$POSTGRES_DB"
compose exec -T postgres createdb -U "$POSTGRES_USER" "$POSTGRES_DB"

log "Restoring backup from $BACKUP_FILE"
if [[ "$BACKUP_FILE" == *.gz ]]; then
  gzip -dc "$BACKUP_FILE" | compose exec -T postgres psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"
else
  cat "$BACKUP_FILE" | compose exec -T postgres psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"
fi

if [[ "$NO_START" -eq 0 ]]; then
  log "Re-applying Prisma migrations after restore"
  compose run --rm --no-deps migrate

  log "Starting application services"
  compose up -d "${APP_SERVICES[@]}"
  for service in "${APP_SERVICES[@]}"; do
    wait_for_container_health "$service" "$([[ "$service" == proxy ]] && echo 60 || echo 180)"
  done
fi

log "Restore completed"
