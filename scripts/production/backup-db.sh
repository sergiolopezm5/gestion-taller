#!/usr/bin/env bash

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=./lib.sh
source "$SCRIPT_DIR/lib.sh"

ENV_FILE="$REPO_ROOT/.env.prod"
OUTPUT_FILE=""
IMAGES_ENV_ARG=""

usage() {
  cat <<'EOF'
Usage: bash scripts/production/backup-db.sh [--env-file /path/to/.env.prod] [--output /path/to/backup.sql.gz] [--images-env-file /path/to/.env.images]
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --env-file)
      [[ $# -ge 2 ]] || die "Missing value for --env-file"
      ENV_FILE="$(resolve_path "$2")"
      shift 2
      ;;
    --output)
      [[ $# -ge 2 ]] || die "Missing value for --output"
      OUTPUT_FILE="$(resolve_path "$2")"
      shift 2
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

require_commands docker gzip
load_env_file "$ENV_FILE"
require_env_vars POSTGRES_DB POSTGRES_USER
# Modo imagen (compose de instancia): solo con --images-env-file.
enable_instance_mode "$IMAGES_ENV_ARG"
load_images_env_if_enabled

if [[ -z "$OUTPUT_FILE" ]]; then
  backup_dir="$(resolve_path "${BACKUP_DIR:-backups}")"
  mkdir -p "$backup_dir"
  OUTPUT_FILE="$backup_dir/postgres-$(date -u +'%Y%m%dT%H%M%SZ').sql.gz"
else
  mkdir -p "$(dirname "$OUTPUT_FILE")"
fi

log "Ensuring PostgreSQL is running"
compose up -d postgres
wait_for_container_health postgres 120

log "Creating PostgreSQL backup at $OUTPUT_FILE"
compose exec -T postgres pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" | gzip >"$OUTPUT_FILE"

log "Backup completed"
printf '%s\n' "$OUTPUT_FILE"
