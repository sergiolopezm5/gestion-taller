#!/usr/bin/env bash

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=./lib.sh
source "$SCRIPT_DIR/lib.sh"

ENV_FILE="$REPO_ROOT/.env.prod"
GT_DEPLOY_IMAGE_TAG=""
GT_DEPLOY_TOKEN_FILE_ARG=""
GT_DEPLOY_COSIGN_PUB_ARG=""
GT_DEPLOY_IMAGES_ENV_ARG=""
GT_DEPLOY_ALLOW_TEST_KEY=0
GT_DEPLOY_PLAIN_HTTP=0
GT_DEPLOY_VERIFY_ONLY=0
WORK_DIR=""

usage() {
  cat <<'EOF'
Usage: bash scripts/production/deploy.sh [--env-file /path/to/.env.prod]
       bash scripts/production/deploy.sh --image-tag vX.Y.Z [--env-file F] [--registry-token-file F]
              [--cosign-pub F] [--images-env-file F] [--allow-test-key] [--registry-plain-http] [--verify-only]

Without --image-tag: build mode (docker-compose.prod.yml, images built from this checkout).

With --image-tag: image mode (docker-compose.instance.yml). Pulls <TALLER_REGISTRY>/taller-release:<tag>,
verifies release.json (signature and schema) and every image (cosign) with the public key, pulls the
images by digest, writes .env.images next to the env file and appends to deployments.log.
  Env file: TALLER_REGISTRY (ghcr.io/<owner>), TALLER_REGISTRY_USER, TALLER_REGISTRY_TOKEN_FILE (or
  --registry-token-file; mode 0600 or stricter), TALLER_COSIGN_PUB_FILE (or --cosign-pub), HTTP_PORT,
  COMPOSE_PROJECT_NAME.
  The proxy (Caddy) publishes HTTP_PORT (e.g. 80) and HTTPS_PORT (default 443); the frontend publishes nothing.
  TALLER_TLS_MODE (off|auto|internal|external) picks the Caddyfile; see docs/deployment-vps.md.
  --allow-test-key and --registry-plain-http are for local rehearsals only (the second needs the first).
  --verify-only does the login, oras pull, release.json verification, cosign verify and docker pull, and stops:
  it does not touch compose, .env.images or deployments.log (rollback.sh runs it before restoring a backup).
  The flags are read-only after parsing: an ALLOW_TEST_KEY or PLAIN_HTTP in the env file cannot enable them.
  The public key must live outside this checkout (and not be writable by group or others) unless --allow-test-key.
EOF
}

# ---------------------------------------------------------------------------------------------
# Modo imagen (--image-tag). Nada de esto se ejecuta sin el flag.
# ---------------------------------------------------------------------------------------------

plain_http_requires_test_key() {
  if [[ "$GT_DEPLOY_PLAIN_HTTP" -eq 1 && "$GT_DEPLOY_ALLOW_TEST_KEY" -eq 0 ]]; then
    die "--registry-plain-http is for local rehearsals only and requires --allow-test-key"
  fi
}

cleanup_work_dir() {
  [[ -z "$WORK_DIR" ]] || rm -rf "$WORK_DIR"
}

file_mode() {
  stat -c '%a' "$1" 2>/dev/null || stat -f '%Lp' "$1"
}

pub_fingerprint() {
  openssl pkey -pubin -in "$1" -outform DER 2>/dev/null | openssl dgst -sha256 | awk '{print $NF}'
}

real_path() {
  node -e 'process.stdout.write(require("fs").realpathSync(process.argv[1]))' "$1"
}

