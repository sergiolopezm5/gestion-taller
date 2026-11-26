---
id: T-0004
titulo: Esqueleto de la plataforma (platform-api + platform-web) con login TOTP y auditoría
fase: F4-lanzamiento
tipo: feature
feature: F-PLATFORM
prioridad: P1
estado: preparado
creado: 2026-11-25
afinado: 2026-11-26
epica: E-01
lanzar:
  modelo: opus
  esfuerzo: high
  modo: plan
  comando: claude --model opus --effort high --permission-mode plan
agentes: [backend, frontend, qa, security]
rama: feat/T-0004-esqueleto-plataforma
depende_de: [T-0003]
---

# T-0004 · Esqueleto de la plataforma (platform-api + platform-web) con login TOTP y auditoría

## Cómo lanzarlo

`claude --model opus --effort high --permission-mode plan` desde la raíz del repo y escribe `/ejecutar T-0004`.
¿Por qué esta configuración? Dos apps nuevas, BD nueva y autenticación del equipo con requisitos de seguridad estrictos; modo `plan` para aprobar la estructura antes de escribir. Revisa `security` al final.

## Objetivo

Crear las dos aplicaciones nuevas de la plataforma, vacías de negocio pero **seguras y desplegables**: el equipo del proveedor (OWNER/SUPPORT) entra con contraseña + TOTP, todo queda auditado y el panel solo se sirve en un host de administración restringido. Sin clientes, instancias ni licencias todavía (T-0005 en adelante).

Referencia: [spec de la épica](../spec.md) (modelo de datos, roles, pantallas) y [ADR 0004](../../../../decisions/0004-plataforma-contrato-licencias-actualizaciones.md) §5 (Panel del equipo) y §7 (nombres y stack).

## Contexto mínimo (leer solo esto)

- `docs/work/F4-lanzamiento/E-01-plataforma/spec.md` — secciones "Modelo de datos" (TeamUser, AuditEvent), "Roles del equipo", "Pantallas", y la fila T-0004 de "Partición"
- `docs/decisions/0004-plataforma-contrato-licencias-actualizaciones.md` §5 "Panel del equipo" y §7
- `docs/architecture/security.md` — SEC-16 (host compartido), SEC-20 (entrada no confiable/CSP), SEC-02 (rate limit: aquí se resuelve dentro de la plataforma)
- `docs/deployment-vps.md` §1–§6 y §9 — despliegue y backups actuales, que hay que replicar para la plataforma sin tocar los del taller
- `docker-compose.prod.yml` y `docker/proxy/nginx.prod.conf` — patrón de servicios, healthchecks y proxy a copiar (el compose de la plataforma es **otro fichero**)
- `apps/backend/src/main.ts`, `apps/backend/src/auth/auth.service.ts` y `apps/backend/package.json` — pila (NestJS 10, Prisma 5, `bcryptjs`, jest) y convenciones que se reutilizan; **no se importa código de `apps/backend`**
- `apps/backend/src/scripts-cli/tenant-scripts.spec.ts` y `apps/backend/prisma/scripts/create-tenant.ts` — patrón de alta por CLI (contraseña generada o pedida por TTY, nunca por argumento) para el primer OWNER
- `docs/architecture/design-system.md` y `apps/frontend/src/shared/ui/` — tokens y primitivas que `platform-web` debe copiar/reutilizar (es otra app: ver decisión abierta 2)

## Requisitos / criterios de aceptación

### Estructura

- [ ] `apps/platform-api` (NestJS 10 + Prisma 5 + PostgreSQL, BD `platform`) y `apps/platform-web` (React 19 + Vite + TanStack Query + Tailwind/Radix), cada una con su `package.json`, lockfile, `Dockerfile` y tsconfig, como `apps/backend` y `apps/frontend` (no hay `package.json` raíz)
- [ ] `docker-compose.platform.yml` (+ `.env.platform.example`, **sin valores que funcionen**) con `platform-postgres`, `platform-migrate`, `platform-api`, `platform-web` y su proxy, **red, volúmenes y usuario de sistema propios**, sin compartir BD ni secretos con el compose del taller
- [ ] URLs solo por entorno: `PLATFORM_PUBLIC_URL`, `PLATFORM_ADMIN_URL`; nada de dominios en el código (principio 3 de `deployment-models.md`)
- [ ] Host de administración **separado** del futuro host de la API de instancias (`/v1`, T-0005): este task solo expone el de administración; la restricción por lista blanca de IP/VPN se configura en el proxy por variable (`ADMIN_ALLOWED_CIDRS`) y está documentada

### Modelo y BD

