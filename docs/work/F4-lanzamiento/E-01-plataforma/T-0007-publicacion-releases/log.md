# T-0007 · Log

> Lo lee la próxima sesión en lugar del historial de la conversación. Telegráfico.

## 2026-12-01 · iteración 1 · opus/high, modo plan

**Resultado:** hecho — mecanismo entregado; publicación real pendiente de los pasos manuales de `docs/architecture/release-chain.md`.

- Rama `feat/T-0007-publicacion-releases` desde `dev`. Plan aprobado: `/Users/sergio/.claude/plans/t-0007-curious-hopper-of-24b774fa-edf1-483e-b331-442bdf9f189b.md`.
- Decisiones del usuario (2026-11-28): nginx en `taller-frontend` (D-079); `/api/health` oculto (D-080); repo privado, runner self-hosted y sin Environment (D-081); gate de CI sin `pnpm test` (D-082).
- Decisiones del orquestador (2026-11-28): firmas sin Rekor (D-083); `release.json` como OCI (D-084); marcadores `CAMBIAR*` rechazados (D-085); amd64 y bases por digest (D-086).

**Cambios**
- `docker/images/{backend,frontend,migrate}.Dockerfile`, `nginx.conf`, `env-check.sh` y `.dockerignore` — imágenes de release.
- `docker-compose.instance.yml` y `.env.instance.example` — compose de instancia sin rutas del repo.
- `apps/backend/src/app.controller.ts` y su spec — `GET /health` con `version`.
- `scripts/release/` — `changelog-notes`, `make-release-json`, `validate-release`, `select-tags`, `verify-release.sh`, `build-images.sh`, `smoke-instance.sh`, `test-migration-chain.sh`, `check-docker-isolation.sh` y sus tests.
- `contracts/platform/release/` — esquema, ejemplo firmado y `test-keys/` (TEST ONLY).
- `.github/workflows/release.yml` — jobs `verify`, `gate`, `publish` y `cleanup`.
- `scripts/production/deploy.sh` (`--image-tag`, `--verify-only`), `rollback.sh --image-tag`, `backup-db.sh` y `restore-db.sh` (`--images-env-file`); tests `deploy-build-mode` y `deploy-image-mode`.
- `.gitignore` — `*.key`, `*.pem`, `*.password` y excepciones de las claves de pruebas.
- Docs: `architecture/release-chain.md` (nuevo), `deployment-vps.md` §12, `deployment-models.md`, `testing.md`, `security.md` (SEC-17, SEC-19), nota en ADR 0004 §4, `README`, `overview.md` y una línea en el skill `release-check`.

**Verificación**
- `node --test scripts/release/*.test.mjs` 65/65; tests de shell en verde; `shellcheck` y `actionlint` limpios.
- `test-migration-chain` desde v0.2.0 y v0.3.2 OK; smoke OK.
- e2e con `registry:2`: deploy; rollback de v0.0.2 a v0.0.1 con `--restore-db`; 9 negativos que abortan sin tocar nada.
- Backend `pnpm build` y spec de `app.controller` 3/3; `generate.mjs --check` OK.
- Stack de instancia en local con login real (201). Imágenes ejecutadas solo emuladas en ARM.
- qa: LISTO.
- security (3 vueltas): vuelta 1 NO APTO (P1 daemon compartido; P2 etiquetas falsificables, builds en el host y clave de pruebas; 11 P3). Vuelta 2 NO APTO (P1 parcial: grupo `docker` del daemon de sistema; 3 P3). Vuelta 3 APTO, todo cerrado.

**Pendiente / riesgos**
- Pasos manuales de `release-chain.md` antes de la primera release: runner `taller-release`, clave cosign, GHCR y cuenta de máquina, `cosign.pub` en repo y VPS, ajustes de Actions, 2FA, deploy key. SEC-17 y SEC-19 siguen abiertos hasta entonces.
- El workflow y GHCR reales no se han probado contra GitHub.
- Riesgo residual del runner: quien tenga escritura en el repo o un administrador del equipo puede firmar (D-081).
- `deploy.sh` no aplica `minFromVersion` ni `revokedKeys`: T-0009 y T-0015.
- Catálogo de versiones en la plataforma: T-0015. Updater: T-0009. Scripts de tenant en imagen: T-0016.
- Deuda de lint del backend: ya falla antes de esta tarea (17 errores) y su `--fix` reescribe ~130 ficheros.

**Cierre**
- Modelo y esfuerzo: opus, esfuerzo high, modo plan. Agentes: backend ×5, qa, security ×3.
- Cierre documental 2026-12-01. Commit y merge pendientes del OK del usuario.
