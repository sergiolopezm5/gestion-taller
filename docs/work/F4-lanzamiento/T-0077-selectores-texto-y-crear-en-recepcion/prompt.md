---
id: T-0077
titulo: Selectores — conservar lo escrito al cancelar el alta y permitir crear cliente y vehículo al recibir una cita
fase: F4-lanzamiento
tipo: bug
feature: F-APPT
prioridad: P2
estado: preparado
creado: 2026-12-14
epica: —
lanzar:
  modelo: sonnet
  esfuerzo: high
  modo: plan
  comando: claude --model sonnet --effort high --permission-mode plan
agentes: [frontend, qa]
rama: fix/T-0077-selectores-texto-y-crear-en-recepcion
depende_de: []
---

# T-0077 · Selectores: conservar lo escrito al cancelar el alta y crear cliente y vehículo al recibir una cita

## Cómo lanzarlo

`claude --model sonnet --effort high --permission-mode plan` desde la raíz del repo (rama desde `dev`) y escribe `/ejecutar T-0077`.
¿Por qué esta configuración? Solo frontend, pero toca el selector común (`EntityPicker`), que usan muchos formularios: conviene aprobar el plan antes.

## Objetivo

Dos fallos de v0.6.1 en los selectores con buscador (vehículo, cliente, material…):

**A.** Escribes una matrícula que no existe y pulsas «crear». Si cancelas el alta, **se pierde la matrícula** que habías escrito. Esperado: el texto queda como valor temporal, igual que al cerrar el selector con texto. Si el selector no admite valor temporal, el texto vuelve a la búsqueda al reabrirlo. Pasa en todos los selectores iguales.

**B.** En «Recibir vehículo» (a partir de una cita), los selectores de cliente y vehículo **no permiten crear uno nuevo**. Esperado: crear cliente y vehículo desde ahí, como en «Nueva OT».

## Causa (confirmada)

- **A:** `apps/frontend/src/shared/ui/entity-picker.tsx:320-324` (botón en línea) y el botón de crear de la lista (`:409-424`): ambos guardan la búsqueda, la vacían y cierran con `setOpen(false)`. Al cerrar así **no pasa por `onOpenChange`**, que es lo que llama a `onCloseWithSearch` (`:219-233`). El texto solo viaja a `onCreateNew(search)`. Si el alta se cancela, nadie lo guarda.
- **A, agravante:** `apps/frontend/src/features/appointments/components/appointment-form.tsx:310` (`onCreateNew={() => setCreateCustomerModalOpen(true)}`) ni siquiera pasa el texto al alta de cliente.
- **B:** `apps/frontend/src/features/appointments/components/receive-vehicle-dialog.tsx:126-196`: los dos `FormEntityPicker` no reciben `onCreateNew`.

## Contexto mínimo (leer solo esto)

- Quién usa `onCloseWithSearch` (cada uno con su sentido de valor temporal):
  - `features/vehicles/components/vehicle-picker.tsx:52-64, 107-108`: matrícula temporal.
  - `features/workOrders/components/work-order-entity-pickers.tsx:36-41, 74-75`: nombre de cliente temporal.
  - `features/appointments/components/appointment-customer-picker.tsx:124`.
  - `features/workOrders/components/work-order-material-picker.tsx:101-113`: material sin inventariar.
- Altas rápidas reutilizables: `features/workOrders/components/create-work-order-quick-create.tsx` (`WorkOrderQuickCreateState`, `onCustomerCreated`, `onVehicleCreated`, `onCancelCustomer`) y cómo las usa `create-work-order-form.tsx:81, 125, 226, 256, 349`.
- `features/appointments/components/receive-vehicle-flow.tsx`: carga clientes y vehículos con React Query; hay que invalidar o añadir lo recién creado.
- `features/appointments/model/receive-vehicle-form-schema.ts`: `customerId` y `vehicleId`.

## Requisitos / criterios de aceptación

