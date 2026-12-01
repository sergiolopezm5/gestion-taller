#!/usr/bin/env bash
# Verifica un release.json firmado: firma (openssl) y esquema. No depende del CI ni de cosign.
#
# Uso: verify-release.sh <release.json> <release.json.sig> <cosign.pub> [--allow-test-key]
#
# La firma de `cosign sign-blob --key` con una clave ECDSA P-256 es ASN.1 DER sobre el SHA-256 de los
# bytes del fichero, en base64. Por eso basta `openssl dgst -sha256 -verify`. Esta es la referencia de
# formato para quien verifique releases (plataforma, updater, deploy.sh).
#
# Rechaza la clave de pruebas (contracts/platform/release/test-keys/cosign-test.pub, su privada está en
# el repo; se reconoce por su huella fija, que va en este script) salvo con --allow-test-key, que solo deben
# usar los tests. Rechaza siempre una clave que no sea P-256 con curva con nombre (DER de 91 bytes).
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

fail() { echo "ERROR: $*" >&2; exit 1; }

allow_test_key=0
positional=()
for arg in "$@"; do
  case "$arg" in
    --allow-test-key) allow_test_key=1 ;;
    -h|--help) sed -n '2,13p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'; exit 0 ;;
    --*) fail "Opción desconocida: $arg" ;;
    *) positional+=("$arg") ;;
  esac
done
[ "${#positional[@]}" -eq 3 ] || fail "Uso: verify-release.sh <release.json> <release.json.sig> <cosign.pub> [--allow-test-key]"
release="${positional[0]}"; sig="${positional[1]}"; pub="${positional[2]}"

command -v openssl >/dev/null || fail "Falta openssl"
command -v node >/dev/null || fail "Falta node (para validar el esquema)"
for f in "$release" "$sig" "$pub"; do
  [ -f "$f" ] || fail "No existe el fichero: $f"
done

# Huella (SHA-256 del DER de la clave pública) de contracts/platform/release/test-keys/cosign-test.pub, FIJADA aquí:
# no se calcula leyendo el repo, así que funciona aunque el script se copie sin test-keys/.
TEST_KEY_FINGERPRINT="2679d430d7d9b69701d399dab123a0f81bfeda69b44d44b75729c54f97d02a60"
# SHA-256 de una entrada vacía: lo que sale si openssl no produce nada.
EMPTY_SHA256="e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
# DER de una clave pública P-256 con curva con nombre y punto sin comprimir: 91 bytes, con esta cabecera.
P256_DER_PREFIX="3059301306072a8648ce3d020106082a8648ce3d03010703420004"

# Canonicaliza la clave (DER de SubjectPublicKeyInfo), exige P-256 con curva con nombre y imprime su huella.
# Una clave con parámetros EC explícitos tendría otra huella con la misma clave, y se rechaza.
canonical_fingerprint() {
  local der size hex
  der="$tmp/pub.der"
  openssl pkey -pubin -in "$1" -outform DER -out "$der" 2>/dev/null || return 1
  size="$(wc -c <"$der" | tr -d '[:space:]')"
  [ "$size" = "91" ] || return 1
  hex="$(od -An -v -tx1 "$der" | tr -d '[:space:]')"
  case "$hex" in "$P256_DER_PREFIX"*) ;; *) return 1 ;; esac
  openssl dgst -sha256 "$der" | awk '{print $NF}'
}

tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

fp="$(canonical_fingerprint "$pub")" || fail "La clave pública no es una clave P-256 (curva con nombre, 91 bytes de DER): $pub"
[[ "$fp" =~ ^[a-f0-9]{64}$ ]] && [ "$fp" != "$EMPTY_SHA256" ] || fail "No se pudo calcular la huella de la clave pública: $pub"
if [ "$allow_test_key" -eq 0 ] && [ "$fp" = "$TEST_KEY_FINGERPRINT" ]; then
  fail "La clave pública es la clave de PRUEBAS (TEST ONLY): su privada está en el repositorio. Usa la clave real o --allow-test-key solo en tests."
fi

openssl base64 -d -A -in "$sig" -out "$tmp/sig.bin" 2>/dev/null || fail "La firma no es base64 válido: $sig"
if ! openssl dgst -sha256 -verify "$pub" -signature "$tmp/sig.bin" "$release" >/dev/null 2>&1; then
  fail "La firma NO corresponde a $release con la clave $pub (fichero alterado, firma ajena o clave equivocada)"
fi

node "$SCRIPT_DIR/validate-release.mjs" "$release" || fail "La firma es válida pero el esquema no"
echo "OK: firma válida (clave sha256:${fp}) y esquema correcto"
