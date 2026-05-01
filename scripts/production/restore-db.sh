#!/usr/bin/env bash

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=./lib.sh
source "$SCRIPT_DIR/lib.sh"

ENV_FILE="$REPO_ROOT/.env.prod"
BACKUP_FILE=""
NO_START=0

usage() {
  cat <<'EOF'
Usage: bash scripts/production/restore-db.sh --backup /path/to/backup.sql.gz [--env-file /path/to/.env.prod] [--no-start]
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

log "Ensuring PostgreSQL is running"
compose up -d postgres
wait_for_container_health postgres 120

log "Stopping application services before restore"
compose stop backend frontend proxy || true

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
  compose up -d backend frontend proxy
  wait_for_container_health backend 180
  wait_for_container_health frontend 180
  wait_for_container_health proxy 60
fi

log "Restore completed"