- [ ] Prisma de la plataforma con `TeamUser` y `AuditEvent` según el spec (sin el resto de entidades), con la migración inicial aditiva
- [ ] `AuditEvent` de solo inserción: la migración crea el rol de BD del runtime con solo `INSERT`/`SELECT` sobre esa tabla (sin `UPDATE`/`DELETE`/`TRUNCATE`); la migración es dueña de las tablas
- [ ] Copia de la auditoría fuera del host: script `scripts/platform/backup-audit.sh` (o equivalente) que exporta `AuditEvent` junto al backup diario de la BD de la plataforma, con su `restore` documentado

### Autenticación del equipo

- [ ] Primer OWNER por CLI (`pnpm team:create-owner`): contraseña generada o pedida por TTY, nunca por argumento; no existe ningún endpoint de alta pública
- [ ] Login por email + contraseña (hash `bcryptjs`, ver decisión abierta 1) y **TOTP obligatorio** (RFC 6238): el primer acceso fuerza el alta del TOTP (`/cuenta/2fa`), muestra los **códigos de recuperación** una sola vez y guarda solo su hash; el secreto TOTP se guarda **cifrado** con una clave de entorno propia (`TEAM_TOTP_ENCRYPTION_KEY`, sin valor por defecto: la API no arranca sin ella)
- [ ] Un código TOTP **no se puede reutilizar** (se guarda el último usado) y se acepta la ventana mínima de deriva (±1 paso)
- [ ] Bloqueo con **espera creciente** tras fallos de contraseña o TOTP (campos `failedAttempts`/`lockedUntil`); la respuesta es la misma para email inexistente y contraseña errónea, con tiempo de respuesta homogéneo (se compara contra un hash falso; evita repetir SEC-14)
- [ ] Rate limit por IP y por cuenta en `/auth/*` dentro de `platform-api`
- [ ] Sesión en **cookie HttpOnly + Secure + SameSite=Strict**, de 8 h, **revocable en la BD** (tabla de sesiones; el guard la consulta en cada petición, sin JWT sin estado); cierre de sesión y "cerrar todas las sesiones" (propia y, para OWNER, de otro usuario)
- [ ] Guard global que **deniega por defecto**: toda ruta exige sesión salvo una lista blanca explícita (login, 2FA, health) con test que falla si se añade una ruta sin decorador
- [ ] `@Roles()` explícito en cada controlador; matriz del spec: SUPPORT solo ve y no gestiona equipo; las acciones solo de OWNER **piden TOTP otra vez** (re-autenticación con ventana corta, p. ej. 5 min)
- [ ] Gestión del equipo (OWNER): crear usuario (envía contraseña temporal por canal manual, forzando cambio y alta de TOTP en el primer acceso), desactivar, cambiar rol, restablecer 2FA; un OWNER no puede quitarse a sí mismo el último rol OWNER

### Auditoría

- [ ] `AuditEvent` con fecha, actor, acción, entidad + id, antes/después **sin secretos**, IP y user-agent; se registran: login correcto y fallido, alta/baja de TOTP, cambios de equipo, revocación de sesiones y acciones sensibles re-autenticadas
- [ ] Pantalla `/auditoria` (solo lectura, filtros por actor, acción y fechas, paginada) y `GET /audit` con ese filtro

### platform-web

- [ ] Rutas: `/login`, `/login/2fa`, `/cuenta/2fa`, `/` Inicio (vacío con el aviso "Aún no hay datos"), `/equipo` (OWNER) y `/auditoria`; en español y con los componentes del design system (sin colores de paleta, hex, `text-[Npx]` ni elementos nativos con primitiva)
- [ ] Claves de datos en un `query-keys.ts` propio y peticiones por un `httpRequest()` propio (mismo patrón que la app del taller)
- [ ] **CSP estricta** servida por el proxy (sin `unsafe-inline` de scripts), `X-Frame-Options`/`frame-ancestors 'none'`, `Referrer-Policy`, `X-Content-Type-Options`; nada de lo que lleguen a enviar las instancias se pinta como HTML (regla fijada ya para T-0005)
- [ ] La cookie de sesión no es legible por JS; protección CSRF (SameSite=Strict + cabecera personalizada o token) comprobada en un test

### Tests y calidad

- [ ] Tests (`platform-api`, jest): login correcto/incorrecto, TOTP válido/inválido/reutilizado, bloqueo y espera creciente, sesión revocada deja de valer, guard deniega por defecto, matriz OWNER/SUPPORT, re-autenticación en acción sensible, auditoría de cada acción listada, `AuditEvent` sin `UPDATE`/`DELETE` (ver verificación), errores iguales para email inexistente y contraseña errónea
- [ ] Test de arranque: `platform-api` **no arranca** si falta `TEAM_TOTP_ENCRYPTION_KEY`, la clave de sesión o `DATABASE_URL`
- [ ] Tests de `platform-web`: al menos login + 2FA y que `/equipo` no se muestra a SUPPORT (primer front con tests del repo: usar Vitest + Testing Library y dejar la receta en `docs/architecture/testing.md`)
- [ ] `pnpm lint` y `pnpm build` en ambas apps sin errores nuevos

