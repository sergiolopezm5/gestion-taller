---
id: T-0059
titulo: Formularios lote 1 — taller diario
fase: F4-lanzamiento
tipo: refactor
feature: F-WO
prioridad: P2
estado: borrador
creado: 2026-12-12
epica: E-07
lanzar:
  modelo: sonnet
  esfuerzo: medium
  modo: acceptEdits
  comando: claude --model sonnet --effort medium --permission-mode acceptEdits
agentes: [frontend, qa]
rama: feat/T-0059-formularios-lote-1
depende_de: [T-0058]
---

# T-0059 · Formularios lote 1 — taller diario

> **Borrador.** Se afina con `/nuevo-prompt T-0059` cuando cierre T-0058 (ADR 0009 y patrón documentado).

## Cómo lanzarlo

`claude --model sonnet --effort medium --permission-mode acceptEdits` desde la raíz del repo y escribe `/ejecutar T-0059` (después de afinarla).
¿Por qué esta configuración? Aplicar un patrón ya decidido, solo frontend.

## Objetivo

Migrar estos formularios al patrón de T-0058 (react-hook-form + zod, `components/ui/form.tsx`): error en el campo, validación al salir del campo, foco y scroll al primer error al guardar, contador y `maxLength` alineados con el `@MaxLength` del DTO, y errores del servidor por campo.

## Alcance

customers (create-customer-form ya migrado en T-0058), vehicles (create-vehicle-form), suppliers (create-supplier-form, supplier-purchase-requests-page), workOrders (create-work-order-form, invoice-work-order-dialog), workOrderServices (service-editor, labor-editor, delete-service, reorder-services), workOrderParts (part-editor-dialog), workOrderInspections (apply-inspection-template-dialog), timeEntries (admin-create-entry-dialog, start-timer-modal), workflow (today/reserve-time-dialog), appointments (receive-vehicle-dialog), agenda (agenda-event-form), maintenance (force-delete-work-order-dialog).

## Requisitos / criterios de aceptación

- [ ] Todos los formularios del alcance usan `Form`/`FormField` y un esquema zod; ningún `hasAttemptedSubmit` ni `errorMessage` suelto para errores de campo.
- [ ] Cada texto con `@MaxLength` en su DTO tiene `maxLength` y contador.
- [ ] Al enviar con errores: foco y scroll al primero; los errores del servidor van a su campo (`applyServerErrors`).
- [ ] Tests: al menos un test de validación por formulario con lógica propia.
- [ ] Changelog: «Interno: formularios de … migrados al patrón común» (el cambio visible ya lo anuncia T-0058).

## Fuera de alcance

- Cambios de backend (salvo un `@MaxLength` que falte en un DTO, que se apunta y se decide).

## Decisiones abiertas

- Se fijan al afinar.

## Verificación

```bash
cd apps/frontend && pnpm lint && pnpm build && pnpm test
```
