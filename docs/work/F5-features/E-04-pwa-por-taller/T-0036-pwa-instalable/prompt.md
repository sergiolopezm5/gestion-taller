---
id: T-0036
titulo: Hacer la app instalable como PWA con el nombre y el logo del taller
fase: F5-features
tipo: feature
feature: F-PWA
prioridad: P2
estado: preparado
creado: 2026-12-06
epica: E-04
lanzar:
  modelo: opus
  esfuerzo: high
  modo: plan
  comando: claude --model opus --effort high --permission-mode plan
agentes: [backend, frontend, qa, security]
rama: feat/T-0036-pwa-instalable
depende_de: [T-0035]
---

# T-0036 · PWA instalable por taller

## Cómo lanzarlo

`claude --model opus --effort high --permission-mode plan` desde la raíz del repo y escribe `/ejecutar T-0036`.
¿Por qué esta configuración? Full-stack con endpoint público, service worker de alcance `/` y cabeceras de caché en tres servidores (`server.cjs`, nginx y Caddy): un fallo aquí deja a todos los talleres con la app vieja o rota, así que opus en modo plan y `security` al final.

## Objetivo

Con la sesión iniciada, el menú de usuario ofrece «Instalar app»: en Chrome y Edge con el aviso del navegador, en iPhone con los pasos de «Añadir a pantalla de inicio». La app instalada lleva el nombre y el icono del taller del usuario, abre a pantalla completa, avisa cuando hay versión nueva y muestra una pantalla propia sin conexión. El login sigue siendo genérico en el navegador (D-237); solo la PWA instalada, con la marca guardada, muestra el logo y el nombre en el login. La cámara queda permitida en el proxy (D-240). Los avisos push **no** van aquí (T-0037 y T-0038).

## Ya hecho en T-0035 (reutilizar, no repetir)

- `TenantBranding`, `GET /settings/appearance` con `branding` (`appKey`, `appName`, `appShortName`, `logoVersion` y `hasLogo`, D-271), `GET /public/pwa/:key/logo.png`, `PublicPwaRateLimiter` (120/min por IP, mapa acotado), LRU de `bytea`, 404 idéntico y las cabeceras `nosniff`, CORP y `X-Robots-Tag` (`settings/public-pwa.controller.ts`, `settings/lib/{rate-limiters,lru}.ts`, `settings/branding.service.ts`).
- Front: `shared/lib/app-branding.ts` (`APP_KEY_PATTERN`, `buildLogoUrl`, `resolveApiAssetUrl`) y `features/settings/hooks/use-tenant-branding.ts`.
- Los iconos derivados ya están en la BD (192, 512, maskable, Apple 180 y favicon 32).

## Contexto mínimo (leer solo esto)

- `docs/work/F5-features/E-04-pwa-por-taller/spec.md` §4.1 y §4.2 (flujo de instalación y login de la PWA), §5.2 y §5.3 (endpoints públicos y manifiesto), §5.5 (enlaces del `<head>`), §7 (service worker, cabeceras, proxy y modo app), §8 y §9 (LAN e iPhone) y §10 «T-0036». **Es el contrato: si el prompt y el spec difieren, manda el spec.**
- `docs/decisions/0008-pwa-por-taller.md` y D-237, D-240, D-245, D-247, D-249 a D-251, D-255, D-264 y D-276 (`docs/decisions/LOG.md`); `docs/architecture/security.md`: SEC-37, SEC-41 y SEC-43
- `apps/backend/src/settings/public-pwa.controller.ts:14-70` (aquí se añaden manifiesto e iconos con las mismas defensas) y `settings/branding.service.ts`
- `apps/backend/prisma/scripts/set-tenant-features.ts` y `apps/backend/package.json:20-21` (patrón de scripts `tenant:*`; el nuevo es `tenant:app-key`)
- `apps/frontend/index.html:1-9` (`lang`, título y favicon de Vite), `apps/frontend/src/main.tsx` (registro del SW) y `apps/frontend/public/` (solo `vite.svg`; los iconos por defecto van en `public/icons/`)
- `apps/frontend/src/shared/ui/app-shell/topbar.tsx:~140` (menú de usuario con «Cerrar sesión», `DropdownMenu`) y `apps/frontend/src/app/router.tsx:78-128` (rutas; `/login` en :128; añadir `/cuenta/app`)
- `apps/frontend/server.cjs:10,29` (`contentTypes` y `sendFile`) y `server.test.cjs`; `docker/images/nginx.conf:39-60` y `nginx-routes.test.sh`
- `docker/proxy/caddy/common.caddy:11,13,53` (`Permissions-Policy`, CSP Report-Only y lista HTTP de la TV con `/vite.svg`) y la config en línea del compose de instancia (D-176, con su `--check`)
- `apps/frontend/vite.config.ts` (sin `server.proxy`; hay que añadirlo, D-276)

