---
id: T-0001
titulo: Desactivar el autorregistro y limitar SUPERADMIN a su propio taller (SEC-01)
fase: F1-seguridad
tipo: security
feature: F-AUTH
prioridad: P0
estado: preparado
creado: 2026-11-23
epica: —
lanzar:
  modelo: opus
  esfuerzo: high
  modo: plan
  comando: claude --model opus --effort high --permission-mode plan
agentes: [backend, qa, security]
rama: hotfix/T-0001-registro-superadmin   # desde main: afecta a producción
depende_de: []
---

# T-0001 · Desactivar el autorregistro y limitar SUPERADMIN a su taller (SEC-01)

## Cómo lanzarlo

`claude --model opus --effort high --permission-mode plan` desde la raíz del repo y escribe `/ejecutar T-0001`.
¿Por qué esta configuración? Toca la autenticación y la autorización en producción: hay que razonar el diseño y aprobarlo antes de escribir.

## Objetivo

Hoy cualquiera en internet puede llamar a `POST /auth/register`. Eso crea un tenant y un usuario **SUPERADMIN**, y ese rol abre `/admin/*`, cuyos endpoints no filtran por taller: listan todos los tenants y cambian sus features con un `:tenantId` cualquiera.

Al terminar esta tarea:
- Nadie puede registrarse.
- Los talleres se dan de alta por script.
- SUPERADMIN sigue siendo el usuario principal de cada taller, pero **solo dentro de su tenant**.
- Desaparece de la app del taller todo acceso entre tenants.

## Modelo de destino (decidido el 2026-11-24, ADR 0003 · D-003, D-008, D-009)

- **App del taller** (`apps/backend` + `apps/frontend`, BD multi-tenant): solo usuarios de talleres. Cada tenant nuevo nace con un usuario principal **SUPERADMIN** (el dueño), con todos los poderes **dentro de su taller**: implica ADMIN, limpieza de datos, usuarios…
- **Plataforma** (futura, épica propia en F4; `docs/decisions/0003-plataforma-separada.md`): una app separada en este mismo repo, con su BD, sus usuarios (el proveedor y el equipo de desarrollo) y su dominio. Desde ella se registrarán, configurarán, suspenderán y actualizarán todos los clientes, SaaS y dedicados. El mecanismo de comunicación entre la plataforma y las instancias se diseña en esa épica, **no aquí**.
- Por tanto, **no** se crea ningún rol ni flag de plataforma en la BD de los talleres. Se descarta la propuesta anterior de `isPlatformAdmin` / `PLATFORM_ADMIN`.

## Contexto mínimo (leer solo esto)

- `docs/decisions/0003-plataforma-separada.md`
- `docs/architecture/security.md` §Riesgos (SEC-01, SEC-11)
- `apps/backend/src/auth/auth.service.ts:15-38`: register asigna `Role.SUPERADMIN`, no usa transacción y lanza `throw new Error` si el email existe
- `apps/backend/src/auth/auth.controller.ts:10-24`: `@Body()` sin ValidationPipe
- `apps/backend/src/admin/admin.controller.ts` + `admin.service.ts`: `/admin/tenants` y `PATCH /admin/tenants/:tenantId/features`, sin TenantGuard
- `apps/frontend/src/features/settings/api/settings-api.ts:39-46` y `settings/pages/settings-integraciones-page.tsx:5,32,158`: el SUPERADMIN activa `plateLookupAllowed` con el `tenantId` que quiera ("temporal hasta panel SaaS")
- `apps/backend/src/common/guards/roles.guard.ts:6-12`: SUPERADMIN implica ADMIN (se mantiene)
- Usos de SUPERADMIN: `grep -rn "SUPERADMIN" apps/backend/src apps/frontend/src` (maintenance, users, me, time-entries…)
- `docs/_generated/api-endpoints.md`, bloques `/auth` y `/admin`

## Requisitos / criterios de aceptación

