# T-0036 · log

> Lo lee la próxima sesión en lugar del historial de la conversación. Telegráfico. Máx. ~40 líneas por iteración.

## 2026-12-06 · iteración 1 · opus/high (plan)

**Resultado:** implementado y verificado; pendiente de la aprobación del usuario. `qa` LISTO · `security` APTO (3 P3: dos corregidos y uno anotado).

**Cambios**
- `apps/backend/src/settings/` — `public-pwa.controller.ts` (manifiesto e `icons/:file`, helper `admit()` común), `branding.service.ts` (`findPublicFile`, `findPublicManifest`), `lib/manifest.ts` (+ spec), `testing/fake-branding-prisma.ts`, specs.
- `apps/backend/prisma/scripts/set-tenant-app-key.ts`, `lib/args.ts`, `package.json` (`tenant:app-key`), `scripts-cli/tenant-scripts.spec.ts`.
- `apps/frontend/` — `index.html`, `public/icons/*` (6 PNG genéricos), `public/offline.html`, `vite.svg` borrado, `vite.config.ts` (`vite-plugin-pwa` 2.0.0 y proxy `/api`), `tsconfig.sw.json`, `src/sw.ts`, `src/shared/pwa/*`, `shared/lib/app-branding.ts`, `shared/ui/{install-app,ios-install-dialog,app-update-notice,toast}.tsx`, `features/account/pages/account-app-page.tsx` (`/cuenta/app`), `features/auth/components/login-brand.tsx`, `topbar.tsx`, `router.tsx`, `app-route-meta.ts`, `tenant-appearance-provider.tsx`, `index.css`, `main.tsx`, `README.md`, `.env.example`.
- `apps/frontend/server.cjs` (+ test), `docker/images/nginx.conf` (+ `nginx-routes.test.sh`), `docker/proxy/caddy/common.caddy`, `docker-compose.instance.yml` (regenerado), `scripts/production/tests/proxy-tls.test.sh`.
- `docs/` — `deployment-vps.md` (§5.1, §10.5, §10.6, §10.9 nueva: PWA e interruptor del SW), `product/features.md`, `architecture/{security,design-system}.md`, `_generated/*`.

**Decisiones**
- Back y front en una sola conversación, en paralelo (ficheros disjuntos), sin partir en a/b.
- La marca guardada lleva `hasLogo` (booleano). Desde `?k=` se deduce de si el primer icono del manifiesto es del taller, sin usar nunca su URL. `logoVersion` = 0 hasta el primer login (el logo se sirve con `max-age=300`).
- El toast admite `action.onClick` y `persistent`. El aviso de versión nueva no caduca.
- `isAppMode()` solo con `standalone` o `navigator.standalone` (§4.2). `fullscreen` solo oculta «Instalar app» (P3 de `security`).
- `maximumFileSizeToCacheInBytes` = 5 MiB: el bundle principal pesa 2,37 MB. El precache son unos 2,75 MB en el primer arranque.
- SW registrado a mano (sin `virtual:pwa-register`), solo en PROD, con `rollupFormat: 'iife'`.
- ETag de iconos `"<nombre>-<v>"`. ETag del manifiesto `"<v>-<sha256[0..16]>"`.

**Modo app (§7.4)**: todas las rutas de detalle ya tenían `isDetail` y `detailFallback` (`work-orders/:id`, `customers/:id`, `vehicles/:id`, `inventory/{materials,tires}/:materialId` y `suppliers/{purchase-requests,purchase-orders,goods-receipts,invoices}/:id`). No faltaba ninguna. Zonas seguras ya cubiertas (`mobile-safe-top`, `safe-x` y `safe-bottom`).

**Verificación**
- Back: `pnpm build` ✅ · jest `settings` + `scripts-cli` 10 suites / 177 ✅. Suite completa: 21 fallos en 6 suites (vehicles, customers, capacity, tenant-isolation), idénticos en `dev`. Son ajenos.
- Front: `pnpm build` ✅ (sw.js, 17 entradas sin `index.html`) · Vitest 207/207 ✅ · `node --test server.test.cjs` 7/7 ✅ · `pnpm lint` con 16 problemas idénticos a `dev`.
- `nginx-routes.test.sh` con la imagen real ✅ · `caddy-instance-configs.mjs --check` ✅ · `generate.mjs --check` ✅.
- Stack TLS local (`taller-tls-local`): `sw.js`, `/`, fallback y `offline.html` con `no-cache`; asset `immutable`; `/assets/no-existe.js` 404; `Permissions-Policy` con `camera=(self)`; CSP-RO con `manifest-src`; `/icons/*` por HTTP 200 y `/vite.svg` 302; manifiesto 404 con una clave inexistente; `tenant:app-key` dentro del contenedor.
- Stack de desarrollo: manifiesto real con las 11 claves, `application/manifest+json`, ETag; icono `immutable` con la `v` actual y `max-age=300` con otra; `:file` desconocido 404.
- Sin probar: Lighthouse / DevTools > Manifest con sesión, la instalación real y los dispositivos (T-0039).

**Incidencias**
- Test del limitador intermitente en paralelo (supertest reasignaba puerto): `qa` lo estabilizó con `listen(0)`.

**Riesgos / deuda**
- Precache grande (todo el bundle): convendría dividir en chunks. 4 avisos moderados de `glob` y `minimatch` vía `workbox-build`, solo en el build.
- `getSummary` hace dos consultas para `hasLogo`.

## 2026-12-06 · iteración 2 · prueba del usuario en Chrome de escritorio

**Problemas que encontró el usuario**
1. En el stack de desarrollo (`:8080`, API en `:3000`) no aparece «Instalar app». Es esperado: el manifiesto queda en otro origen (D-276). Se prueba en el stack TLS (`https://localhost`) con la CA de Caddy en el llavero.
2. «Este navegador no permite instalar la app» salía en Chrome. Ahora, si el navegador tiene `beforeinstallprompt` pero no lo lanza (app ya instalada o aún no instalable), se indica cómo instalar desde la barra de direcciones o el menú ⋮ (`installUnavailableReason` + `supportsInstallPromptFor`, con tests).
3. **Bug**: DevTools mostraba «Page has no manifest <link> URL» con el manifiesto enlazado. `upsertHead` añadía el `<link>` al `<head>` antes de ponerle `rel` y `href`, y Chrome no lo cuenta para la instalación. Reproducido con Chrome sin interfaz y CDP (`Page.getInstallabilityErrors`): `no-manifest` si se añade primero; `[]` si los atributos van antes. Arreglo: atributos antes de insertar, y un `<link>` nuevo si cambia el `href` (otro taller). Test que comprueba los atributos en el momento de la inserción. Comprobado con la app real (marca guardada y `navigator.standalone`): `installabilityErrors: []`.

**Verificación**: Vitest 211/211, `tsc -b` y eslint de los ficheros tocados OK. Front del stack TLS reconstruido.

**Resultado final:** hecho (modelo opus/high, modo plan). Commit y merge pendientes del usuario.
