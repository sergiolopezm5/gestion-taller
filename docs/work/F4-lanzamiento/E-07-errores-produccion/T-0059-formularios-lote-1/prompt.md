---
id: T-0059
titulo: Formularios lote 1 — taller diario (OT, vehículos, agenda, recepción, fichajes y visitas)
fase: F4-lanzamiento
tipo: refactor
feature: F-WO
prioridad: P2
estado: preparado
creado: 2026-12-12
epica: E-07
lanzar:
  modelo: sonnet
  esfuerzo: high
  modo: plan
  comando: claude --model sonnet --effort high --permission-mode plan
agentes: [backend, frontend, qa]
rama: feat/T-0059-formularios-lote-1
depende_de: [T-0058]
---

# T-0059 · Formularios lote 1 — taller diario

## Cómo lanzarlo

`claude --model sonnet --effort high --permission-mode plan` desde la raíz del repo y escribe `/ejecutar T-0059`.
¿Por qué esta configuración? Aplicar un patrón ya decidido (ADR 0009), pero son 20 formularios (~4.300 líneas) y 8 DTO del backend; el modo `plan` deja aprobar el orden de trabajo y el esfuerzo alto evita que se pierda el hilo. Una sola tarea por decisión del usuario (no se parte en a/b). Si el contexto se llena, el `log.md` es la memoria entre sesiones: migrar por grupos y anotar en él los ficheros hechos.

## Objetivo

Migrar los 20 formularios del taller diario al patrón de T-0058 (react-hook-form + zod, `components/ui/form.tsx`): error marcado y explicado en su campo, validación al salir del campo, foco y scroll al primer error al guardar, contador «N/máx.» con `maxLength` igual que el `@MaxLength` del DTO, y errores del servidor en su campo y en español. Los DTO a los que les falten límites los reciben en esta misma tarea (ADR 0009 § 9). Al cerrar, ninguno de estos formularios mantiene `useState` por campo ni `hasAttemptedSubmit`.

## Contexto mínimo (leer solo esto)

- `docs/decisions/0009-formularios-rhf-zod.md` — **léelo entero**: la receta «Migrar un formulario» (8 pasos), `applyServerErrors` con `fieldMap`, `focusFirstError` y el criterio de límites.
- `docs/work/F4-lanzamiento/E-07-errores-produccion/README.md` § «Formularios por migrar», lote 1: tabla con fichero, DTO y límites actuales.
- `docs/work/F4-lanzamiento/E-07-errores-produccion/T-0058-base-formularios/log.md` — riesgos y bug encontrado (`trigger('jobs.N')` no deja errores en RHF 7.93: validar con la ruta del campo, p. ej. `jobs.N.name`).
- Modelo a copiar (cliente): `apps/frontend/src/features/customers/model/{limits,customer-schema}.ts` y `components/create-customer-form.tsx`. Con arrays y estado derivado: `features/appointments/components/appointment-form.tsx` y `model/appointment-form-schema.ts`.
- Utilidades: `apps/frontend/src/components/ui/form.tsx` (`Form`, `FormField`, `TextFormField`, `FormCharCount`), `shared/forms/{focus-first-error,server-errors,submit,zod-es}.ts` y `shared/ui/responsive-modal.tsx` (banner de error arriba).
- Backend: `apps/backend/src/common/pipes/validation.pipe.ts` (`createValidationPipe`). Los DTO sin `@MaxLength` de este lote están en `vehicles/dto/create-vehicle.dto.ts` y `update-vehicle.dto.ts`; `work-order-services/dto/{create,update}-work-order-service.dto.ts`, `create-work-order-labor.dto.ts`, `create-work-order-service-labor.dto.ts` (y sus `update-*`); `work-order-parts/dto/{create,update}-work-order-part.dto.ts`; `time-entries/dto/{start-own-entry,admin-create-entry,update-entry}.dto.ts` (`notes`); `work-orders/dto/update-work-order.dto.ts:30-40` (`customerContactName`, `customerContactPhone`, `vehiclePlateText`, notas) y el DTO de convertir cita en OT (`ConvertToWorkOrderDto`, notas y km). Ya con límites: `agenda/dto/create-agenda-event.dto.ts`, `work-orders/dto/work-order-consent-signature.dto.ts`, `assistant/dto/assistant.dto.ts` (`RejectDraftDto`), `work-slots/dto/work-slots.dto.ts`.

## Alcance (20 formularios; rutas relativas a `apps/frontend/src/features/`)

**Con campos de texto o números** (esquema zod + `Form`):

