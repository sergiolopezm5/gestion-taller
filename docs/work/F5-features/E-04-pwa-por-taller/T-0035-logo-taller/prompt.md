---
id: T-0035
titulo: Subir el logo del taller y usarlo en la app y en la TV
fase: F5-features
tipo: feature
feature: F-PWA
prioridad: P2
estado: preparado
creado: 2026-12-05
epica: E-04
lanzar:
  modelo: opus
  esfuerzo: high
  modo: plan
  comando: claude --model opus --effort high --permission-mode plan
agentes: [backend, frontend, qa, security]
rama: feat/T-0035-logo-taller
depende_de: [T-0034]
---

# T-0035 · Logo del taller

## Cómo lanzarlo

`claude --model opus --effort high --permission-mode plan` desde la raíz del repo y escribe `/ejecutar T-0035`.
¿Por qué esta configuración? Full-stack con schema, subida de ficheros y un endpoint público: toca seguridad y tenant, así que opus en modo plan y `security` al final.

## Objetivo

ADMIN y SA suben, cambian y quitan el logo del taller en Ajustes > Empresa. El servidor lo valida, lo re-codifica con `sharp` y guarda en la BD el logo y los iconos derivados que usará la PWA (T-0036). El logo sale en la barra de la app y en la cabecera de la TV. Sin logo, todo queda como hoy (D-238, D-245). El manifiesto, el service worker y «Instalar app» **no** van aquí.

## Contexto mínimo (leer solo esto)

- `docs/work/F5-features/E-04-pwa-por-taller/spec.md` §4.3 (logo), §5.1 (modelo), §5.2 (endpoints y defensas), §5.4 (subida y derivados), §5.5 (marca en el front) y §10 «T-0035». **Es el contrato: si el prompt y el spec difieren, manda el spec.**
- `docs/decisions/0008-pwa-por-taller.md` y las decisiones D-245, D-246, D-248, D-250, D-252 a D-254 y D-268 (`docs/decisions/LOG.md`)
- `docs/architecture/security.md`: SEC-10 (mitad que cierra D-254), SEC-36 y SEC-37
- `apps/backend/src/assistant/assistant.controller.ts:56` (`AUDIO_UPLOAD_OPTIONS`, patrón de multer en memoria) y `apps/backend/src/assistant/lib/audio.ts` (validación de firma antes de procesar)
- `apps/backend/src/settings/settings.controller.ts:17-41` (`@Roles('ADMIN')` de clase; `appearance` con `@Roles()` abierto) y `settings/dto/update-tenant-settings.dto.ts:143` (`companyLogoUrl`)
- `apps/backend/src/display-screens/display-screens.service.ts:114-131` (la TV lee `companyLogoUrl`; `getTodayForToken` y su limitador, ~:179)
- `apps/frontend/src/features/settings/pages/settings-empresa-page.tsx:65-97,228` (campo «URL del logotipo» que sale) y `settings/api/settings-api.ts:17`
- `apps/frontend/src/shared/ui/app-shell/sidebar.tsx:35,281,341` (`Brand`: plegada, desplegada y cajón móvil) y `features/tv/pages/tv-page.tsx:120`
- `docker/images/backend.Dockerfile:22` (`--ignore-scripts`) y `apps/backend/Dockerfile`; `docker/proxy/caddy/common.caddy:53` (lista HTTP de la TV)

## Requisitos / criterios de aceptación

Los de `spec.md` §10 «T-0035». En resumen, todos verificables:

