# release.json: contrato del manifiesto de versión

Lo genera `scripts/release/make-release-json.mjs` en el workflow de release (`.github/workflows/release.yml`), lo firma `cosign sign-blob` y se publica como `release.json` + `release.json.sig` (GitHub Release y artefacto OCI `taller-release:<tag>`). Flujo completo: `docs/architecture/release-chain.md`.

- `release.schema.json`: JSON Schema (draft 2020-12). `additionalProperties: false` en todos los objetos. Lo valida `scripts/release/validate-release.mjs` (sin dependencias), que además comprueba semver, `minFromVersion <= version` y que cada `repository` sea `<registry>/taller-<nombre>`.
- `release.example.json` y `release.example.json.sig`: ejemplo canónico firmado con la **clave de pruebas**. Lo usan los tests.
- `cosign.pub`: la clave pública **real** (la pone el usuario, ver `release-chain.md`). Mientras no exista, el workflow de publicación se detiene.
- `test-keys/`: clave de pruebas, **TEST ONLY**.

La firma va sobre los **bytes exactos** del fichero (JSON con 2 espacios y `\n` final). No lo reformatees después de firmar. La firma es ECDSA P-256 sobre SHA-256 en base64 (ASN.1 DER); se verifica con `scripts/release/verify-release.sh`, que usa openssl y no necesita cosign.

Regenerar el ejemplo y su firma (solo si cambia el esquema):

```bash
# con un CHANGELOG de ejemplo en $CL (secciones de la v0.4.0) y digests de relleno
node scripts/release/make-release-json.mjs --version v0.4.0 --registry ghcr.io/example-owner \
  --backend-digest sha256:$(printf 'a%.0s' {1..64}) --frontend-digest sha256:$(printf 'b%.0s' {1..64}) \
  --migrate-digest sha256:$(printf 'c%.0s' {1..64}) --changelog "$CL" --output contracts/platform/release/release.example.json
cd contracts/platform/release
COSIGN_PASSWORD= cosign sign-blob --key test-keys/cosign-test.key --tlog-upload=false --use-signing-config=false \
  --new-bundle-format=false --output-signature release.example.json.sig --yes release.example.json   # cosign v3.1.6
```