| Fichero | DTO | Límites |
|---|---|---|
| `agenda/components/agenda-event-form.tsx` | `CreateAgendaEventDto` / `UpdateAgendaEventDto` | título 200, notas 2000, color 40 |
| `appointments/components/receive-vehicle-dialog.tsx` | `ConvertToWorkOrderDto` | título 120, firmante 200; notas y km: añadir |
| `vehicles/components/create-vehicle-form.tsx` | `CreateVehicleDto` / `UpdateVehicleDto` | añadir: matrícula, marca, modelo, VIN, color, motor, notas. Ya: matrícula `@MinLength(4)`, año ≥ 1886, cc ≥ 1, km ≥ 0 |
| `workOrders/components/create-work-order-form.tsx` | `CreateWorkOrderDto` | título 120, trabajos: nombre 200, descripción 2000; marca y modelo 60 |
| `workOrderServices/components/service-editor-dialog.tsx` | `Create/UpdateWorkOrderServiceDto` | añadir: nombre 200, descripción 2000, nota |
| `workOrderServices/components/labor-editor-dialog.tsx` | `Create/UpdateWorkOrderServiceLaborDto` y `…LaborDto` | añadir: nombre y descripción; reglas numéricas y `@Matches` decimal ya existen |
| `workOrderParts/components/part-editor-dialog.tsx` | `Create/UpdateWorkOrderPartDto` | añadir: nombre, referencia, unidad, etiqueta; importes con `@Matches` decimal |
| `timeEntries/components/start-timer-modal.tsx` | `StartOwnEntryDto` | añadir: notas |
| `timeEntries/components/admin-create-entry-dialog.tsx` | `AdminCreateEntryDto` / `UpdateEntryDto` | añadir: notas; fechas: inicio < fin |
| `assistant/components/reject-draft-modal.tsx` | `RejectDraftDto` | motivo `ASSISTANT_LIMITS.MAX_REASON_LENGTH` (ya con contador a mano: sustituirlo por `FormCharCount`) |
| `planning/components/slot-planner-dialog.tsx` *(sin `<form>`)* | DTO de `work-slots` | etiqueta 200, notas 1000 |
| `planning/components/work-order-visits-dialog.tsx` *(sin `<form>`)* | ídem; usa `VisitsEditor` | ídem |
| `workOrders/components/work-order-consent-section.tsx` *(sin `<form>`)* | `WorkOrderConsentSignatureDto` | firmante 200, texto 4000 |
| `workOrders/components/work-order-title-editor.tsx` *(inline)* | `UpdateWorkOrderDto` | título 120 |
| `workOrders/components/work-order-info-panel.tsx` *(inline)* | `UpdateWorkOrderDto` | añadir: contacto, teléfono, matrícula, notas; km ≥ 0 |
| `workOrderServices/components/service-note.tsx` *(inline)* | `UpdateWorkOrderServiceDto` | nota: añadir |
| `workflow/components/today/reserve-time-dialog.tsx` | ninguno (solo cliente) | de 5 a 1440 min |

**Sin campos de texto** (decisión del usuario: se migran del todo, con `Form`, esquema zod mínimo, banner y foco):

| Fichero | Qué valida |
|---|---|
| `workOrders/components/invoice-work-order-dialog.tsx` | Nada del cliente: `Form` + banner del servidor. Esquema vacío o con lo que haya de confirmación |
| `workOrderServices/components/delete-service-dialog.tsx` | El destino elegido es obligatorio si el servicio tiene líneas |
| `workOrderServices/components/reorder-services-dialog.tsx` | La lista de ids no se pierde ni se duplica |

> `workOrders/components/work-order-info-panel.tsx` y `service-note.tsx` son ediciones **inline** que guardan campo a campo: migrarlas con un `useForm` por bloque o `FormField` por campo, sin convertirlas en modales. Mantener su UX (guardar al salir o con el botón actual).

## Requisitos / criterios de aceptación

