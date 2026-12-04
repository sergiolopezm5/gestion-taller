# T-0029 · log

> Lo lee la próxima sesión en lugar del historial de la conversación. Telegráfico. Máx. ~40 líneas por iteración.

## 2026-12-04 · iteración 1 · Opus/high, plan

**Resultado:** hecho — vehículo temporal con marca y modelo opcionales en órdenes, citas y asistente; cierre sin commit ni merge (pendiente OK del usuario).

**Cambios**
- `apps/backend/prisma/schema.prisma` + `migrations/20261204100000_temporary_vehicle_brand_model` — `vehicleBrandText` y `vehicleModelText` (String?, 4 ADD COLUMN aditivas) en `WorkOrder` y `Appointment`.
- `apps/backend/src/common/utils/temporary-vehicle.util.ts` — `normalizeTempText` (trim, vacío→null, sin mayúsculas, máx. 60) y `temporaryVehicleLabel`.
- `apps/backend/src/work-orders/` (service, DTOs create/update, tablero) — 400 si `vehicleId` + marca/modelo; 409 si hay vehículo definitivo; un vehículo real borra los tres campos; búsqueda por marca/modelo; `toCard` con los campos.
- `apps/backend/src/appointments/` (service, DTOs) — crear y actualizar; el seguimiento hereda; `receiveVehicle` y `splitJobs` copian los tres.
- Vistas backend con etiqueta de respaldo a marca/modelo temporales: `dashboard`, `shop-day`, `organizer`, `time-entries` (+ PDF de historial), `work-slots`, `shelves` (esta además lee marca y modelo del vehículo real).
- `apps/backend/src/assistant/` — prompt LLM `vehicle:{brand,model}` en CREATE_WORK_ORDER y CREATE_APPOINTMENT; parser; resolver de dueño (matrícula registrada ignora marca/modelo dictados); PATCH de borradores de creación (`vehicleBrandText`, `vehicleModelText`, `vehicleEdited`); appliers; redictado.
- Frontend: `features/vehicles/components/vehicle-picker.tsx` + `features/vehicles/lib/temporary-vehicle.ts` sustituyen a `WorkOrderVehiclePicker` y `AppointmentVehiclePicker` (borrados). Campos de marca y modelo bajo la matrícula; etiqueta `Temporal · <matrícula> · <marca modelo>`; limpiar vacía los tres.
- Edición de temporal en: create-work-order-form, hook use-work-order-assignment, work-order-info-panel, work-order-summary-cards, appointment-form, tarjetas de acción del asistente (vehicle-chooser, draft-edits, applied-summary). Solo lectura: receive-vehicle-dialog, tarjeta del workflow, work-order-detail-page, documents-work-orders-list, time-entry-display, shelves-manager.
- Cambio de comportamiento: el formulario de cita ya no envía la matrícula si se elige vehículo registrado; al desvincular, la matrícula no queda como temporal.

**Decisiones**
- D-192 a D-198 en `docs/decisions/LOG.md` (D-190 y D-191 venían del planteamiento).

**Verificación**
- `pnpm build` backend ✅ · jest completo: 2137 ✅ / 21 fallos en 6 suites (capacity.service, customers ×2, vehicles ×2, security/tenant-isolation), idénticos en `dev`.
- Tests nuevos: util, work-slot-view, work-orders, appointments, organizer, shop-day, time-entries, dashboard (vehicleLabel), work-slots (listBacklog), workflow toCard, asistente (parser, resolver, PATCH, appliers, DTO y 8 frases).
- Frontend `pnpm build` ✅; eslint de ficheros cambiados ✅. Sin runner de tests de front: el selector no tiene test automático.
- Docker local (`docker-compose up`, localhost:8080), qa por curl: alta, PATCH, 400, 409, borrado, copia al recepcionar y búsqueda en tablero ✅.
- `node scripts/docs/generate.mjs --check` ✅ tras regenerar.

**Pendiente / riesgos**
- Dictar modelo sin marca («para Ibiza») o marca fuera de `CAR_BRANDS` (`apps/backend/src/estimations/lib/job-text.ts`, p. ej. Lancia): se tokeniza como [NOMBRE_n] y marca y modelo quedan vacíos sin aviso. Arreglo: ampliar `CAR_BRANDS`.
- Lint del backend: el script `lint` lleva `--fix` y reformatea ~170 ficheros ajenos (deuda, ver STATUS).
- La importación de calendario no trae marca ni modelo (D-198).
- T-0027 (borrador) debe absorber estos campos como controles por dato, no duplicarlos.
