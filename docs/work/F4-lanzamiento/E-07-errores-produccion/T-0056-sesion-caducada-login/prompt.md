---
id: T-0056
titulo: Sesión caducada → volver al login automáticamente
fase: F4-lanzamiento
tipo: bug
feature: F-AUTH
prioridad: P1
estado: preparado
creado: 2026-12-12
epica: E-07
lanzar:
  modelo: sonnet
  esfuerzo: medium
  modo: acceptEdits
  comando: claude --model sonnet --effort medium --permission-mode acceptEdits
agentes: [frontend, qa]
rama: fix/T-0056-sesion-caducada-login
depende_de: []
---

# T-0056 · Sesión caducada → volver al login automáticamente

## Cómo lanzarlo

`claude --model sonnet --effort medium --permission-mode acceptEdits` desde la raíz del repo y escribe `/ejecutar T-0056`.
¿Por qué esta configuración? Bug de una capa con la causa conocida.

## Objetivo

Hoy, cuando el JWT caduca a media sesión, la app sigue abierta y cada acción enseña un «Unauthorized» en crudo. Solo te lleva al login si recargas. Hay que detectar la sesión caducada, limpiarla y llevar al usuario a `/login` con el aviso «Tu sesión ha caducado. Vuelve a entrar.». Al entrar, vuelve a la página donde estaba.

## Contexto mínimo (leer solo esto)

- `apps/frontend/src/shared/api/http-client.ts:21-32,57-61,79-97` — `httpRequest`, `ApiError` y `getErrorMessage`; el 401 no tiene trato especial.
- `apps/frontend/src/shared/lib/storage.ts` — `getToken`, `setToken` y `clearToken`.
- `apps/frontend/src/features/auth/model/auth-store.tsx:34-64` — `me` query, `isAuthenticated` y `logout()`; este último limpia push, token y caché.
- `apps/frontend/src/features/auth/lib/after-login.ts` — `rememberAfterLogin` (sessionStorage).
- `apps/frontend/src/app/router.tsx:78-113` — `RedirectToLogin`, `RequireAuth` y `PublicOnly`; ruta `/login` (l.141); `/tv/:token` es pública (l.152).
- `apps/frontend/src/shared/api/query-client.ts` — sin `QueryCache` ni `MutationCache` `onError`.
- `apps/frontend/src/shared/ui/app-shell/topbar.tsx:22-35` — único decodificador de JWT (para las iniciales).
- `apps/frontend/src/features/account/lib/push-copy.ts:51` y `features/tv/pages/tv-page.tsx:213,354` — sitios que ya tratan el 401 por su cuenta.

## Requisitos / criterios de aceptación

- [ ] Un 401 en una petición autenticada (`auth !== false`) hace `clearToken()` y emite un evento de sesión caducada **una sola vez**, aunque fallen varias peticiones a la vez.
- [ ] No se dispara con `POST /auth/login` (ahí un 401 son credenciales malas) ni en `/tv/:token`.
- [ ] El `AuthProvider` reacciona al evento: limpia como `logout()` (push incluido, sin esperar más de lo que ya espera), `queryClient.clear()`, guarda la ruta actual con `rememberAfterLogin` y navega a `/login`.
- [ ] En el login se enseña el aviso «Tu sesión ha caducado. Vuelve a entrar.» con el sistema de toasts (D-005), o como banner del login si encaja mejor.
- [ ] Al arrancar la app y en `visibilitychange` (volver a la pestaña o abrir la PWA), si el `exp` del token ya pasó, se hace lo mismo sin esperar a una petición. El decodificador sale de `topbar.tsx` a `shared/lib/jwt.ts`.
- [ ] Ninguna pantalla vuelve a enseñar «Unauthorized».
- [ ] Tests Vitest (regla 8): un 401 a media sesión lleva a login con la ruta guardada; un 401 del login no; varios 401 seguidos → un solo evento; un token caducado al volver a la pestaña → login.
- [ ] Docs: `docs/architecture/frontend.md` (manejo del 401) y `security.md` (fila de sesión).
- [ ] Changelog (Corregido): «Cuando la sesión caduca, la app te lleva a la pantalla de entrada y, al volver a entrar, te devuelve donde estabas.»

## Fuera de alcance

- Alargar la sesión, refresh tokens y «Recordarme» (T-0064).
- Revocar en el servidor (T-0046).

## Decisiones abiertas (preguntar al usuario antes de implementar)

- ninguna

## Plan sugerido por agente

1. **frontend**: evento en `http-client`, escucha en `auth-store`, comprobación de `exp` y aviso en el login.
2. **qa**: tests Vitest de los casos de arriba.

## Verificación

```bash
cd apps/frontend && pnpm lint && pnpm build && pnpm test
# Manual en Docker local: entrar, borrar o caducar el token en localStorage (o JWT_EXPIRES_IN=1m), pulsar cualquier acción → login con aviso → entrar → misma página
```