## Requisitos / criterios de aceptación

Los de `spec.md` §10 «T-0036». En resumen, todos verificables:

- [ ] `GET /public/pwa/:key/manifest.webmanifest` con exactamente las claves de §5.3 (`id` = `/app/<TenantBranding.id>`, `start_url` con `k`, `scope: /`, `display: standalone`, `short_name` derivado, `theme_color` = `brandColor` válido o `#2575FF`, iconos con `?v=`); `Content-Type: application/manifest+json`, `ETag` y 304. El JSON **no** contiene `tenantId`, CIF, correo, teléfono ni dirección (test). Sin logo, los `src` apuntan a `/icons/default-*.png`.
- [ ] `GET /public/pwa/:key/icons/:file` con `:file` ∈ {`icon-192.png`, `icon-512.png`, `maskable-512.png`, `apple-touch-icon.png`, `favicon-32.png`}; cualquier otro → 404. Caché `immutable` solo si `v` es la actual; si no, `max-age=300`. Mismo 404 idéntico, limitador, `nosniff` y LRU que `logo.png` (clave mal formada: 404 sin tocar la BD, con spy de Prisma).
- [ ] `pnpm tenant:app-key --rotate <tenantId>` (script de soporte, D-247); aviso de que las PWA instaladas pierden el icono hasta abrirse.
- [ ] Front, §5.5 y D-251: `link[rel=manifest]`, `apple-touch-icon`, metas de Apple, `theme-color` y favicon del taller **solo con sesión** (o en modo app con marca guardada); `index.html` con `lang="es"`, título «Gestión Taller», favicon genérico y **sin** manifiesto; iconos por defecto en `public/icons/` (`default-32`, `default-192`, `default-512`, `default-maskable-512`, `default-apple-180`, `badge-72`) y `vite.svg` retirado (actualizar `common.caddy:53`, `nginx-routes.test.sh` y `deployment-vps.md` §10 si lo nombran).
- [ ] «Instalar app» en el menú de usuario y en `/cuenta/app` («App y avisos», todos los roles, entrada propia en el menú; T-0038 añadirá los avisos), según §4.1: `beforeinstallprompt` en Chrome y Edge, diálogo de tres pasos en iOS (con la nota de iOS 16.4), oculto en modo app, tras `appinstalled` o sin contexto seguro. Lógica pura `installMode(env)` → `'prompt' | 'ios-steps' | 'installed' | 'unavailable'` con Vitest.
- [ ] Arranque con `?k=` (§4.2): solo en modo app y con `APP_KEY_PATTERN`; pide el manifiesto **sin** `Authorization`, guarda solo `name` (≤ 45) y `short_name` (≤ 12) y monta las URLs de icono y logo desde la clave, nunca desde `icons[].src`; quita siempre `k` de la URL con `history.replaceState`. En `/login`, solo en modo app y con marca guardada, se ven el logo y el nombre del taller; la pestaña normal sigue genérica. Cerrar sesión no borra la marca; otro taller la sobrescribe. Tests de Vitest de los casos de §10 (`k` en pestaña normal, `k` mal formada, `src` externo, nombre de 500 caracteres, `appKey` inválida guardada, petición sin `Authorization`).
- [ ] Service worker (§7.1) con `vite-plugin-pwa` en `injectManifest`, `registerType: 'prompt'` y `shared/pwa/register-sw.ts`: precache solo de estáticos con hash y `offline.html` (sin `index.html`), navegación por red con `offline.html` si falla, **sin ruta para `/api/*` ni `/tv/*`**, no se registra en `/tv/*`, `SKIP_WAITING`, `update()` al volver a la pestaña y cada 60 min, aviso de versión nueva con toast (ADR 0006) y «Actualizar». `offline.html` en español, sin `<script>` (test). Los manejadores de `push` y `notificationclick` y `safeInternalPath` son de T-0038.
- [ ] Cabeceras de origen (§7.2) en `server.cjs` **y** en `docker/images/nginx.conf`: `/sw.js`, `/index.html`, `/offline.html` y el fallback de la SPA con `no-cache`; `/assets/*` `immutable`, y un `/assets/*` inexistente → **404**, nunca `index.html`; `.webmanifest` en `contentTypes`. Tests: `server.test.cjs` (`node:test`) y `nginx-routes.test.sh`.
- [ ] Caddy (§7.3): `Permissions-Policy` con `camera=(self)`, `manifest-src 'self'` en la CSP Report-Only y config en línea del compose de instancia regenerada (`--check` OK). Un `dig` o `curl -I` real de las cabeceras, en la verificación.
- [ ] Modo app (§7.4): zonas seguras con `env(safe-area-inset-*)`, `overscroll-behavior-y: none` en standalone y botón atrás en todas las vistas de detalle (lista de las que falten en el `log.md`).
- [ ] Desarrollo (D-276, §5.3): `server.proxy` de `/api` en `vite.config.ts` (quitando el prefijo) y `VITE_API_BASE_URL=/api` documentado, para que el logo se vea en `pnpm dev`.
- [ ] Interruptor de emergencia (SEC-41): un `sw.js` de baja documentado en `deployment-vps.md`. Su prueba real es de T-0039.
- [ ] Docs: `node scripts/docs/generate.mjs`; `features.md` F-PWA; `deployment-vps.md` (instalar exige HTTPS y, en LAN, confiar en la CA, §8 del spec); SEC-37 y SEC-41 actualizadas.
- [ ] Changelog: «La app se puede instalar en el móvil y en el ordenador con el nombre y el logo del taller (menú de usuario > Instalar app).»

