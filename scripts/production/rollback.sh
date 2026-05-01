#!/usr/bin/env bash

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=./lib.sh
source "$SCRIPT_DIR/lib.sh"

ENV_FILE="$REPO_ROOT/.env.prod"
BACKUP_FILE=""
TARGET_REF=""

usage() {
  cat <<'EOF'
Usage: bash scripts/production/rollback.sh --ref <git-tag-or-commit> [--env-file /path/to/.env.prod] [--restore-db /path/to/backup.sql.gz]
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --env-file)
      [[ $# -ge 2 ]] || die "Missing value for --env-file"
      ENV_FILE="$(resolve_path "$2")"
      shift 2
      ;;
    --restore-db)
      [[ $# -ge 2 ]] || die "Missing value for --restore-db"
      BACKUP_FILE="$(resolve_path "$2")"
      shift 2
      ;;
    --ref)
      [[ $# -ge 2 ]] || die "Missing value for --ref"
      TARGET_REF="$2"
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

[[ -n "$TARGET_REF" ]] || die "Rollback target is required. Use --ref <git-tag-or-commit>"

require_commands git bash

cd "$REPO_ROOT"
git diff --quiet || die "Working tree has tracked changes. Commit or discard them before rollback."
git diff --cached --quiet || die "Index has staged changes. Commit or discard them before rollback."

log "Fetching latest tags"
git fetch --tags --prune

log "Checking out $TARGET_REF"
git checkout "$TARGET_REF"

if [[ -n "$BACKUP_FILE" ]]; then
  log "Restoring database backup before redeploy"
  bash "$SCRIPT_DIR/restore-db.sh" --env-file "$ENV_FILE" --backup "$BACKUP_FILE" --no-start
fi

log "Redeploying target revision"
bash "$SCRIPT_DIR/deploy.sh" --env-file "$ENV_FILE"

log "Rollback completed"
