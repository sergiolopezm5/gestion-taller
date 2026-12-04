#!/usr/bin/env bash

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=./lib.sh
source "$SCRIPT_DIR/lib.sh"

ENV_FILE="$REPO_ROOT/.env.prod"
BACKUP_FILE=""
TARGET_REF=""
IMAGE_TAG=""
IMAGES_ENV_ARG=""
DEPLOY_ARGS=()

usage() {
  cat <<'EOF'
Usage: bash scripts/production/rollback.sh --ref <git-tag-or-commit> [--env-file /path/to/.env.prod] [--restore-db /path/to/backup.sql.gz]
       bash scripts/production/rollback.sh --image-tag vX.Y.Z [--env-file F] [--restore-db backup.sql.gz]
              [--registry-token-file F] [--cosign-pub F] [--images-env-file F] [--allow-test-key] [--registry-plain-http]

--ref is the build-mode rollback (git checkout + deploy.sh). --image-tag is the image-mode rollback
(no git: deploy.sh --image-tag with a previous release); the two are mutually exclusive.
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
    --image-tag)
      [[ $# -ge 2 ]] || die "Missing value for --image-tag"
      IMAGE_TAG="$2"
      shift 2
      ;;
    --registry-token-file|--cosign-pub)
      [[ $# -ge 2 ]] || die "Missing value for $1"
      DEPLOY_ARGS+=("$1" "$(resolve_path "$2")")
      shift 2
      ;;
    --images-env-file)
      [[ $# -ge 2 ]] || die "Missing value for --images-env-file"
      IMAGES_ENV_ARG="$(resolve_path "$2")"
      shift 2
      ;;
    --allow-test-key|--registry-plain-http)
      DEPLOY_ARGS+=("$1")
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

[[ -z "$TARGET_REF" || -z "$IMAGE_TAG" ]] || die "--ref and --image-tag are mutually exclusive"

if [[ -n "$IMAGE_TAG" ]]; then
  require_commands bash

  if [[ -n "$IMAGES_ENV_ARG" ]]; then
    DEPLOY_ARGS+=(--images-env-file "$IMAGES_ENV_ARG")
  fi

  # Se verifica la release (firma, esquema, cosign y descarga de las imágenes) ANTES de tocar la BD: si el tag no es
  # auténtico no se restaura nada. deploy.sh la verificará otra vez al desplegar.
  log "Verifying release $IMAGE_TAG before touching anything"
  bash "$SCRIPT_DIR/deploy.sh" --env-file "$ENV_FILE" --image-tag "$IMAGE_TAG" --verify-only ${DEPLOY_ARGS[@]+"${DEPLOY_ARGS[@]}"}

  if [[ -n "$BACKUP_FILE" ]]; then
    # La BD se restaura con el compose de instancia (hace falta el .env.images del último despliegue).
    log "Restoring database backup before redeploy"
    bash "$SCRIPT_DIR/restore-db.sh" --env-file "$ENV_FILE" --backup "$BACKUP_FILE" --no-start \
      --images-env-file "${IMAGES_ENV_ARG:-$(dirname "$ENV_FILE")/.env.images}"
  fi

  log "Redeploying image $IMAGE_TAG"
  bash "$SCRIPT_DIR/deploy.sh" --env-file "$ENV_FILE" --image-tag "$IMAGE_TAG" ${DEPLOY_ARGS[@]+"${DEPLOY_ARGS[@]}"}

  log "Rollback completed"
  exit 0
fi

if [[ -n "$IMAGES_ENV_ARG" || ${#DEPLOY_ARGS[@]} -gt 0 ]]; then
  die "--registry-token-file, --cosign-pub, --images-env-file, --allow-test-key and --registry-plain-http require --image-tag"
fi

[[ -n "$TARGET_REF" ]] || die "Rollback target is required. Use --ref <git-tag-or-commit> or --image-tag vX.Y.Z"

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
