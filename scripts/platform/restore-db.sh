#!/usr/bin/env bash
# Restaura la BD `platform` desde un backup (.sql.gz) y/o reimporta la auditoría desde JSONL.
#
#   # Restauración completa (borra y recrea la BD):
#   bash scripts/platform/restore-db.sh --backup backups/platform-postgres-XXXX.sql.gz
#
#   # Solo reimportar auditoría (no borra nada; ignora los ids que ya existen):
#   bash scripts/platform/restore-db.sh --audit backups/platform-audit-XXXX.jsonl.gz
#
#   # BD perdida: --backup (si hay) y después --audit con la exportación más reciente
#   # (recupera los eventos posteriores al último pg_dump). Después, ejecutar
#   #   docker compose -f docker-compose.platform.yml --env-file .env.platform run --rm platform-migrate
#   # para volver a dar LOGIN al rol platform_runtime y arrancar el resto.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=./lib.sh
source "$SCRIPT_DIR/lib.sh"

ENV_FILE="$REPO_ROOT/.env.platform"
BACKUP_FILE=""
AUDIT_FILE=""
NO_START=0

usage() {
  cat <<'USAGE'
Usage: bash scripts/platform/restore-db.sh [--backup file.sql.gz] [--audit file.jsonl.gz] [--env-file path] [--no-start]
USAGE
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
    --audit)
      [[ $# -ge 2 ]] || die "Missing value for --audit"
      AUDIT_FILE="$(resolve_path "$2")"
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

[[ -n "$BACKUP_FILE" || -n "$AUDIT_FILE" ]] || die "Indica --backup y/o --audit"
[[ -z "$BACKUP_FILE" || -f "$BACKUP_FILE" ]] || die "Backup file not found: $BACKUP_FILE"
[[ -z "$AUDIT_FILE" || -f "$AUDIT_FILE" ]] || die "Audit file not found: $AUDIT_FILE"

require_commands docker gzip
load_env_file "$ENV_FILE"
require_env_vars POSTGRES_DB POSTGRES_USER

psql_owner() {
  compose exec -T platform-postgres psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" "$@"
}

log "Ensuring PostgreSQL is running"
compose up -d platform-postgres
wait_for_container_health platform-postgres 120

if [[ -n "$BACKUP_FILE" ]]; then
  log "Stopping application services before restore"
  compose stop platform-proxy platform-api platform-web || true

  log "Dropping and recreating database $POSTGRES_DB"
  psql_owner -d postgres -c "DROP DATABASE IF EXISTS \"$POSTGRES_DB\" WITH (FORCE)"
  psql_owner -d postgres -c "CREATE DATABASE \"$POSTGRES_DB\""

  # El rol es del clúster, no de la BD: si el volumen es nuevo, el dump no puede dar GRANT a un rol inexistente.
  psql_owner -d postgres -c "DO \$\$ BEGIN IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'platform_runtime') THEN CREATE ROLE platform_runtime NOLOGIN; END IF; END \$\$"

  log "Restoring $BACKUP_FILE"
  gzip -dc "$BACKUP_FILE" | psql_owner -d "$POSTGRES_DB" >/dev/null
fi

if [[ -n "$AUDIT_FILE" ]]; then
  log "Re-importing audit events from $AUDIT_FILE (existing ids are kept)"
  # Se carga cada línea como texto crudo (CSV con comillas/delimitador imposibles) y se vuelca con jsonb_populate_record.
  {
    printf '%s\n' "BEGIN;"
    printf '%s\n' "CREATE TEMP TABLE audit_import (j text) ON COMMIT DROP;"
    printf '%s\n' "COPY audit_import FROM STDIN WITH (FORMAT csv, QUOTE E'\\x01', DELIMITER E'\\x02');"
    gzip -dc "$AUDIT_FILE"
    printf '%s\n' '\.'
    printf '%s\n' "INSERT INTO \"AuditEvent\" SELECT (jsonb_populate_record(NULL::\"AuditEvent\", j::jsonb)).* FROM audit_import ON CONFLICT (\"id\") DO NOTHING;"
    printf '%s\n' "COMMIT;"
  } | psql_owner -d "$POSTGRES_DB" >/dev/null
fi

if [[ "$NO_START" -eq 0 ]]; then
  log "Starting services"
  compose up -d
fi

log "Restore completed"
