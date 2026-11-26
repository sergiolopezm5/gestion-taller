# T-0004 · Esqueleto de la plataforma (platform-api + platform-web), login TOTP y auditoría

## Contexto
Primera tarea de código de la épica E-01. Se crean las dos apps de la plataforma del proveedor (ADR 0003/0004). No llevan lógica de negocio, pero sí todo lo necesario para que sean **seguras y desplegables**: el equipo OWNER/SUPPORT entra con contraseña y TOTP, todo queda auditado en una tabla de solo inserción y el panel se sirve en su propio host con TLS y lista blanca de IP. No se toca `apps/backend` ni `apps/frontend`. Prompt: `docs/work/F4-lanzamiento/E-01-plataforma/T-0004-esqueleto-plataforma/prompt.md`.

## Decisiones tomadas (van a LOG.md al cerrar, D-047…)
- **D-047** Contraseñas del equipo con `bcryptjs` coste 12. Ya está en la pila y no necesita compilación nativa.
- **D-048** `platform-web` **copia** los tokens y las primitivas que necesita de `apps/frontend`, sin paquete común (ADR 0004). Cada app sigue con su lockfile.
- **D-049** Sesiones en la tabla `TeamSession` de la BD `platform`, con el token guardado como HMAC y nunca en claro. Sin Redis.
- **D-050** El panel va en un **subdominio con TLS propio**. El proxy de la plataforma es **Caddy** en el puerto 443 del VPS, con certificado automático por TLS-ALPN-01, porque el 80 lo ocupa el nginx del taller. La lista blanca va en `ADMIN_ALLOWED_CIDRS`. Riesgo: cuando el taller pase a TLS, los dos necesitarán el 443 y habrá que poner un proxy frontal común. Eso se hace antes, o al mudar la plataforma de VPS (D-028).
- **D-051** `generate.mjs` también genera `_generated/platform-api-endpoints.md` y `platform-data-model.md`. Las apps de la plataforma no se ignoran.

## Rama y arranque
`git checkout -b feat/T-0004-esqueleto-plataforma` desde `dev` (árbol limpio). En `INDEX.md`, T-0004 pasa a `en-curso`; la épica ya lo está.

## Contrato API (platform-api, detrás de `/api` en el proxy)
Cookie `__Host-platform_session`: HttpOnly, Secure, SameSite=Strict, Path=/. Todo método no-GET exige la cabecera `X-Platform-Request: 1` (CSRF). Sin CORS: todo va por el mismo origen.

| Método y ruta | Acceso | Qué hace |
|---|---|---|
| `GET /health` | público | `{status:"ok"}` |
| `POST /auth/login` `{email,password}` | público + rate limit | Crea una sesión **parcial** (5 min). Devuelve `{next:"totp"\|"setup"}`. Respuesta y tiempo iguales si el email no existe o la contraseña es errónea |
| `POST /auth/totp` `{code}` o `{recoveryCode}` | sesión parcial + rate limit | La sesión pasa a **completa** (8 h). No acepta un código reutilizado y admite ±1 paso |
| `POST /auth/password` `{currentPassword,newPassword}` | parcial (primer acceso) o completa | Obligatoria si `mustChangePassword` |
| `GET /auth/2fa/setup` · `POST /auth/2fa/enable` `{code}` | sesión parcial de alta | Devuelve la URI `otpauth://` y el secreto. Al activar, devuelve **una vez** 10 códigos de recuperación (se guarda solo su hash) |
| `GET /auth/me` | completa | `{id,email,name,role,reauthValidUntil}` |
| `POST /auth/reauth` `{code}` | completa | Fija `reauthAt`. Vale 5 min para las acciones `@RequireReauth()` |
| `POST /auth/logout` · `POST /auth/logout-all` | completa | Revoca esta sesión o todas las propias |
| `GET /team` | OWNER | Lista del equipo |
| `POST /team` `{email,name,role}` | OWNER + reauth | Devuelve **una vez** la contraseña temporal (`mustChangePassword`; el TOTP se da de alta en el primer acceso) |
| `PATCH /team/:id/role` · `POST /team/:id/deactivate` · `POST /team/:id/reactivate` · `POST /team/:id/reset-2fa` · `POST /team/:id/revoke-sessions` | OWNER + reauth | Nunca deja el equipo sin ningún OWNER activo |
| `GET /audit?actorId&action&from&to&page&pageSize` | OWNER, SUPPORT | Lista paginada (máx. 100 por página) |

Errores en español y sin detalles internos: 401 sin sesión, 403 rol o reauth (`code: "REAUTH_REQUIRED"`), 423 cuenta bloqueada (con `retryAfter`), 429 rate limit.

## Pasos y responsables

