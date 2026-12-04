# T-0004 · log

> Lo lee la próxima sesión en lugar del historial de la conversación. Telegráfico. Máx. ~40 líneas por iteración.

## 2026-11-26 · iteración 1 · opus/high (modo plan)

**Resultado:** hecho — esqueleto de `platform-api` y `platform-web` con acceso del equipo (TOTP) y auditoría; stack Docker probado y aprobado por el usuario.

**Cambios**
- `apps/platform-api/` — NestJS 10 + Prisma 5 (BD propia). Auth: bcryptjs coste 12; TOTP RFC 6238 con `node:crypto`; secreto cifrado AES-256-GCM (`TEAM_TOTP_ENCRYPTION_KEY`); códigos de recuperación hasheados; lockout creciente (5 fallos → 1 min, ×2 hasta 1 h); rate limit en memoria por IP y por email/usuario; sesión en cookie `__Host-platform_session` (HttpOnly, Secure, SameSite=Strict, 8 h) guardada como HMAC en `TeamSession`; guard global deny-by-default con `@Public`/`@PartialSession`; `RolesGuard` falla sin `@Roles`; reauth TOTP de 5 min; CSRF por cabecera `X-Platform-Request`; módulos team y audit con filtrado de secretos; CLI `team:create-owner`; migración inicial con rol `platform_runtime` (SELECT/INSERT en `AuditEvent`; UPDATE por columnas sin `id` en `TeamUser`/`TeamSession`; FK `ON UPDATE RESTRICT`).
- `apps/platform-web/` — Vite + React 19, design system copiado de `apps/frontend`, rutas `/login`, `/login/2fa`, `/cuenta/2fa`, `/`, `/equipo`, `/auditoria`; Vitest + Testing Library; `server.cjs` endurecido.
- `docker-compose.platform.yml`, `.env.platform.example`, `docker/platform-proxy/Caddyfile` — TLS automático, CSP estricta, lista blanca `ADMIN_ALLOWED_CIDRS`, red `internal`.
- `scripts/platform/{lib,backup-db,backup-audit,restore-db}.sh` — umask 077, copia remota opcional, cifrado age opcional.
- `scripts/docs/generate.mjs` — genera `_generated/platform-api-endpoints.md` y `platform-data-model.md`.
- Docs: `architecture/platform.md`, `architecture/security.md` (SEC-02, 14, 16, 20, 22), `product/features.md` (F-PLATFORM), `deployment-vps.md` §11.
- Sin cambios en `apps/backend` ni `apps/frontend`.

**Decisiones**
- D-047 seguridad: bcryptjs coste 12 — ya en la pila, sin compilación nativa.
- D-048 diseño: platform-web copia tokens y primitivas, sin paquete común (ADR 0004).
- D-049 arquitectura: sesiones en `TeamSession` (HMAC del token), sin Redis.
- D-050 operativa: panel en subdominio con TLS propio; Caddy en el 443 del VPS (TLS-ALPN-01).
- D-051 gestión: `generate.mjs` documenta también platform-api.

**Verificación**
- platform-api: lint ✅ · build ✅ · 34 unit ✅ · 13 e2e ✅ · 133 integración con Postgres real ✅.
- platform-web: lint ✅ · build ✅ · 24 tests ✅.
- Stack Docker: `DELETE AuditEvent` y `UPDATE TeamUser.id` como `platform_runtime` → permission denied ✅; API sin `TEAM_TOTP_ENCRYPTION_KEY` → exit 1 ✅; CSP, X-Frame-Options y HSTS servidos ✅; IP fuera de `ADMIN_ALLOWED_CIDRS` → 403 ✅.
- Flujo real por el proxy: owner por CLI → login → cambio de contraseña → alta TOTP → código reutilizado rechazado → `REAUTH_REQUIRED` → alta de SUPPORT → 7 eventos auditados con IP y UA → logout invalida la sesión ✅.
- `node scripts/docs/generate.mjs --check` ✅.
- Manual: el usuario probó en local los dos stacks y aprobó.
- Seguridad (agente `security`): APTO CON CAMBIOS. Corregidos P2: reset-2fa rota la contraseña temporal y revoca sesiones; cascada `ON UPDATE` que permitía reatribuir la auditoría. Corregidos P3: caducidad 72 h de la contraseña temporal, `POST /auth/2fa/setup`, límite de 72 bytes, Caddy en `route{}`, solo IPv4, red `internal`, usuario `node`, umask, rechazo de marcadores `CAMBIAR_`.

**Pendiente / riesgos**
- P3 abiertos: diferencia residual de tiempo en login (ms); bloqueo de cuentas desde una IP de la lista (aceptable; desbloquea otro OWNER con reactivate).
- SEC-22: hotfix aparte en la app del taller (`server.cjs` se cae con URI malformada; P2 en producción).
- Caddy necesita el 443 en el VPS; cuando el taller pase a TLS hará falta un proxy frontal común (D-050).
- Sin probar: emisión ACME real y cifrado age.
- Rate limit en memoria: una sola instancia de API.
- SEC-16 abierto: el grupo docker equivale a root; secretos visibles con `docker inspect`. Se cierra mudando la plataforma a un VPS aparte.
- Siguiente: T-0005 (instancias) y T-0007 (releases) en paralelo.