- [ ] Los 20 ficheros del alcance usan `Form`/`FormField`/`TextFormField` y un esquema zod (`model/<x>-form-schema.ts`, constantes `<FEATURE>_LIMITS` en `model/limits.ts`). Ningún `hasAttemptedSubmit` ni `useState` de campo; `form.reset(...)` sustituye a los `useEffect` que reiniciaban el estado.
- [ ] **Backend**: cada DTO de la lista ha ganado `@MaxLength` en create **y** update, con holgura y los mismos números que el front (nombres 200, descripciones y notas 2000, referencias y unidades 60, matrícula 20, marca y modelo 60, VIN 40, color 40). Si la columna es `text`, sin migración. Se anotan los límites elegidos en el log (D-NNN, como D-376).
- [ ] Cada texto con `@MaxLength` en su DTO tiene `maxLength` y contador (`TextFormField` con `max`), y no deja escribir de más.
- [ ] Validación al salir del campo y, al enviar con errores, foco y scroll al primero en orden del DOM. En los editores de arrays (`VisitsEditor`, servicios, líneas) se valida con la ruta del campo (`jobs.N.name`), no con `trigger('jobs.N')`.
- [ ] Los errores del servidor llegan a su campo con `applyServerErrors` y `fieldMap` donde la ruta del DTO no coincide con la del formulario (`slots.i.*`, `labors.i.*`…). Lo que no tenga campo va al banner de arriba del modal.
- [ ] Se conservan los avisos que no son errores (confirmaciones, «agenda ocupada», «sin contacto» al recibir) y el flujo de «Descartar cambios» (`useDirtyGuard`, T-0050): el estado de «sucio» pasa a `form.formState.isDirty`.
- [ ] Los formularios con acción rápida desde otra pantalla (crear OT desde la cita, `receive-vehicle-flow`) siguen funcionando igual; la UX de cada diálogo no cambia salvo el error.
- [ ] Tests (jsdom, D-325), al menos por formulario con lógica propia: error al salir de un campo, foco en el primer error al enviar, contador en el límite y un `400` con `errors[]` que acaba en su campo. Backend: un test por DTO que comprueba el límite (201 caracteres falla, 200 pasa). Incluye test de regresión de los campos con ruta de array.
- [ ] Docs: tabla de lotes en el README de E-07 (marcar el lote 1 como hecho); `docs/architecture/frontend.md` si algún caso nuevo (edición inline) pide una nota en el patrón; `node scripts/docs/generate.mjs` si cambian DTO.
- [ ] Changelog: «Interno: formularios del taller diario (órdenes de trabajo, vehículos, agenda, recepción, fichajes y visitas) migrados al patrón común». Y, como cambio visible, en Mejorado: «Los formularios de órdenes, vehículos, agenda y fichajes marcan el error en el campo, enseñan los caracteres que quedan y te llevan al primer error al guardar.»

## Fuera de alcance

- Los lotes 2 y 3 (T-0060 y T-0061): compras, inventario, plantillas, ajustes y usuarios.
- Pipe de validación global y `forbidNonWhitelisted` (T-0047).
- Rediseñar la UX de los diálogos; solo cambia cómo se valida y se muestra el error.
- `appointment-form`, `create-customer-form` y `login-form` (ya migrados en T-0058).

## Decisiones abiertas (preguntar al usuario antes de implementar)

- Ninguna de producto (partición y formularios sin texto: decididas, D-378 y D-379).
- Si algún registro antiguo supera el nuevo límite, el usuario lo verá como error en su campo al editar. Valorar al elegir los números si conviene dejar más holgura (notas 2000 → 4000).

## Plan sugerido por agente

1. **backend**: `@MaxLength` en los DTO de la lista (create y update) con su test por DTO; exportar los números en un comentario o constante para que el front los copie. `pnpm build` y `pnpm test` de los módulos tocados.
2. **frontend**, por grupos y anotando cada grupo hecho en el `log.md`:
   1. OT: `create-work-order-form`, `service-editor-dialog`, `labor-editor-dialog`, `part-editor-dialog`, `delete-service-dialog`, `reorder-services-dialog`, `invoice-work-order-dialog`;
   2. OT inline: `work-order-title-editor`, `work-order-info-panel`, `service-note`, `work-order-consent-section`;
   3. Vehículo, agenda y recepción: `create-vehicle-form`, `agenda-event-form`, `receive-vehicle-dialog`, `reserve-time-dialog`;
   4. Fichajes, asistente y visitas: `start-timer-modal`, `admin-create-entry-dialog`, `reject-draft-modal`, `slot-planner-dialog`, `work-order-visits-dialog`.
3. **qa**: tests por grupo, regresión de rutas de array y barrido final: `grep` de `hasAttemptedSubmit`, `useState` de campo y `errorMessage=` suelto en los 20 ficheros.

## Verificación

```bash
cd apps/backend && pnpm build && pnpm test -- vehicles work-order work-order-services work-order-parts time-entries agenda
npx eslint src/vehicles/dto src/work-order-services/dto src/work-order-parts/dto src/time-entries/dto src/work-orders/dto   # sin --fix
cd ../frontend && pnpm lint && pnpm build && pnpm test
cd ../.. && node scripts/docs/generate.mjs --check
# Barrido: no quedan hasAttemptedSubmit en el alcance
grep -rn "hasAttemptedSubmit" apps/frontend/src/features/{agenda,appointments,vehicles,workOrders,workOrderServices,workOrderParts,timeEntries,planning,workflow}/ || echo "limpio"
# Docker local: crear una OT con un trabajo de 201 caracteres; vehículo sin matrícula; fichaje con inicio posterior al fin; reordenar servicios; recibir una cita sin km
```
