# T-0046 · log

> Lo lee la próxima sesión en lugar del historial de la conversación. Telegráfico. Máx. ~40 líneas por iteración.

## 2026-12-13 · iteración 1 · Opus/esfuerzo alto (sesión principal) + agente security

**Resultado:** hecho. SEC-05 cerrado. Sin commit ni merge (lo hace el usuario).

**Causa**
- `jwt.strategy.ts` validaba solo la firma: un token válido 1 día después de quitar el acceso seguía entrando con el rol antiguo.

**Cambios**
- `prisma/migrations/20261213100000_user_token_version/` — `User.tokenVersion Int @default(0)` (aditiva).
- `src/auth/jwt.strategy.ts` — `validate` hace `user.findUnique` por PK (select tenantId/role/tokenVersion). 401 si no existe, si el tenant del token ≠ BD o si `(payload.ver ?? 0) !== tokenVersion`. `request.user` lleva rol y tenant de la BD.
- `src/auth/auth.service.ts` — el login firma `ver`.
- `src/users/users.service.ts` — `updateTenantUser` sube `tokenVersion` si cambia el rol.
- `prisma/seed.ts` — el reset de contraseña del admin sube la versión (P3 de la revisión, corregido).
- Tests nuevos: `src/auth/jwt.strategy.spec.ts`, `src/security/sec-05-jwt-revocation.spec.ts` (HTTP con guards reales; con la estrategia antigua fallan 5 de 7). Casos en `users.service.spec.ts` y `auth.service.spec.ts`.
- `src/testing/session-users.ts` (helper) y mocks ajustados en `tenant-isolation.spec.ts`, `admin-removed.spec.ts`, `customers/vehicles.controller.spec.ts`, `testing/fake-customers-vehicles-prisma.ts`.
- `docs/_generated/data-model.md` regenerado.

**Decisiones**
- D-394 — revalidación por PK en cada petición, sin caché; versión `tokenVersion` en el token; cambiar rol cierra sesiones; sin «cerrar sesión en todos los dispositivos» (decisión del usuario).

**Hallazgos**
- No existe «desactivar usuario» ni cambio de contraseña en la app del taller: la regla queda para cuando existan (D-394).
- Las suscripciones push se borran por `onDelete: Cascade` al borrar el usuario (cubierto con test).
- El front ya trata un 401 con sesión como sesión revocada (T-0056): sin cambios de frontend.

**Coste medido**
- Consulta por PK en Postgres local, 2000 consultas: media 0,32 ms, p50 0,30, p95 0,48, p99 0,60 ms por petición autenticada.

**Verificación**
- Backend: lint ✅, build ✅, 166 suites / 3807 tests ✅.
- Frontend: lint ✅, build ✅, 134 ficheros / 1135 tests ✅ (sin cambios de código).
- `docs/_generated` al día (`generate.mjs --check`).
- Migración aplicada en el Docker local.
- Revisión de security: APTO, sin P0/P1/P2.

**Pendiente / riesgos**
- P3 aceptado: dos PATCH de rol concurrentes con lectura desfasada podrían no subir la versión. Los permisos no se ven afectados (el rol sale de la BD). Nota en `architecture/security.md` SEC-05.
- Cualquier vía futura de desactivar usuario o cambiar contraseña debe subir `tokenVersion` (D-394).
