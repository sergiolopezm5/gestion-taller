#!/usr/bin/env bash
# Backup de la BD `platform` (pg_dump comprimido) + copia opcional fuera del host.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=./lib.sh
source "$SCRIPT_DIR/lib.sh"

ENV_FILE="$REPO_ROOT/.env.platform"
OUTPUT_FILE=""

usage() {
  cat <<'USAGE'
Usage: bash scripts/platform/backup-db.sh [--env-file /path/.env.platform] [--output /path/backup.sql.gz]
USAGE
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

if [[ -z "$OUTPUT_FILE" ]]; then
  ensure_backup_dir
  OUTPUT_FILE="$backup_dir/platform-postgres-$(date -u +'%Y%m%dT%H%M%SZ').sql.gz"
else
  mkdir -p -m 700 "$(dirname "$OUTPUT_FILE")"
fi

log "Ensuring PostgreSQL is running"
compose up -d platform-postgres
wait_for_container_health platform-postgres 120

log "Creating PostgreSQL backup at $OUTPUT_FILE"
compose exec -T platform-postgres pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" | gzip >"$OUTPUT_FILE"
finalize_backup "$OUTPUT_FILE"
OUTPUT_FILE="$FINAL_FILE"

copy_offsite "$OUTPUT_FILE"
log "Backup completed"
printf '%s\n' "$OUTPUT_FILE"