### 1. `backend` → `apps/platform-api` (en paralelo con el paso 2)
- Scaffold como `apps/backend`: NestJS 10, Prisma 5, jest, eslint y prettier, `pnpm-workspace.yaml`, lockfile propio y `Dockerfile`. **No se importa nada de `apps/backend`.**
- `config/env.ts`: valida al arrancar `DATABASE_URL`, `TEAM_TOTP_ENCRYPTION_KEY` (32 bytes en base64) y `TEAM_SESSION_SECRET` (≥ 32 bytes). Si falta alguna o no es válida, aborta con exit≠0. Sin valores por defecto.
- Prisma: `TeamUser` (campos del spec, más `mustChangePassword`, `lastTotpStep`, `recoveryCodeHashes`, `failedAttempts`, `lockedUntil`, `active`), `TeamSession` (`tokenHmac` único, etapa `PARTIAL|FULL`, `expiresAt`, `reauthAt`, `revokedAt`, ip, ua) y `AuditEvent`. La migración inicial también:
  - crea, si no existe, el rol `platform_runtime NOLOGIN` (el `LOGIN` y la contraseña los pone `platform-migrate` desde el entorno);
  - da a ese rol `SELECT, INSERT` **solo** en `AuditEvent` y CRUD en las demás tablas, sin TRUNCATE ni DDL. El dueño de las tablas es el rol de migración.
- Módulos:
  - `common`: `SessionGuard` global que **deniega por defecto** salvo `@Public()` o `@PartialSession()`, `RolesGuard` con `@Roles()` obligatorio, `ReauthGuard`, `CsrfGuard`, `ValidationPipe({transform, whitelist, forbidNonWhitelisted})` global y `trust proxy` de 1 salto.
  - `auth`: TOTP RFC 6238 con `node:crypto`, probado con los vectores del RFC, y secreto cifrado con AES-256-GCM. Bloqueo con espera creciente: a partir de 5 fallos, 1 min ×2 hasta un máximo de 1 h. Contra el hash falso se compara siempre. Rate limit en memoria por IP y por email en `/auth/*`.
  - `team`
  - `audit`: un `AuditService.record()` que **filtra los secretos**, y `GET /audit`.
- CLI `pnpm team:create-owner --email --name [--ask-password]`, con el patrón de `apps/backend/prisma/scripts/create-tenant.ts`. Solo funciona si no hay ningún OWNER activo, salvo con `--force-additional`, y lo audita. No hay alta pública.
- Tests unitarios básicos del dominio (TOTP, cifrado, lockout). Los tests de integración completos son del paso 4.

### 2. `frontend` → `apps/platform-web` (en paralelo con el paso 1, contra el contrato de arriba)
- Scaffold como `apps/frontend`: Vite, React 19, TanStack Query, Tailwind 3 y Radix. Lockfile propio, `Dockerfile` y un servidor estático (copia de `server.cjs`) que no inyecta scripts inline.
- Copia mínima del design system: `index.css` (tokens), `tailwind.config.js`, `components/ui/{button,input,label,table,dialog,select,badge,...}` y `shared/ui/{page-container,list-page-header,states,form-modal,app-alert*}`. Solo las que se usen.
- `shared/api/http-client.ts` (`httpRequest()` con `credentials:'same-origin'` y `X-Platform-Request: 1`) y `shared/api/query-keys.ts`.
- Rutas:
  - `/login`;
  - `/login/2fa`, con código o código de recuperación;
  - `/cuenta/2fa`: primer acceso, con el cambio de contraseña si hace falta, el QR (`qrcode` como data URL) y los códigos de recuperación, que se muestran una vez;
  - `/` Inicio, que solo muestra "Aún no hay datos";
  - `/equipo`, solo para OWNER: lista, alta con la contraseña temporal mostrada una vez, rol, desactivar, restablecer 2FA y cerrar sesiones, con un modal que pide el TOTP de nuevo cuando la API responde `REAUTH_REQUIRED`;
  - `/auditoria`: filtros y paginación, todo como texto y nada con `dangerouslySetInnerHTML`.
- Vitest + Testing Library: login → 2FA y que `/equipo` no aparece para SUPPORT.

### 3. `backend` (infra y docs), cuando acabe el paso 1
- `docker-compose.platform.yml`:
  - servicios `platform-postgres`, `platform-migrate` (migra como dueño y da `LOGIN`/contraseña a `platform_runtime`), `platform-api` (conecta como `platform_runtime`), `platform-web` y `platform-proxy` (Caddy);
  - red y volúmenes propios, contenedores sin root (`user:`), healthchecks como los de `docker-compose.prod.yml` y `name: gestion-plataforma`.
- `.env.platform.example`: solo marcadores `CAMBIAR_…`, que la API rechaza al arrancar.
- `docker/platform-proxy/Caddyfile`:
  - un solo sitio, `{$PLATFORM_ADMIN_URL}`;
  - fuera de `{$ADMIN_ALLOWED_CIDRS}` responde 403;
  - `/api/*` va a platform-api y el resto a platform-web;
  - cabeceras: CSP `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'`, `X-Frame-Options DENY`, `Referrer-Policy no-referrer`, `X-Content-Type-Options nosniff` y HSTS;
  - un comentario que reserva el host `/v1` para T-0005.