- [ ] Migración **aditiva** con `TenantBranding` (§5.1, `appKey` de 24 caracteres base64url, creada de forma perezosa) y `prisma generate`. Siempre con `select` explícito: nunca se leen los `Bytes` salvo en el endpoint del fichero.
- [ ] `PUT /settings/logo` (multipart, campo `logo`), `DELETE /settings/logo` y `PATCH /settings/branding` (`appShortName` ≤ 12) con `@Roles(Role.ADMIN)`: R, AD y M reciben 403; SA puede. `tenantId` solo de `@TenantId()`.
- [ ] Validación y re-codificación según §5.4: PNG, JPEG y WebP, ≤ 2 MB, 128–4096 px, tipo + firma + `metadata().format` coherentes **antes de decodificar**, una sola decodificación a ≤ 1024 px, `limitInputPixels`, `timeout` de 10 s, primer fotograma, sin EXIF, XMP, ICC ni `tEXt`, semáforo de 1 y 10 subidas por hora y usuario. Errores: 415, 413, 422 (sin mensaje de libvips en el log).
- [ ] Derivados con el tamaño exacto de §5.4 (logo ≤ 512, iconos 192 y 512, maskable 512 y Apple 180 opacos sobre `#FFFFFF`, favicon 32) guardados en **una sola** escritura con `logoVersion + 1`.
- [ ] `GET /settings/appearance` devuelve `branding: { appKey, appName, appShortName, logoVersion }` (D-248, D-250).
- [ ] `GET /public/pwa/:key/logo.png` público con las defensas del §5.2: regex de la clave antes de la BD, **404 idéntico** (clave mala, inexistente o sin logo), limitador de 120/min por IP con mapa acotado, `nosniff`, `Cross-Origin-Resource-Policy`, `X-Robots-Tag`, caché versionada y LRU. Los iconos y el manifiesto públicos son de T-0036.
- [ ] TV: `GET /display/:token/logo.png` con la misma comprobación de token y el mismo limitador que `today`, `Cache-Control: private, max-age=86400`; `shop.logoUrl` apunta a ella. Sin logo subido, `companyLogoUrl` solo como respaldo si es `https:` (D-254). Comprobar si hay que ampliar la lista HTTP de la TV en `common.caddy:53` (`/api/display/*` ya la cubre) y su test `docker/images/nginx-routes.test.sh`.
- [ ] `companyLogoUrl` sale de `UpdateTenantSettingsDto` y de la UI; se pone a `null` al subir un logo; un `PUT /settings` que la envíe no la cambia.
- [ ] Front: en Ajustes > Empresa, subir con vista previa, «Quitar logo» con confirmación y «Nombre corto de la app»; sin el campo «URL del logotipo». El logo sale en `Brand` (plegada, desplegada y móvil); sin logo, como hoy. Solo tokens semánticos y componentes compartidos (regla 4), claves de `query-keys.ts` y `httpRequest()` (regla 5).
- [ ] `sharp` con **versión fijada** (≥ 0.33, sin `^`) en `apps/backend/package.json`, **sin** añadirlo a `onlyBuiltDependencies`; funciona con `--ignore-scripts`.
- [ ] Tests (§10): formatos válidos y rechazados (SVG, PDF renombrado, tipo que no casa), 2 MB + 1, 100×100, 5000×10, bomba de descompresión, PNG truncado, multipart con dos partes, 11.ª subida, dos subidas simultáneas, EXIF/ICC/`tEXt` eliminados, aislamiento entre tenants (A no toca ni lee el logo de B), 404 idéntico del público, token de la TV revocado, `companyLogoUrl` `http:` o `javascript:` → `logoUrl: null`. Vitest de la validación del nombre corto y de la lógica pura del front.
- [ ] Docs: `node scripts/docs/generate.mjs`; filas de F-PWA en `features.md`; SEC-36 y SEC-37 actualizadas con lo implementado.
- [ ] Changelog: «Ajustes > Empresa: el taller puede subir su logo, que aparece en la app y en la TV.»

## Fuera de alcance

- Manifiesto, iconos públicos (`/public/pwa/:key/icons/*`), service worker, «Instalar app», `index.html` y favicon (T-0036), y push (T-0037, T-0038).
- Logo en documentos (OR, presupuesto y factura): previsto, no existen todavía.
- Rotación de `appKey` (script de soporte, T-0036).
- Corregir el `GET /me` duplicado (anotado en el log de T-0034).

## Decisiones abiertas (preguntar al usuario antes de implementar)

- Ninguna: el spec las cierra (D-245 a D-254, D-268).

## Plan sugerido por agente

1. **backend**: migración, `lib/logo.ts` (validación y derivados), endpoints de `/settings`, público `logo.png` y TV, limitadores, `sharp` en las dos imágenes Docker, tests de jest.
2. **frontend**: Ajustes > Empresa (subir, quitar, nombre corto), `Brand` de la barra y cabecera de la TV; tests de lógica pura.
3. **qa**: fixtures con `sharp`, casos hostiles del §10, aislamiento entre tenants y regresión de `settings` y `display-screens`.
4. **security**: revisa SEC-10, SEC-36 y SEC-37 sobre el diff y el 404 idéntico del endpoint público.

## Verificación

```bash
cd apps/backend && pnpm exec prisma migrate dev --name tenant_branding && pnpm exec prisma generate
cd apps/backend && pnpm build && pnpm test -- settings display-screens branding logo
cd apps/frontend && pnpm build && pnpm test
cd /Users/sergio/Code/gestion-taller && node scripts/docs/generate.mjs --check
docker build -f apps/backend/Dockerfile apps/backend && docker build -f docker/images/backend.Dockerfile .
# Docker local: subir un PNG real en Ajustes > Empresa, ver el logo en la barra y en /tv/<token>; quitar el logo
curl -s -o /dev/null -w "%{http_code}\n" http://localhost:3000/public/pwa/clave-que-no-existe/logo.png   # 404
```
