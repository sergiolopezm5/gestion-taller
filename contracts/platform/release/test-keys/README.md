# Clave de PRUEBAS de cosign (TEST ONLY)

Par ECDSA P-256 generado con `COSIGN_PASSWORD= cosign generate-key-pair --output-key-prefix cosign-test` (contraseña vacía).
La privada (`cosign-test.key`) está en el repositorio **a propósito**: **no es un secreto y no se usa nunca para publicar una versión real**.

- Firma `release.example.json.sig` y los ficheros de los tests.
- `scripts/release/verify-release.sh` y `deploy.sh --image-tag` la **rechazan** por su huella SHA-256 salvo con `--allow-test-key` (mismo patrón que la clave `test-only-1` del contrato v1).
- La clave real se genera en el sobremesa del release y su privada **no entra en el repositorio** (`docs/architecture/release-chain.md`).