## Fuera de alcance

- Push, suscripciones, `/cuenta/app` más allá del bloque de instalar y `safeInternalPath` (T-0037 y T-0038).
- Funcionamiento sin conexión más allá de `offline.html` (sin caché de datos).
- Prueba real en Android, iPhone y LAN, y la prueba del interruptor (T-0039). Aquí, Lighthouse o DevTools > Application en Docker local con TLS `internal`.
- Fotos o escaneo con la cámara (D-240): solo se permite en el proxy.
- Mejoras de T-0035 anotadas como riesgos (tope de la cola de `sharp`, LRU de la TV).

## Decisiones abiertas (preguntar al usuario antes de implementar)

- Ninguna: el spec las cierra. Si al hacer el plan resulta demasiado grande para una conversación, el orquestador puede proponer partir en **a** (backend: manifiesto, iconos, script y proxy `/api` de Vite) y **b** (frontend: SW, instalar, login de la PWA y cabeceras), como se hizo con T-0027.

## Plan sugerido por agente

1. **backend**: manifiesto e iconos públicos con las defensas de §5.2 y `tenant:app-key`; tests de jest.
2. **frontend**: `index.html`, iconos por defecto, `app-branding` (enlaces y `?k=`), «Instalar app» y `/cuenta/app`, login de la PWA, SW con `vite-plugin-pwa`, aviso de versión, modo app y `server.proxy` de Vite; Vitest.
3. **backend**: cabeceras de `server.cjs`, `nginx.conf` y Caddy con sus tests (`node:test` y `nginx-routes.test.sh`) y la config regenerada de instancia.
4. **qa**: casos hostiles del §10, que ninguna regla del SW case con `/api/x`, regresión de `settings`, `display-screens` y de la TV por HTTP.
5. **security**: revisa SEC-37 y SEC-41 sobre el diff: 404 idéntico, `k` en la URL, enlaces inyectados desde la marca guardada, alcance del SW y que `/assets/*` inexistente no devuelva `index.html`.

## Verificación

```bash
cd apps/backend && pnpm build && pnpm test -- settings display-screens
cd apps/frontend && pnpm build && pnpm test          # incluye node --test server.test.cjs
bash docker/images/nginx-routes.test.sh
cd /Users/sergio/Code/gestion-taller && node scripts/docs/generate.mjs --check
# Docker local con TLS internal: iniciar sesión, ver el manifiesto y el SW, y comprobar cabeceras
curl -s -o /dev/null -w "%{http_code}\n" http://localhost:3000/public/pwa/clave-que-no-existe/manifest.webmanifest   # 404
curl -sk -I https://localhost/sw.js | grep -i cache-control             # no-cache
curl -sk -I https://localhost/assets/no-existe.js | head -1             # 404
curl -sk -I https://localhost/ | grep -i permissions-policy             # camera=(self)
# DevTools > Application > Manifest e «Installability» sin errores (con sesión iniciada)
```