### A

- [ ] En `EntityPicker`, al pulsar crear (en línea o en la lista), si hay texto y existe `onCloseWithSearch`, se llama a `onCloseWithSearch(texto)` **antes** de `onCreateNew(texto)`. Así queda como valor temporal; si el alta termina bien, la entidad creada lo reemplaza.
- [ ] Sin `onCloseWithSearch`, el picker recuerda el texto y lo pone en la búsqueda al reabrirlo (si no hay `initialSearch`), hasta que se elija algo.
- [ ] Revisar a todos los que usan `onCreateNew` (grep `onCreateNew=`) y confirmar que el nuevo orden no rompe nada. Caso material: crear material con el nombre y cancelar deja el «material sin inventariar» con ese nombre.
- [ ] `appointment-form.tsx:310` pasa el texto al alta de cliente, como el resto.

### B

- [ ] «Recibir vehículo» permite crear cliente y vehículo con las mismas altas rápidas que «Nueva OT». El vehículo nuevo queda ligado al cliente elegido, y si no hay cliente se ofrece crearlo primero, igual que en «Nueva OT».
- [ ] El alta de vehículo se abre con la matrícula de la cita (`appointment.vehiclePlateText`, marca y modelo) si la cita era de un vehículo temporal, y el alta de cliente con el nombre y el teléfono de contacto de la cita.
- [ ] Tras crear, la entidad queda elegida en el formulario y aparece en la lista sin recargar.
- [ ] Abrir y cancelar un alta no cierra ni vacía «Recibir vehículo»; la firma y el resto de datos siguen ahí.

### Común

- [ ] Tests (regla 8):
  - `entity-picker.test.tsx`: crear y cancelar → se llamó a `onCloseWithSearch` con el texto; sin `onCloseWithSearch`, reabrir enseña el texto;
  - `vehicle-picker` o `create-work-order-form`: escribir «1234ABC», crear, cancelar → la matrícula temporal sigue;
  - `receive-vehicle-dialog`: el botón de crear existe; crear un cliente → queda elegido; cancelar el alta → el formulario conserva km y notas.
- [ ] Docs: `docs/architecture/design-system.md` (EntityPicker: crear conserva el texto como valor temporal).
- [ ] Changelog (Correcciones): «Selectores de vehículo, cliente y material: si pulsas crear y cancelas, lo que habías escrito (por ejemplo la matrícula) se conserva.» Y (Mejoras): «Al recibir el vehículo de una cita ya puedes crear el cliente y el vehículo desde el mismo formulario.»

## Fuera de alcance

- Backend: `POST /appointments/:id/receive` ya acepta `customerId` y `vehicleId`, y el servidor los verifica contra el tenant.
- Pérdida de datos al girar el móvil o al reiniciar «Recibir» (épica E-09). Si se toca `receive-vehicle-dialog.tsx`, no cambiar su `useEffect` de reinicio: eso es de T-0079.

## Decisiones abiertas (preguntar al usuario antes de implementar)

- ninguna

## Plan sugerido por agente

1. **frontend**: A en `entity-picker.tsx` y `appointment-form.tsx`; B en `receive-vehicle-dialog.tsx` y `receive-vehicle-flow.tsx` con las altas rápidas existentes.
2. **qa**: los tests y las suites de `shared/ui`, `appointments`, `workOrders` y `vehicles`.

## Verificación

```bash
cd apps/frontend && pnpm lint && pnpm build && pnpm test -- shared/ui appointments workOrders vehicles
cd ../.. && node scripts/docs/generate.mjs --check
# Docker local: Nueva OT → vehículo → escribir «9999ZZZ» → crear → Cancelar → el selector enseña «Temporal · 9999ZZZ»
# Repetir con cliente y con material en una OT
# Agenda → cita con vehículo temporal → Recibir vehículo → «crear vehículo»: sale con la matrícula de la cita → crear → queda elegido
```