- [ ] Con `ALLOW_PUBLIC_SIGNUP` sin definir o `false`, `POST /auth/register` responde 404, o 403 si se justifica en el plan. El flag solo sirve para desarrollo: el autorregistro futuro llegará a través de la plataforma, no por este endpoint.
- [ ] Ningún usuario de la app del taller, sea del rol que sea, puede leer ni modificar otro tenant. Propuesta a validar en el plan: **eliminar `/admin/*`** y su uso en el frontend (la sección de SUPERADMIN en Integraciones), en vez de protegerlo con un token de máquina. El contrato entre la plataforma y la instancia se diseñará en la épica de la plataforma.
- [ ] Mientras no exista la plataforma, hay scripts documentados en `docs/deployment-vps.md` para:
  - Crear un taller con su usuario principal SUPERADMIN, en una `$transaction` y con la contraseña pedida o generada, nunca por defecto.
  - Activar o desactivar features de un tenant (`plateLookupAllowed`).
  Por ejemplo, `prisma/scripts/create-tenant.ts` y `set-tenant-features.ts`. Valen también para instalar una instancia dedicada.
- [ ] Todo lo que SUPERADMIN hace hoy dentro de su taller (maintenance, users, me, time-entries…) sigue funcionando y queda filtrado por el tenant del JWT. Revisa cada uso del grep.
- [ ] `register` (mientras exista) y `login` validan el DTO (ValidationPipe). Email duplicado → 409 con mensaje en español. Tenant y usuario se crean en una `$transaction`.
- [ ] Tests:
  - Register desactivado → 404/403.
  - `/admin/*` ya no existe (404).
  - Un SUPERADMIN de A no lee ni modifica nada de B en maintenance ni en users.
  - Body inválido → 400; duplicado → 409.
  - El script de alta crea tenant y SUPERADMIN de forma atómica.
- [ ] **Comprobación en producción, que hace el usuario** (los agentes no acceden a la BD de producción): da al usuario la consulta SQL para listar los tenants y usuarios creados por el registro abierto (los tenants con su fecha de alta y su número de usuarios), para que confirme que no hay registros ajenos.
- [ ] Docs:
  - SEC-01 cerrado en `security.md` y SEC-11 parcial.
  - Fila F-SAAS en `features.md`: sustituido por scripts hasta F-PLATFORM.
  - Flags regenerados.
  - D-NNN en `decisions/LOG.md` si se decide algo nuevo.
- [ ] Changelog: Seguridad: "El registro público de talleres queda desactivado; las altas las hace el proveedor."

## Fuera de alcance

- La plataforma, su API y el sistema de actualizaciones: épica propia (siguiente `/nuevo-prompt`).
- Rate limiting (SEC-02): tarea aparte. Con el registro desactivado, el riesgo queda reducido al login.
- Los renombrados de UI y los toasts (F2).

## Decisiones abiertas (preguntar al usuario antes de implementar)

Resuelto con el usuario el 2026-11-24:
- El autorregistro se desactiva; los talleres los da de alta el proveedor (D-003).
- SUPERADMIN es el usuario principal de cada taller, limitado a su tenant. En producción, el dueño del taller actual ya es SUPERADMIN y sigue así (D-008).
- La plataforma va aparte, con BD y usuarios propios (D-009, ADR 0003).

Validar en el plan (no bloquea): eliminar `/admin/*` (recomendado) o dejarlo detrás de un token de máquina.

## Plan sugerido por agente

1. **Orquestador**: crear `hotfix/T-0001-registro-superadmin` desde `main` y fijar en el plan qué pasa con `/admin` y qué hacen los scripts. El cambio de frontend (quitar la sección de Integraciones) es pequeño y lo hace él directamente.
2. **backend**: flag y register, DTOs, la transacción, el 409, retirar `/admin`, los scripts de alta y de features, y revisar los usos de SUPERADMIN.
3. **qa**: tests de los criterios (register, `/admin`, aislamiento de SUPERADMIN entre tenants, duplicados y script).
4. **security**: revisar el diff contra SEC-01 y confirmar que no aparece ninguna escalada nueva entre tenants.

## Verificación

```bash
cd apps/backend && pnpm lint && pnpm build && pnpm test
cd ../frontend && pnpm lint && pnpm build
cd ../.. && node scripts/docs/generate.mjs && grep -A3 "^## /admin\|^## /auth" docs/_generated/api-endpoints.md
```
