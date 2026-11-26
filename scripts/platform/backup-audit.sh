#!/usr/bin/env bash
# Exporta la tabla "AuditEvent" a JSONL comprimido (una línea JSON por evento)
# + copia opcional fuera del host. Complementa a backup-db.sh.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=./lib.sh
source "$SCRIPT_DIR/lib.sh"

ENV_FILE="$REPO_ROOT/.env.platform"
OUTPUT_FILE=""

usage() {
  cat <<'USAGE'
Usage: bash scripts/platform/backup-audit.sh [--env-file /path/.env.platform] [--output /path/audit.jsonl.gz]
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
  OUTPUT_FILE="$backup_dir/platform-audit-$(date -u +'%Y%m%dT%H%M%SZ').jsonl.gz"
else
  mkdir -p -m 700 "$(dirname "$OUTPUT_FILE")"
fi

log "Ensuring PostgreSQL is running"
compose up -d platform-postgres
wait_for_container_health platform-postgres 120

# psql -At (y no COPY ... TO STDOUT): COPY duplica las barras invertidas y rompería el JSON.
log "Exporting AuditEvent to $OUTPUT_FILE"
compose exec -T platform-postgres psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -At \
  -c 'SELECT row_to_json(a) FROM "AuditEvent" a ORDER BY a."createdAt", a."id"' | gzip >"$OUTPUT_FILE"
finalize_backup "$OUTPUT_FILE"
OUTPUT_FILE="$FINAL_FILE"

copy_offsite "$OUTPUT_FILE"
log "Audit export completed"
printf '%s\n' "$OUTPUT_FILE"
