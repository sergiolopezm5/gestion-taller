# T-0056 · log

> Lo lee la próxima sesión en lugar del historial de la conversación. Telegráfico. Máx. ~40 líneas por iteración.

## 2026-12-12 · iteración 1 · Opus 5.5/bajo

**Resultado:** hecho — con el JWT caducado, la app limpia la sesión, lleva a `/login` con aviso y, al entrar, vuelve a la página donde estaba. Sin commit ni merge.

**Cambios**
- `apps/frontend/src/shared/api/session-expiry.ts` (nuevo) — `expireSession(sentToken)` solo actúa si el token enviado sigue guardado; borra el token, marca el aviso y avisa a los oyentes.
- `apps/frontend/src/shared/lib/jwt.ts` (nuevo) — `decodeJwtPayload` (sale de `topbar.tsx`) e `isTokenExpired`.
- `apps/frontend/src/app/route-guards.tsx` (nuevo) — `RequireAuth`, `PublicOnly`, `RequireRole` y `RedirectToLogin` salen de `router.tsx` sin cambiar su lógica, para poder probarlos.
- `apps/frontend/src/test/jwt-fixture.ts` (nuevo) — tokens de prueba.
- `apps/frontend/src/shared/api/http-client.ts` — 401 con token enviado → `expireSession` y `ApiError` «Tu sesión ha caducado. Vuelve a entrar.» (también en `httpBlobRequest`); `getErrorMessage` nunca devuelve «Unauthorized».
- `apps/frontend/src/shared/pwa/push-client.ts` — `closeShownNotifications()` cierra los avisos en pantalla sin dar de baja el push.
- `apps/frontend/src/features/auth/model/auth-store.tsx` — escucha el evento: `setAuthToken(null)`, `queryClient.clear()` y cierra avisos. Al montar y en `visibilitychange`, si el `exp` ya pasó, cierra sesión (salvo en `/tv/`); si otra ventana borró el token, esta también sale. `login` y `logout` limpian el aviso.
- `apps/frontend/src/features/auth/components/login-form.tsx` — banner `role="status"` con tokens `warning`.
- `apps/frontend/src/app/router.tsx` — `RequireAuth`/`RedirectToLogin` guardan la ruta con `rememberAfterLogin` y navegan a `/login`.
- `apps/frontend/src/shared/ui/app-shell/topbar.tsx` — usa `decodeJwtPayload` de `shared/lib/jwt.ts`.
- Tests nuevos (25): `shared/lib/jwt.test.ts`; `shared/api/http-client.test.ts` (401 con sesión, login `auth:false`, varios 401 → un evento, 401 tardío de otro token, blob, `getErrorMessage`); `features/auth/model/auth-store.test.tsx` (jsdom + `MemoryRouter`: vuelta tras entrar, 401 del login sin aviso, `visibilitychange`, arranque con token caducado, otra ventana). 5 reproducen el bug con el `http-client` anterior.

**Decisiones**
- D-366 — caducidad sola: se conserva la suscripción push y solo se cierran los avisos en pantalla. Por qué: sin suscripción, `push-sync.ts` no vuelve a suscribir al entrar y el mecánico perdería los avisos cada día. Se aparta del prompt, que pedía limpiar como `logout()`.
- D-367 — aviso solo si el token enviado sigue guardado; banner en el login (no toast); vuelta limitada a `safeInternalPath` (D-304), decidido por el usuario.

**Verificación**
- `pnpm build` ✅ · `pnpm test` ✅ 65 ficheros, 584 tests · `server.test.cjs` 7/7 ✅
- `pnpm lint` 13 problemas, los mismos que en `dev` (`set-state-in-effect`); ninguno de esta tarea
- `node scripts/docs/generate.mjs --check` ✅ · Docker local levantado
- Revisión de seguridad: la hizo el orquestador sobre el diff; no se lanzó el agente `security`

**Pendiente / riesgos**
- Un reloj del dispositivo adelantado puede cerrar la sesión antes de tiempo.
- En `/tv/` con un token de usuario caducado, `/me` puede borrar el token sin navegar.
- Sesión larga y renovación (refresh): T-0064.
- Commit y merge: a cargo del usuario.
