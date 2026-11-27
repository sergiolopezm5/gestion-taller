# Claves de PRUEBAS (TEST ONLY)

Par Ed25519 público para los tests y las fixtures del contrato v1 (`kid: test-only-1`).
La privada está en el repositorio a propósito: **no es un secreto y no se usa nunca en producción ni en el llavero real** (`contracts/platform/keyring.json`).
El llavero de producción empieza vacío; la clave real se genera con `pnpm signing:generate` y no entra en el árbol.