### Docs y changelog

- [ ] `docs/architecture/platform.md` (nuevo): estructura de `platform-*`, variables de entorno, cómo crear el primer OWNER, cómo correr en local y la matriz de roles
- [ ] `docs/deployment-vps.md`: sección nueva "Plataforma" (subdominio, compose propio, backup propio, lista blanca de IP); sin cambiar los pasos del taller
- [ ] `scripts/docs/generate.mjs`: que también genere `_generated/platform-api-endpoints.md` y `platform-data-model.md` (o que ignore `apps/platform-*` si no se implementa; decisión en el plan) y `node scripts/docs/generate.mjs --check` pasa
- [ ] `docs/product/features.md` (F-PLATFORM: esqueleto hecho) y `docs/architecture/security.md` (SEC-20: CSP y esquema de entrada; SEC-16 sigue abierto hasta mudar de VPS)
- [ ] Changelog (Interno): "Esqueleto de la plataforma de gestión: acceso del equipo con verificación en dos pasos y auditoría (T-0004)"

## Fuera de alcance

- Clientes, instancias, talleres, planes, licencias, releases y despliegues (T-0005 en adelante); la API pública para instancias (`/v1`) y su host
- Mudar la plataforma a un VPS aparte y rotar su clave de firma (tarea F4 aparte, D-028, SEC-16)
- La clave de firma Ed25519 de estados deseados y licencias (llega con T-0005)
- Despliegue real en el VPS: se entrega el compose y la guía; lo aplica el usuario
- Cualquier cambio en `apps/backend` o `apps/frontend`

## Decisiones abiertas (preguntar al usuario antes de implementar)

1. **Hash de contraseñas:** por defecto `bcryptjs` coste 12 (ya en la pila, sin compilación nativa). Alternativa: `argon2id` si el usuario prefiere. Decidir en el plan
2. **Sistema de diseño en `platform-web`:** al no haber paquete compartido ni `package.json` raíz, ¿se copian los tokens y primitivas necesarios de `apps/frontend` (por defecto) o se extrae un paquete común? La copia es lo pedido por el ADR 0004 ("sin paquete común" en el contrato) y no obliga a tocar el front del taller; confirmar
3. **Estructura del repo:** se mantiene "un lockfile por app" (como hoy). Si `/ejecutar` ve que el nuevo pnpm-workspace complica el CI futuro, proponerlo en el plan, no hacerlo sin aprobar
4. **Sesiones:** tabla en la propia BD de la plataforma (por defecto) frente a Redis. Por defecto la tabla: no añade servicios

## Plan sugerido por agente

1. **backend**: `apps/platform-api` (módulos `auth`, `team`, `audit`, `common` con guard por defecto y roles), Prisma + migración con el rol de solo inserción en `AuditEvent`, CLI `team:create-owner`, rate limit, cifrado del secreto TOTP, cabeceras
2. **frontend**: `apps/platform-web` con las 6 rutas, copia mínima del design system, `httpRequest`/`query-keys`, `useAppAlert`/toasts del patrón existente
3. **backend** (infra): `docker-compose.platform.yml`, `.env.platform.example`, proxy con CSP y lista blanca, backup y copia de auditoría, `docs/deployment-vps.md`
4. **qa**: los tests listados (api con Postgres de prueba para el rol de solo inserción; web con Vitest) y la receta en `testing.md`
5. **security** (solo lectura, obligatorio): revisa auth, sesiones, TOTP, auditoría, CSP/CSRF y el compose; los hallazgos P1/P2 se corrigen antes de cerrar

## Verificación

```bash
cd apps/platform-api && pnpm install && pnpm exec prisma generate && pnpm lint && pnpm build && pnpm test
cd ../platform-web && pnpm install && pnpm lint && pnpm build && pnpm test
cd ../.. && docker compose -f docker-compose.platform.yml --env-file .env.platform.example config >/dev/null
docker compose -f docker-compose.platform.yml up -d --build
docker compose -f docker-compose.platform.yml run --rm platform-migrate
# el rol del runtime no puede modificar la auditoría (debe fallar con "permission denied")
docker compose -f docker-compose.platform.yml exec platform-postgres \
  psql -U platform_runtime -d platform -c 'DELETE FROM "AuditEvent"'
# la API no arranca sin la clave de cifrado del TOTP
docker compose -f docker-compose.platform.yml run --rm -e TEAM_TOTP_ENCRYPTION_KEY= platform-api node dist/main.js; echo "exit=$?"
curl -sI http://localhost:<puerto-admin>/ | grep -i "content-security-policy\|x-frame-options"
node scripts/docs/generate.mjs --check
git status --short   # no hay cambios en apps/backend ni apps/frontend
```
