#!/usr/bin/env bash

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=./lib.sh
source "$SCRIPT_DIR/lib.sh"

ENV_FILE="$REPO_ROOT/.env.prod"

usage() {
  cat <<'EOF'
Usage: bash scripts/production/deploy.sh [--env-file /path/to/.env.prod]
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --env-file)
      [[ $# -ge 2 ]] || die "Missing value for --env-file"
      ENV_FILE="$(resolve_path "$2")"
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

require_commands docker git
load_env_file "$ENV_FILE"
require_env_vars POSTGRES_DB POSTGRES_USER POSTGRES_PASSWORD DATABASE_URL JWT_SECRET CORS_ALLOWED_ORIGINS

log "Validating production compose configuration"
compose config >/dev/null

log "Pulling base images"
compose pull postgres proxy

log "Building application and migration images"
compose build backend frontend migrate

log "Starting PostgreSQL"
compose up -d postgres
wait_for_container_health postgres 120

log "Applying Prisma migrations"
compose run --rm --no-deps migrate

log "Starting backend and frontend"
compose up -d backend frontend
wait_for_container_health backend 180
wait_for_container_health frontend 180

# El proxy se recrea siempre: así recarga nginx.prod.conf (montado como fichero, que
# git sustituye al hacer checkout) y vuelve a resolver las IPs de backend/frontend.
log "Recreating proxy"
compose up -d --no-deps --force-recreate proxy
wait_for_container_health proxy 60

log "Deployment completed"
compose ps
