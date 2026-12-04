---
id: T-0029
titulo: Vehículo temporal con marca y modelo opcionales (selector, citas, órdenes y asistente)
fase: F5-features
tipo: feature
feature: nueva
prioridad: P2
estado: preparado
creado: 2026-12-04
epica: —
lanzar:
  modelo: opus
  esfuerzo: high
  modo: plan
  comando: claude --model opus --effort high --permission-mode plan
agentes: [backend, frontend, qa]
rama: feat/T-0029-vehiculo-temporal-marca-modelo
depende_de: []
---

# T-0029 · Vehículo temporal con marca y modelo opcionales

## Cómo lanzarlo

`claude --model opus --effort high --permission-mode plan` desde la raíz del repo y escribe `/ejecutar T-0029`.
¿Por qué esta configuración? Toca schema (migración), backend, frontend y asistente: full-stack, mejor aprobar el plan antes de escribir.

## Objetivo

Hoy el vehículo temporal (sin ficha) solo guarda la matrícula (`vehiclePlateText`). Debe poder guardar además **marca y modelo, opcionales**, igual que el cliente temporal guarda nombre y teléfono opcional. El cambio se aplica al selector de vehículo en **todas** las pantallas donde está habilitado el temporal, y el asistente de voz rellena marca y modelo si el usuario los dice junto a la matrícula.

## Contexto mínimo (leer solo esto)

- `apps/frontend/src/shared/ui/entity-picker.tsx:32` — `renderTemporaryContent`: hueco donde el selector pinta los campos extra del temporal.
- `apps/frontend/src/features/workOrders/components/work-order-entity-pickers.tsx:60-180` — selector de cliente temporal (referencia: nombre + teléfono opcional en `renderTemporaryContent`) y de vehículo temporal (solo matrícula, `onTemporaryCommit(plate)`).
- `apps/frontend/src/features/appointments/components/appointment-vehicle-picker.tsx` y `appointment-customer-picker.tsx:80-125` — la variante de citas (otra implementación del mismo selector; valorar unificar).
- Usos del selector con temporal: `create-work-order-form.tsx:197`, `work-order-info-panel.tsx:265`, `work-order-summary-cards.tsx:313`, `appointment-form.tsx:359`, hook `workOrders/hooks/use-work-order-assignment.ts:46,142,170`. Revisar también `appointments/components/receive-vehicle-dialog.tsx:151` (cita → orden) y `assistant/components/{vehicle-chooser,create-work-order-action-card,create-appointment-action-card}.tsx`, `assistant/lib/{draft-edits,applied-summary}.ts`.
- Schema: `apps/backend/prisma/schema.prisma:265` (`WorkOrder.vehiclePlateText`) y `:658` (`Appointment.vehiclePlateText`).
- Backend: `work-orders/work-orders.service.ts:464-530,588-760`, `work-orders/dto/{create,update}-work-order.dto.ts`, `appointments/appointments.service.ts:127-172,277` (`validateTemporaryVehicleData`), `appointments/dto/{create,update}-appointment.dto.ts`.
- Asistente: `assistant/dto/assistant.dto.ts:209`, `assistant/lib/assistant.types.ts:91`, `assistant-applier.registry.ts:328`, `assistant-owner.resolver.ts:181-243`, `assistant-resolver.service.ts:1344-1372`, `assistant-appointment.resolver.ts:778-856`, `assistant-appointment.applier.ts:129`, y el prompt/esquema que se envía al LLM (localizar con `grep -rn vehiclePlateText apps/backend/src/assistant`).
- Otros que muestran la matrícula temporal y pueden mostrar marca/modelo: `workflow/model/card-display.ts`, `workOrders/lib/work-order-display.ts`, `assistant/lib/work-order-labels.ts` (backend), `shop-day`, `dashboard`.
- `docs/architecture/design-system.md` (primitivas) y `docs/architecture/security.md` (tenant).

## Requisitos / criterios de aceptación

