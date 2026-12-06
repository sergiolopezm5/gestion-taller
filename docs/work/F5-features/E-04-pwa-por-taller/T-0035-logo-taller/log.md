# T-0035 · log

> Lo lee la próxima sesión en lugar del historial de la conversación. Telegráfico. Máx. ~40 líneas por iteración.

## 2026-12-05 · iteración 1 · opus/high (plan)

**Resultado:** hecho — logo del taller en Ajustes > Empresa, derivados en BD y logo en la barra y la TV. Security: NO APTO (sharp 0.34.5) → APTO tras la vuelta 1.

**Cambios**
- `apps/backend/prisma/migrations/20261205130000_tenant_branding/` — tabla `TenantBranding` (1:1 con tenant, creada de forma perezosa; clave pública, nombre corto, `logoVersion`, logo e iconos en `bytea`).
- `apps/backend/src/settings/` — `branding.service.ts`, `public-pwa.controller.ts`, `logo-upload-errors.filter.ts`, `dto/update-branding.dto.ts`, `lib/{logo,sharp,serial-queue,rate-limiters,lru}.ts`, `testing/*`; `settings.controller.ts` y `settings.module.ts`.
- `apps/backend/src/display-screens/` — `display-screens.service.ts` y `display-screens.controller.ts` (`GET /display/:token/logo.png`; `authenticate()` compartido con `today`).
- `apps/frontend/src/shared/lib/app-branding.ts` (+ test) — marca y nombre de la app.
- `apps/frontend/src/features/settings/` — `hooks/use-tenant-branding.ts`, `components/company-logo-card.tsx`, `model/types.ts`, `api/settings-api.ts`, `pages/settings-empresa-page.tsx`.
- `apps/frontend/src/shared/ui/app-shell/sidebar.tsx` — logo en Brand (plegada, desplegada y móvil).
- `apps/frontend/src/features/tv/pages/tv-page.tsx` — logo en la cabecera (`resolveApiAssetUrl`).
- `apps/backend/package.json`, `pnpm-lock.yaml` — `sharp` 0.35.6, `multer`.
- `docs/` — `_generated/*`, `architecture/security.md` (SEC-10, SEC-36, SEC-37), `product/features.md` (F-PWA), `decisions/LOG.md` (D-271 a D-276), `work/INDEX.md`, README de la épica, `prompt.md`, `STATUS.md`.
- `CHANGELOG.md` — Novedades.

**Decisiones**
- `GET /settings/appearance` devuelve `branding.hasLogo` además de lo del spec — `logoVersion` sube también al borrar, no sirve para saber si hay logo (D-271).
- multer con `parts: 2` (no 1), `fields: 0`, `files: 1` — con busboy 1.6 `parts: 1` rechaza la subida válida (D-272).
- `sharp` 0.35.6 (no 0.34.x: 0.34.5 tenía 3 avisos high de libvips/libheif/librsvg) con lista blanca global de cargadores de libvips y envoltorio único `settings/lib/sharp.ts` (cambio de export default en 0.35). Defensa en profundidad de SEC-36; un JPEG Ultra HDR da 422 (D-273).
- Limitador de la TV reescrito como `TokenRateLimiter` (base `FixedWindowLimiter`, compartida con `PublicPwaRateLimiter`): mapa acotado, expulsa caducadas y luego más antiguas, sin `clear()`, clave = hash del token (las rutas pueden ser enormes) (D-274).
- `PATCH /settings/branding` sin `appShortName` no cambia nada; `null`, vacío o solo espacios lo borran; se rechazan caracteres `\p{Cc}\p{Cf}` (D-275).
- `Cross-Origin-Resource-Policy: same-origin` en los logos, decisión del usuario. En Docker local y `pnpm dev` (front y API en orígenes distintos) la barra y la TV no muestran el logo; en producción (Caddy, mismo origen) sí. Lo resuelve el proxy `/api` de Vite de T-0036 (D-276).

**Verificación**
- `pnpm build` backend ✅ · jest `settings` + `display-screens` 10 suites / 137 tests ✅.
- Suite completa backend: 6 suites / 21 tests en rojo, idénticos en HEAD (worktree aparte). Ajenos a T-0035.
- Frontend: `pnpm build` ✅ · Vitest 143/143 ✅.
- `node scripts/docs/generate.mjs --check` ✅.
- Docker: `apps/backend/Dockerfile` y `docker/images/backend.Dockerfile` build ✅ con sharp 0.35.6 dentro.
- Stack local: migración aplicada; subida real → `logoVersion` 1; logo público PNG con `immutable`, `nosniff` y CORP; 415 con no-imagen; 404 `no-store` con clave inexistente.
- `security`: NO APTO (sharp 0.34.5) → APTO tras la vuelta 1.

**Incidencias**
- El agente backend ejecutó `pnpm lint` (lleva `--fix`) y reformateó 131 ficheros ajenos. Revertidos con permiso del usuario (solo formato, verificado).
- El store de pnpm del usuario es de root (EACCES). `node_modules` del backend recreado con un store temporal.

**Pendiente / riesgos**
- SEC-36: tope de cola y límite por tenant del semáforo de `sharp`.
- LRU del logo de la TV (SEC-37): lee el `bytea` sin caché.
- Logo no visible en dev (CORP, D-276) hasta T-0036.
- Store de pnpm del usuario: `chown` + `pnpm install`.
- `pnpm lint` del backend lleva `--fix` (riesgo para agentes; deuda en STATUS).
- Commit y merge: los hace el usuario.
