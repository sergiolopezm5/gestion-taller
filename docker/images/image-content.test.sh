#!/usr/bin/env bash
# Comprueba el contenido de las imágenes de release: sin .env, sin claves, sin .git ni docs,
# usuario no root, etiquetas OCI y un historial sin secretos.
# Uso: image-content.test.sh <backend-img> <frontend-img> <migrate-img>
set -euo pipefail
[ $# -eq 3 ] || { echo "Uso: $0 <backend-img> <frontend-img> <migrate-img>" >&2; exit 2; }

fails=0
ok() { echo "OK   $*"; }
ko() { echo "FAIL $*"; fails=$((fails + 1)); }

for img in "$@"; do
  echo "== $img"
  user="$(docker inspect -f '{{.Config.User}}' "$img")"
  case "$user" in ''|0|root|0:*|root:*) ko "usuario root ($user)" ;; *) ok "usuario $user" ;; esac
  # Con el usuario efectivo de la imagen (el ENTRYPOINT se anula para no depender de env-check).
  uid="$(docker run --rm --platform linux/amd64 --entrypoint id "$img" -u 2>/dev/null)"
  if [ "$uid" != "0" ]; then ok "uid efectivo $uid"; else ko "uid efectivo 0"; fi

  # El código y los estáticos son de root: el usuario de ejecución no puede modificarlos (sin --chown en los COPY).
  owned="$(docker run --rm --platform linux/amd64 --entrypoint sh "$img" -c 'u=$(id -u); find /app /usr/share/nginx/html -xdev -user "$u" 2>/dev/null | head -3' || true)"
  if [ -z "$owned" ]; then ok "código y estáticos no pertenecen al usuario de ejecución"; else ko "ficheros del usuario de ejecución: $owned"; fi
  writable="$(docker run --rm --platform linux/amd64 --entrypoint sh "$img" -c 'for d in /app /usr/share/nginx/html; do [ -d "$d" ] && [ -w "$d" ] && echo "$d"; done; true')"
  if [ -z "$writable" ]; then ok "directorios de código no escribibles"; else ko "escribibles por el usuario de ejecución: $writable"; fi

  for label in version revision source created; do
    v="$(docker inspect -f "{{ index .Config.Labels \"org.opencontainers.image.$label\" }}" "$img")"
    # revision/source/created vacíos son normales en un build local sin build-args; la etiqueta debe existir.
    keys="$(docker inspect -f '{{ range $k, $_ := .Config.Labels }}{{ $k }} {{ end }}' "$img")"
    case " $keys " in *" org.opencontainers.image.$label "*) ok "etiqueta $label='${v}'" ;; *) ko "falta etiqueta $label" ;; esac
  done

  found="$(docker run --rm --platform linux/amd64 --entrypoint find "$img" / -xdev \
    \( -name '.env' -o -name '.env.*' -o -name '*.env' -o -name '*.key' -o -name '*.pem' -o -name 'cosign*' \
       -o -name '.git' -o -name '.gitignore' -o -name 'id_rsa*' -o -name '.npmrc' \) \
    -not -path '/proc/*' -not -path '/sys/*' -not -path '*/node_modules/*' -not -path '/etc/ssl*' -not -path '/usr/lib/ssl*' \
    -not -path '/usr/share/ca-certificates/*' -not -path '/etc/ca-certificates/*' -not -path '/usr/lib/ssl/*' 2>/dev/null || true)"
  if [ -z "$found" ]; then ok "sin .env/claves/.git fuera de node_modules"; else ko "ficheros sospechosos: $found"; fi

  nm="$(docker run --rm --platform linux/amd64 --entrypoint find "$img" / -xdev -path '*/node_modules/*' \
    \( -name '.env' -o -name '.env.*' -o -name 'cosign*' -o -name '*.key' \) 2>/dev/null | head -5 || true)"
  if [ -z "$nm" ]; then ok "sin .env/claves dentro de node_modules"; else ko "en node_modules: $nm"; fi

  docsdir="$(docker run --rm --platform linux/amd64 --entrypoint find "$img" / -xdev -maxdepth 3 \
    \( -name docs -o -name backups -o -name legacy -o -name .pnpm-store \) -not -path '*/node_modules/*' \
    -not -path '/usr/share/*' -not -path '/usr/lib/*' -not -path '/var/backups' 2>/dev/null || true)"
  if [ -z "$docsdir" ]; then ok "sin docs/backups/legacy"; else ko "directorios no deseados: $docsdir"; fi

  hist="$(docker history --no-trunc --format '{{.CreatedBy}}' "$img")"
  if printf '%s' "$hist" | grep -Eiq '(secret|password|passwd|token|api_key|private|JWT_SECRET|DATABASE_URL=postgres)'; then
    ko "docker history menciona algo sensible:"; printf '%s' "$hist" | grep -Ei '(secret|password|passwd|token|api_key|private|JWT_SECRET|DATABASE_URL=postgres)' | cut -c1-200
  else ok "docker history sin secretos"; fi
  env_dump="$(docker inspect -f '{{ range .Config.Env }}{{ println . }}{{ end }}' "$img")"
  if printf '%s' "$env_dump" | grep -Eiq '(secret|password|token|key)='; then ko "ENV sensible en la config"; else ok "ENV sin secretos"; fi
done

[ "$fails" -eq 0 ] || { echo "$fails comprobaciones fallidas" >&2; exit 1; }
echo "OK: imágenes limpias"
