# scripts/release

Herramientas de la cadena de releases (T-0007). El flujo completo está en `docs/architecture/release-chain.md`.

| Script | Para qué |
|---|---|
| `changelog-notes.mjs` | Notas públicas de una versión desde `CHANGELOG.md` (sin Interno). |
| `make-release-json.mjs` | Genera `release.json` (canónico, con `\n` final). Es lo que se firma, byte a byte. |
| `validate-release.mjs` | Valida un `release.json` contra `contracts/platform/release/release.schema.json`. |
| `verify-release.sh` | Verifica firma (openssl) y esquema; rechaza la clave de pruebas (huella fija en el script) y toda clave que no sea P-256 canónica. |
| `select-tags.mjs` | Tags de partida para la prueba de migraciones (N-2 y anterior). |
| `test-migration-chain.sh` | Migra un Postgres desechable desde un tag y luego con las migraciones actuales. |
| `build-images.sh` | Construye las tres imágenes (linux/amd64) en el daemon local; `--iid-dir` guarda el ID de cada una. |
| `check-docker-isolation.sh` | Aborta si el daemon de Docker no es exclusivo del runner (rootless o `TALLER_RUNNER_DOCKER_ISOLATED=1`). |
| `smoke-instance.sh` | Levanta `docker-compose.instance.yml` desechable y comprueba la instancia. |

Tests: `node --test scripts/release/*.test.mjs` (con el glob: Node 24 ya no acepta el directorio) y los `scripts/release/*.test.sh` (`build-images`, `check-docker-isolation`, `test-migration-chain`).

## `release-meta.json`

Datos de la serie que no salen del tag. Se revisan **en la tarea que cambia el contrato o la compatibilidad**:

- `contractVersion`: versión del contrato plataforma-instancia (`contracts/platform/v1` = 1). Sube solo con un `/v2` (ver `docs/architecture/platform-contract.md`).
- `minFromVersion`: la versión más antigua desde la que se puede actualizar directamente a esta serie (`vX.Y.Z`). Súbela cuando se retire una migración o un paso intermedio obligatorio. Debe ser <= la versión que se publica; el workflow y `make-release-json.mjs` fallan si no lo es.
