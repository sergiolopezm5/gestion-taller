# T-0075 · log

> Lo lee la próxima sesión en lugar del historial de la conversación. Telegráfico. Máx. ~40 líneas por iteración.

## 2026-12-14 · iteración 1 · opus/high (plan)

**Resultado:** hecho — sin «Recordarme» la sesión dura 7 días; la PWA de iOS ya no pierde la sesión al cerrarse. H3 se comprueba al desplegar.

**Problema (v0.6.1)**
- Sin «Recordarme», la sesión se cerraba a los ~15 min, también en la PWA de iPhone. La cookie `gt_refresh` era de sesión y el móvil la tiraba.
- Paso 0 en producción (SQL de `AuthSession` y logs del VPS) no disponible. El usuario eligió seguir en defensivo: H1 y H2 arregladas; H3 se comprueba al desplegar.

**Cambios**
- `apps/backend/src/auth/session-config.ts` — valor por defecto de 7 d sin «Recordarme».
- `apps/backend/src/auth/session-cookie.ts` — siempre `Max-Age`.
- `apps/backend/src/auth/auth-sessions.service.ts` — `maxAgeSeconds` obligatorio; `effectiveFlags` para la subida a `isApp`; gracia de 24 h; logs `Refresh por gracia` y `Sesión marcada como app`.
- `apps/backend/src/auth/dto/refresh.dto.ts` — nuevo (`isApp?`).
- `apps/backend/src/auth/auth.controller.ts` — `@Body RefreshDto`.
- Specs: `auth-sessions.service.spec.ts`, `auth-session.http.spec.ts`, `session-config.spec.ts`.
- `apps/frontend/src/shared/api/session-refresh.ts` — cuerpo `{isApp}`; tests en `session-refresh.test.ts` y `http-client.test.ts`.
- Compose: `docker-compose.yml`, `docker-compose.prod.yml`, `docker-compose.instance.yml`.
- Docs: `architecture/security.md` (Auth y SEC-56), `deployment-vps.md` (tabla y nota antes de desplegar), ADR `0010` (notas de modificación), `product/features.md` (F-AUTH), `_generated`.

**Decisiones**
- D-435 — gracia de refresh de 10 s a 24 h para todos — iOS pierde la cookie nueva si la PWA se suspende con un refresh en vuelo (elección del usuario; `security` proponía solo app). ADR 0010.
- D-436 — `RefreshDto {isApp?}` sube la familia a `isApp`, nunca baja — H1: el login no detectó la PWA. No da nada que el login no permita ya (D-360). ADR 0010.
- D-427 (vigente) — 7 d sin «Recordarme» con cookie persistente; sin cambios en esta tarea.

**Verificación**
- backend: `pnpm lint` ✅ · `pnpm build` ✅ · `pnpm test` ✅ 186 suites / 4387 (171 de auth).
- frontend: `pnpm lint` ✅ · `pnpm build` ✅ · vitest `shared/api` y `features/auth` ✅ 56.
- `node scripts/docs/generate.mjs --check` ✅.
- Docker local: login sin «Recordarme» → `Set-Cookie ... Max-Age=604800`; refresh con `{isApp:true}` → `Max-Age=7776000` y log «Sesión marcada como app».
- `security`: APTO CON CAMBIOS; sin P0 a P2. Aplicado: `warn` de gracia pasado 1 min y entrada SEC-56. No aplicado (decisión del usuario): limitar las 24 h a `isApp`.

**Pendiente / riesgos**
- H3, en parte: el usuario confirmó `JWT_EXPIRES_IN=15m` en el `.env.prod` del VPS (el valor por defecto; no era la causa). Antes de desplegar, comprobar que no hay ninguna línea `SESSION_*` con `grep -E "SESSION_|JWT_EXPIRES" .env.prod` (`deployment-vps.md`).
- Usuario en el iPhone: salir 30 min y volver; cerrar la app desde la multitarea.
- Revisar en el log `Refresh por gracia` y `Sesión marcada como app` para saber si la causa era H1 o H2.
- Riesgos P3 aceptados (SEC-56): refresh viejo robado con el UA copiado durante 24 h; `isApp` declarado por el cliente; cookie persistente en equipos compartidos (D-427: «Cerrar sesión» revoca en servidor).
