---
id: T-0044
titulo: Arreglos P3 de la revisión de seguridad de v0.5.0
fase: F4-lanzamiento
tipo: security
feature: F-DASH
prioridad: P3
estado: preparado
creado: 2026-12-06
epica: E-05
lanzar:
  modelo: sonnet
  esfuerzo: medium
  modo: acceptEdits
  comando: claude --model sonnet --effort medium --permission-mode acceptEdits
agentes: [backend, qa]
rama: fix/T-0044-p3-revision-v0-5-0
depende_de: [T-0041]
---

# T-0044 · Arreglos P3 de la revisión de seguridad de v0.5.0

## Cómo lanzarlo

`claude --model sonnet --effort medium --permission-mode acceptEdits` desde la raíz del repo y escribe `/ejecutar T-0044`.
¿Por qué esta configuración? Tres arreglos pequeños de backend con causa conocida.

## Objetivo

La revisión de `security` para v0.5.0 dejó tres P3, sin riesgo entre talleres pero fáciles de cerrar.

## Contexto mínimo (leer solo esto)

- `apps/backend/src/dashboard/dashboard.service.ts:389` (`getWorkflowAlerts`) — `workOrder.findMany` sin `take`: lee todas las OT pasadas de límite y devuelve 8.
- `apps/backend/src/display-screens/display-screens.service.ts:158` (`arrivalsWithoutTime`) — la TV pública enseña `mechanicName` en las llegadas sin hora; no consta en SEC-37.
- DTOs de `vehicleBrandText`/`vehicleModelText` con `@MaxLength(60)` y sin filtro de saltos de línea ni caracteres de control: `src/work-orders/dto/create-work-order.dto.ts:65,70`, `update-work-order.dto.ts:44,49`, `src/appointments/dto/create-appointment.dto.ts:123,128`, `update-appointment.dto.ts:51,57`. El DTO del asistente ya usa `Matches(/^[^\r\n]*$/)`: unificar.
- `docs/architecture/security.md` SEC-37.

## Requisitos / criterios de aceptación

- [ ] `getWorkflowAlerts`: `orderBy statusChangedAt asc` + `take` acotado (p. ej. 200) y el total con `count`; el widget sigue igual. Test con más OT que el tope.
- [ ] Marca y modelo: rechazan `\r`, `\n` y caracteres de control (`\p{Cc}`) con 400 en los cuatro DTOs; un validador compartido si encaja. Test por DTO.
- [ ] `mechanicName` en la TV: preguntar al usuario si se queda o se quita (ver Decisiones abiertas); anotarlo en SEC-37.
- [ ] Docs: `security.md` (SEC-37 y nota de los P3 cerrados).
- [ ] Changelog: «Interno: límites en el widget de alertas y validación de marca y modelo del vehículo temporal.»

## Fuera de alcance

- Otros campos de texto libre (proponer tarea si aparecen más).

## Decisiones abiertas (preguntar al usuario antes de implementar)

- ¿La TV debe mostrar el nombre del mecánico en las llegadas sin hora?

## Plan sugerido por agente

1. **backend**: los tres cambios.
2. **qa**: tests.

## Verificación

```bash
cd apps/backend && pnpm lint && pnpm build && pnpm exec jest src/dashboard src/display-screens src/work-orders src/appointments
```