- `scripts/platform/{lib,backup-db,backup-audit,restore-db}.sh`, que copian el patrón de `scripts/production/`:
  - el backup diario completa la exportación de `AuditEvent` (JSONL.gz);
  - copia fuera del host opcional con `PLATFORM_BACKUP_REMOTE` (rsync/scp);
  - la restauración está documentada.
- `scripts/docs/generate.mjs`: el parser de controladores y de schema pasa a ser parametrizable y genera `platform-api-endpoints.md` y `platform-data-model.md`.
- Docs:
  - `docs/architecture/platform.md`, nuevo;
  - `docs/deployment-vps.md`: sección "Plataforma" (subdominio, DNS, 443, usuario de sistema y directorio propios, backup con cron y lista blanca). Los pasos del taller no cambian.

### 4. `qa` → tests
- `platform-api`:
  - jest unitario con todo lo listado en el prompt;
  - `test/*.e2e-spec.ts` con supertest y Postgres real (contenedor desechable y `migrate reset`), que cubren: login correcto e incorrecto, errores iguales, TOTP válido, inválido y reutilizado, bloqueo, sesión revocada, el guard que deniega por defecto (recorre todas las rutas registradas y falla si hay alguna sin `@Public`/`@Roles`), matriz OWNER/SUPPORT, reauth, auditoría de cada acción, CSRF sin cabecera → 403, y el rol `platform_runtime` sin `UPDATE`/`DELETE`/`TRUNCATE` sobre `AuditEvent`;
  - test de arranque: sin cada variable obligatoria, exit≠0.
- `platform-web`: los tests de Vitest y la receta en `docs/architecture/testing.md`.

### 5. `security` (obligatorio, solo lectura)
Revisa el diff de auth, sesiones, TOTP, auditoría, CSP/CSRF, compose y Caddyfile. Los hallazgos P1/P2 vuelven al paso 1 o 3 (máximo 2 vueltas).

### 6. Yo: verificación y cierre
Ejecuto la verificación del prompt, actualizo `features.md` y `security.md` (SEC-20 parcial, SEC-02 resuelto dentro de la plataforma y SEC-16 abierto) y propongo la línea del changelog.

## Ficheros críticos
- Nuevos: `apps/platform-api/**`, `apps/platform-web/**`, `docker-compose.platform.yml`, `.env.platform.example`, `docker/platform-proxy/Caddyfile`, `scripts/platform/*.sh` y `docs/architecture/platform.md`.
- Modificados: `scripts/docs/generate.mjs`, `docs/deployment-vps.md`, `docs/architecture/{security,testing}.md`, `docs/product/features.md`, `docs/work/INDEX.md`, `CHANGELOG.md` y `docs/decisions/LOG.md`.
- Referencia (no se tocan): `apps/backend/prisma/scripts/create-tenant.ts` y `lib/{args,prompt}.ts`, `apps/frontend/src/shared/api/http-client.ts`, `apps/frontend/server.cjs`, `scripts/production/lib.sh` y `docker-compose.prod.yml`.

## Riesgos
- **Puerto 443 y TLS-ALPN**: Caddy necesita el 443 libre en el VPS y que el DNS del subdominio apunte a él. Ya hubo un intento de Caddy para el taller que se revirtió. Se documenta y se valida en local con `tls internal`.
- **Lista blanca detrás de docker-proxy**: en local, la IP de origen puede verse como la del gateway del bridge. En el VPS, con iptables DNAT, se conserva la real. Queda documentado.
- **Safari y las cookies `Secure` en `http://localhost`** en desarrollo: se documenta usar Chrome o Firefox, o el proxy local con TLS interno.
- **Tamaño**: es la tarea M más grande de la épica. Si el paso 3 (despliegue) se alarga, el spec permite sacarlo a una tarea S aparte. Te lo diría antes de hacerlo.

## Verificación
```bash
cd apps/platform-api && pnpm install && pnpm exec prisma generate && pnpm lint && pnpm build && pnpm test && pnpm test:e2e
cd ../platform-web && pnpm install && pnpm lint && pnpm build && pnpm test
cd ../.. && docker compose -f docker-compose.platform.yml --env-file .env.platform.example config >/dev/null
# con un .env.platform local (no versionado) y PLATFORM_ADMIN_URL=https://localhost:8443
docker compose -f docker-compose.platform.yml --env-file .env.platform up -d --build
docker compose ... run --rm platform-migrate
docker compose ... exec platform-postgres psql -U platform_runtime -d platform -c 'DELETE FROM "AuditEvent"'   # → permission denied
docker compose ... run --rm -e TEAM_TOTP_ENCRYPTION_KEY= platform-api node dist/main.js; echo "exit=$?"          # → exit≠0
curl -skI https://localhost:8443/ | grep -i "content-security-policy\|x-frame-options"
docker compose ... run --rm platform-api pnpm team:create-owner --email a@b.c --name Prueba   # y login manual + alta TOTP en el navegador
node scripts/docs/generate.mjs --check
git status --short   # nada en apps/backend ni apps/frontend
```
Además compruebo cada criterio de aceptación del prompt y reviso el diff de auth, guard y migración.
