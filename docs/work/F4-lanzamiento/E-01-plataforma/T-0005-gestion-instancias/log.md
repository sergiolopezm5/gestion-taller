# T-0005 · log

> Lo lee la próxima sesión en lugar del historial de la conversación. Telegráfico. Máx. ~40 líneas por iteración.

## 2026-11-26 · iteración 1 · opus/high (modo plan)

**Resultado:** hecho — modelo de clientes, instancias y talleres gestionados, con estados, secretos de alta y panel en `platform-web`; la plataforma aún no habla con ninguna instancia.

**Cambios**
- `apps/platform-api/prisma/migrations/20261126142335_t0005_clients_instances/` — `Client`, `Instance`, `ManagedTenant`. Índice único parcial: una sola instancia SAAS no borrada. CHECK: SAAS ⇔ sin cliente. FKs RESTRICT. GRANTs por columnas a `platform_runtime`, sin DELETE/TRUNCATE.
- `apps/platform-api/src/{clients,instances,managed-tenants,overview,lifecycle}/` — módulos y transiciones de estado puras; secretos puros (token y código de activación).
- `apps/platform-api/src/common/validators/text.ts` — trim, longitud, sin controles C0/C1, bidi ni anchura cero; `omittable` para el PATCH de `name`.
- `apps/platform-api/src/common/dto/` — DTOs del panel con longitudes máximas.
- `apps/platform-web/src/features/{clients,instances,overview,tenants}/` — `/clientes`, `/clientes/:id`, `/instancias`, `/instancias/:id`, `/instancias/:id/talleres/:tid`; Inicio con recuentos (`/overview`). Acciones de OWNER ocultas a SUPPORT; reauth TOTP. Token y código en `OneTimeSecretDialog` (estado local, mutación reseteada). Botón destructivo en suspender y dar de baja.
- Tests: `apps/platform-api/test/db/{clients,instances,managed-tenants,no-secrets}.e2e-spec.ts`.
- Docs: `architecture/platform.md` (clientes, instancias y talleres; roles y GRANTs), `product/features.md` (F-PLATFORM), `architecture/deployment-models.md` (alta de talleres), `architecture/security.md` (SEC-18 y SEC-20 parciales).
- Sin cambios en `apps/backend` ni `apps/frontend`.

**Decisiones**
- D-053 a D-057 en `decisions/LOG.md`.
- Desviaciones aceptadas: la SaaS nace ACTIVE y sin token; altas de taller solo en SaaS PENDING_REGISTRATION|ACTIVE; `reason` obligatorio también al reactivar; NIF normalizado.

**Verificación**
- `platform-api`: lint ✅ · build ✅ · unit 13 suites / 56 tests ✅ · e2e con Postgres real 13 suites / 236 tests ✅.
- `platform-web`: lint ✅ · build ✅ · 8 ficheros / 32 tests ✅.
- Stack local `docker-compose.platform.yml` recreado desde cero con migraciones aplicadas ✅.
- `node scripts/docs/generate.mjs --check` ✅.
- QA: LISTO. Seguridad: APTO sin P0–P2. P3 corregidos: cascada de taller borrado con `FOR UPDATE` y filtro (evita reescribir o auditar dos veces); secreto retenido en la MutationCache, corregido con `reset()`; controles C1, bidi y anchura cero rechazados; `.bak` suelto borrado.
- Hallazgo de QA corregido: PATCH con `name` vacío o `null` devolvía 200 e ignoraba el cambio; ahora da 400.

**Pendiente / riesgos**
- El selector de cliente carga los 100 primeros, sin búsqueda.
- La ficha de instancia no pinta `tenantCounts`.
- No se ha revisado a anchura móvil en navegador real.
- La carrera entre baja de taller y baja de instancia se prueba con iteraciones (no determinista).
- Sin test de rollback forzando fallo de auditoría en estos módulos.
- SEC-18 sigue abierto: falta rate limit y respuesta idéntica en `/activar` (T-0008a).
- La plataforma no habla con instancias: crear un taller no crea el Tenant en la app, y no se ven los tenants existentes. Llega con T-0012 (adopción) y T-0008a (agente). Mientras, siguen los scripts `tenant:*`.
- Siguiente: T-0012 (contrato v1, borrador; afinar con `/nuevo-prompt T-0012` antes de ejecutar).
