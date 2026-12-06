# T-0038 · log

> Lo lee la próxima sesión en lugar del historial de la conversación. Telegráfico. Máx. ~40 líneas por iteración.

## 2026-12-06 · iteración 1 · opus/high (orquestación) + security (revisión)

**Resultado:** hecho — implementado y verificado; pendiente de commit y merge (usuario). `security` APTO (sin P0-P2); sus 3 P3 corregidos.

**Cambios** (todo en `apps/frontend`)
- `src/sw.ts` — `push` (valida con `notificationFromPushData`; si no vale, aviso genérico) y `notificationclick` (`close()`, `notificationTargetUrl` revalida, `matchAll` con `includeUncontrolled` ignorando `/tv/*`, `focus()` + `NAVIGATE` con acuse por `MessageChannel` 1,5 s; sin acuse, `client.navigate`; si falla, `openWindow`). Sin `pushsubscriptionchange`.
- `src/shared/pwa/` — `safe-internal-path.ts`, `push-notification.ts`, `push-state.ts`, `push-sync.ts` (resincronización por clave VAPID), `sw-messages.ts`, `push-api.ts` (9 endpoints de T-0037), `push-client.ts` (activar; 409 → nueva suscripción; baja al cerrar sesión; baja local), `use-push-resync.ts`, `use-sw-navigate.ts`. `register-sw.ts` con `listenServiceWorkerNavigate`. `sw-routing.test.ts` actualizado.
- `src/features/account/` — `components/push-settings.tsx` (estados, «Activar avisos», interruptores por `kind`, «Enviar aviso de prueba»), `components/push-devices.tsx` («Mis dispositivos», «Quitar», «Quitar todos»), `hooks/use-push-device.ts`, `lib/push-copy.ts`. `pages/account-app-page.tsx`: secciones solo si `GET /push/config` → `enabled`.
- `src/features/auth/` — `lib/after-login.ts`, `model/auth-store.tsx` (`logout` async: baja push con tope 4 s antes de `clearToken`), `components/login-form.tsx` (vuelve a la ruta guardada).
- `src/app/router.tsx` (`RedirectToLogin` guarda la ruta), `layouts/private-layout.tsx` (resync + NAVIGATE), `layouts/public-layout.tsx` (NAVIGATE). `shared/api/query-keys.ts` (claves `push*`).
- Docs: `architecture/security.md` (SEC-39 a SEC-41), `product/features.md` (F-PWA), `_generated/frontend-map.md`.

**Decisiones** (`decisions/LOG.md`, D-294 a D-298)
- `safeInternalPath` con origen ficticio; rechaza absolutas y revalida prefijo por segmento. — D-294
- `NAVIGATE` con acuse; `client.navigate` y `openWindow` como respaldo. — D-295
- Tras cerrar sesión no se guarda la pantalla de vuelta. — D-296
- «Quitar» y «Quitar todos» también dan de baja la suscripción del navegador. — D-297
- Preferencias y «Mis dispositivos» visibles si el servidor tiene push, aunque el dispositivo no pueda recibir. — D-298

**Verificación**
- `pnpm build` ✅ (incluye `sw.js`)
- `pnpm test` ✅ Vitest 305/305 · node --test 7/7
- eslint de los ficheros tocados ✅ (`pnpm lint` global sigue con los 16 problemas previos)
- `node scripts/docs/generate.mjs --check` ✅
- Stack TLS local (`taller-tls-local`) reconstruido con backend T-0037 y este front: `sw.js` nuevo servido. Sin VAPID en ese stack: `/cuenta/app` solo muestra «Instalar app» (D-243).

**Revisión de security**
- 3 P3 corregidos: icono con `..` normalizado; no mandar el DELETE si el token ya se borró tras el tope; `rememberAfterLogin` en un efecto.

**Pendiente / riesgos**
- Prueba con avisos reales en dispositivos: pendiente del usuario (añadir `WEB_PUSH_*` con `pnpm push:vapid-keys`) y T-0039 (Android e iPhone).
- En desarrollo (`:8080`, sin SW) la sección dice «Este navegador no permite avisos» o falla al activar: esperado.
- Residual: la ruta de vuelta tras el login sobrevive a una caducidad de sesión en la misma pestaña (molestia; el servidor aplica tenant y rol).
