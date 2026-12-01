#!/bin/sh
# Rechaza el arranque si alguna variable conserva un marcador: un valor que empieza por `cambiar` (sin distinguir
# mayúsculas) o que CONTIENE `CAMBIAR_` en mayúsculas (p. ej. postgresql://u:CAMBIAR_x@h/db).
# Solo imprime el NOMBRE de la variable, nunca su valor.
set -eu

bad=""
for name in $(env | sed -n 's/^\([A-Za-z_][A-Za-z0-9_]*\)=.*/\1/p'); do
  value=$(printenv "$name" || true)
  case $(printf '%s' "$value" | tr '[:upper:]' '[:lower:]') in
    cambiar*) bad="$bad $name"; continue ;;
  esac
  case "$value" in
    *CAMBIAR_*) bad="$bad $name" ;;
  esac
done

if [ -n "$bad" ]; then
  echo "ERROR: estas variables siguen con un valor CAMBIAR*, defínelas antes de arrancar:$bad" >&2
  exit 1
fi

exec "$@"