# La clave pública es la raíz de confianza: no puede estar dentro del checkout (un git pull la cambiaría) ni ser
# escribible por otros. Con --allow-test-key (ensayo) se admite la del repo, pero igualmente no escribible.
check_cosign_pub_location() {
  local pub="$1" real repo_real

  real="$(real_path "$pub")" || die "Cannot resolve the public key path: $pub"
  repo_real="$(real_path "$REPO_ROOT")"
  if [[ "$GT_DEPLOY_ALLOW_TEST_KEY" -eq 0 ]]; then
    case "$real" in
      "$repo_real"/*) die "The public key is inside the repository checkout ($real). Keep it outside (e.g. /etc/gestion-taller/cosign.pub)" ;;
    esac
  fi
  if (( (8#$(file_mode "$real") & 8#022) != 0 )); then
    die "The public key must not be writable by group or others (chmod 644): $real"
  fi
}

deploy_from_images() {
  local token_file="" cosign_pub="" images_file registry_host config_dir orig_config had_config=0
  local release_dir release_json release_sig fingerprint test_fingerprint
  local -a plain_args=() verify_args=() fields=()
  local release_version release_registry name repository digest pull_repo field
  local deployment_log
  local -a names=(backend frontend migrate) refs=() digests=()

  [[ "$GT_DEPLOY_IMAGE_TAG" =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]] || die "Invalid --image-tag (expected vX.Y.Z): $GT_DEPLOY_IMAGE_TAG"
  plain_http_requires_test_key
  require_commands docker cosign oras openssl node

  [[ -f "$ENV_FILE" ]] || die "Environment file not found: $ENV_FILE"
  reject_placeholder_values "$ENV_FILE"
  # Los flags ya son readonly: una asignación a ellos en el env file aborta aquí.
  load_env_file "$ENV_FILE"
  plain_http_requires_test_key
  if [[ "$GT_DEPLOY_VERIFY_ONLY" -eq 1 ]]; then
    require_env_vars TALLER_REGISTRY
  else
    require_env_vars POSTGRES_DB POSTGRES_USER POSTGRES_PASSWORD DATABASE_URL JWT_SECRET CORS_ALLOWED_ORIGINS \
      COMPOSE_PROJECT_NAME HTTP_PORT TALLER_REGISTRY
    check_proxy_settings
  fi
  [[ "$TALLER_REGISTRY" =~ ^[A-Za-z0-9._:/-]+$ ]] || die "TALLER_REGISTRY has an invalid format"

  cosign_pub="${GT_DEPLOY_COSIGN_PUB_ARG:-${TALLER_COSIGN_PUB_FILE:-}}"
  [[ -n "$cosign_pub" ]] || die "Public key not set. Use --cosign-pub or TALLER_COSIGN_PUB_FILE in the env file"
  [[ -f "$cosign_pub" ]] || die "Public key file not found: $cosign_pub"
  check_cosign_pub_location "$cosign_pub"

  token_file="${GT_DEPLOY_TOKEN_FILE_ARG:-${TALLER_REGISTRY_TOKEN_FILE:-}}"
  if [[ -n "$token_file" ]]; then
    [[ -f "$token_file" ]] || die "Registry token file not found: $token_file"
    # Abortar (y no solo avisar): un token legible por otros usuarios del VPS ya está comprometido.
    if (( (8#$(file_mode "$token_file") & 8#077) != 0 )); then
      die "Registry token file must not be accessible by group or others (chmod 600): $token_file"
    fi
    require_env_vars TALLER_REGISTRY_USER
  elif [[ "$GT_DEPLOY_PLAIN_HTTP" -eq 0 ]]; then
    die "Registry token file not set. Use --registry-token-file or TALLER_REGISTRY_TOKEN_FILE in the env file"
  fi

  images_file="${GT_DEPLOY_IMAGES_ENV_ARG:-$(default_images_env_file)}"

  # Aviso explícito si la clave es la de pruebas (verify-release.sh la rechaza sin --allow-test-key).
  if [[ "$GT_DEPLOY_ALLOW_TEST_KEY" -eq 1 ]]; then
    fingerprint="$(pub_fingerprint "$cosign_pub")"
    test_fingerprint="$(pub_fingerprint "$REPO_ROOT/contracts/platform/release/test-keys/cosign-test.pub")"
    if [[ -n "$fingerprint" && "$fingerprint" == "$test_fingerprint" ]]; then
      log "WARNING: using the TEST ONLY cosign key (--allow-test-key). Never do this in production."
    fi
    verify_args+=(--allow-test-key)
  fi
  [[ "$GT_DEPLOY_PLAIN_HTTP" -eq 0 ]] || plain_args+=(--plain-http)

  WORK_DIR="$(mktemp -d)"
  trap cleanup_work_dir EXIT

  # Credenciales aisladas: el token no toca ~/.docker/config.json y se borra con el directorio.
  # Se enlazan los plugins y contextos del usuario para que docker siga funcionando igual.
  orig_config="${DOCKER_CONFIG:-$HOME/.docker}"
  [[ -z "${DOCKER_CONFIG+x}" ]] || had_config=1
  config_dir="$WORK_DIR/docker-config"
  mkdir -m 700 "$config_dir"
  [[ ! -d "$orig_config/cli-plugins" ]] || ln -s "$orig_config/cli-plugins" "$config_dir/cli-plugins"
  [[ ! -d "$orig_config/contexts" ]] || ln -s "$orig_config/contexts" "$config_dir/contexts"
  node -e '
    const fs = require("fs");
    let ctx;
    try { ctx = JSON.parse(fs.readFileSync(process.argv[1], "utf8")).currentContext; } catch { ctx = undefined; }
    fs.writeFileSync(process.argv[2], JSON.stringify(ctx ? { currentContext: ctx } : {}), { mode: 0o600 });
  ' "$orig_config/config.json" "$config_dir/config.json"
  export DOCKER_CONFIG="$config_dir"

  if [[ -n "$token_file" ]]; then
    registry_host="${TALLER_REGISTRY%%/*}"
    log "Logging in to $registry_host as $TALLER_REGISTRY_USER (token from file)"
    if ! docker login "$registry_host" -u "$TALLER_REGISTRY_USER" --password-stdin <"$token_file" >/dev/null; then
      if [[ "$GT_DEPLOY_PLAIN_HTTP" -eq 1 ]]; then
        log "WARNING: docker login failed; continuing (rehearsal against a local registry)"
      else
        die "docker login failed for $registry_host"
      fi
    fi
    if ! oras login ${plain_args[@]+"${plain_args[@]}"} --registry-config "$config_dir/config.json" \
      "$registry_host" -u "$TALLER_REGISTRY_USER" --password-stdin <"$token_file" >/dev/null; then
      if [[ "$GT_DEPLOY_PLAIN_HTTP" -eq 1 ]]; then
        log "WARNING: oras login failed; continuing (rehearsal against a local registry)"
      else
        die "oras login failed for $registry_host"
      fi
    fi
  fi

  release_dir="$WORK_DIR/release"
  mkdir -m 700 "$release_dir"
  log "Fetching release manifest $TALLER_REGISTRY/taller-release:$GT_DEPLOY_IMAGE_TAG"
  oras pull ${plain_args[@]+"${plain_args[@]}"} --registry-config "$config_dir/config.json" \
    -o "$release_dir" "$TALLER_REGISTRY/taller-release:$GT_DEPLOY_IMAGE_TAG" >/dev/null \
    || die "Could not pull the release manifest for $GT_DEPLOY_IMAGE_TAG"
  release_json="$release_dir/release.json"
  release_sig="$release_dir/release.json.sig"
  [[ -f "$release_json" && -f "$release_sig" ]] || die "The release artifact must contain release.json and release.json.sig"

  log "Verifying release.json signature and schema"
  bash "$REPO_ROOT/scripts/release/verify-release.sh" "$release_json" "$release_sig" "$cosign_pub" \
    ${verify_args[@]+"${verify_args[@]}"} || die "release.json verification failed"

  while IFS= read -r field; do
    fields+=("$field")
  done < <(node -e '
    const r = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"));
    const out = [r.version, r.registry];
    for (const n of ["backend", "frontend", "migrate"]) out.push(r.images[n].repository, r.images[n].digest);
    console.log(out.join("\n"));
  ' "$release_json")
  [[ "${#fields[@]}" -eq 8 ]] || die "release.json could not be read"

  release_version="${fields[0]}"
  release_registry="${fields[1]}"
  [[ "$release_version" == "$GT_DEPLOY_IMAGE_TAG" ]] || die "release.json version ($release_version) does not match --image-tag ($GT_DEPLOY_IMAGE_TAG)"
  # En ensayo local el manifiesto lleva ghcr.io/... (el esquema lo exige) y las imágenes se bajan del registro local.
  if [[ "$GT_DEPLOY_PLAIN_HTTP" -eq 0 ]]; then
    [[ "$release_registry" == "$TALLER_REGISTRY" ]] \
      || die "release.json registry ($release_registry) does not match TALLER_REGISTRY ($TALLER_REGISTRY)"
  else
    log "WARNING: rehearsal mode: images are pulled from $TALLER_REGISTRY instead of $release_registry"
  fi

  local index
  for index in 0 1 2; do
    name="${names[$index]}"
    repository="${fields[$((2 + index * 2))]}"
    digest="${fields[$((3 + index * 2))]}"
    [[ "$repository" == "$release_registry/taller-$name" ]] || die "Unexpected repository for $name: $repository"
    [[ "$digest" =~ ^sha256:[a-f0-9]{64}$ ]] || die "Invalid digest for $name"
    pull_repo="$TALLER_REGISTRY${repository#"$release_registry"}"
    refs+=("$pull_repo@$digest")
    digests+=("$digest")
  done

  for index in 0 1 2; do
    log "Verifying cosign signature of ${names[$index]}"
    cosign verify --key "$cosign_pub" --insecure-ignore-tlog=true "${refs[$index]}" >/dev/null 2>&1 \
      || die "No valid cosign signature for ${refs[$index]}. Aborting before touching anything."
  done

  for index in 0 1 2; do
    log "Pulling ${names[$index]} by digest"
    docker pull "${refs[$index]}" >/dev/null || die "docker pull failed for ${refs[$index]}"
  done

  if [[ "$GT_DEPLOY_VERIFY_ONLY" -eq 1 ]]; then
    log "Verification of $GT_DEPLOY_IMAGE_TAG completed (--verify-only: nothing was deployed)"
    return 0
  fi

  # Terminadas las operaciones con credenciales: se restaura la configuración de docker original.
  if [[ "$had_config" -eq 1 ]]; then export DOCKER_CONFIG="$orig_config"; else unset DOCKER_CONFIG; fi

  log "Writing $images_file"
  (
    umask 077
    {
      printf '# Generado por deploy.sh --image-tag %s. No editar a mano.\n' "$GT_DEPLOY_IMAGE_TAG"
      printf 'TALLER_BACKEND_IMAGE=%s\n' "${refs[0]}"
      printf 'TALLER_FRONTEND_IMAGE=%s\n' "${refs[1]}"
      printf 'TALLER_MIGRATE_IMAGE=%s\n' "${refs[2]}"
    } >"$images_file.tmp"
  )
  mv "$images_file.tmp" "$images_file"
  deployment_log="$(dirname "$ENV_FILE")/deployments.log"
  printf '%s start %s backend=%s frontend=%s migrate=%s\n' "$(date -u +'%Y-%m-%dT%H:%M:%SZ')" "$GT_DEPLOY_IMAGE_TAG" \
    "${digests[0]}" "${digests[1]}" "${digests[2]}" >>"$deployment_log"

  # Las lee compose() de lib.sh.
  # shellcheck disable=SC2034
  COMPOSE_FILE="$INSTANCE_COMPOSE_FILE"
  # shellcheck disable=SC2034
  IMAGES_ENV_FILE="$images_file"
  load_images_env_if_enabled

  log "Validating instance compose configuration"
  compose config >/dev/null

  log "Pulling proxy image"
  compose pull proxy
  validate_proxy_config

  log "Starting PostgreSQL"
  compose up -d postgres
  wait_for_container_health postgres 120

  log "Applying Prisma migrations"
  compose run --rm --no-deps migrate

  log "Starting backend and frontend"
  compose up -d --remove-orphans backend frontend
  wait_for_container_health backend 180
  wait_for_container_health frontend 180

  # El proxy se recrea siempre: recarga el Caddyfile y vuelve a resolver las IPs de backend y frontend.
  log "Recreating proxy"
  compose up -d --no-deps --force-recreate proxy
  wait_for_container_health proxy 60

  printf '%s ok %s\n' "$(date -u +'%Y-%m-%dT%H:%M:%SZ')" "$GT_DEPLOY_IMAGE_TAG" >>"$deployment_log"
  log "Deployment of $GT_DEPLOY_IMAGE_TAG completed"
  compose ps
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --env-file)
      [[ $# -ge 2 ]] || die "Missing value for --env-file"
      ENV_FILE="$(resolve_path "$2")"
      shift 2
      ;;
    --image-tag)
      [[ $# -ge 2 ]] || die "Missing value for --image-tag"
      GT_DEPLOY_IMAGE_TAG="$2"
      shift 2
      ;;
    --registry-token-file)
      [[ $# -ge 2 ]] || die "Missing value for --registry-token-file"
      GT_DEPLOY_TOKEN_FILE_ARG="$(resolve_path "$2")"
      shift 2
      ;;
    --cosign-pub)
      [[ $# -ge 2 ]] || die "Missing value for --cosign-pub"
      GT_DEPLOY_COSIGN_PUB_ARG="$(resolve_path "$2")"
      shift 2
      ;;
    --images-env-file)
      [[ $# -ge 2 ]] || die "Missing value for --images-env-file"
      GT_DEPLOY_IMAGES_ENV_ARG="$(resolve_path "$2")"
      shift 2
      ;;
    --allow-test-key)
      GT_DEPLOY_ALLOW_TEST_KEY=1
      shift
      ;;
    --registry-plain-http)
      GT_DEPLOY_PLAIN_HTTP=1
      shift
      ;;
    --verify-only)
      GT_DEPLOY_VERIFY_ONLY=1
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

# Solo lectura desde aquí: el env file (que se carga con `source`) no puede cambiar ninguno de estos valores.
readonly ENV_FILE GT_DEPLOY_IMAGE_TAG GT_DEPLOY_TOKEN_FILE_ARG GT_DEPLOY_COSIGN_PUB_ARG GT_DEPLOY_IMAGES_ENV_ARG \
  GT_DEPLOY_ALLOW_TEST_KEY GT_DEPLOY_PLAIN_HTTP GT_DEPLOY_VERIFY_ONLY

if [[ -n "$GT_DEPLOY_IMAGE_TAG" ]]; then
  deploy_from_images
  exit 0
fi

if [[ -n "$GT_DEPLOY_TOKEN_FILE_ARG$GT_DEPLOY_COSIGN_PUB_ARG$GT_DEPLOY_IMAGES_ENV_ARG" || "$GT_DEPLOY_ALLOW_TEST_KEY" -eq 1 || "$GT_DEPLOY_PLAIN_HTTP" -eq 1 || "$GT_DEPLOY_VERIFY_ONLY" -eq 1 ]]; then
  die "--registry-token-file, --cosign-pub, --images-env-file, --allow-test-key, --registry-plain-http and --verify-only require --image-tag"
fi

require_commands docker git
load_env_file "$ENV_FILE"
require_env_vars POSTGRES_DB POSTGRES_USER POSTGRES_PASSWORD DATABASE_URL JWT_SECRET CORS_ALLOWED_ORIGINS
check_proxy_settings

log "Validating production compose configuration"
compose config >/dev/null

log "Pulling base images"
compose pull postgres proxy
validate_proxy_config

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

# El proxy se recrea siempre: así recarga el Caddyfile (montado desde el checkout, que git sustituye) y vuelve a
# resolver las IPs de backend/frontend. Sin depends_on: si falla, backend y frontend ya están sirviendo.
log "Recreating proxy"
compose up -d --no-deps --force-recreate proxy
wait_for_container_health proxy 60

log "Deployment completed"
compose ps
