---
id: T-0064
titulo: Sesión larga con renovación automática y casilla «Recordarme»
fase: F4-lanzamiento
tipo: security
feature: F-AUTH
prioridad: P1
estado: preparado
creado: 2026-12-12
epica: E-07
lanzar:
  modelo: opus
  esfuerzo: high
  modo: plan
  comando: claude --model opus --effort high --permission-mode plan
agentes: [security, backend, frontend, qa, security]
rama: feat/T-0064-sesion-larga-recordarme
depende_de: [T-0046, T-0056]
---

# T-0064 · Sesión larga con renovación automática y «Recordarme»

## Cómo lanzarlo

`claude --model opus --effort high --permission-mode plan` desde la raíz del repo y escribe `/ejecutar T-0064`.
¿Por qué esta configuración? Auth: cambia cómo se mantiene la sesión en todos los dispositivos (schema, cookies, proxy y PWA).

## Objetivo

Hoy la sesión es un único JWT de 1 día y hay que volver a entrar a menudo, lo que molesta sobre todo en la PWA instalada. La sesión se renueva sola mientras se use y su duración depende de «Recordarme»:
- sin la casilla, se cierra al cerrar el navegador, con un tope de 12 h de inactividad;
- con la casilla, 30 días que se renuevan con el uso;
- en la PWA instalada, la casilla viene marcada y son 90 días.

Todo es configurable por entorno (D-359, D-360). Cerrar sesión la revoca en el servidor.

## Contexto mínimo (leer solo esto)

- `docs/architecture/security.md:23,33` — sesión actual y SEC-05. `docs/architecture/deployment-models.md` — SaaS y dedicada (regla 10).
- `apps/backend/src/auth/auth.module.ts:17-18` (`JWT_EXPIRES_IN ?? '1d'`), `auth.service.ts:33-47` (firma `{sub, tenantId, role}`), `auth.controller.ts:19,30` (solo register y login) y `jwt.strategy.ts:17-29`.
- T-0046 (`docs/work/F4-lanzamiento/E-05-deuda-v0-5-0/T-0046-revalidar-jwt/`): `tokenVersion` y la consulta en `validate`. Esta tarea va encima.
- T-0042 — límite de intentos en el login; aplicar el mismo criterio a `/auth/refresh`.
- `docker-compose*.yml`, `.env.prod.example` y `.env.instance.example` — `JWT_EXPIRES_IN`; `scripts/production/deploy.sh:106,362`.
- Proxy `server.cjs` del frontend y CORS (T-0021) — cookies con credenciales en el mismo origen y en la dedicada en LAN (`https://<IP>`).
- Frontend:
  - `shared/lib/storage.ts` (token en localStorage);
  - `shared/api/http-client.ts` (401, con el evento de sesión caducada de T-0056);
  - `features/auth/model/auth-store.tsx`, `features/auth/components/login-form.tsx` y `features/auth/model/types.ts:14-17`;
  - `shared/pwa/display-mode.ts` (`isAppModeFor`).

## Requisitos / criterios de aceptación

- [ ] Diseño de `security` antes de programar: amenazas (XSS, CSRF, robo y reutilización del refresh), dónde vive el token de acceso, cookie y rutas. Va al log y, si cambia la arquitectura de auth, a un ADR.
- [ ] Migración aditiva `AuthSession`: `id, tenantId, userId, tokenHash (sha256, único), familyId, rememberMe, isApp, userAgent, createdAt, lastUsedAt, expiresAt, revokedAt`, con índices por `userId` y `familyId`.
- [ ] Token de acceso corto (`JWT_EXPIRES_IN`, por defecto 15 min) con la `tokenVersion` de T-0046. Refresh opaco de 256 bits en una cookie `httpOnly; Secure; SameSite=Strict; Path=/auth`; sin `Domain` (regla 10). En la cookie va un token de un solo uso, no el JWT.
- [ ] `POST /auth/refresh`:
  - rota el refresh y devuelve un token de acceso nuevo;
  - con un refresh ya usado, revoca toda la familia (detección de robo);
  - comprueba que el usuario sigue activo, que la `tokenVersion` coincide y el tenant;
  - tiene límite de intentos.
- [ ] `POST /auth/logout` revoca la sesión y borra la cookie. «Cerrar sesión en todos los dispositivos» (si T-0046 lo crea) revoca todas las `AuthSession` del usuario. Borrar o desactivar un usuario revoca sus sesiones.
- [ ] `LoginDto.rememberMe?: boolean` e `isApp?: boolean`. Duraciones por entorno, con estos valores por defecto:
  - `SESSION_IDLE_TTL` 12 h, sin «Recordarme»; la cookie es de sesión, sin `Max-Age`;
  - `SESSION_REMEMBER_TTL` 30 d;
  - `SESSION_APP_TTL` 90 d.
  Las sesiones se renuevan con el uso y tienen un tope absoluto configurable. Documentarlo en los `.env*.example` y en los compose.
- [ ] Frontend:
  - casilla «Recordarme» en el login, marcada por defecto en modo app;
  - ante un 401, una sola renovación en vuelo (single-flight) y se reintenta la petición; si falla, el flujo de T-0056;
  - al arrancar sin token de acceso, se intenta `refresh` antes de mandar al login;
  - el logout llama a `/auth/logout`.
- [ ] En desarrollo funciona en `http://localhost`, y en producción y en la dedicada en LAN por HTTPS. Si hace falta un flag para `Secure`, que vaya por entorno.
- [ ] Tests:
  - backend: rotación, reutilización → familia revocada, caducidad por inactividad y absoluta, logout, usuario desactivado → refresh 401, aislamiento entre tenants, `rememberMe` e `isApp` → TTL correcto;
  - front: renovación única con varios 401 a la vez y vuelta al login si falla.
- [ ] Docs:
  - `security.md` (sesión, SEC-05 y riesgos nuevos);
  - `deployment-vps.md` y `deployment-models.md` (variables);
  - `docs/_generated`;
  - decisión en el LOG.
- [ ] Changelog (Mejorado): «La sesión dura más, sobre todo en la app instalada: con "Recordarme" no tendrás que volver a entrar mientras la uses.»

## Fuera de alcance

- La revocación por `tokenVersion` (T-0046).
- Pantalla de «dispositivos con sesión abierta» (idea futura).

## Decisiones abiertas (preguntar al usuario antes de implementar)

- Confirmar las duraciones por defecto (D-360): 12 h, 30 d y 90 d.
- ¿Dónde vive el token de acceso: en memoria (más seguro, obliga a renovar al recargar) o en localStorage como hoy?

## Plan sugerido por agente

1. **security**: diseño y amenazas.
2. **backend**: migración, servicio de sesiones, endpoints, cookie y variables.
3. **frontend**: casilla, renovación única, arranque y logout.
4. **qa**: tests.
5. **security**: revisión final.

## Verificación

```bash
cd apps/backend && pnpm exec prisma migrate dev --name auth_sessions && pnpm exec prisma generate && pnpm build && pnpm test
npx eslint src/auth   # sin --fix
cd ../frontend && pnpm lint && pnpm build && pnpm test
cd ../.. && node scripts/docs/generate.mjs --check
# Docker local: JWT_EXPIRES_IN=1m → seguir usando la app 5 min sin volver a entrar; cerrar sesión → el refresh antiguo da 401; reutilizar un refresh → familia revocada
```
