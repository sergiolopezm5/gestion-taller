# T-0001 · log

> Lo lee la próxima sesión en lugar del historial de la conversación. Telegráfico. Máx. ~40 líneas por iteración.

## 2026-11-25 · iteración 1 · opus/high

**Resultado:** hecho — SEC-01 cerrado. Registro público desactivado, `/admin/*` eliminado, SUPERADMIN limitado a su tenant. Pendiente de desplegar (v0.3.1).

**Cambios**
- `apps/backend/src/tenants/lib/create-tenant-with-owner.ts` — tenant + settings + recurso CAPACITY + usuario SUPERADMIN en `$transaction`; duplicado y P2002 → 409 "Ya existe un usuario con ese email."
- `apps/backend/src/tenants/tenants.service.ts` — `createTenantWithOwner`; se elimina `createTenant`.
- `apps/backend/src/auth/public-signup.guard.ts` — 404 en `register` salvo `ALLOW_PUBLIC_SIGNUP=true`; corre antes del ValidationPipe.
- `apps/backend/src/auth/auth.controller.ts` — guard en register; ValidationPipe en register y login.
- `apps/backend/src/auth/dto/register.dto.ts` — `workshopName` IsNotEmpty + MaxLength(120).
- `apps/backend/src/auth/dto/login.dto.ts`, `register.dto.ts` — password MaxLength(128).
- `apps/backend/src/admin/` — borrado; fuera de `app.module.ts`.
- `apps/backend/prisma/scripts/create-tenant.ts`, `set-tenant-features.ts`, `lib/args.ts`, `lib/prompt.ts` — scripts de alta y features; `pnpm tenant:create` · `pnpm tenant:features`.
- `docker-compose.yml`, `.env.prod.example` — `ALLOW_PUBLIC_SIGNUP` comentado.
- `apps/frontend/src/features/settings/api/settings-api.ts` — quitada `adminUpdateTenantFeaturesRequest`.
- `apps/frontend/src/features/settings/pages/settings-integraciones-page.tsx` — quitada la sección SUPERADMIN "Disponibilidad del tenant"; texto "Contacta con tu proveedor para activarla."
- Revisión de usos de SUPERADMIN (users, maintenance, me, time-entries, work-orders, dashboard, shelves): todo filtra por el tenant del JWT; sin cambios.
- Tests (73 casos nuevos, Prisma mock): `src/auth/auth.controller.spec.ts` (19), `src/tenants/lib/create-tenant-with-owner.spec.ts` (6), `src/tenants/tenants.service.spec.ts` (2), `src/scripts-cli/tenant-scripts.spec.ts` (23), `src/security/admin-removed.spec.ts` (6, AppModule real), `src/security/tenant-isolation.spec.ts` (16, guards y servicios reales).
- Docs: `architecture/security.md` (SEC-01 cerrado, SEC-02 reformulado, SEC-03 y SEC-11 parciales, SEC-13 y SEC-14 nuevos), `product/features.md` (F-AUTH, F-SAAS), `deployment-vps.md` §5.1, `API_REFERENCE.md`, `_generated/`.

**Decisiones**
- D-013 — eliminar `/admin/*` en vez de protegerlo con token de máquina — endpoint entre tenants sin uso es superficie de ataque. ADR 0003.
- D-014 — register responde 404 salvo `ALLOW_PUBLIC_SIGNUP=true`; altas por `pnpm tenant:create`. ADR 0003.

**Verificación**
- `apps/backend` build ✅ · `jest` 47/52 suites, 312/319 tests. Fallan 5 suites preexistentes (customers, vehicles, capacity), igual en `main`.
- ESLint de los ficheros tocados ✅ · `pnpm lint` falla en backend y frontend por errores preexistentes en ficheros no tocados.
- `apps/frontend` build ✅.
- `docs/_generated` al día.
- security: APTO (sin P0–P2 en el diff). qa: LISTO.
- manual: no verificado. No hay BD local; los scripts se prueban al desplegar.

**Pendiente / riesgos**
- Usuario: ejecutar en producción la consulta SQL de tenants y usuarios para confirmar que no hubo registros ajenos.
- SEC-13: rotar la clave de RapidAPI expuesta en git.
- SEC-14: enumeración por tiempo en login.
- SEC-12: tests con Postgres real.
- `pnpm lint --fix` del backend reformatea ~130 ficheros; hacerlo en tarea propia.
