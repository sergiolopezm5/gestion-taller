# T-0054 · log

> Lo lee la próxima sesión en lugar del historial de la conversación. Telegráfico. Máx. ~40 líneas por iteración.

## 2026-12-11 · iteración 1 · opus-5.5/high

**Resultado:** hecho — backend y front verificados; security APTO; qa LISTO; Docker local probado por el usuario. Commit y merge a cargo del usuario. No publicar antes de T-0055.

**Cambios**
- `apps/backend/prisma/schema.prisma` — `WorkOrderService.isDefault`; índice único parcial `WorkOrderService_workOrderId_isDefault_key` (D-338).
- `migrations/20261211100000_servicio_principal` — backfill SQL en todos los tenants, facturadas incluidas: crea principal donde no hay servicios; marca como principal el de menor posición y renombra «Servicio» a `''`; en OT de un servicio lleva líneas y fichajes sueltos al principal sumando minutos (D-340).
- `work-order-services/lib/default-service.ts` — reglas de servicio principal y General (D-336, D-337, D-339).
- `work-order-services/*` — PATCH `serviceId: null` con 1 servicio al principal; mover M.O. arrastra piezas; `DELETE /services/:id?moveLinesTo=default|general` (principal → 409; fichajes al principal); `name: ''` solo en principal.
- `time-entries/*` — `workOrderServiceId` opcional (M.O. o principal); `ValidationPipe` (transform + whitelist) en `start`, `admin` y `PATCH :id` (D-343); visitas fichan en el principal.
- `assistant/*` — sin pista va al principal (M.O., material, fichaje); principal sin nombre como «Servicio principal» en dudas y resúmenes (D-342).
- `work-orders/work-order-time-metrics.service.ts` — estimación de OT = suma por servicio de max(estimación, suma de M.O.) + M.O. de General (D-341).
- `estimations/estimations.service.ts` — historial excluye servicios sin nombre y sin plantilla.
- `work-order-services/work-order-services.controller.ts` (+ DTO) — endpoint y validación del DELETE.
- `apps/frontend/src` — TV y organizador reconocen el principal por nombre vacío; tipos `isDefault` y `workOrderServiceId?`; M.O. nace «Mano de obra» y exige tiempo (solo front, D-345); diálogo de M.O. rediseñado; «Eliminar» en pie vía `secondaryAction` de `ResponsiveModal`/`FormModal`.
- `scripts/verify-servicio-principal-backfill.sh` — verificación del backfill en BD desechable.
- Docs: `features.md` F-SRV, `glossary.md`, `security.md` SEC-03 (parcial), `T-0055` prompt actualizado (selector de estado unificado).

**Decisiones**
- D-336 a D-345 en `decisions/LOG.md`.
- D-318 sustituida en parte por D-344.

**Verificación**
- backend: build ✅ · `pnpm test` 3156 ✅ con los 21 fallos previos (customers ×2, vehicles ×2, capacity, tenant-isolation) · ~85 tests nuevos · script de backfill ✅ (BD desechable).
- frontend: lint ✅ · build ✅ · Vitest 459 ✅ · ~17 tests nuevos.
- security: APTO (P2 de SEC-03 corregido; P3 del backfill corregido) · qa: LISTO (bug de etiqueta vacía en asistente corregido, D-342).
- manual: Docker local probado por el usuario.

**Pendiente / riesgos**
- No publicar entre T-0054 y T-0055: el principal sin nombre sale con título vacío en la tarjeta de servicio hasta T-0055.
- Fichajes sin servicio ya existentes en OT de 2 o más servicios no se migran (D-340).
- El tiempo obligatorio de la M.O. solo se aplica en el front (D-345).
- Concurrencia en el relleno del principal: solo la protege el índice único.
- El generador de docs etiqueta el `@Query` del DELETE como `body:` (imprecisión menor).