- [ ] **Schema**: columnas nuevas opcionales `vehicleBrandText` y `vehicleModelText` (`String?`) en `WorkOrder` y `Appointment`, con migración aditiva y `prisma generate`.
- [ ] **Backend**: DTOs de crear/actualizar orden y cita aceptan ambos campos (class-validator `@IsOptional @IsString @MaxLength`, mismo criterio que la matrícula). Se guardan solo si no hay `vehicleId` (con vehículo real se ponen a `null`, igual que la matrícula) y se rechaza enviar `vehicleId` junto con ellos. Se normalizan con `trim` (vacío → `null`); la marca/modelo no exigen mayúsculas. Se devuelven en las respuestas y en la vista de tablero/jornada donde hoy sale la matrícula temporal.
- [ ] **Convertir temporal ↔ real**: al asignar un vehículo real se limpian marca/modelo temporales; al pasar una cita a orden (recibir vehículo) se copian los tres datos temporales.
- [ ] **Selector de vehículo** (componente compartido, una sola implementación para citas y órdenes si es viable): en modo temporal pide matrícula (obligatoria) y, debajo, marca y modelo opcionales, con el mismo patrón visual y de confirmación que el cliente temporal (nombre + teléfono opcional). Etiqueta del valor: `Temporal · <matrícula>` (+ marca y modelo si existen). Al limpiar se borran los tres. Solo tokens y primitivas del design system.
- [ ] **Todas las ubicaciones** con temporal habilitado quedan actualizadas: crear orden, panel de información y tarjetas resumen de la orden (editar/asignar), formulario de cita, y las tarjetas de acción del asistente (orden y cita). Lista final de ubicaciones en el log, con confirmación de que no queda ninguna con solo matrícula.
- [ ] **Visualización**: donde hoy se enseña la matrícula temporal (tarjeta del tablero, detalle, citas, fichajes, jornada, estanterías) se puede ver marca y modelo cuando existen, sin romper el diseño de las tarjetas (en TV no se añade ruido: decidir con la vista existente y anotarlo).
- [ ] **Asistente de voz**: si la frase trae matrícula y además marca y/o modelo de un vehículo no registrado, el borrador de crear orden y de crear cita los rellena (`vehicleBrandText`, `vehicleModelText`); si no los dice, quedan vacíos; si solo dice marca o solo modelo, se guarda lo dicho. Se editan en la tarjeta (control manual) igual que la matrícula, se aplican al confirmar y salen en el resumen de lo aplicado. Si la matrícula corresponde a un vehículo ya registrado, se usa el registrado y se ignoran marca/modelo dichos. Acciones sobre órdenes/citas existentes que ya permiten cambiar la matrícula temporal (`assistant-resolver.service.ts:1344`, `assistant-appointment.resolver.ts:778`) aceptan también marca y modelo.
- [ ] Todo `tenantId` sigue saliendo del JWT; sin ids nuevos del cliente.
- [ ] Tests: backend (crear/actualizar orden y cita con y sin marca/modelo, limpieza al asignar vehículo real, rechazo de `vehicleId` + temporales, copia cita→orden; asistente: extracción, resolver y applier con y sin marca/modelo, vehículo registrado ignora lo dicho; aislamiento por tenant donde aplique). Frontend: selector (matrícula obligatoria, marca/modelo opcionales, limpiar) si la infraestructura de tests lo permite; si no, anotarlo en el log.
- [ ] Docs: `node scripts/docs/generate.mjs`; actualizar `docs/product/features.md` y el glosario si menciona el vehículo temporal.
- [ ] Changelog (Sin publicar): «El vehículo temporal admite marca y modelo opcionales además de la matrícula, en órdenes y citas; el asistente de voz los rellena si los dices».

## Fuera de alcance

- Crear la ficha de vehículo a partir del temporal (no existe hoy).
- Año, color, bastidor u otros datos del temporal.
- Buscar órdenes/citas por marca o modelo temporal (solo si sale gratis; no es requisito).
- Cambios de T-0027 (extraer más datos de la frase y control manual por dato): si T-0027 se ejecuta antes o después, coordinar para no duplicar el campo en la tarjeta.

## Decisiones abiertas (preguntar al usuario antes de implementar)

- Nombre de las columnas (`vehicleBrandText`/`vehicleModelText`, propuesto por coherencia con `vehiclePlateText`): confirmar en el plan.

## Plan sugerido por agente

1. **backend**: migración y schema; DTOs y servicios de órdenes y citas; vistas que devuelven la matrícula temporal; asistente (tipos, DTO, prompt/esquema del LLM, resolvers, appliers); tests.
2. **frontend**: selector de vehículo compartido con marca y modelo; ubicaciones de órdenes y citas; tarjetas del asistente, `draft-edits` y resumen; visualización en tarjetas y detalles; tipos.
3. **qa**: tests de regresión de lo anterior, comprobación de que no queda ninguna ubicación solo con matrícula, y prueba de extremo a extremo en local con Docker (levantar los stacks y dar comandos antes de preguntar si se cierra).

## Verificación

```bash
cd apps/backend && pnpm exec prisma generate && pnpm build && pnpm test -- work-orders appointments assistant
cd ../frontend && pnpm lint && pnpm build
cd ../.. && node scripts/docs/generate.mjs --check
```
